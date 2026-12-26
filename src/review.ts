import { EditorState, StateEffect, StateField, type Extension, type Range, type Transaction } from '@codemirror/state'
import { Decoration, EditorView, type DecorationSet } from '@codemirror/view'
import { history, invertedEffects, isolateHistory } from '@codemirror/commands'
import { check, type Category, type Issue } from './engine/index.ts'

export type Anchor = Pick<Issue, 'from' | 'to' | 'text' | 'id'>
export interface DocumentInfo {
  name: string
  ignored: Anchor[]
}

export interface Draft extends DocumentInfo {
  content: string
  disabled: Category[]
}

interface Review {
  info: DocumentInfo
  disabled: Category[]
  issues: Issue[]
  // Ordered, filtered results. Keep the current index even when its card is collapsed.
  visible: Issue[]
  index: number
  matches: Issue[]
  ignored: Set<Issue>
  scope: Scope | null
  formatting: DecorationSet
  active: Issue | null
  marks: DecorationSet
  filter: Category | null
  paragraphs: number
  characters: number
}

const setInfo = StateEffect.define<DocumentInfo>()
export const setActive = StateEffect.define<number | null>()
export const setFilter = StateEffect.define<Category | null>()
export const setDisabled = StateEffect.define<Category[]>()
export const setSelectionOnly = StateEffect.define<boolean>()

interface Scope {
  from: number
  to: number
  direct: number
  individual: number
  ignored: number
  crossing: number
}

// Keep Markdown and sentence context from the whole document. Only complete
// matches are actionable. Ranges are half-open, in editor UTF-16 coordinates.
function inSelection(source: Pick<Review, 'matches' | 'ignored'>, { from, to }: { from: number, to: number }, collect?: Issue[]) {
  const { matches, ignored } = source
  const scope: Scope = { from, to, direct: 0, individual: 0, ignored: 0, crossing: 0 }
  if (from === to) return scope
  // Engine results are ordered and non-overlapping. Skip the untouched prefix
  // while dragging a selection near the end of a long document.
  let start = 0, end = matches.length
  while (start < end) {
    const mid = (start + end) >>> 1
    if (matches[mid].to <= from) start = mid + 1
    else end = mid
  }
  for (let i = start; i < matches.length && matches[i].from < to; i++) {
    const item = matches[i]
    if (item.from < from || item.to > to) scope.crossing++
    else if (ignored.has(item)) scope.ignored++
    else {
      // Each range owns its candidates, even if the next selection contains
      // an identical match. Old dialog callbacks cannot reuse them.
      collect?.push({ ...item })
      if (direct(item)) scope.direct++
      else scope.individual++
    }
  }
  return scope
}

export function selectionStats(state: EditorState) {
  const current = state.field(review)
  return current.scope ?? inSelection(current, state.selection.main)
}

function analyze(doc: string, info: DocumentInfo, disabled: Category[]) {
  const hidden = new Map(info.ignored.map(item => [item.from, item]))
  const ignored = new Set<Issue>()
  const matches = check(doc, { disabled })
  for (const issue of matches) {
    const match = hidden.get(issue.from)
    if (match?.text === issue.text && match.id === issue.id) ignored.add(issue)
  }
  const paragraphs = doc.split('\n').filter(line => line.trim() && !/^#{1,6}\s/.test(line)).length
  const characters = Array.from(doc.replace(/^#{1,6}\s+/gm, '').replace(/\s/g, '')).length
  return { matches, ignored, info, disabled, paragraphs, characters }
}

function issueMark(issue: Issue, current: boolean) {
  return Decoration.mark({
    class: 'issue ' + issue.category + (current ? ' current' : ''),
    attributes: { 'data-offset': String(issue.from) },
  }).range(issue.from, issue.to)
}

function decorate(issues: Issue[], active: Issue | null, scope: Scope | null) {
  const ranges: Range<Decoration>[] = []
  if (scope && scope.from < scope.to) {
    ranges.push(Decoration.mark({ class: 'selection-scope' }).range(scope.from, scope.to))
  }
  for (const issue of issues) ranges.push(issueMark(issue, issue === active))
  return Decoration.set(ranges, true)
}

// Navigation changes at most two underlines. Preserve the scope decoration
// even if its boundaries coincide exactly with a single hit.
function moveHighlight(old: Review, active: Issue | null) {
  let marks = old.marks
  if (old.active === active) return marks
  for (const item of [old.active, active]) {
    if (item) marks = marks.update({
      filterFrom: item.from, filterTo: item.to,
      filter: (from, _, value) => from !== item.from || !value.spec.attributes,
      add: [issueMark(item, item === active)],
    })
  }
  return marks
}

// Matches are sorted by start position and never overlap.
function atOrAfter(items: Issue[], position: number) {
  let lo = 0, hi = items.length
  while (lo < hi) {
    const mid = (lo + hi) >>> 1
    if (items[mid].from < position) lo = mid + 1
    else hi = mid
  }
  return lo
}

function formatting(state: EditorState) {
  const ranges: Range<Decoration>[] = []
  let pos = 0
  let fence = ''
  for (const line of state.doc.iterLines()) {
    const open = line.match(/^\s*(`{3,}|~{3,})/)
    if (fence || open) {
      if (!fence) fence = open![1]
      else if (line.trim().startsWith(fence) && open?.[1] === line.trim()) fence = ''
    } else if (!line) {
      ranges.push(Decoration.line({ class: 'gap' }).range(pos))
    } else {
      const prefix = line.match(/^(#{1,6}) /)?.[0]
      if (prefix) {
        ranges.push(Decoration.line({ class: prefix === '# ' ? 'title' : 'subtitle' }).range(pos))
        ranges.push(Decoration.mark({ class: 'hash' }).range(pos, pos + prefix.length))
      }
    }
    pos += line.length + 1
  }
  return Decoration.set(ranges, true)
}

function initial(state: EditorState, info: DocumentInfo, disabled: Category[]): Review {
  const result = analyze(state.doc.toString(), info, disabled)
  const issues = result.matches.filter(item => !result.ignored.has(item))
  const active = issues[0] ?? null
  return {
    ...result, issues, visible: issues, index: active ? 0 : -1, scope: null, filter: null,
    active, formatting: formatting(state), marks: decorate(issues, active, null),
  }
}

// Positions point inward so inserting text right beside an ignored occurrence
// keeps it ignored. Changing its interior reopens it for review.
function rebase(info: DocumentInfo, tr: Transaction): DocumentInfo {
  if (!tr.docChanged || !info.ignored.length) return info
  const ignored: Anchor[] = []
  for (const item of info.ignored) {
    const from = tr.changes.mapPos(item.from, 1)
    const to = tr.changes.mapPos(item.to, -1)
    if (to > from && tr.newDoc.sliceString(from, to) === item.text) {
      ignored.push({ ...item, from, to })
    }
  }
  return { name: info.name, ignored }
}

function update(old: Review, tr: Transaction): Review {
  let info = rebase(old.info, tr)
  let disabled = old.disabled
  let filter = old.filter
  let scoped = !!old.scope
  const current = old.visible[old.index]
  let target = current ? tr.changes.mapPos(current.from, 1) : 0
  let collapsed = false
  let explicit = false
  for (const effect of tr.effects) {
    if (effect.is(setInfo)) info = effect.value
    if (effect.is(setDisabled)) disabled = effect.value
    if (effect.is(setFilter)) filter = effect.value
    if (effect.is(setSelectionOnly)) scoped = effect.value
    if (effect.is(setActive)) {
      collapsed = effect.value === null
      target = effect.value ?? target
      explicit = true
    }
  }
  const changed = tr.docChanged || info !== old.info || disabled !== old.disabled
  const range = tr.newSelection.main
  const moved = scoped ? old.scope?.from !== range.from || old.scope.to !== range.to : !!old.scope
  if (!changed && !moved && !explicit && filter === old.filter) {
    // Arrow-key navigation into a marked phrase can reveal its card without
    // changing the writing selection, moving focus or opening a mobile drawer.
    if (scoped || !range.empty || !tr.selection || !tr.isUserEvent('select') || tr.isUserEvent('select.pointer')) return old
    const hit = old.visible[atOrAfter(old.visible, range.head + 1) - 1]
    if (!hit || range.head >= hit.to || hit === old.active) return old
    target = hit.from
  }

  const result = changed ? analyze(tr.newDoc.toString(), info, disabled) : old
  let { issues, scope } = old
  if (changed || moved) {
    issues = scoped ? [] : result.matches.filter(item => !result.ignored.has(item))
    scope = scoped ? inSelection(result, range, issues) : null
    if (moved && !explicit) target = range.from
  }
  let visible = issues === old.issues && filter === old.filter ? old.visible :
    filter ? issues.filter(item => item.category === filter) : issues
  if (filter && !visible.length) {
    filter = null
    visible = issues
  }
  let index = atOrAfter(visible, target)
  if (index === visible.length) index = visible.length ? 0 : -1
  const active = collapsed ? null : visible[index] ?? null
  const marks = issues === old.issues ? moveHighlight(old, active) : decorate(issues, active, scope)
  return { ...result, issues, visible, index, scope, active, filter, marks, formatting: tr.docChanged ? formatting(tr.state) : old.formatting }
}

export const review = StateField.define<Review>({
  create: state => initial(state, { name: '未命名.md', ignored: [] }, []),
  update,
  provide: field => [
    EditorView.decorations.from(field, value => value.formatting),
    EditorView.decorations.from(field, value => value.marks),
  ],
})

// Resolve against the current editor state each time, never a cached DOM row.
// Zero reopens and locates the current suggestion without advancing.
export function navigateIssue(state: EditorState, direction: -1 | 0 | 1) {
  const { visible, index } = state.field(review)
  if (!visible.length) return null
  const next = (index + direction + visible.length) % visible.length
  return { effects: setActive.of(visible[next].from) }
}

export function reviewExtensions(draft: Draft): Extension {
  const { name, ignored, disabled } = draft
  return [
    history(),
    review.init(state => initial(state, { name, ignored }, disabled)),
    invertedEffects.of(tr => {
      const { info, active, filter, scope } = tr.startState.field(review)
      const effects = []
      if (tr.effects.some(effect => effect.is(setInfo)) || (tr.docChanged && info.ignored.length)) {
        effects.push(setInfo.of(info))
      }
      if (effects.length || (tr.docChanged && tr.effects.some(effect => effect.is(setActive)))) {
        effects.push(setActive.of(active?.from ?? null))
      }
      // A batch can exhaust the current filter. Restore it along with the text,
      // without adding standalone filter clicks to the undo history.
      if (tr.effects.some(effect => effect.is(setInfo)) || (tr.docChanged && tr.effects.some(effect => effect.is(setFilter)))) {
        effects.push(setFilter.of(filter))
      }
      if (tr.docChanged && tr.effects.some(effect => effect.is(setSelectionOnly))) {
        effects.push(setSelectionOnly.of(!!scope))
      }
      return effects
    }),
  ]
}

export function createState(draft: Draft, extensions: Extension = []) {
  return EditorState.create({ doc: draft.content, extensions: [reviewExtensions(draft), extensions] })
}

export function changeFile(content: string, name: string, length: number) {
  return {
    changes: { from: 0, to: length, insert: content },
    effects: [setInfo.of({ name, ignored: [] }), setSelectionOnly.of(false), setFilter.of(null), setActive.of(0)],
    annotations: isolateHistory.of('full'),
    selection: { anchor: 0 },
    scrollIntoView: true,
  }
}

export function editInfo(info: DocumentInfo) {
  return { effects: setInfo.of(info), annotations: isolateHistory.of('full') }
}

export function ignore(state: EditorState, issue: Issue) {
  const { from, to, text, id } = issue
  const { info } = state.field(review)
  if (!state.field(review).issues.includes(issue)) throw new Error('建议已变化，请重新检查')
  return editInfo({ name: info.name, ignored: [...info.ignored, { from, to, text, id }] })
}

export function replace(state: EditorState, issue: Issue, insert: string) {
  const { from, to, text } = issue
  if (!state.field(review).issues.includes(issue) || state.sliceDoc(from, to) !== text) {
    throw new Error('建议已变化，请重新检查')
  }
  return applyChanges(state, [{ from, to, insert }], 'input.replace')
}

function applyChanges(state: EditorState, edits: { from: number, to: number, insert: string }[], userEvent: string) {
  const { scope, filter } = state.field(review)
  const changes = state.changes(edits)
  let selection
  if (scope) {
    // Include replacement text touching either endpoint, even for a backwards
    // selection. Deleting the entire range leaves an empty, paused scope.
    const from = changes.mapPos(scope.from, -1)
    const to = changes.mapPos(scope.to, 1)
    selection = state.selection.main.anchor === scope.from ? { anchor: from, head: to } : { anchor: to, head: from }
  }
  return {
    changes, selection,
    // Continue after the replacement. If a manual rewrite itself triggers a
    // suggestion, revisit it on wraparound rather than getting stuck there.
    effects: [setFilter.of(filter), setActive.of(changes.mapPos(edits[0].to, 1))],
    annotations: isolateHistory.of('full'),
    userEvent,
  }
}

export type BatchItem = Issue & { replacement: string }

// Opt in individual rules. Deletions, open-ended edits and future rules
// require individual review until they have a single, explicit rewrite.
const directRules = new Set(['duplicate-meaning', 'approximation', 'light-verb'])

function direct(item: Issue): item is BatchItem {
  return directRules.has(item.id) && typeof item.replacement === 'string' &&
    !!item.replacement.trim() && item.replacement !== item.text
}

export function batchItems(state: EditorState): BatchItem[] {
  return state.field(review).visible.filter(direct)
}

export function batchEdit(state: EditorState, selected: ReadonlySet<BatchItem>) {
  if (!selected.size) return null
  // Match by identity, not text or position. Reanalysis creates fresh issues,
  // even when another document contains identical text at identical offsets.
  const changes = []
  let end = 0
  for (const item of batchItems(state)) {
    if (!selected.has(item)) continue
    const { from, to, text, replacement } = item
    if (from < end || to <= from || state.sliceDoc(from, to) !== text) return null
    changes.push({ from, to, insert: replacement })
    end = to
  }
  if (changes.length !== selected.size) return null
  // All ranges refer to the same pre-edit document, regardless of click order.
  return applyChanges(state, changes, 'input.replace.batch')
}

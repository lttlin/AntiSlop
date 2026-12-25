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

function analyze(doc: string, info: DocumentInfo, disabled: Category[]) {
  const hidden = new Map(info.ignored.map(item => [item.from, item]))
  const issues = check(doc, { disabled }).filter(issue => {
    const match = hidden.get(issue.from)
    return !match || match.text !== issue.text || match.id !== issue.id
  })
  const paragraphs = doc.split('\n').filter(line => line.trim() && !/^#{1,6}\s/.test(line)).length
  const characters = Array.from(doc.replace(/^#{1,6}\s+/gm, '').replace(/\s/g, '')).length
  return { issues, info, disabled, paragraphs, characters }
}

function decorate(state: EditorState, issues: Issue[], active: Issue | null) {
  const ranges: Range<Decoration>[] = []
  for (const issue of issues) {
    const mark = Decoration.mark({
      class: 'issue ' + issue.category + (issue === active ? ' current' : ''),
      attributes: { 'data-offset': String(issue.from) },
    })
    ranges.push(mark.range(issue.from, issue.to))
  }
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
  const active = result.issues[0] ?? null
  return { ...result, filter: null, active, marks: decorate(state, result.issues, active) }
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
  let target = old.active ? tr.changes.mapPos(old.active.from, 1) : null
  let explicit = false
  for (const effect of tr.effects) {
    if (effect.is(setInfo)) info = effect.value
    if (effect.is(setDisabled)) disabled = effect.value
    if (effect.is(setFilter)) filter = effect.value
    if (effect.is(setActive)) {
      target = effect.value
      explicit = true
    }
  }
  const changed = tr.docChanged || info !== old.info || disabled !== old.disabled
  if (!changed && !explicit && filter === old.filter) return old

  const result = changed ? analyze(tr.newDoc.toString(), info, disabled) : old
  const { issues } = result
  if (!issues.some(item => item.category === filter)) filter = null
  const visible = filter ? issues.filter(item => item.category === filter) : issues
  const active = explicit && target === null ? null
    : visible.find(item => item.from >= (target ?? 0)) ?? visible[0] ?? null
  const marks = decorate(tr.state, issues, active)
  return { ...result, active, filter, marks }
}

export const review = StateField.define<Review>({
  create: state => initial(state, { name: '未命名.md', ignored: [] }, []),
  update,
  provide: field => EditorView.decorations.from(field, value => value.marks),
})

export function reviewExtensions(draft: Draft): Extension {
  const { name, ignored, disabled } = draft
  return [
    history(),
    review.init(state => initial(state, { name, ignored }, disabled)),
    invertedEffects.of(tr => {
      const { info, active, filter } = tr.startState.field(review)
      const effects = []
      if (tr.effects.some(effect => effect.is(setInfo)) || (tr.docChanged && info.ignored.length)) {
        effects.push(setInfo.of(info))
      }
      if (effects.length || (tr.docChanged && tr.effects.some(effect => effect.is(setActive)))) {
        effects.push(setActive.of(active?.from ?? null))
      }
      // A batch can exhaust the current filter. Restore it along with the text,
      // without adding standalone filter clicks to the undo history.
      if (tr.docChanged && tr.effects.some(effect => effect.is(setFilter))) effects.push(setFilter.of(filter))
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
    effects: [setInfo.of({ name, ignored: [] }), setFilter.of(null), setActive.of(0)],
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
  return editInfo({ name: info.name, ignored: [...info.ignored, { from, to, text, id }] })
}

export function replace(state: EditorState, issue: Issue, insert: string) {
  const { from, to, text } = issue
  if (state.sliceDoc(from, to) !== text) throw new Error('原文已改变，请重新检查')
  return {
    changes: { from, to, insert },
    effects: setActive.of(from),
    annotations: isolateHistory.of('full'),
    userEvent: 'input.replace',
  }
}

export type BatchItem = Issue & { replacement: string }

// Opt in individual rules. Deletions, open-ended edits and future rules
// require individual review until they have a single, explicit rewrite.
const directRules = new Set(['duplicate-meaning', 'approximation', 'light-verb'])

export function batchItems(state: EditorState): BatchItem[] {
  const { issues, filter } = state.field(review)
  return issues.filter((item): item is BatchItem =>
    (!filter || item.category === filter) && directRules.has(item.id) &&
    typeof item.replacement === 'string' && !!item.replacement.trim() && item.replacement !== item.text)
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
  return {
    changes,
    effects: [setFilter.of(state.field(review).filter), setActive.of(changes[0].from)],
    annotations: isolateHistory.of('full'),
    userEvent: 'input.replace.batch',
  }
}

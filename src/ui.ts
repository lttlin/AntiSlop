import {
  ArrowUpRight, BookOpen, Check, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, CircleCheck, ClipboardList, Copy,
  Download, FilePlus2, FileText, Lightbulb, ListChecks, Locate, Maximize, Minimize, Pencil, Redo2,
  ShieldCheck, SlidersHorizontal, TextSelect, Undo2, Upload, X, createElement, createIcons,
} from 'lucide'
import { categories, type Category, type Issue, type Report } from './engine/index.ts'
import type { EditorState } from '@codemirror/state'
import { review, selectionStats } from './review.ts'
import { issueLocation, navigationStatus } from './navigation.ts'

export const names = Object.keys(categories) as Category[]
export const byId = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
export const button = (id: string) => byId<HTMLButtonElement>(id)
export const input = (id: string) => byId<HTMLInputElement>(id)
export const dialog = (id: string) => byId<HTMLDialogElement>(id)

createIcons({ icons: { BookOpen, Check, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, CircleCheck,
  ClipboardList, Copy, Download, FilePlus2, FileText, ListChecks, Locate, Maximize, Pencil, Redo2, ShieldCheck,
  SlidersHorizontal, TextSelect, Undo2, Upload, X } })

export function expandIcon(full: boolean) {
  const el = button('expand')
  el.title = el.ariaLabel = full ? '退出专注写作 (Esc)' : '专注写作'
  el.replaceChildren(createElement(full ? Minimize : Maximize))
}

export function element<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', label = '') {
  const el = document.createElement(tag)
  el.className = className
  el.textContent = label
  return el
}

function action(className: string, label: string, callback: () => void) {
  const el = element('button', className, label)
  el.onclick = callback
  return el
}

export function dot() { return element('span', 'dot') }

// Display the last selected column, not the first unselected one.
export function selectionLabel(state: EditorState) {
  const { from, to } = state.selection.main
  if (from === to) return '未选中文字'
  const start = state.doc.lineAt(from)
  const last = state.doc.lineAt(to - 1)
  const firstColumn = from - start.from + 1
  const lastColumn = to - last.from
  return start.number === last.number
    ? '第 ' + start.number + ' 行 ' + firstColumn + (lastColumn === firstColumn ? '' : '–' + lastColumn) + ' 列'
    : '第 ' + start.number + ' 行 ' + firstColumn + ' 列至 ' + last.number + ' 行 ' + lastColumn + ' 列'
}

export function selectionSummary(state: EditorState) {
  const { direct, individual, ignored, crossing } = selectionStats(state)
  return '可批量 ' + direct + ' · 需逐条 ' + individual + ' · 跨界跳过 ' + crossing + ' · 已忽略 ' + ignored
}

export function renderSelection(state: EditorState) {
  const { scope } = state.field(review)
  const selected = !state.selection.main.empty
  const paused = !!scope && !selected
  const show = !!scope || selected
  byId('selection-info').hidden = !show
  byId('stats').hidden = show
  button('review-selection').hidden = !!scope
  button('review-selection').disabled = !selected
  button('review-selection').title = selected ? '只列出完整落在选区内的建议' : '先在正文中选中文字'
  button('batch-selection').hidden = !!scope || !selected
  button('return-full').hidden = !scope
  byId('review-title').textContent = scope ? '选区建议' : '检查建议'
  button('open-batch').querySelector('span')!.textContent = scope ? '选区批量' : selected ? '全文批量' : '批量校对'
  button('open-batch').disabled = button('open-report').disabled = paused
  if (!show) {
    byId('selection-range').textContent = byId('selection-summary').textContent = ''
    return
  }
  const { direct, individual } = selectionStats(state)
  byId('selection-range').textContent = paused ? '选区校对已暂停' :
    selectionLabel(state) + ' · ' + (direct + individual) + ' 条建议'
  byId('selection-summary').textContent = paused ? '请在正文中重新选择文字' : scope ? selectionSummary(state) : ''
}

// The preview and the download share a snapshot with no draft text.
export function showReport(
  report: Report, allDisabled: boolean, locate: (from: number) => void, download: (report: Report) => void,
) {
  const modal = dialog('report')
  const list = byId('report-items')
  const empty = byId('report-empty')
  const more = button('report-more')
  const save = button('download-report')
  const { issues } = report
  byId('report-count').textContent = '共 ' + issues.length + ' 条建议'
  empty.textContent = allDisabled ? '所有检查均已关闭。可在检查设置中启用。' : '当前没有待处理的建议。'
  empty.hidden = issues.length > 0

  // Limit DOM work for long drafts. Download always includes every match.
  let shown = 0
  function appendRows() {
    for (const item of issues.slice(shown, shown + 40)) {
      const row = element('li', item.category)
      const kind = element('span', 'kind', categories[item.category])
      kind.prepend(dot())
      const position = action('report-position', issueLocation(item), () => {
        modal.close()
        locate(item.from)
      })
      position.title = '返回文稿查看此处'
      position.append(createElement(ArrowUpRight))
      row.append(kind, position, element('p', '', item.reason + item.advice))
      list.append(row)
      shown++
    }
    more.hidden = shown >= issues.length
  }
  list.replaceChildren()
  appendRows()
  more.onclick = appendRows
  save.onclick = () => download(report)
  modal.onclose = () => {
    if (modal.open) return
    list.replaceChildren()
    byId('report-count').textContent = ''
    byId('report-range').textContent = ''
    empty.textContent = ''
    more.onclick = save.onclick = null
    modal.onclose = null
  }
  modal.showModal()
  list.parentElement!.scrollTop = 0
}

let timeout = 0
export function notify(text: string, revert?: () => void) {
  const toast = byId('toast')
  window.clearTimeout(timeout)
  toast.replaceChildren(text)
  toast.hidden = false
  if (revert) toast.append(action('', '撤销', () => { toast.hidden = true; revert() }))
  timeout = window.setTimeout(() => { toast.hidden = true }, 3100)
}

interface Actions {
  activate: (issue: Issue | null, focusCard?: boolean) => void
  filter: (category: Category | null) => void
  edit: (issue: Issue) => void
  accept: (issue: Issue) => void
  ignore: (issue: Issue) => void
}

function suggestion(issue: Issue, current: boolean, expanded: boolean, actions: Actions) {
  const card = element('article', 'suggestion ' + issue.category + (expanded ? ' expanded' : ''))
  const head = action('summary', '', () => actions.activate(expanded ? null : issue, true))
  if (current) head.setAttribute('aria-current', 'true')
  head.ariaExpanded = String(expanded)
  const kind = element('span', 'kind', categories[issue.category])
  kind.prepend(dot())
  const meta = element('span', 'issue-meta')
  meta.append(kind, element('span', 'issue-location', issueLocation(issue)))
  const quote = element('strong', 'phrase', issue.text)
  head.append(meta, quote, createElement(expanded ? ChevronUp : ChevronDown))
  card.append(head)
  if (!expanded) return card

  const blurb = element('p', 'reason', issue.reason + issue.advice)
  const exception = element('details', 'exception')
  const summary = element('summary', '', '什么情况下可以保留？')
  summary.prepend(createElement(Lightbulb))
  summary.append(createElement(ChevronRight))
  exception.append(summary, element('p', '', issue.exception))
  const row = element('div', 'responses')
  const manual = issue.replacement === undefined
  const primary = action('accent', manual ? '手动改写' : issue.replacement ? '改为“' + issue.replacement + '”' : '删除此处',
    () => manual ? actions.edit(issue) : actions.accept(issue))
  primary.prepend(createElement(manual ? Pencil : Check))
  row.append(primary, action('ignore', '忽略', () => actions.ignore(issue)))
  if (!manual) {
    const customize = action('icon customize', '', () => actions.edit(issue))
    customize.title = customize.ariaLabel = '手动改写'
    customize.append(createElement(Pencil))
    row.append(customize)
  }
  card.append(blurb, exception, row)
  return card
}

function renderFilters(issues: Issue[], filter: Category | null, actions: Actions) {
  const holder = byId('filters')
  const totals = new Map(names.map(name => [name, 0]))
  for (const hit of issues) totals.set(hit.category, totals.get(hit.category)! + 1)
  holder.replaceChildren(...names.map(name => {
    const count = totals.get(name)!
    const btn = action('filter ' + name, categories[name], () => actions.filter(filter === name ? null : name))
    btn.prepend(dot())
    btn.append(element('span', 'number', String(count)))
    btn.ariaPressed = String(filter === name)
    btn.disabled = !count
    btn.title = (filter === name ? '显示全部' : '只看' + categories[name])
    return btn
  }))
}

export function revealSuggestion() {
  const list = byId('suggestions')
  const card = list.querySelector<HTMLElement>('.summary[aria-current="true"]')?.parentElement
  if (!card || !list.clientHeight) return
  card.scrollIntoView({ block: card.offsetHeight > list.clientHeight ? 'start' : 'nearest', behavior: 'instant' })
}

export function renderSuggestions(state: EditorState, actions: Actions, rebuildFilters: boolean) {
  const { issues, active, filter, disabled, info, scope, visible, index } = state.field(review)
  const { position, total, message } = navigationStatus(state)
  byId('issue-position').textContent = position
  const status = byId('issue-status')
  if (status.textContent !== message) status.textContent = message
  button('prev-issue').disabled = button('next-issue').disabled = total < 2
  button('locate-issue').disabled = !total
  byId('count').textContent = String(total)
  byId('count').ariaLabel = total + ' 条建议'
  if (rebuildFilters) renderFilters(issues, filter, actions)
  const list = byId('suggestions')
  if (!visible.length) {
    const empty = element('div', 'empty')
    const off = names.length === disabled.length
    const paused = scope && scope.from === scope.to
    empty.append(createElement(off ? SlidersHorizontal : paused ? TextSelect : CircleCheck), element('h2', '',
      off ? '检查已关闭' : paused ? '请重新选择文字' : scope ? '选区内暂无建议' : state.doc.length ? '暂无修改建议' : '等待输入'))
    empty.querySelector('h2')!.tabIndex = -1
    empty.append(element('p', '', off ? '在检查设置中选择需要启用的规则。' :
      paused ? '也可以点“返回全文”继续校对。' :
      scope?.crossing ? '跨界的建议已跳过。可扩大选区，完整选中相关表达。' :
      scope ? scope.ignored ? '可在检查设置中恢复已忽略的建议。' : '可以换一段文字，或返回全文。' :
      info.ignored.length ? '已忽略 ' + info.ignored.length + ' 处，可在检查设置中恢复。' :
        '写作时，这里会显示可供斟酌的表达。'))
    list.replaceChildren(empty)
    return
  }

  // Only mount a window of cards for large pasted documents.
  const from = Math.max(0, index - 30)
  const to = Math.min(visible.length, index + 60)
  const items = visible.slice(from, to).map((item, i) => suggestion(item, from + i === index, item === active, actions))
  if (from > 0) items.unshift(action('more', '查看之前的建议', () => actions.activate(visible[from - 1], true)))
  if (to < visible.length) items.push(action('more', '查看更多建议', () => actions.activate(visible[to], true)))
  const oldScroll = list.scrollTop
  list.replaceChildren(...items)
  list.scrollTop = oldScroll
}

export function openPrompt(title: string, context: string, label: string, value: string, submit: (edit: string) => void) {
  const modal = dialog('edit-dialog')
  byId('edit-title').textContent = title
  byId('context').textContent = context
  byId('edit-label').textContent = label
  const field = input('value')
  field.value = value
  byId('edit-form').onsubmit = event => {
    event.preventDefault()
    modal.close()
    submit(field.value)
  }
  modal.showModal()
  field.select()
}

import {
  BookOpen, Check, ChevronDown, ChevronRight, ChevronUp, CircleCheck, Copy,
  Download, FilePlus2, FileText, Lightbulb, Maximize, Minimize, Pencil, Redo2,
  ShieldCheck, SlidersHorizontal, Undo2, Upload, X, createElement, createIcons,
} from 'lucide'
import { categories, type Category, type Issue } from './engine/index.ts'
import type { EditorState } from '@codemirror/state'
import { review } from './review.ts'

export const names = Object.keys(categories) as Category[]
export const byId = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
export const button = (id: string) => byId<HTMLButtonElement>(id)
export const input = (id: string) => byId<HTMLInputElement>(id)
export const dialog = (id: string) => byId<HTMLDialogElement>(id)

createIcons({ icons: { BookOpen, ChevronDown, ChevronUp, CircleCheck, Copy, Download, FilePlus2,
  FileText, Maximize, Pencil, Redo2, ShieldCheck, SlidersHorizontal, Undo2, Upload, X } })

export function expandIcon(full: boolean) {
  const el = button('expand')
  el.title = el.ariaLabel = full ? '退出专注写作 (Esc)' : '专注写作'
  el.replaceChildren(createElement(full ? Minimize : Maximize))
}

function element<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', label = '') {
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
  activate: (issue: Issue | null) => void
  filter: (category: Category | null) => void
  edit: (issue: Issue) => void
  accept: (issue: Issue) => void
  ignore: (issue: Issue) => void
}

function suggestion(issue: Issue, expanded: boolean, actions: Actions) {
  const card = element('article', 'suggestion ' + issue.category + (expanded ? ' expanded' : ''))
  const head = action('summary', '', () => actions.activate(expanded ? null : issue))
  head.ariaExpanded = String(expanded)
  const kind = element('span', 'kind', categories[issue.category])
  kind.prepend(dot())
  const quote = element('strong', 'phrase', issue.text)
  head.append(kind, quote, createElement(expanded ? ChevronUp : ChevronDown))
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

export function renderSuggestions(state: EditorState, actions: Actions, reveal: boolean) {
  const { issues, active, filter, disabled, info } = state.field(review)
  const visible = filter ? issues.filter(item => item.category === filter) : issues
  byId('count').textContent = String(visible.length)
  byId('count').ariaLabel = visible.length + ' 条建议'
  renderFilters(issues, filter, actions)
  const list = byId('suggestions')
  if (!visible.length) {
    const empty = element('div', 'empty')
    const off = names.length === disabled.length
    empty.append(createElement(off ? SlidersHorizontal : CircleCheck), element('h2', '',
      off ? '检查已关闭' : state.doc.length ? '暂无修改建议' : '等待输入'))
    empty.append(element('p', '', off ? '在检查设置中选择需要启用的规则。' :
      info.ignored.length ? '已忽略 ' + info.ignored.length + ' 处，可在检查设置中恢复。' :
        '写作时，这里会显示可供斟酌的表达。'))
    list.replaceChildren(empty)
    return
  }

  // Only mount a window of cards for large pasted documents.
  const index = active ? visible.indexOf(active) : 0
  const from = Math.max(0, index - 30)
  const to = Math.min(visible.length, index + 60)
  const items = visible.slice(from, to).map(item => suggestion(item, item === active, actions))
  if (from > 0) items.unshift(action('more', '查看之前的建议', () => actions.activate(visible[from - 1])))
  if (to < visible.length) items.push(action('more', '查看更多建议', () => actions.activate(visible[to])))
  const oldScroll = list.scrollTop
  list.replaceChildren(...items)
  list.scrollTop = oldScroll
  if (reveal) {
    const current = list.querySelector<HTMLElement>('.expanded')
    current?.scrollIntoView({ block: 'nearest', behavior: 'instant' })
  }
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

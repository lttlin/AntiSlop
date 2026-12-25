import type { EditorState } from '@codemirror/state'
import { categories } from './engine/index.ts'
import { batchItems, review, type BatchItem } from './review.ts'
import { button, byId, dialog, dot, element, input, names, selectionLabel, selectionSummary } from './ui.ts'

const pageSize = 24
const modal = dialog('batch')
const list = byId('batch-items')
const all = input('batch-all')
const apply = button('batch-apply')
const prev = button('batch-prev')
const next = button('batch-next')

// Read a bounded context even for a single very long line. Trim at code point
// boundaries and render Markdown as literal text, including the highlighted edit.
function difference(state: EditorState, item: BatchItem) {
  const { scope } = state.field(review)
  const left = Array.from(state.sliceDoc(Math.max(scope?.from ?? 0, item.from - 32), item.from).split('\n').at(-1)!)
  const right = Array.from(state.sliceDoc(item.to, Math.min(scope?.to ?? state.doc.length, item.to + 32)).split('\n')[0])
  const diff = element('span', 'batch-diff')
  const pair = element('span', 'batch-pair')
  pair.append(element('del', '', item.text), element('span', 'diff-arrow', '→'), element('ins', '', item.replacement))
  diff.append(
    element('bdi', '', (left.length > 12 ? '…' : '') + left.slice(-12).join('')),
    pair,
    element('bdi', '', right.slice(0, 12).join('') + (right.length > 12 ? '…' : '')),
  )
  return diff
}

function reset() {
  list.replaceChildren()
  byId('batch-count').textContent = ''
  byId('batch-hint').textContent = ''
  byId('batch-scope').textContent = ''
  all.checked = all.indeterminate = false
  apply.disabled = true
  all.onchange = null
  apply.onclick = prev.onclick = next.onclick = null
}

export function closeBatch() {
  if (!modal.open) return
  modal.close()
  reset()
}

// Native Escape and the shared close buttons go through the same cleanup.
modal.onclose = () => { if (!modal.open) reset() }

export function showBatch(state: EditorState, accept: (items: ReadonlySet<BatchItem>) => void) {
  const { filter, disabled, scope } = state.field(review)
  const items = batchItems(state)
  const selected = new Set<BatchItem>()
  const pages = Math.ceil(items.length / pageSize)
  let page = 0

  byId('batch-scope').textContent = (scope ? '选区' : '全文') + (filter ? ' · ' + categories[filter] : '')
  byId('batch-hint').textContent = scope
    ? selectionLabel(state) + (filter ? ' · 当前分类可替换 ' + items.length + ' 处' : '') + '\n' + selectionSummary(state)
    : '请核对每处替换。删除和改写需逐条处理。'
  byId('batch-tools').hidden = !items.length
  byId('batch-pages').hidden = pages <= 1
  byId('batch-all-label').textContent = (pages > 1 ? '全选所有页' : '全选') + '（' + items.length + ' 处）'
  byId('batch-empty').hidden = !!items.length
  byId('batch-empty').textContent = disabled.length === names.length ? '检查已关闭，请先启用规则。'
    : filter ? '当前分类没有可直接替换的建议。可取消筛选后再试。'
    : scope ? '选区中没有可批量替换的建议。' : '当前没有可直接替换的建议。'
  button('batch-cancel').textContent = items.length ? '取消' : '关闭'
  apply.hidden = !items.length

  function updateCount() {
    all.checked = !!items.length && selected.size === items.length
    all.indeterminate = !!selected.size && !all.checked
    apply.disabled = !selected.size
    byId('batch-count').textContent = items.length ? '已选 ' + selected.size + ' 处' : ''
  }

  function renderPage() {
    const start = page * pageSize
    const rows = items.slice(start, start + pageSize).map(item => {
      const row = element('li', item.category)
      const label = element('label')
      const box = element('input')
      box.type = 'checkbox'
      box.checked = selected.has(item)
      const position = '第 ' + item.line + ' 行 · 第 ' + item.column + ' 列'
      box.ariaLabel = position + '，将“' + item.text + '”改为“' + item.replacement + '”'
      box.onchange = () => {
        if (box.checked) selected.add(item)
        else selected.delete(item)
        updateCount()
      }
      const kind = element('span', 'kind', categories[item.category])
      kind.prepend(dot())
      label.append(box, kind, element('span', 'batch-position', position), difference(state, item))
      row.append(label)
      return row
    })
    list.replaceChildren(...rows)
    list.scrollTop = 0
    prev.disabled = page === 0
    next.disabled = page + 1 >= pages
    byId('batch-page').textContent = (page + 1) + ' / ' + pages
  }

  function turnPage(delta: number) {
    page += delta
    renderPage()
    list.querySelector('input')?.focus({ preventScroll: true })
  }
  prev.onclick = () => turnPage(-1)
  next.onclick = () => turnPage(1)
  all.onchange = () => {
    selected.clear()
    if (all.checked) for (const item of items) selected.add(item)
    for (const box of list.querySelectorAll('input')) box.checked = all.checked
    updateCount()
  }
  apply.onclick = () => {
    if (!modal.open || !selected.size) return
    closeBatch()
    accept(selected)
  }
  updateCount()
  renderPage()
  modal.showModal()
}

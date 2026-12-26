import { defaultKeymap, historyKeymap, redo, redoDepth, undo, undoDepth } from '@codemirror/commands'
import type { TransactionSpec } from '@codemirror/state'
import { EditorView, keymap, placeholder, type ViewUpdate } from '@codemirror/view'
import sample from '../examples/bookshop.md?raw'
import { closeBatch, showBatch } from './batch.ts'
import { categories, createReport, type Category, type Issue } from './engine/index.ts'
import { navigationShortcut } from './navigation.ts'
import {
  batchEdit, changeFile, createState, editInfo, ignore, navigateIssue, replace, review,
  setActive, setDisabled, setFilter, setSelectionOnly, type Draft,
} from './review.ts'
import { autosaveOffKey, loadDraft, markdownName, persist } from './storage.ts'
import {
  button, byId, dialog, dot, expandIcon, input, names, notify, openPrompt, renderSelection,
  renderSuggestions, revealSuggestion, selectionLabel, showReport,
} from './ui.ts'
import './style.css'

const original = { name: '街角的旧书店.md', content: sample, ignored: [], disabled: [] }
const local = loadDraft()
const mobile = matchMedia('(max-width: 830px)')
const status = byId('saved').querySelector('span')!
const sidebar = byId('inspector')
let autosave = local.enabled
let timer = 0
let importRevision = 0

function drawer(open: boolean) {
  sidebar.classList.toggle('open', open)
  button('toggle').ariaExpanded = String(open)
  if (open) revealAfterLayout()
}

function serialize(): Draft {
  const { info, disabled } = view.state.field(review)
  return { ...info, disabled, content: view.state.sliceDoc() }
}

function stopSaving() {
  clearTimeout(timer)
  timer = 0
  autosave = input('autosave').checked = false
  status.textContent = '自动保存已关闭'
  byId('saved').classList.remove('warning')
}

function save(explicitOptIn = false) {
  clearTimeout(timer)
  timer = 0
  const result = persist(autosave ? serialize() : null, explicitOptIn)
  if (result === 'off') stopSaving()
  if (result === 'saved') status.textContent = '已保存到本机'
  if (result === 'error') status.textContent = autosave ? '保存失败，请导出' : '无法清除，请检查浏览器设置'
  byId('saved').classList.toggle('warning', result === 'error')
  return result
}

function queueSave() {
  if (!autosave) return
  status.textContent = '正在保存…'
  clearTimeout(timer)
  timer = window.setTimeout(save, 260)
}

function focusIssue() {
  const issue = view.state.field(review).active
  if (!issue) return
  const yMargin = Math.min(70, Math.floor(view.scrollDOM.clientHeight / 4))
  view.dispatch({ effects: EditorView.scrollIntoView(issue.from, { y: 'nearest', yMargin }) })
}

// Undo can first scroll to the old writing caret. Wait for layout, but never
// let an earlier reveal follow the user into another selection or document.
function revealAfterLayout() {
  const snapshot = view.state
  requestAnimationFrame(() => {
    if (snapshot.field(review) !== view.state.field(review) || !snapshot.selection.eq(view.state.selection) ||
        (mobile.matches && !sidebar.classList.contains('open')) || view.compositionStarted ||
        document.body.classList.contains('focused') || document.querySelector('dialog[open]')) return
    focusIssue()
    revealSuggestion()
  })
}

function applyReview(edit: TransactionSpec, message: string, focusCard = true) {
  const { filter } = view.state.field(review)
  view.dispatch(edit)
  const result = view.state.field(review)
  focusIssue()
  if (focusCard) focusSuggestion()
  if (filter && !result.filter && result.issues.length) message += '，已显示全部分类'
  notify(message, () => undo(view))
}

function currentIssue(issue: Issue, requireActive = true) {
  const result = view.state.field(review)
  if (view.compositionStarted) notify('请先完成输入，再处理建议')
  else if (requireActive ? result.active !== issue : !result.issues.includes(issue)) notify('建议已变化，请重新核对')
  else return true
  return false
}

const actions = {
  activate(issue: Issue | null, focusCard = false) {
    if (issue && !currentIssue(issue, false)) return
    const { filter } = view.state.field(review)
    const effects = [setActive.of(issue?.from ?? null)]
    if (filter && issue && issue.category !== filter) {
      view.dispatch({ effects: [setFilter.of(null), ...effects] })
    } else {
      view.dispatch({ effects })
    }
    focusIssue()
    if (focusCard) focusSuggestion()
  },
  filter(category: Category | null) {
    view.dispatch({ effects: [setFilter.of(category), setActive.of(0)] })
    focusIssue()
  },
  accept(issue: Issue) {
    if (!currentIssue(issue)) return
    applyReview(replace(view.state, issue, issue.replacement!), issue.replacement ? '已替换' : '已删除')
  },
  ignore(issue: Issue) {
    if (!currentIssue(issue)) return
    applyReview(ignore(view.state, issue), '已忽略这一处')
  },
  edit(issue: Issue) {
    if (!currentIssue(issue)) return
    openPrompt('手动改写', issue.advice, '替换内容（留空即可删除）', issue.text, value => {
      if (value === issue.text || !currentIssue(issue)) return
      applyReview(replace(view.state, issue, value), value ? '已修改' : '已删除')
    })
  },
}

function focusSuggestion() {
  const target = sidebar.querySelector<HTMLButtonElement>('.summary[aria-current="true"]') ??
    (button('return-full').hidden ? sidebar.querySelector<HTMLElement>('.empty h2') : button('return-full'))
  target?.focus({ preventScroll: true })
}

function navigate(direction: -1 | 0 | 1, control?: HTMLButtonElement) {
  if (view.compositionStarted || document.querySelector('dialog[open]') ||
      document.body.classList.contains('focused')) return
  const step = navigateIssue(view.state, direction)
  if (!step) return
  view.dispatch(step)
  if (mobile.matches && !sidebar.classList.contains('open')) drawer(true)
  if (control) control.focus({ preventScroll: true })
  else focusSuggestion()
  focusIssue()
}

function markedIssue(editor: EditorView, event: MouseEvent) {
  const mark = (event.target as HTMLElement).closest<HTMLElement>('[data-offset]')
  return mark && editor.state.field(review).issues.find(item => item.from === Number(mark.dataset.offset))
}

function refresh(update?: ViewUpdate) {
  const state = update?.state ?? view.state
  const result = state.field(review)
  const previous = update?.startState.field(review)
  const moved = !update || !state.selection.eq(update.startState.selection)
  if (moved || previous?.scope !== result.scope || previous?.issues !== result.issues) renderSelection(state)
  if (moved || previous?.issues !== result.issues || previous.filter !== result.filter) closeBatch()
  if (previous === result) return
  if (previous?.issues !== result.issues && dialog('report').open) dialog('report').close()
  if (previous?.scope !== result.scope && dialog('edit-dialog').open) dismissDraftDialogs()
  if (update?.docChanged || result.info !== previous?.info || result.disabled !== previous.disabled) {
    byId('toast').hidden = true
    if (update) queueSave()
  }
  const label = button('filename').querySelector('span')!
  label.textContent = label.title = result.info.name
  byId('stats').textContent = result.characters + ' 字　·　' + result.paragraphs + ' 段'
  button('undo').disabled = !undoDepth(state)
  button('redo').disabled = !redoDepth(state)
  const history = update?.transactions.find(tr => tr.isUserEvent('undo') || tr.isUserEvent('redo'))
  const reviewHistory = history && history.effects.some(effect => effect.is(setActive)) &&
    !history.effects.some(effect => effect.is(setSelectionOnly))
  const restore = byId('suggestions').contains(document.activeElement)
  const filterIndex = [...byId('filters').children].indexOf(document.activeElement!)
  renderSuggestions(state, actions, previous?.issues !== result.issues || previous.filter !== result.filter)
  if (!update?.docChanged || history || previous?.index !== result.index ||
      update.transactions.some(tr => tr.isUserEvent('input.replace'))) revealSuggestion()
  // Recover even from the empty state (the return button in selection mode).
  // Ordinary typing and undo from the editor must keep the writer's focus.
  if (reviewHistory && !view.hasFocus) revealAfterLayout()
  if (restore || (reviewHistory && !view.hasFocus && !document.querySelector('dialog[open]'))) focusSuggestion()
  if (filterIndex >= 0) {
    const target = byId('filters').querySelectorAll('button')[filterIndex]
    if (!target.disabled) target.focus({ preventScroll: true })
  }
}

function editorState(draft: Draft) {
  return createState(draft, [
    EditorView.lineWrapping,
    EditorView.contentAttributes.of({
      'aria-label': 'Markdown 正文', tabindex: '0', lang: 'zh-CN', spellcheck: 'false',
      autocorrect: 'off', autocapitalize: 'off', translate: 'no',
    }),
    placeholder('在这里写作，或粘贴一段中文…'),
    keymap.of([...historyKeymap, ...defaultKeymap]),
    EditorView.updateListener.of(refresh),
    EditorView.domEventHandlers({
      // A plain click on a scoped underline should open the card before the
      // browser can collapse the selection and remove the clicked mark.
      mousedown(event, editor) {
        if (!editor.state.field(review).scope || event.button || event.shiftKey || event.metaKey ||
            event.ctrlKey || event.altKey || editor.compositionStarted || document.body.classList.contains('focused')) return false
        const hit = markedIssue(editor, event)
        if (!hit) return false
        actions.activate(hit)
        drawer(mobile.matches)
        focusSuggestion()
        return true
      },
      click(event, editor) {
        if (!editor.state.selection.main.empty || document.body.classList.contains('focused')) return
        const hit = markedIssue(editor, event)
        if (hit) {
          if (mobile.matches) editor.contentDOM.blur()
          actions.activate(hit)
        }
        drawer(!!hit && mobile.matches)
      },
    }),
  ])
}

const view = new EditorView({
  state: editorState(local.draft ?? original),
  parent: byId('editor'),
})

status.textContent = autosave ? (local.draft ? '已保存到本机' : '示例文稿') : '自动保存已关闭'
delete local.draft
if (local.warning) notify(local.warning)
refresh()
window.addEventListener('pagehide', () => { if (timer) save() })
document.addEventListener('visibilitychange', () => { if (document.hidden && timer) save() })
input('autosave').checked = autosave
input('autosave').onchange = () => {
  autosave = input('autosave').checked
  save(autosave)
}
window.addEventListener('storage', event => {
  if (event.key === null || (event.key === autosaveOffKey && event.newValue)) stopSaving()
})

function dismissDraftDialogs() {
  // During a slow import these dialogs can still target the outgoing draft.
  dialog('edit-dialog').close()
  byId('edit-form').onsubmit = null
  input('value').value = ''
  byId('context').textContent = ''
  dialog('preferences').close()
}

function openDocument(content: string, name: string) {
  importRevision++
  dismissDraftDialogs()
  view.dispatch(changeFile(content, name, view.state.doc.length))
  drawer(false)
  view.focus()
  notify('已打开 ' + name, () => undo(view))
}

button('new').onclick = () => openDocument('', '未命名.md')
button('sample').onclick = () => openDocument(original.content, original.name)
button('rename').onclick = () => {
  const { info } = view.state.field(review)
  openPrompt('重命名', '导出时将使用这个文件名。', '文件名', info.name.slice(0, -3), value => {
    const name = markdownName(value)
    if (name !== info.name) view.dispatch(editInfo({ ...info, name }))
  })
}
button('import').onclick = () => input('upload').click()
input('upload').onchange = async () => {
  const file = input('upload').files?.[0]
  input('upload').value = ''
  if (!file) return
  const revision = ++importRevision
  if (file.size > 1024 * 1024) return notify('请选择 1 MiB 以内的 Markdown 或文本文件')
  if (!/\.(md|markdown|txt)$/i.test(file.name)) return notify('仅支持 .md、.markdown 和 .txt 文件')
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer())
    if (revision !== importRevision) return
    if (text.includes('\0')) throw new Error()
    openDocument(text, markdownName(file.name))
  } catch {
    if (revision === importRevision) notify('无法读取，请选择 UTF-8 编码的文本')
  }
}

function downloadFile(name: string, content: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type: type + ';charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 5000)
}

function downloadMarkdown() {
  const { content, name } = serialize()
  downloadFile(name, content, 'text/markdown')
}

function startSelection(batch: boolean) {
  if (view.compositionStarted) return notify('请先完成输入，再选择校对范围')
  if (view.state.selection.main.empty) return notify('请先在正文中选择文字')
  if (document.body.classList.contains('focused')) toggleFocus()
  view.dispatch({ effects: [setSelectionOnly.of(true), setActive.of(view.state.selection.main.from)] })
  if (batch) {
    button('open-batch').focus()
    openBatch()
  } else {
    drawer(mobile.matches)
    focusSuggestion()
    focusIssue()
  }
}

button('review-selection').onclick = () => startSelection(false)
button('batch-selection').onclick = () => startSelection(true)
button('return-full').onclick = () => {
  if (view.compositionStarted) return notify('请先完成输入，再切换校对范围')
  const { head } = view.state.selection.main
  view.dispatch({
    selection: { anchor: head },
    effects: [setSelectionOnly.of(false), setActive.of(head)],
    scrollIntoView: true,
  })
  drawer(false)
  view.focus()
}

function openBatch() {
  if (view.compositionStarted) return notify('请先完成输入，再打开批量校对')
  const snapshot = view.state
  showBatch(snapshot, selected => {
    if (view.compositionStarted) return notify('请先完成输入，再重新校对')
    if (!snapshot.selection.eq(view.state.selection)) return notify('选区已变化，请重新预览')
    const edit = batchEdit(view.state, selected)
    if (!edit) return notify('文稿或建议已变化，请重新预览')
    applyReview(edit, '已替换 ' + selected.size + ' 处', false)
  })
}
button('open-batch').onclick = openBatch
button('prev-issue').onclick = () => navigate(-1, button('prev-issue'))
button('next-issue').onclick = () => navigate(1, button('next-issue'))
button('locate-issue').onclick = () => navigate(0)

button('open-report').onclick = () => {
  const { issues, disabled, scope } = view.state.field(review)
  byId('report-range').textContent = scope ? '仅选区（' + selectionLabel(view.state) + '）。' : '覆盖全文，'
  showReport(createReport(issues), disabled.length === names.length, from => {
    const hit = issues.find(issue => issue.from === from)
    if (!hit) return
    actions.activate(hit)
    drawer(mobile.matches)
    focusSuggestion()
  }, report => downloadFile('antislop-report.json', JSON.stringify(report) + '\n', 'application/json'))
}
button('export').onclick = downloadMarkdown
button('undo').onclick = () => undo(view)
button('redo').onclick = () => redo(view)
button('copy').onclick = async () => {
  try {
    await navigator.clipboard.writeText(view.state.sliceDoc())
    notify('已复制全文')
  } catch {
    view.focus()
    view.dispatch({ selection: { anchor: 0, head: view.state.doc.length } })
    notify('未获得剪贴板权限，已全选，请用 ⌘/Ctrl C 复制')
  }
}

function toggleFocus() {
  const full = document.body.classList.toggle('focused')
  expandIcon(full)
  drawer(false)
  view.requestMeasure()
  view.focus()
}
button('expand').onclick = toggleFocus
button('toggle').onclick = () => drawer(!sidebar.classList.contains('open'))
sidebar.querySelector('.heading')!.addEventListener('click', event => {
  if (mobile.matches && !(event.target as HTMLElement).closest('button')) button('toggle').click()
})

for (const key of ['font', 'size']) {
  byId(key).onchange = () => {
    byId('editor').classList.toggle('sans', input('font').value === 'sans')
    byId('editor').style.setProperty('--size', input('size').value + 'px')
    view.requestMeasure()
  }
}

const closeMenus = () => {
  for (const menu of document.querySelectorAll<HTMLElement>('.menu')) {
    menu.hidden = true
    menu.previousElementSibling!.ariaExpanded = 'false'
  }
}
document.addEventListener('click', event => {
  const target = event.target as HTMLElement
  if (target.closest('.menu label')) return
  const trigger = target.closest<HTMLButtonElement>('.dropdown > button')
  const open = trigger?.ariaExpanded === 'false'
  closeMenus()
  if (trigger && open) {
    trigger.ariaExpanded = 'true'
    byId(trigger.getAttribute('aria-controls')!).hidden = false
  }
})
// A composing shortcut can trigger a second, non-composing historyUndo or
// historyRedo beforeinput event. Stop it before the editor or browser acts.
byId('editor').addEventListener('keydown', event => {
  if (event.isComposing && (event.metaKey || event.ctrlKey) && !event.altKey &&
      /^[zy]$/i.test(event.key)) event.preventDefault()
}, { capture: true })

document.addEventListener('keydown', event => {
  if (event.isComposing) return
  const key = event.key.toLowerCase()
  const shortcut = (event.metaKey || event.ctrlKey) && !event.altKey && !event.defaultPrevented
  if (document.querySelector('dialog[open]')) {
    if (shortcut && key === 's' && dialog('batch').open) event.preventDefault()
    // Saving the whole page from a report could also save the underlying draft.
    if (shortcut && key === 's' && dialog('report').open) {
      event.preventDefault()
      button('download-report').click()
    }
    return
  }
  if (event.key === 'Escape') {
    closeMenus()
    drawer(false)
    if (sidebar.contains(document.activeElement)) view.focus()
    if (document.body.classList.contains('focused')) toggleFocus()
  }
  const direction = navigationShortcut(event)
  if (direction !== null && !view.compositionStarted && !document.body.classList.contains('focused') &&
      !document.querySelector('.menu:not([hidden])') && !(event.target instanceof Element &&
        event.target.closest('input, textarea, select'))) {
    event.preventDefault()
    navigate(direction)
    return
  }
  if (!shortcut) return
  if (key === 's') {
    event.preventDefault()
    downloadMarkdown()
  } else if (!view.hasFocus && (key === 'z' || key === 'y')) {
    event.preventDefault()
    if (event.shiftKey || key === 'y') redo(view)
    else undo(view)
  }
})

button('privacy').onclick = () => dialog('local').showModal()
button('end-session').onclick = () => {
  dialog('confirm-clear').showModal()
}
button('clear-draft').onclick = () => {
  importRevision++
  stopSaving()
  const result = save()
  const { disabled } = view.state.field(review)
  // Replacing the state also discards undo entries from earlier documents.
  view.setState(editorState({ name: '未命名.md', content: '', ignored: [], disabled }))
  dismissDraftDialogs()
  drawer(false)
  refresh()
  dialog('confirm-clear').close()
  dialog('local').close()
  notify(result === 'off' ? '已清空本页和本机草稿，自动保存已关闭' : '已清空本页，本机副本清除失败，请检查浏览器设置')
  view.focus()
}
document.querySelectorAll<HTMLButtonElement>('.close').forEach(el => {
  el.onclick = () => el.closest('dialog')!.close()
})
for (const name of names) {
  const row = document.createElement('label')
  row.className = 'switch-row ' + name
  const check = document.createElement('input')
  check.type = 'checkbox'
  check.role = 'switch'
  check.checked = !view.state.field(review).disabled.includes(name)
  check.onchange = () => {
    const { disabled } = view.state.field(review)
    view.dispatch({ effects: setDisabled.of(check.checked ? disabled.filter(c => c !== name) : [...disabled, name]) })
  }
  row.append(dot(), categories[name], check)
  byId('rules').append(row)
}

button('settings').onclick = () => {
  const count = view.state.field(review).info.ignored.length
  button('reset-ignored').disabled = !count
  button('reset-ignored').textContent = count ? '恢复已忽略的 ' + count + ' 处' : '暂无已忽略的建议'
  dialog('preferences').showModal()
}
button('reset-ignored').onclick = () => {
  const { info } = view.state.field(review)
  dialog('preferences').close()
  applyReview(editInfo({ ...info, ignored: [] }), '已恢复忽略记录', false)
}

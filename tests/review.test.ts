import { test } from 'node:test'
import assert from 'node:assert/strict'
import { undo, redo, undoDepth } from '@codemirror/commands'
import type { Transaction, TransactionSpec } from '@codemirror/state'
import { createReport } from '../src/engine/index.ts'
import { batchEdit, batchItems, changeFile, createState, ignore, replace, review, selectionStats,
  setDisabled, setFilter, setSelectionOnly } from '../src/review.ts'

function setup(content: string) {
  const editor = {
    state: createState({ name: '稿.md', content, ignored: [], disabled: [] }),
    get review() { return this.state.field(review) },
    dispatch(tr: Transaction) { editor.state = tr.state },
    edit(spec: TransactionSpec) { editor.dispatch(editor.state.update(spec)) },
  }
  return editor
}

test('忽略只针对一处，前插 Unicode 内容、撤销与重做后仍准确', () => {
  const e = setup('又再次，🐈又再次。')
  e.edit(ignore(e.state, e.review.issues[1]))
  e.edit({ changes: { from: 0, insert: '🚀\n' } })
  assert.equal(e.review.issues.length, 1)
  assert.equal(e.review.issues[0].from, 3)
  assert.equal(e.review.info.ignored[0].from, 9)
  assert.ok(undo(e))
  assert.equal(e.review.info.ignored[0].from, 6)
  assert.ok(undo(e))
  assert.equal(e.review.issues.length, 2)
  assert.ok(redo(e))
  assert.ok(redo(e))
  assert.equal(e.review.issues.length, 1)
  assert.equal(e.review.info.ignored[0].from, 9)
})

test('编辑已忽略部分后释放忽略，撤销恢复', () => {
  const e = setup('又再次回来。')
  e.edit(ignore(e.state, e.review.issues[0]))
  e.edit({ changes: { from: 1, to: 3, insert: '重新' } })
  assert.equal(e.review.info.ignored.length, 0)
  assert.equal(e.review.issues[0].text, '又重新')
  undo(e)
  assert.equal(e.review.issues.length, 0)
})

test('改写、忽略和导入能按顺序撤销，文件名同步恢复', () => {
  const e = setup('众所周知，我又再次迟到了。')
  e.edit(replace(e.state, e.review.issues[0], ''))
  e.edit(ignore(e.state, e.review.issues[0]))
  e.edit(changeFile('新文\r\n又再次。', '新.md', e.state.doc.length))
  assert.equal(e.review.info.name, '新.md')
  assert.equal(e.review.issues[0].from, 3)
  undo(e)
  assert.equal(e.review.info.name, '稿.md')
  assert.equal(e.review.info.ignored.length, 1)
  undo(e)
  assert.equal(e.review.issues.length, 1)
  undo(e)
  assert.equal(e.state.sliceDoc(), '众所周知，我又再次迟到了。')
})

test('筛选和禁用规则不会改写原文', () => {
  const e = setup('众所周知，我又再次迟到了。')
  e.edit({ effects: setFilter.of('redundant') })
  assert.equal(e.review.active?.id, 'duplicate-meaning')
  e.edit({ effects: setDisabled.of(['redundant']) })
  assert.equal(e.review.filter, null)
  assert.equal(e.review.issues.length, 1)
  assert.equal(e.state.sliceDoc(), '众所周知，我又再次迟到了。')
})

test('报告遵循禁用与逐处忽略，换稿、位置变动和撤销后使用最新结果', () => {
  const e = setup('众所周知，MOCK-TAG。\n又再次，猫又再次来过。\n多措并举。')
  const report = () => createReport(e.review.issues)
  const original = report()
  e.edit({ effects: setFilter.of('opening') })
  assert.deepEqual(report(), original)
  e.edit({ effects: setDisabled.of(['vague']) })
  e.edit(ignore(e.state, e.review.issues[1]))
  const reduced = report()
  assert.deepEqual(reduced.issues.map(i => [i.id, i.line, i.column]), [
    ['preface', 1, 1], ['duplicate-meaning', 2, 6],
  ])
  e.edit({ changes: { from: 0, insert: '🐈\n' } })
  assert.equal(report().issues[1].from, reduced.issues[1].from + 3)
  assert.equal(report().issues[1].line, 3)
  undo(e)
  assert.deepEqual(report(), reduced)
  e.edit(changeFile('门开了。', 'MOCK-CLEAN.md', e.state.doc.length))
  assert.deepEqual(report(), { input: 1, issues: [] })
  undo(e)
  assert.deepEqual(report(), reduced)
  undo(e)
  assert.equal(report().issues.length, 3)
  redo(e)
  assert.deepEqual(report(), reduced)
  e.edit(changeFile('', 'MOCK-BLANK.md', e.state.doc.length))
  assert.deepEqual(report(), { input: 1, issues: [] })
})

test('批量校对只含当前分类中有唯一非空替换的建议，尊重忽略、禁用和 Markdown', () => {
  const e = setup([
    '# 又再次', '> 他又再次迟到了。', '众所周知，我又再次路过。', '多措并举。',
    '她等了大约十九分钟左右。', '他又再次敲门。', '雨已经停了。雨已经停了。',
  ].join('\n'))
  const preview = () => batchItems(e.state)
  assert.deepEqual(preview().map(i => [i.line, i.replacement]), [[3, '再次'], [5, '大约十九分钟'], [6, '再次']])
  const selected = new Set(preview())
  e.edit(ignore(e.state, preview()[0]))
  assert.equal(batchEdit(e.state, selected), null)
  assert.deepEqual(preview().map(i => i.line), [5, 6])
  e.edit({ effects: setFilter.of('opening') })
  assert.deepEqual(preview(), [])
  e.edit({ effects: setFilter.of('redundant') })
  assert.equal(preview().length, 2)
  e.edit({ effects: setDisabled.of(['redundant']) })
  assert.deepEqual(preview(), [])
  assert.equal(batchEdit(e.state, new Set()), null)
})

test('逆序选择仍按原文位置一次替换，保留相邻项、光标、忽略记录和独立撤销边界', () => {
  const text = '🐈又再次亲眼目睹了彩虹。他又再次出门。\n小店免费赠送纸伞。'
  const e = setup(text)
  e.edit(ignore(e.state, batchItems(e.state)[2]))
  e.edit({ selection: { anchor: text.indexOf('他') } })
  const before = e.review
  const items = batchItems(e.state)
  const edit = batchEdit(e.state, new Set([items[1], items[0]]))
  assert.ok(edit)
  e.edit(edit)
  const applied = '🐈再次目睹了彩虹。他又再次出门。\n小店免费赠送纸伞。'
  assert.equal(e.state.sliceDoc(), applied)
  assert.equal(e.review.info.ignored[0].from, applied.indexOf('又再次'))
  assert.equal(e.state.selection.main.head, applied.indexOf('他'))
  assert.deepEqual(batchItems(e.state).map(i => i.text), ['免费赠送'])
  assert.equal(undoDepth(e.state), 2)
  assert.ok(undo(e))
  assert.equal(e.state.sliceDoc(), text)
  assert.equal(e.state.selection.main.head, text.indexOf('他'))
  assert.deepEqual(e.review.info, before.info)
  assert.deepEqual(e.review.active, before.active)
  assert.deepEqual(e.review.issues, before.issues)
  assert.ok(redo(e))
  assert.equal(e.state.sliceDoc(), applied)
  assert.equal(e.review.info.ignored[0].from, applied.indexOf('又再次'))
})

test('撤销恢复已用尽的筛选，重做不会误改需要作者判断的句子', () => {
  const e = setup('众所周知，我们又再次进行了一次交谈。')
  e.edit({ effects: setFilter.of('redundant') })
  const edit = batchEdit(e.state, new Set(batchItems(e.state)))
  assert.ok(edit)
  e.edit(edit)
  assert.equal(e.state.sliceDoc(), '众所周知，我们再次交谈了一次。')
  assert.equal(e.review.filter, null)
  assert.equal(e.review.issues[0].id, 'preface')
  undo(e)
  assert.equal(e.review.filter, 'redundant')
  assert.equal(batchItems(e.state).length, 2)
  redo(e)
  assert.equal(e.review.filter, null)
  assert.equal(batchItems(e.state).length, 0)
})

test('同样文本换稿、位置移动、混入过期对象时拒绝整组修改', () => {
  const text = '又再次走来，我亲眼目睹了经过。'
  const e = setup(text)
  const items = batchItems(e.state)
  e.edit(changeFile(text, '新稿.md', e.state.doc.length))
  assert.equal(batchEdit(e.state, new Set(items)), null)
  const current = batchItems(e.state)
  assert.equal(batchEdit(e.state, new Set([items[0], current[1]])), null)
  e.edit({ changes: { from: 0, insert: '🎈' } })
  assert.equal(batchEdit(e.state, new Set(current)), null)
  assert.equal(e.state.sliceDoc(), '🎈' + text)
})

test('整句重复与短语重叠时只预览首句短语，不追改重新检查产生的新建议', () => {
  const e = setup('你又再次出发了。你又再次出发了。')
  const items = batchItems(e.state)
  assert.equal(items.length, 1)
  const edit = batchEdit(e.state, new Set(items))
  assert.ok(edit)
  e.edit(edit)
  assert.equal(e.state.sliceDoc(), '你再次出发了。你又再次出发了。')
  assert.equal(batchItems(e.state).length, 1)
  undo(e)
  assert.equal(e.state.sliceDoc(), '你又再次出发了。你又再次出发了。')
})

test('长稿跨页替换一次撤销，报告只含固定规则信息', () => {
  const text = Array.from({ length: 1200 }, (_, i) => '合成标记-' + i + ' 大约839461分钟左右。').join('\n')
  const e = setup(text)
  const items = batchItems(e.state)
  assert.equal(items.length, 1200)
  const edit = batchEdit(e.state, new Set(items.slice(0, -1)))
  assert.ok(edit)
  e.edit(edit)
  const report = createReport(e.review.issues)
  assert.equal(report.issues.length, 1)
  assert.equal(report.issues[0].line, 1200)
  assert.doesNotMatch(JSON.stringify(report), /合成标记|839461|replacement|\.md/)
  assert.equal(undoDepth(e.state), 1)
  undo(e)
  assert.equal(e.state.sliceDoc(), text)
})

test('选区按完整匹配计数，跨界、忽略和逐条处理互斥，全文和分类筛选彼此独立', () => {
  const text = '又再次，亲眼目睹。多措并举。免费赠送。又再次。'
  const e = setup(text)
  e.edit(ignore(e.state, e.review.issues[1]))
  const from = 1, to = text.length - 2
  e.edit({ selection: { anchor: from, head: to } })
  assert.equal(e.review.issues.length, 4)
  assert.deepEqual(selectionStats(e.state), { from, to, direct: 1, individual: 1, ignored: 1, crossing: 2 })
  e.edit({ effects: setSelectionOnly.of(true) })
  assert.deepEqual(e.review.issues.map(item => item.text), ['多措并举', '免费赠送'])
  assert.deepEqual(batchItems(e.state).map(item => item.text), ['免费赠送'])
  e.edit({ effects: setFilter.of('vague') })
  assert.equal(batchItems(e.state).length, 0)
  assert.equal(createReport(e.review.issues).issues.length, 2)
  e.edit({ effects: setDisabled.of(['redundant']) })
  assert.deepEqual(e.review.scope, { from, to, direct: 0, individual: 1, ignored: 0, crossing: 0 })
  e.edit({ effects: [setDisabled.of([]), setSelectionOnly.of(false)] })
  assert.equal(e.review.issues.length, 4)
  assert.equal(undoDepth(e.state), 1)
})

test('反向选择两端精确替换，保护相邻内容、光标方向和一次撤销', () => {
  const prefix = '🐈又再次', body = '又再次，免费赠送', suffix = '又再次。'
  const e = setup(prefix + body + suffix)
  const head = prefix.length, anchor = head + body.length
  e.edit({ selection: { anchor, head }, effects: setSelectionOnly.of(true) })
  assert.equal(e.review.scope?.crossing, 0)
  const edit = batchEdit(e.state, new Set(batchItems(e.state).reverse()))
  assert.ok(edit)
  e.edit(edit)
  assert.equal(e.state.sliceDoc(), prefix + '再次，赠送' + suffix)
  assert.equal(e.state.selection.main.head, head)
  assert.equal(e.state.selection.main.anchor, head + 5)
  assert.equal(e.review.issues.length, 0)
  assert.equal(undoDepth(e.state), 1)
  undo(e)
  assert.equal(e.state.sliceDoc(), prefix + body + suffix)
  assert.equal(e.state.selection.main.anchor, anchor)
  assert.equal(e.state.selection.main.head, head)
  assert.equal(batchItems(e.state).length, 2)
  redo(e)
  assert.equal(e.state.selection.main.anchor, head + 5)
})

test('选区删空后暂停，重新选择可继续，手动改写扩展范围，撤销保留原定位', () => {
  const text = '众所周知，我又再次回来。'
  const e = setup(text)
  e.edit({ selection: { anchor: 0, head: 5 }, effects: setSelectionOnly.of(true) })
  e.edit(replace(e.state, e.review.issues[0], ''))
  assert.ok(e.review.scope)
  assert.ok(e.state.selection.main.empty)
  assert.equal(e.review.issues.length, 0)
  undo(e)
  assert.equal(e.state.selection.main.to, 5)
  assert.equal(e.review.issues[0].id, 'preface')
  e.edit({ selection: { anchor: 6, head: 9 } })
  e.edit(replace(e.state, e.review.issues[0], '🐈上周五'))
  assert.equal(e.state.sliceDoc(), '众所周知，我🐈上周五回来。')
  assert.equal(e.state.selection.main.to, 11)
  undo(e)
  assert.equal(e.state.selection.main.to, 9)
  assert.equal(e.review.issues[0].from, 6)
})

test('换选、折叠、换稿之后旧建议失效，即使原词位置仍相同', () => {
  const text = '甲又再次回家。乙又再次出门。'
  const e = setup(text)
  e.edit({ selection: { anchor: 1, head: 4 }, effects: setSelectionOnly.of(true) })
  const stale = batchItems(e.state)
  e.edit({ selection: { anchor: 0, head: 5 } })
  assert.equal(batchEdit(e.state, new Set(stale)), null)
  assert.throws(() => replace(e.state, stale[0], ''), /建议已变化/)
  assert.throws(() => ignore(e.state, stale[0]), /建议已变化/)
  e.edit({ selection: { anchor: 4 } })
  assert.equal(batchItems(e.state).length, 0)
  e.edit({ selection: { anchor: 0, head: 5 } })
  e.edit(changeFile(text, '合成新稿.md', text.length))
  assert.equal(e.review.scope, null)
  assert.equal(e.review.issues.length, 2)
  undo(e)
  assert.equal(e.state.field(review).scope?.to, 5)
  assert.equal(e.review.issues.length, 1)
  assert.equal(batchEdit(e.state, new Set(stale)), null)
})

test('选区不会截断 Markdown、引语或伪造行首，报告使用原稿坐标', () => {
  const text = ['> 又再次。', '~~~', '又再次。', '~~~', '她说：“白猫', '又再次出现。”',
    '甲众所周知，🐈又再次。', '    又再次。', '又再次到站。'].join('\n')
  const e = setup(text)
  e.edit({ selection: { anchor: 2, head: text.lastIndexOf('又再次') }, effects: setSelectionOnly.of(true) })
  const report = createReport(e.review.issues)
  assert.equal(report.issues.length, 1)
  assert.equal(report.issues[0].line, 7)
  assert.equal(report.issues[0].column, 9)
  assert.doesNotMatch(JSON.stringify(report), /白猫|🐈|又再次|replacement/)
  for (const start of [text.indexOf('又再次。', 8), text.indexOf('又再次出现'), text.indexOf('众所周知')]) {
    e.edit({ selection: { anchor: start, head: start + 6 } })
    assert.deepEqual(e.review.issues, [])
  }
})

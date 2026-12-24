import { test } from 'node:test'
import assert from 'node:assert/strict'
import { undo, redo } from '@codemirror/commands'
import type { Transaction, TransactionSpec } from '@codemirror/state'
import { createReport } from '../src/engine/index.ts'
import { changeFile, createState, ignore, replace, review, setDisabled, setFilter } from '../src/review.ts'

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

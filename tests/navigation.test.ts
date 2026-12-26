import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { redo, undo, undoDepth } from '@codemirror/commands'
import type { Transaction, TransactionSpec } from '@codemirror/state'
import { createReport } from '../src/engine/index.ts'
import { navigationShortcut, navigationStatus } from '../src/navigation.ts'
import {
  changeFile, createState, ignore, navigateIssue, replace, review,
  setActive, setDisabled, setFilter, setSelectionOnly,
} from '../src/review.ts'

const bookshop = readFileSync('examples/bookshop.md', 'utf8')

function setup(content: string) {
  const editor = {
    state: createState({ content, name: 'MOCK-NAME.md', disabled: [], ignored: [] }),
    get review() { return this.state.field(review) },
    get status() { return navigationStatus(this.state) },
    dispatch(tr: Transaction) { editor.state = tr.state },
    edit(spec: TransactionSpec) { this.dispatch(this.state.update(spec)) },
    go(direction: -1 | 0 | 1) {
      const step = navigateIssue(this.state, direction)
      assert.ok(step)
      this.edit(step)
      assert.equal(this.review.visible[this.review.index], this.review.active)
      return this.review.active!
    },
    marks() {
      const classes: [number, string][] = []
      this.review.marks.between(0, this.state.doc.length, (from, _, mark) => {
        classes.push([from, mark.spec.class])
      })
      return classes
    },
  }
  return editor
}

test('示例按原稿顺序循环，收起卡片保留序号和定位，切换不会写入历史或报告', () => {
  const e = setup(bookshop)
  const report = createReport(e.review.issues)
  assert.equal(e.status.position, '1 / 5')
  assert.equal(e.go(-1).line, 11)
  assert.equal(e.status.position, '5 / 5')
  assert.equal(e.go(1).line, 3)
  assert.equal(e.go(1).line, 5)
  assert.equal(e.status.position, '2 / 5')
  assert.match(e.status.message, /冗余表达.*第 2 条，共 5 条.*第 5 行.*第 6 列/)
  e.edit({ effects: setActive.of(null) })
  assert.equal(e.review.active, null)
  assert.equal(e.status.position, '2 / 5')
  assert.equal(e.go(0).from, 67)
  e.edit({ effects: setActive.of(null) })
  assert.equal(e.go(1).line, 7)
  assert.equal(e.go(1).line, 9)
  assert.equal(e.go(1).line, 11)
  assert.equal(e.marks().filter(([, name]) => name.includes('current')).length, 1)
  assert.equal(undoDepth(e.state), 0)
  assert.equal(e.state.sliceDoc(), bookshop)
  assert.deepEqual(createReport(e.review.issues), report)
})

test('分类中循环，应用和忽略移到下一处，用尽后解除筛选，撤销恢复焦点及筛选', () => {
  const e = setup(bookshop)
  e.edit({ effects: [setFilter.of('redundant'), setActive.of(0)] })
  assert.equal(e.status.position, '1 / 2')
  assert.equal(e.go(-1).line, 11)
  assert.equal(e.go(1).line, 5)
  const first = e.review.active!
  e.edit(replace(e.state, first, first.replacement!))
  assert.equal(e.status.position, '1 / 1')
  assert.equal(e.go(0).line, 11)
  assert.equal(e.review.active?.from, 230)
  e.edit(ignore(e.state, e.review.active!))
  assert.equal(e.review.filter, null)
  assert.equal(e.status.position, '1 / 3')
  assert.equal(e.review.active?.line, 3)
  assert.ok(undo(e))
  assert.equal(e.review.filter, 'redundant')
  assert.equal(e.status.position, '1 / 1')
  assert.equal(e.review.active?.line, 11)
  assert.ok(undo(e))
  assert.equal(e.status.position, '1 / 2')
  assert.deepEqual(e.review.active, first)
  assert.ok(redo(e))
  assert.equal(e.review.active?.line, 11)
})

test('限定反向选区和分类，排除跨界与忽略，保持范围标记和书写方向', () => {
  const text = '又再次。甲又再次。多措并举。乙又再次。丙又再次。'
  const e = setup(text)
  const anchor = text.lastIndexOf('又再次') + 2
  e.edit({ selection: { anchor, head: 1 }, effects: [setSelectionOnly.of(true), setFilter.of('redundant')] })
  const before = e.state.selection
  assert.equal(e.review.scope?.crossing, 2)
  const last = e.go(-1)
  assert.equal(last.from, text.indexOf('乙') + 1)
  assert.equal(e.status.position, '2 / 2')
  assert.equal(e.go(1).from, text.indexOf('甲') + 1)
  assert.ok(e.state.selection.eq(before))
  e.edit(ignore(e.state, e.review.active!))
  assert.equal(e.go(-1).from, last.from)
  assert.equal(e.status.position, '1 / 1')
  assert.equal(e.review.scope?.ignored, 1)
  assert.ok(undo(e))
  assert.equal(e.status.position, '1 / 2')
  e.edit({ selection: { anchor: last.from, head: last.to } })
  e.edit({ effects: setActive.of(null) })
  e.go(0)
  assert.deepEqual(e.marks().map(([, name]) => name).sort(), ['issue redundant current', 'selection-scope'])
  e.edit({ selection: { anchor: last.to } })
  assert.equal(e.status.position, '0 / 0')
  assert.match(e.status.message, /暂停/)
  assert.equal(navigateIssue(e.state, 1), null)
})

test('选区内最后一条被忽略后不能跳到选区外，撤销和重做恢复各自的导航状态', () => {
  const text = '甲又再次回家。乙又再次出门。'
  const e = setup(text)
  const anchor = text.indexOf('乙')
  e.edit({ selection: { anchor, head: text.length }, effects: setSelectionOnly.of(true) })
  const item = e.go(0)
  assert.equal(item.from, anchor + 1)
  e.edit(ignore(e.state, item))
  assert.equal(e.review.matches.length, 2)
  assert.equal(e.status.position, '0 / 0')
  assert.match(e.status.message, /选区暂无/)
  assert.equal(navigateIssue(e.state, 1), null)
  assert.equal(e.review.scope?.ignored, 1)
  assert.ok(undo(e))
  assert.equal(e.status.position, '1 / 1')
  assert.equal(e.review.active?.from, anchor + 1)
  assert.ok(redo(e))
  assert.equal(navigateIssue(e.state, -1), null)
  assert.equal(e.state.selection.main.anchor, anchor)
  assert.equal(e.state.sliceDoc(), text)
})

test('手动改写产生新提示时先继续后文，换稿、重扫和文本位移后只导航最新结果', () => {
  const e = setup('甲又再次到站。乙又再次回家。')
  const before = e.review.active!
  e.edit(replace(e.state, before, '免费赠送'))
  assert.equal(e.status.position, '2 / 2')
  assert.equal(e.review.active?.text, '又再次')
  const later = e.review.active!
  e.edit({ changes: { from: 0, insert: '🐈\n' } })
  assert.equal(e.review.active?.from, later.from + 3)
  assert.equal(e.go(1).text, '免费赠送')
  assert.throws(() => ignore(e.state, later), /建议已变化/)
  e.edit(changeFile('新又再次离开。', 'MOCK-B.md', e.state.doc.length))
  assert.equal(e.status.position, '1 / 1')
  assert.throws(() => replace(e.state, before, ''), /建议已变化/)
  assert.equal(e.go(1).line, 1)
  assert.ok(undo(e))
  assert.equal(e.go(1).from, later.from + 3)
})

test('键盘光标进入标注会同步卡片，不劫持选区、输入法或无关组合键', () => {
  const e = setup(bookshop)
  e.edit({ selection: { anchor: 68 }, userEvent: 'select' })
  assert.equal(e.status.position, '2 / 5')
  e.edit({ selection: { anchor: 68, head: 127 }, userEvent: 'select' })
  assert.equal(e.status.position, '2 / 5')
  e.edit({ selection: { anchor: 127 }, userEvent: 'select.pointer' })
  assert.equal(e.status.position, '2 / 5')
  const key = { key: 'F8', keyCode: 119, ctrlKey: false, altKey: false, metaKey: false,
    shiftKey: false, isComposing: false, defaultPrevented: false }
  assert.equal(navigationShortcut(key), 1)
  assert.equal(navigationShortcut({ ...key, shiftKey: true }), -1)
  for (const override of [{ isComposing: true }, { keyCode: 229 }, { defaultPrevented: true },
    { metaKey: true }, { ctrlKey: true }, { altKey: true }, { key: 'ArrowDown' }]) {
    assert.equal(navigationShortcut({ ...key, ...override }), null)
  }
})

test('长稿导航跨越挂载窗口，同一位置只保留一个高亮，读屏状态和报告不包含文稿', () => {
  const text = Array.from({ length: 1200 }, (_, i) => 'MOCK-NOTE-' + i + ' 大约839461分钟左右。').join('\n')
  const e = setup(text)
  const matches = e.review.matches
  assert.equal(e.go(-1).line, 1200)
  for (let i = 1; i <= 125; i++) assert.equal(e.go(1).line, i)
  assert.equal(e.review.matches, matches)
  assert.equal(e.status.position, '125 / 1200')
  assert.equal(e.marks().length, 1200)
  assert.deepEqual(e.marks().filter(([, name]) => name.includes('current')), [[e.review.active!.from, 'issue redundant current']])
  assert.doesNotMatch(JSON.stringify([e.status, createReport(e.review.issues)]), /MOCK|839461|大约839461|\.md/)
  e.edit({ effects: setDisabled.of(['opening', 'redundant', 'rhythm', 'vague']) })
  assert.match(e.status.message, /已关闭/)
  assert.equal(navigateIssue(e.state, -1), null)
  e.edit({ effects: setDisabled.of([]) })
  assert.equal(e.status.position, '1 / 1200')
  e.edit(changeFile('', 'MOCK-C.md', e.state.doc.length))
  assert.equal(e.status.position, '0 / 0')
  assert.equal(navigateIssue(e.state, 0), null)
})

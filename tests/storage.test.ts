import { test } from 'node:test'
import assert from 'node:assert/strict'
import { autosaveOffKey, loadDraft, persist } from '../src/storage.ts'

const draft = { content: '测试段落', name: '样例.md', ignored: [], disabled: [] }

function memory() {
  const items = new Map<string, string>()
  const storage = {
    getItem: (name: string) => items.get(name) ?? null,
    removeItem(name: string) { items.delete(name) },
    setItem(name: string, value: string) { items.set(name, value) },
  }
  // Each test runs against a fresh in-memory store, never a browser profile.
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: storage })
  return { items, storage }
}

test('关闭自动保存后，另一个页面的延迟保存无法恢复草稿', () => {
  const { items } = memory()
  assert.equal(persist(draft), 'saved')
  assert.deepEqual(loadDraft().draft, draft)
  assert.equal(persist(null), 'off')
  assert.equal(persist(draft), 'off')
  assert.deepEqual([...items.keys()], [autosaveOffKey])
  assert.deepEqual(loadDraft(), { enabled: false })
  assert.equal(persist(draft, true), 'saved')
  assert.deepEqual(loadDraft(), { enabled: true, draft })
})

test('保存过程中关闭，清理已写入的内容且保留其他数据', () => {
  const { items, storage } = memory()
  items.set('other-app', 'unrelated')
  storage.setItem = (name, value) => {
    items.set(name, value)
    items.set(autosaveOffKey, '1')
  }
  assert.equal(persist(draft), 'off')
  assert.deepEqual([...items.keys()], ['other-app', autosaveOffKey])
})

test('容量已满时仍可先移除本机草稿，无法写入时显示失败', () => {
  const { storage, items } = memory()
  persist(draft)
  storage.setItem = (name, value) => {
    if (items.size) throw Error('full')
    items.set(name, value)
  }
  assert.equal(persist(null), 'off')
  assert.deepEqual([...items.keys()], [autosaveOffKey])
  storage.setItem = () => { throw Error('blocked') }
  assert.equal(persist(null), 'error')
  assert.equal(persist(draft, true), 'error')
  assert.equal(loadDraft().enabled, false)
  assert.equal(persist(draft), 'off')
})

test('损坏的规则与越界忽略记录不会导致编辑器崩溃', () => {
  const { items } = memory()
  const key = 'antislop.draft.v1'
  items.set(key, JSON.stringify({ ...draft, disabled: ['invalid'] }))
  assert.equal(loadDraft().enabled, false)
  items.set(key, JSON.stringify({ ...draft, ignored: [
    { id: 'test', from: -2, to: 4, text: '段落' },
    { id: 'test', from: 0, to: 5, text: '测试段落' },
    { from: 0, to: 4, text: '测试段落' },
  ] }))
  assert.deepEqual(loadDraft().draft, draft)
})

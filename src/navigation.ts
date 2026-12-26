import type { EditorState } from '@codemirror/state'
import { categories, type Issue } from './engine/index.ts'
import { review } from './review.ts'

type NavigationKey = Pick<KeyboardEvent, 'key' | 'keyCode' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey' | 'isComposing' | 'defaultPrevented'>

export function navigationShortcut(event: NavigationKey) {
  // Some IMEs report the legacy processing code without isComposing.
  if (event.key !== 'F8' || event.keyCode === 229 || event.isComposing || event.defaultPrevented ||
      event.ctrlKey || event.metaKey || event.altKey) return null
  return event.shiftKey ? -1 : 1
}

export function issueLocation(issue: Pick<Issue, 'line' | 'column'>) {
  return '第 ' + issue.line + ' 行 · 第 ' + issue.column + ' 列'
}

// Announce a location and rule category, never draft text or filenames.
export function navigationStatus(state: EditorState) {
  const { visible, index, active, scope, disabled, filter } = state.field(review)
  const total = visible.length
  const current = visible[index]
  const range = scope ? '选区' : '全文'
  const position = (index + 1) + ' / ' + total
  if (!current) {
    const message = scope && scope.from === scope.to ? '选区校对已暂停，请重新选择文字' :
      disabled.length === Object.keys(categories).length ? '检查已关闭' :
        range + '暂无待处理的建议'
    return { position, total, message }
  }
  const message = [range, filter ? '只看' + categories[filter] : categories[current.category],
    '第 ' + (index + 1) + ' 条，共 ' + total + ' 条', issueLocation(current)].join('，')
  return { position, total, message: active ? message : message + '，已收起' }
}

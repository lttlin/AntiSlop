import { categories } from './engine/index.ts'
import type { Draft } from './review.ts'

const key = 'antislop.draft.v1'
const privateKey = 'antislop.autosave-off'

export function loadDraft(): { draft?: Draft; enabled: boolean; warning?: string } {
  try {
    if (localStorage.getItem(privateKey)) return { enabled: false }
    const saved = localStorage.getItem(key)
    if (!saved) return { enabled: true }
    const draft = JSON.parse(saved) as Draft
    if (typeof draft.content !== 'string' || typeof draft.name !== 'string' ||
      !Array.isArray(draft.ignored) || !Array.isArray(draft.disabled) ||
      draft.disabled.some(c => !Object.hasOwn(categories, c))) throw new Error()
    draft.ignored = draft.ignored.filter(item => item && Number.isInteger(item.from) &&
      Number.isInteger(item.to) && item.to > item.from &&
      draft.content.slice(item.from, item.to) === item.text)
    return { enabled: true, draft }
  } catch {
    return { enabled: false, warning: '无法读取本机草稿，已暂停自动保存' }
  }
}

export function persist(draft: Draft | null): boolean {
  try {
    if (draft) {
      localStorage.setItem(key, JSON.stringify(draft))
      localStorage.removeItem(privateKey)
    } else {
      localStorage.removeItem(key)
      localStorage.setItem(privateKey, '1')
    }
    return true
  } catch {
    return false
  }
}

export function markdownName(name: string) {
  const safe = name.replace(/[\\/:*?"<>|]/g, '-').trim().replace(/\.(?:md|markdown|txt)$/i, '')
  return (safe || '未命名') + '.md'
}

import { categories } from './engine/index.ts'
import type { Draft } from './review.ts'

const key = 'antislop.draft.v1'
export const autosaveOffKey = 'antislop.autosave-off'

export function loadDraft(): { draft?: Draft; enabled: boolean; warning?: string } {
  try {
    if (localStorage.getItem(autosaveOffKey)) return { enabled: false }
    const saved = localStorage.getItem(key)
    if (!saved) return { enabled: true }
    const draft = JSON.parse(saved) as Draft
    if (typeof draft.content !== 'string' || typeof draft.name !== 'string' ||
      !Array.isArray(draft.ignored) || !Array.isArray(draft.disabled) ||
      draft.disabled.some(c => typeof c !== 'string' || !Object.hasOwn(categories, c))) throw new Error()
    draft.ignored = draft.ignored.filter(item => item && Number.isInteger(item.from) &&
      Number.isInteger(item.to) && item.from >= 0 && item.to <= draft.content.length &&
      item.to > item.from && typeof item.id === 'string' &&
      draft.content.slice(item.from, item.to) === item.text)
    return { enabled: true, draft }
  } catch {
    return { enabled: false, warning: '无法读取本机草稿，已暂停自动保存' }
  }
}

// A pending save in another tab must never undo a privacy choice.
export function persist(draft: Draft | null, explicitOptIn = false): 'saved' | 'off' | 'error' {
  try {
    if (!draft) {
      try {
        localStorage.setItem(autosaveOffKey, '1')
      } catch {
        // A full store can still have room for the preference after removing the draft.
        localStorage.removeItem(key)
        localStorage.setItem(autosaveOffKey, '1')
      }
      localStorage.removeItem(key)
      return 'off'
    }
    const disabled = localStorage.getItem(autosaveOffKey)
    if (disabled && !explicitOptIn) return 'off'
    localStorage.setItem(key, JSON.stringify(draft))
    if (disabled && explicitOptIn) {
      try { localStorage.removeItem(autosaveOffKey) } catch {
        localStorage.removeItem(key)
        return 'error'
      }
    }
    if (localStorage.getItem(autosaveOffKey)) {
      localStorage.removeItem(key)
      return 'off'
    }
    return 'saved'
  } catch {
    return 'error'
  }
}

export function markdownName(name: string) {
  const safe = name.replace(/[\\/:*?"<>|]/g, '-').trim().replace(/\.(?:md|markdown|txt)$/i, '')
  return (safe || '未命名') + '.md'
}

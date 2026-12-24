import { prose } from './prose.ts'
import { patterns, repeatedFrame, repeatedHead, repeatedSentence } from './rules.ts'
import type { CheckOptions, Issue, Rule } from './types.ts'

export { categories } from './types.ts'
export type { Category, CheckOptions, Issue, Rule } from './types.ts'
export { ruleIds } from './rules.ts'
export { createReport, type Report } from './report.ts'

type Emit = (rule: Rule, offset: number, length: number, replacement?: string) => void

function emptyRhythm() {
  return { previous: '', frame: '', head: '', run: 0 }
}

function rhythm(body: string, emit: Emit, context: ReturnType<typeof emptyRhythm>) {
  let { previous, frame, head, run } = context
  for (const part of body.matchAll(/[^。！？!?；;]+[。！？!?；;]*/g)) {
    const current = part[0].trimStart()
    const offset = part.index + part[0].length - current.length
    const start = current.match(/^(?:我们(?:应该|需要|可以|要|必须|希望|发现|看到|知道|相信)|我(?:记得|希望|想起|看见|看到|喜欢|知道|觉得|相信|想要)|他(?:总是|喜欢|记得)|这里(?:有|是)|它(?:可以|能够|是)|这(?:意味(?:着)?|就?是|让我们)|每一次|每当|无论|如果|当我们|有的人|有人说)/)?.[0] ?? ''
    const pair = current.match(/^(?:[^，,\0]{0,8}?)(不是(?=.+而是)|不仅(?=.+(?:还|更|也))|既要(?=.+又要)|与其(?=.+不如))/)?.[1]
    run = start && start === head ? run + 1 : 1
    if (previous === current && current.length >= 6 && !current.includes('\0')) {
      emit(repeatedSentence, offset, current.length, '')
    } else if (pair && frame === pair) {
      emit(repeatedFrame, offset + current.indexOf(pair), pair.length)
    } else if (run >= 3) {
      emit(repeatedHead, offset, start.length)
    }
    head = start
    frame = pair ?? ''
    previous = current
  }
  return { previous, frame, head, run }
}

/** Deterministic, non-overlapping suggestions in source order. */
export function check(source: string, options: CheckOptions = {}): Issue[] {
  const disabled = new Set(options.disabled)
  const enabled = patterns.filter(rule => !disabled.has(rule.category))
  const found: Issue[] = []
  let lastLine = 0
  let context = emptyRhythm()
  for (const { body, start, line } of prose(source, options.markdown !== false)) {
    const skip = body.match(/^\s*(?:(?:[-+*]|\d+\.)[ \t]+)?/)![0].length
    const content = body.slice(skip)
    if (!content) continue
    const emit: Emit = ({ id, category, reason, advice, exception }, pos, length, replacement) => {
      const from = start + skip + pos
      const to = from + length
      const column = from - start + 1
      found.push({ id, category, reason, advice, exception, from, to, line, column, text: source.slice(from, to), replacement })
    }
    for (const rule of enabled) {
      for (const hit of content.matchAll(rule.pattern)) {
        const edit = rule.replacement
        emit(rule, hit.index, hit[0].length, typeof edit === 'function' ? edit(hit[0]) : edit)
      }
    }
    if (!disabled.has('rhythm')) {
      // A Markdown soft break keeps the paragraph. A blank or excluded line ends it.
      if (line !== lastLine + 1) context = emptyRhythm()
      context = rhythm(content, emit, context)
      lastLine = line
    }
  }
  found.sort((a, b) => a.from - b.from || b.to - a.to)
  let end = 0
  return found.filter(issue => {
    if (issue.from < end) return false
    end = issue.to
    return true
  })
}

/** Reject a stale range instead of replacing unrelated words. */
export function applyEdit(source: string, issue: Issue, edit = issue.replacement): string {
  if (edit === undefined) throw new Error('请先填写改写内容')
  if (source.slice(issue.from, issue.to) !== issue.text) throw new Error('原文已改变，请重新检查')
  return source.slice(0, issue.from) + edit + source.slice(issue.to)
}

import { rules } from './rules.ts'
import type { Issue } from './types.ts'

const byId = new Map(rules.map(rule => [rule.id, rule]))

type Location = Pick<Issue, 'id' | 'line' | 'column' | 'from' | 'to'>

/** The editor supplies its remaining matches, the CLI supplies a full check.
 * Only numeric positions and fixed rule metadata may cross this boundary.
 * Even a proposed replacement can contain parts of the original draft.
 */
export function createReport(matches: readonly Location[], input = 1) {
  if (!Number.isSafeInteger(input) || input < 1) throw new Error('输入序号无效')
  const issues = matches.map(({ id, line, column, from, to }) => {
    const rule = byId.get(id)
    if (!rule || ![line, column, from, to].every(Number.isSafeInteger) ||
        line < 1 || column < 1 || from < 0 || to <= from) throw new Error('规则或位置无效')
    const { category, reason, advice } = rule
    return { id, category, line, column, from, to, reason, advice }
  })
  return { input, issues }
}

export type Report = ReturnType<typeof createReport>

import type { CheckOptions, Issue } from './types.ts';
export { categories } from './types.ts';
export type { Category, CheckOptions, Issue, Rule } from './types.ts';
export { ruleIds } from './rules.ts';
export { createReport, type Report } from './report.ts';
/** Deterministic, non-overlapping suggestions in source order. */
export declare function check(source: string, options?: CheckOptions): Issue[];
/** Reject a stale range instead of replacing unrelated words. */
export declare function applyEdit(source: string, issue: Issue, edit?: string | undefined): string;

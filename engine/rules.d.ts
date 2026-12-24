import type { Rule } from './types.ts';
interface PatternRule extends Rule {
    pattern: RegExp;
    replacement?: string | ((match: string) => string);
}
export declare const patterns: PatternRule[];
export declare const repeatedHead: Rule;
export declare const repeatedFrame: Rule;
export declare const repeatedSentence: Rule;
export declare const rules: readonly Rule[];
export declare const ruleIds: string[];
export {};

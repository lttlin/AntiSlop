import type { Issue } from './types.ts';
type Location = Pick<Issue, 'id' | 'line' | 'column' | 'from' | 'to'>;
/** The editor supplies its remaining matches, the CLI supplies a full check.
 * Only numeric positions and fixed rule metadata may cross this boundary.
 * Even a proposed replacement can contain parts of the original draft.
 */
export declare function createReport(matches: readonly Location[], input?: number): {
    input: number;
    issues: {
        id: string;
        category: "opening" | "redundant" | "rhythm" | "vague";
        line: number;
        column: number;
        from: number;
        to: number;
        reason: string;
        advice: string;
    }[];
};
export type Report = ReturnType<typeof createReport>;
export {};

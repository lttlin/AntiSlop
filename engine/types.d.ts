export declare const categories: {
    readonly opening: '空泛开场';
    readonly redundant: '冗余表达';
    readonly vague: '空话套话';
    readonly rhythm: '重复句式';
};
export type Category = keyof typeof categories;
export interface Rule {
    id: string;
    category: Category;
    reason: string;
    advice: string;
    exception: string;
}
export interface Issue extends Rule {
    /** Original UTF-16 offsets. The end is exclusive. */
    from: number;
    to: number;
    text: string;
    /** One-based line and column. Columns count UTF-16 code units. */
    line: number;
    column: number;
    /** Empty means delete. Undefined means the author needs to supply an edit. */
    replacement?: string;
}
export interface CheckOptions {
    disabled?: readonly Category[];
    /** Set false to inspect Markdown syntax as ordinary prose. */
    markdown?: boolean;
}

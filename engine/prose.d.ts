type Line = {
    body: string;
    start: number;
    line: number;
};
/** Local Markdown exclusions. No rendering or link resolution. */
export declare function prose(source: string, markdown: boolean): Generator<Line, void, unknown>;
export {};

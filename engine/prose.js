function mask(value) {
    return '\0'.repeat(value.length);
}
// Pair equal-length backtick runs once so unmatched delimiters cannot
// repeatedly rescan the rest of a long line. Comments inside code are text.
function inline(raw, comment) {
    if (!comment && !raw.includes('`') && !raw.includes('<!--'))
        return { body: raw, comment };
    const tokens = [...raw.matchAll(/`+|<!--|-->/g)];
    const next = new Int32Array(tokens.length).fill(-1);
    const ends = new Map();
    for (let i = tokens.length - 1; i >= 0; i--) {
        const token = tokens[i][0];
        if (token[0] !== '`')
            continue;
        next[i] = ends.get(token.length) ?? -1;
        ends.set(token.length, i);
    }
    let at = 0;
    const parts = [];
    for (let i = 0; i < tokens.length; i++) {
        const { 0: token, index } = tokens[i];
        if (comment) {
            if (token === '-->') {
                comment = false;
                parts.push(mask(raw.slice(at, index + 3)));
                at = index + 3;
            }
        }
        else if (token === '<!--') {
            parts.push(raw.slice(at, index));
            at = index;
            comment = true;
        }
        else if (next[i] >= 0) {
            parts.push(raw.slice(at, index));
            i = next[i];
            at = tokens[i].index + token.length;
            parts.push(mask(raw.slice(index, at)));
        }
    }
    parts.push(comment ? mask(raw.slice(at)) : raw.slice(at));
    return { body: parts.join(''), comment };
}
function* lines(source, markdown) {
    let fence = '';
    let comment = false;
    let frontMatter = markdown && /^\uFEFF?---[ \t]*\r?\n/.test(source)
        && /^(?:---|\.\.\.)[ \t]*\r?$/m.test(source.slice(source.indexOf('\n') + 1));
    const references = new Set();
    if (markdown && source.includes(']:')) {
        for (const match of source.matchAll(/^ {0,3}\[([^\[\]\n\r]{1,999})\]:[ \t]*\S/gm)) {
            references.add(match[1].trim().toLowerCase());
        }
    }
    let line = 0;
    for (const chunk of source.matchAll(/[^\r\n]*(?:\r\n?|\n|$)/g)) {
        const start = chunk.index;
        const raw = chunk[0].replace(/[\r\n]+$/, '');
        line++;
        if (!raw.trim())
            continue;
        let body = raw;
        if (markdown) {
            if (frontMatter) {
                if (line > 1 && /^(---|\.\.\.)[ \t]*$/.test(raw))
                    frontMatter = false;
                continue;
            }
            if (fence) {
                const end = raw.trim();
                if (end.startsWith(fence) && [...end].every(c => c === fence[0]))
                    fence = '';
                continue;
            }
            const open = !comment && raw.match(/^\s*(`{3,}|~{3,})/);
            if (open && (open[1][0] !== '`' || !raw.slice(open[0].length).includes('`'))) {
                fence = open[1];
                continue;
            }
            const marked = inline(raw, comment);
            body = marked.body;
            comment = marked.comment;
            if (/^(?: {4}|\t|\s*(?:>|#{1,6}(?:\s|$)|\[[^\]]+\]:))/.test(body))
                continue;
            body = body.replace(/!?\[[^\[\]]*]\((?:[^()\\]|\\.|\([^()]*\))*\)|<[^<>]*>|https?:\/\/[^\s，。！？]+/g, mask);
            if (references.size) {
                body = body.replace(/!?\[([^\[\]]+)](?:\[([^\[\]]*)])?/g, (value, label, key) => references.has((key || label).trim().toLowerCase()) ? mask(value) : value);
            }
        }
        yield { body, start, line };
    }
}
// Use a temporary separator for soft breaks and keep the original offsets.
// Only complete quotations are excluded. An unfinished quote at a paragraph
// boundary must never silence the rest of the document.
function* quoted(block) {
    if (!block.length)
        return;
    const text = block.map(item => item.body).join('\n')
        .replace(/“[^“”]*”|‘[^‘’]*’|「[^「」]*」|『[^『』]*』|《[^《》]*》|"[^"]*"/g, mask);
    let offset = 0;
    for (const item of block) {
        yield { ...item, body: text.slice(offset, offset + item.body.length) };
        offset += item.body.length + 1;
    }
}
/** Local Markdown exclusions. No rendering or link resolution. */
export function* prose(source, markdown) {
    let block = [];
    for (const item of lines(source, markdown)) {
        if (block.length && (item.line !== block.at(-1).line + 1 ||
            (markdown && /^\s*(?:[-+*]|\d+[.)])[ \t]+/.test(item.body)))) {
            yield* quoted(block);
            block = [];
        }
        if (!block.length && !/[“‘「『《"]/.test(item.body))
            yield item;
        else
            block.push(item);
    }
    yield* quoted(block);
}

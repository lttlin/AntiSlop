/** Lightweight, line-oriented Markdown exclusions. No rendering or link resolution. */
export function* prose(source: string, markdown: boolean) {
  let fence = ''
  let comment = false
  let frontMatter = markdown && /^\uFEFF?---[ \t]*\r?\n/.test(source)
    && /^(?:---|\.\.\.)[ \t]*\r?$/m.test(source.slice(source.indexOf('\n') + 1))
  let line = 0
  for (const chunk of source.matchAll(/[^\r\n]*(?:\r\n?|\n|$)/g)) {
    const start = chunk.index
    const raw = chunk[0].replace(/[\r\n]+$/, '')
    line++
    if (!raw) continue
    let body = raw
    if (markdown) {
      if (frontMatter) {
        if (line > 1 && /^(---|\.\.\.)[ \t]*$/.test(raw)) frontMatter = false
        continue
      }
      if (fence) {
        const end = raw.trim()
        if (end.startsWith(fence) && [...end].every(c => c === fence[0])) fence = ''
        continue
      }
      const open = !comment && raw.match(/^\s*(`{3,}|~{3,})/)
      if (open) {
        fence = open[1]
        continue
      }
      if (comment || raw.includes('<!--')) {
        let pos = 0
        body = ''
        while (pos < raw.length) {
          const at = comment ? pos : raw.indexOf('<!--', pos)
          if (at < 0) { body += raw.slice(pos); break }
          const end = raw.indexOf('-->', at)
          comment = end < 0
          const next = comment ? raw.length : end + 3
          body += raw.slice(pos, at) + mask(raw.slice(at, next))
          pos = next
        }
      }
      if (/^(?: {4}|\t|\s*(?:>|#{1,6}(?:\s|$)|\[[^\]]+\]:))/.test(body)) continue
      // Avoid rescanning the entire line at each unmatched opening delimiter.
      body = body.replace(/(`+)[^`]*?\1|!?\[[^\[\]]*]\([^()\[\]]*\)|<[^<>]*>|https?:\/\/[^\s，。！？]+/g, mask)
    }
    // Keep offsets intact, including supplementary characters inside quotations.
    body = body.replace(/“[^“”]*”|‘[^‘’]*’|「[^「」]*」|『[^『』]*』|《[^《》]*》|"[^"]*"/g, mask)
    yield { body, start, line }
  }
}

function mask(value: string) {
  return '\0'.repeat(value.length)
}

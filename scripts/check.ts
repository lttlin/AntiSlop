import { createReadStream } from 'node:fs'
import { lstat } from 'node:fs/promises'
import { parseArgs } from 'node:util'
import { categories, check, type Category, type CheckOptions } from '../src/engine/index.ts'

const help = [
  '用法  node scripts/check.ts [选项] [文件.md ...]',
  '读取 UTF-8 的 .md、.markdown 或 .txt 文件，每份不超过 1 MiB。省略文件或用 - 可读取标准输入。',
  '  --json            每份输入输出一行 JSON，包含位置和规则，不包含原文或文件名',
  '  --strict          有建议时返回退出码 1，输入错误返回 2',
  '  --plain           按普通文本检查，不跳过 Markdown 标记',
  '  --skip 类别       可重复使用，可选 opening、redundant、vague、rhythm',
  '  --help, -h        显示帮助',
].join('\n')

const maxBytes = 1024 * 1024
const errors = {
  file: '请指定本地 Markdown 或文本文件。',
  input: '无法读取输入。',
  size: '输入超过 1 MiB。',
  encoding: '请使用 UTF-8 纯文本。',
}

async function read(file: string) {
  try {
    if (file !== '-') {
      if (!/\.(md|markdown|txt)$/i.test(file) || /^(?:[a-z]+:\/\/|[\\/]{2})/i.test(file)) return { error: 'file' } as const
      const meta = await lstat(file)
      if (!meta.isFile()) return { error: 'file' } as const
      if (meta.size > maxBytes) return { error: 'size' } as const
    }
    const stream = file === '-' ? process.stdin : createReadStream(file)
    const chunks: Buffer[] = []
    let bytes = 0
    for await (const chunk of stream) {
      bytes += chunk.byteLength
      if (bytes > maxBytes) return { error: 'size' } as const
      chunks.push(chunk)
    }
    try {
      const text = new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks))
      if (text.includes('\0')) return { error: 'encoding' } as const
      return { text }
    } catch {
      return { error: 'encoding' } as const
    }
  } catch {
    return { error: 'input' } as const
  }
}

// Only emit rule information and locations. Both matched text and proposed edits can
// contain a writer's words. The engine returns the issues in source order.
function report(source: string, options: CheckOptions) {
  let cursor = 0, start = 0
  return check(source, options).map(({ id, category, reason, advice, line, from, to }) => {
    while (cursor < from) {
      if (source[cursor] === '\n' || source[cursor] === '\r') start = cursor + 1
      cursor++
    }
    return { id, category, line, column: from - start + 1, from, to, reason, advice }
  })
}

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      json: { type: 'boolean' },
      strict: { type: 'boolean' },
      plain: { type: 'boolean' },
      skip: { type: 'string', multiple: true },
      help: { type: 'boolean', short: 'h' },
    },
  })
  if (values.help || (!positionals.length && process.stdin.isTTY)) {
    console.log(help)
    return 0
  }
  const disabled = values.skip ?? []
  if (disabled.some(key => !Object.hasOwn(categories, key)) || positionals.filter(s => s === '-').length > 1) {
    console.error('规则类别无效，或标准输入被重复指定。请查看 --help。')
    return 2
  }
  const files = positionals.length ? positionals : ['-']
  let status = 0
  for (const [index, file] of files.entries()) {
    const input = index + 1
    const result = await read(file)
    if (result.error) {
      if (values.json) console.log(JSON.stringify({ input, error: result.error }))
      console.error('第 ' + input + ' 份输入，' + errors[result.error])
      status = 2
      continue
    }
    const issues = report(result.text, { markdown: !values.plain, disabled: disabled as Category[] })
    if (values.json) console.log(JSON.stringify({ input, issues }))
    else {
      console.log('第 ' + input + ' 份输入，共 ' + issues.length + ' 条建议。')
      for (const issue of issues) {
        console.log('  第 ' + issue.line + ' 行第 ' + issue.column + ' 列 [' + issue.id + '] ' + issue.reason + ' ' + issue.advice)
      }
    }
    if (values.strict && issues.length && status === 0) status = 1
  }
  return status
}

// Never echo the command line, a filesystem path or an input fragment on failure.
process.exitCode = await main().catch(() => {
  console.error('检查未完成。请使用 --help 核对参数和输入格式。')
  return 2
})

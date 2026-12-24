import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { check, createReport } from '../src/engine/index.ts'

function run(args: string[], input: string | Buffer = '') {
  return spawnSync(process.execPath, ['scripts/check.ts', ...args], {
    input, encoding: 'utf8', timeout: 10_000,
  })
}

test('issues are source locations and rule advice, without text or replacements', () => {
  const input = '导语\r\n🪁我又再次迟到。\r\n她又再次迟到。'
  const result = run(['--json', '--strict', '-'], input)
  assert.equal(result.status, 1)
  const { issues } = JSON.parse(result.stdout)
  assert.equal(issues.length, 2)
  assert.deepEqual(issues[0], {
    id: 'duplicate-meaning', category: 'redundant', line: 2, column: 4,
    from: 7, to: 10, reason: issues[0].reason, advice: issues[0].advice,
  })
  assert.ok(issues[0].reason && issues[0].advice)
  assert.equal(input.slice(issues[0].from, issues[0].to), '又再次')
  assert.equal(issues[1].column, 2)
  assert.doesNotMatch(result.stdout + result.stderr, /导语|🪁|迟到|又再次/)
})

test('Markdown exceptions, plain text and rule filters use the same engine', () => {
  const source = '> 他又再次迟到。'
  assert.equal(run(['--strict'], source).status, 0)
  const plain = run(['--plain'], source)
  assert.equal(plain.status, 0)
  assert.match(plain.stdout, /第 1 行第 4 列 \[duplicate-meaning\]/)
  assert.doesNotMatch(plain.stdout, /他又再次迟到/)
  const filtered = run(['--plain', '--strict', '--skip', 'opening', '--skip', 'redundant'], source)
  assert.equal(filtered.status, 0)
  assert.match(filtered.stdout, /0 条建议/)
})

test('CLI and engine share a fixed report schema, even for matches that copy user data', () => {
  const sentence = '样本代号 MOCK-DUP-83。'
  const draft = '# MOCK-TITLE\r\n\r\n🪁我等了大约839461分钟左右。\r- 众所周知，门朝北。\n' + sentence.repeat(2)
  const matches = check(draft)
  assert.equal(matches[0].replacement, '大约839461分钟')
  assert.equal(matches[2].text, sentence)
  const report = createReport(matches)
  assert.deepEqual(report.issues.map(i => [i.id, i.line, i.column]), [
    ['approximation', 3, 6], ['preface', 4, 3], ['same-sentence', 5, sentence.length + 1],
  ])
  const result = run(['--json'], draft)
  assert.equal(result.status, 0)
  assert.equal(result.stdout, JSON.stringify(report) + '\n')
  assert.doesNotMatch(result.stdout, /MOCK|839461|众所周知|代号/)
  for (const row of report.issues) {
    assert.deepEqual(Object.keys(row), ['id', 'category', 'line', 'column', 'from', 'to', 'reason', 'advice'])
  }
  // Neither new fields nor a future personalized explanation may escape via JSON.
  const annotated = matches.map(match => ({
    ...match, reason: sentence, advice: sentence, exception: sentence, filename: 'MOCK-NAME.md',
  }))
  assert.deepEqual(createReport(annotated), report)
  assert.throws(() => createReport([{ ...matches[0], id: sentence }]), /位置无效/)
  assert.throws(() => createReport([{ ...matches[0], column: NaN }]), /位置无效/)
  assert.throws(() => createReport(matches, 0), /序号无效/)
})

test('one record per input, anonymous ordering and error status precedence', () => {
  const result = run(['--json', '--strict', 'examples/clean.md', 'tests/cli.test.ts/private-note.md', 'examples/bookshop.md'])
  assert.equal(result.status, 2)
  assert.doesNotMatch(result.stdout + result.stderr, /private-note|examples\/|bookshop\.md/)
  const rows = result.stdout.trim().split('\n').map(row => JSON.parse(row))
  assert.deepEqual(rows[0], { input: 1, issues: [] })
  assert.deepEqual(rows[1], { input: 2, error: 'input' })
  assert.equal(rows[2].input, 3)
  assert.ok(rows[2].issues.length)
})

test('rejects invalid input and options without echoing arguments', () => {
  for (const [args, input] of [
    [['--skip', 'private-test'], ''], [['--private-test'], ''], [['-', '-'], ''],
    [['private-test.json'], ''], [[], Buffer.from([0xff, 0xff])], [[], 'a'.repeat(1024 * 1024 + 1)],
  ] as [string[], string | Buffer][]) {
    const result = run(args, input)
    assert.equal(result.status, 2)
    assert.doesNotMatch(result.stdout + result.stderr, /private-test/)
    assert.ok(result.stderr)
  }
  assert.equal(run(['--help']).status, 0)
})

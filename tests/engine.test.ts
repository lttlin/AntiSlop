import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { applyEdit, check, ruleIds } from '../src/engine/index.ts'

const corpus = [
  ['era', '在这个快节奏的时代，盐铺开门了。', '在这个快节奏的时代，', '', '在这个快节奏的乐章里，鼓要轻一点。'],
  ['preface', '  众所周知， 门朝北开。', '众所周知， ', '', '那是个众所周知的秘密。'],
  ['duplicate-meaning', '他又再次迟到。', '又再次', '再次', '他又迟到了。'],
  ['approximation', '烤了大约十二分钟左右。', '大约十二分钟左右', '大约十二分钟', '大约十二分钟后，向左右看。'],
  ['light-verb', '她们进行了一次讨论。', '进行了一次讨论', '讨论了一次', '讨论正在进行中。'],
  ['importance', '志愿者起着重要的作用。', '起着重要的作用', undefined, '请把重要的信收好。'],
  ['slogan', '我们要多措并举，减少破损。', '多措并举', undefined, '每箱少装两个梨。'],
  ['hedge', '从某种程度上来说，他赢了。', '从某种程度上来说，', undefined, '得分相同，按用时判他赢。'],
  ['same-start', '这里有猫。这里有狗。这里有一匹马。', '这里有', undefined, '这里有鸡。这里有鸭。'],
  ['same-frame', '不是风，而是雨。不是雨，而是雪。', '不是', undefined, '不是风，而是雨。路湿了。'],
  ['same-sentence', '屋里没有开灯。屋里没有开灯。', '屋里没有开灯。', '', '屋里没有开灯。楼下没有开灯。'],
] as const

for (const [id, source, text, replacement, negative] of corpus) {
  test(id + ' · 正反样例', () => {
    const issues = check(source)
    assert.equal(issues.length, 1)
    const issue = issues[0]
    assert.equal(issue.id, id)
    assert.equal(issue.text, text)
    assert.equal(issue.from, source.lastIndexOf(text))
    assert.equal(issue.to, issue.from + text.length)
    assert.equal(issue.replacement, replacement)
    assert.ok(issue.exception && issue.advice && issue.reason)
    assert.deepEqual(check(negative), [])
  })
}

test('全部规则都有正反案例', () => {
  assert.deepEqual(new Set(corpus.map(row => row[0])), new Set(ruleIds))
})

test('引文、标题、代码、注释、链接不作为正文，UTF-16 位置保留', () => {
  const source = [
    '---', 'title: 又再次', '---', '# 又再次', '> 他又再次来了。',
    '    又再次', '~~~js', '又再次', '~~~', '````', '```', '又再次', '````',
    '“我又再次回家”「又再次」《又再次》 `又再次` <!-- 又再次', '又再次 -->',
    '[链接](https://example.com/又再次) 🐿️é𠮷又再次来过。',
  ].join('\r\n')
  const result = check(source)
  assert.equal(result.length, 1)
  assert.equal(result[0].line, 16)
  assert.equal(result[0].from, source.lastIndexOf('又再次'))
  assert.equal(applyEdit(source, result[0]), source.replace('又再次来过', '再次来过'))
  assert.equal(check('> 又再次', { markdown: false }).length, 1)
})

test('禁用单类、相同短语逐处修改、拒绝过期范围', () => {
  const source = '- 众所周知，我又再次迟到，又再次忘带伞。'
  const hits = check(source, { disabled: ['opening'] })
  assert.deepEqual(hits.map(item => item.text), ['又再次', '又再次'])
  assert.equal(applyEdit(source, hits[1]), '- 众所周知，我又再次迟到，再次忘带伞。')
  assert.throws(() => applyEdit('移位' + source, hits[0]))
  assert.throws(() => applyEdit('提质增效', check('提质增效')[0]))
})

test('交叠建议先取最左、最长匹配，逐项修改仍保留正确位置', () => {
  let text = '在当今社会，夜深了。小巷里又再次亮起了灯。小巷里又再次亮起了灯。'
  const issues = check(text)
  assert.deepEqual(issues.map(i => i.id), ['era', 'duplicate-meaning', 'same-sentence'])
  for (const item of issues.reverse()) text = applyEdit(text, item)
  assert.equal(text, '夜深了。小巷里再次亮起了灯。')
})

test('两篇独立样稿', () => {
  assert.deepEqual(check(readFileSync('examples/clean.md', 'utf8')), [])
  const hits = check(readFileSync('examples/bookshop.md', 'utf8'))
  assert.deepEqual(hits.map(i => i.category), ['opening', 'redundant', 'vague', 'rhythm', 'redundant'])
})

test('重复句式跨行连接，空行、代码和引文切断上下文', () => {
  const first = '我记得那场雨。\r\n我记得那条街。\r\n'
  const last = '我记得那只猫。'
  const result = check(first + last)
  assert.equal(result.length, 1)
  assert.equal(result[0].from, first.length)
  assert.equal(result[0].line, 3)
  for (const separator of ['\n', '> 引用\n', '    代码\n', '# 标题\n']) {
    assert.deepEqual(check(first + separator + last), [])
  }
})

test('未闭合标点不会遮住后面的正文，完整引语内部不提示', () => {
  const marks = '“'.repeat(20000) + '['.repeat(20000)
  const source = marks + '他说‘又再次’。他又再次进城。'
  const result = check(source)
  assert.equal(result.length, 1)
  assert.equal(result[0].from, source.lastIndexOf('又再次'))
})

test('常见开头只在段首提示，并保留列表序号', () => {
  assert.equal(check('小林在当今这个信息爆炸的时代，仍爱看报。').length, 0)
  const text = '1. 在当今这个信息爆炸的时代，小林仍爱看报。'
  assert.equal(applyEdit(text, check(text)[0]), '1. 小林仍爱看报。')
})

test('保留历史字形、中文换行和组合字符的原始切片', () => {
  for (const prefix of ['🐕', 'e\u0301', '𠀋', '繁體\r', 'a\r\n', '《𐐀》', '👩🏽‍💻\n', '𝄞', '\ufeff']) {
    const text = prefix + '我又再次迟到。'
    const [issue] = check(text)
    assert.equal(issue.from, prefix.length + 1)
    assert.equal(applyEdit(text, issue), prefix + '我再次迟到。')
  }
})

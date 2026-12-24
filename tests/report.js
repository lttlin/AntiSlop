// Playwright CLI on a loopback preview with a fresh, temporary profile. See docs/checks.md.
async page => {
  const url = page.url()
  if (!/^http:\/\/127\.0\.0\.1:\d+\/$/.test(url)) throw new Error('Use an isolated loopback preview')
  const check = (ok, message) => { if (!ok) throw new Error(message) }
  const problems = []
  page.on('pageerror', () => problems.push('Page error'))
  page.on('request', request => {
    if (!request.url().startsWith(url)) problems.push('Unexpected request outside the app')
  })
  page.setDefaultTimeout(5000)
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto(url)
  await page.locator('.cm-content').waitFor()
  const enter = async text => {
    await page.click('.cm-content')
    await page.keyboard.press('ControlOrMeta+a')
    await page.keyboard.insertText(text)
  }
  const modal = page.locator('#report[open]')
  const open = async count => {
    await page.getByRole('button', { name: '校对报告', exact: true }).click()
    await modal.waitFor()
    check(await modal.locator('#report-count').innerText() === '共 ' + count + ' 条建议', 'Wrong preview total')
    check(!sensitive.test(await modal.evaluate(el => el.outerHTML)), 'Preview contains draft data')
    check(await modal.evaluate(el => el.clientWidth >= el.scrollWidth), 'Report overflow')
  }
  const close = async () => {
    await page.keyboard.press('Escape')
    await modal.waitFor({ state: 'hidden' })
    check(await page.locator('#open-report').evaluate(el => el === document.activeElement), 'Focus lost on close')
  }
  const sensitive = /MOCK|839461|又再次|众所周知|\.md|\.txt|example\.invalid/
  const download = async (trigger, filename) => {
    const pending = page.waitForEvent('download')
    await trigger()
    const file = await pending
    check(file.suggestedFilename() === filename, 'Unexpected download name')
    const stream = await file.createReadStream()
    let data = ''
    for await (const part of stream.setEncoding('utf8')) data += part
    return data
  }
  const saveShortcut = () => page.keyboard.press('ControlOrMeta+s')
  const readReport = async (count, trigger = () => modal.getByRole('button', { name: '下载 JSON 报告' }).click()) => {
    const data = await download(trigger, 'antislop-report.json')
    check(!sensitive.test(data) && !/[\\/]/.test(data), 'Download contains draft data')
    const result = JSON.parse(data)
    check(Object.keys(result).join() === 'input,issues' && result.input === 1, 'Unexpected metadata')
    check(result.issues.length === count, 'Wrong download total')
    for (const item of result.issues) {
      check(Object.keys(item).join() === 'id,category,line,column,from,to,reason,advice', 'Unexpected fields')
      check(item.reason && item.advice && item.to > item.from, 'Missing explanation or position')
    }
    return result.issues
  }

  const repeated = '合成段落 MOCK-DUP。'
  const draft = ['# MOCK-TITLE', '众所周知，MOCK-INTRO。', '🐈我等了大约839461分钟左右。',
    '我又再次回家。', repeated.repeat(2), '多措并举。', '[MOCK-LINK](https://example.invalid/MOCK-PATH)'].join('\n')
  await enter(draft)
  await page.click('#filename')
  await page.click('#rename')
  await page.fill('#value', 'MOCK-NAME')
  await page.click('#edit-form .ink')
  await page.getByText('已保存到本机', { exact: true }).waitFor()
  const saved = () => page.evaluate(() => localStorage.getItem('antislop.draft.v1'))
  const before = await saved()
  check(before?.includes('MOCK-NAME.md'), 'Missing test name')
  await page.click('.filter.redundant')
  await open(5)
  const rows = await readReport(5)
  check(rows[1].line === 3 && rows[1].column === 6 && rows[1].from === draft.indexOf('大约'), 'Bad UTF-16 position')
  check(rows[3].id === 'same-sentence', 'Repeated sentence missing')
  check(JSON.stringify(await readReport(5, saveShortcut)) === JSON.stringify(rows), 'Shortcut changed report')
  check(before === await saved(), 'Report changed saved draft')
  await modal.locator('.report-position').nth(3).click()
  check(await page.locator('.issue.current').innerText() === repeated, 'Jump did not clear the sidebar filter')
  check(await download(saveShortcut, 'MOCK-NAME.md') === draft, 'Markdown export changed outside preview')
  await page.click('.ignore')
  await page.click('#settings')
  await page.locator('#rules .vague input').uncheck()
  await page.click('#preferences .close')
  await open(3)
  const remaining = await readReport(3)
  check(remaining.every(row => row.category !== 'vague' && row.category !== 'rhythm'), 'Inactive matches exported')
  await close()
  await page.click('#undo')
  await open(4)
  check((await readReport(4)).at(-1).id === 'same-sentence', 'Undo lost ignored item')
  await close()
  await page.click('#redo')
  await page.click('#filename')
  await page.click('#new')
  await open(0)
  await readReport(0)
  await close()
  await page.click('#undo')
  await open(3)
  check(JSON.stringify(await readReport(3)) === JSON.stringify(remaining), 'Undo file switch changed report')
  await close()

  await page.setViewportSize({ width: 360, height: 640 })
  await enter('MOCK-CLEAN。雨停了。')
  await open(0)
  check(await modal.locator('#report-empty').isVisible(), 'Clean report missing empty state')
  await readReport(0)
  await close()
  const long = Array.from({ length: 95 }, (_, i) => 'MOCK-LONG-' + i + ' 又再次回家。').join('\n')
  await enter(long)
  await open(95)
  check(await modal.locator('li').count() < 95, 'Long preview not paged')
  const all = await readReport(95)
  check(all.at(-1).from === long.lastIndexOf('又再次'), 'Last match position is wrong')
  await modal.locator('#report-more').click()
  await modal.locator('#report-more').click()
  check(await modal.locator('li').count() === 95, 'Rows lost between pages')
  await modal.locator('.report-position').last().click()
  await page.locator('#inspector.open .expanded').waitFor()
  check(await page.locator('.issue.current').getAttribute('data-offset') ===
    String(all.at(-1).from), 'Mobile jump lost target')
  await page.click('#settings')
  for (const toggle of await page.locator('#rules input').all()) await toggle.uncheck()
  await page.click('#preferences .close')
  await open(0)
  check((await modal.locator('#report-empty').innerText()).includes('关闭'), 'Disabled rules look like clean prose')
  await readReport(0)
  await close()
  check(!problems.length, problems.join('\n'))
  return 'Report privacy, JSON downloads, settings, history, clean draft, pagination and mobile navigation passed'
}

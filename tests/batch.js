// Playwright CLI run-code --filename=tests/batch.js in a fresh, temporary Chromium session.
async page => {
  const url = page.url()
  if (!/^http:\/\/127\.0\.0\.1:\d+\/$/.test(url)) throw new Error('Use an isolated loopback preview')
  const problems = []
  const check = (ok, message) => { if (!ok) throw new Error(message) }
  page.on('pageerror', () => problems.push('Uncaught browser error'))
  page.on('request', request => {
    if (!request.url().startsWith(url)) problems.push('Unexpected external request')
  })
  page.setDefaultTimeout(5000)
  await page.setViewportSize({ width: 1366, height: 820 })
  await page.goto(url)
  await page.locator('.cm-content').waitFor()
  const enter = async text => {
    await page.click('#filename')
    await page.click('#new')
    await page.keyboard.insertText(text)
  }
  const saved = async () => {
    await page.getByText('已保存到本机', { exact: true }).waitFor()
    return page.evaluate(() => JSON.parse(localStorage.getItem('antislop.draft.v1')))
  }
  const boxes = page.locator('#batch-items input')
  const apply = page.locator('#batch-apply')
  const open = async count => {
    await page.click('#open-batch')
    await page.locator('#batch[open]').waitFor()
    check(await boxes.count() === count, 'Wrong number of preview rows')
    check(await apply.isDisabled() && !await page.locator('#batch input:checked').count(), 'New preview has pending selections')
    check(await page.locator('#batch').evaluate(el => el.scrollWidth <= el.clientWidth), 'Dialog overflow')
  }
  const closed = async () => {
    await page.locator('#batch[open]').waitFor({ state: 'detached' })
    await page.waitForFunction(() => !document.querySelector('#batch-items').childElementCount)
    check(await page.locator('#open-batch').evaluate(el => el === document.activeElement), 'Focus not restored')
  }

  const original = ['# MOCK-TITLE', '众所周知，甲又再次回来。', '猫又再次出现。',
    '🐈我等了大约839461分钟左右。', '多措并举。', '> 乙又再次敲门。'].join('\n')
  await enter(original)
  await page.click('.filter.opening')
  await open(0)
  check(await page.locator('#batch-empty').isVisible(), 'Empty category unexplained')
  await page.keyboard.press('Escape')
  await closed()
  await page.click('.filter.redundant')
  await page.click('.ignore')
  const before = await saved()
  await open(2)
  const preview = page.locator('#batch-items')
  check(await preview.locator('del').first().innerText() === '又再次', 'Missing original')
  check(await preview.locator('ins').last().innerText() === '大约839461分钟', 'Missing replacement')
  check((await preview.innerText()).includes('第 3 行'), 'Wrong occurrence after ignoring')
  await page.check('#batch-all')
  await boxes.first().uncheck()
  check(await page.locator('#batch-all').evaluate(el => el.indeterminate), 'Mixed state missing')
  check(JSON.stringify(await saved()) === JSON.stringify(before), 'Preview changed saved draft')
  await page.click('#batch-cancel')
  await closed()
  await open(2)
  await boxes.last().check()
  await boxes.first().check()
  await apply.click()
  await closed()
  const edited = original.replace('猫又再次', '猫再次').replace('分钟左右', '分钟')
  check((await saved()).content === edited, 'Wrong batch result')
  await page.keyboard.press('ControlOrMeta+z')
  check(JSON.stringify(await saved()) === JSON.stringify(before), 'One undo did not restore draft and ignores')
  check(await page.locator('.filter.redundant').getAttribute('aria-pressed') === 'true', 'Lost filter')
  await page.click('#open-report')
  const pending = page.waitForEvent('download')
  await page.click('#download-report')
  const stream = await (await pending).createReadStream()
  let data = ''
  for await (const part of stream.setEncoding('utf8')) data += part
  check(JSON.parse(data).issues.length === 4 && !/MOCK|839461|又再次|replacement/.test(data), 'Report leak or wrong scope')
  await page.keyboard.press('Escape')
  await page.click('#redo')
  check((await saved()).content === edited, 'Redo lost batch')

  const markup = '甲<img src=x>又再次</div>发言。'
  await enter(markup)
  await open(1)
  check((await preview.innerText()).includes('<img src=x>') && !await preview.locator('img').count(), 'Rendered untrusted HTML')
  await page.check('#batch-all')
  await apply.click()
  check((await saved()).content === markup.replace('又再次', '再次'), 'Changed surrounding markup')

  // Check the actual rendered text and backgrounds, including the selected
  // tint, hover and their combination. The preview uses opaque sRGB colors.
  await enter('甲又再次回头。乙进行了讨论。丙等了大约十分钟左右。')
  const rows = preview.locator('label')
  for (const width of [1440, 320]) {
    await page.setViewportSize({ width, height: width === 320 ? 568 : 900 })
    await open(3)
    await page.check('#batch-all')
    await boxes.nth(1).uncheck()
    for (const hover of [1, 0]) {
      await rows.nth(hover).hover()
      await rows.evaluateAll(labels => {
        const luminance = color => color.match(/\d+/g).slice(0, 3).reduce((sum, channel, i) => {
          const c = channel / 255
          return sum + [0.2126, 0.7152, 0.0722][i] * (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
        }, 0)
        for (const label of labels) {
          for (const el of label.querySelectorAll('.kind, .batch-position, .batch-diff, del, ins, .diff-arrow')) {
            let bg = el
            while (getComputedStyle(bg).backgroundColor === 'rgba(0, 0, 0, 0)') bg = bg.parentElement
            const a = luminance(getComputedStyle(el).color)
            const b = luminance(getComputedStyle(bg).backgroundColor)
            const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
            if (ratio < 4.5) throw new Error((el.className || el.tagName) + ' contrast ' + ratio)
          }
        }
      })
    }
    await page.keyboard.press('Escape')
    await closed()
    check(!await page.locator('#batch-count').textContent(), 'Escape left old selection count')
  }

  // Race a new preview against the old dialog's queued native close event.
  await open(3)
  await page.check('#batch-all')
  await page.evaluate(() => new Promise(resolve => {
    const modal = document.querySelector('#batch')
    modal.addEventListener('close', () => resolve(), { once: true })
    document.querySelector('#batch-cancel').click()
    document.querySelector('#open-batch').click()
  }))
  check(await boxes.count() === 3 && !await page.locator('#batch input:checked').count() &&
    await apply.isDisabled(), 'Fast reopen lost rows or reused selections')
  await page.keyboard.press('Escape')
  await closed()

  await page.setViewportSize({ width: 320, height: 568 })
  const long = Array.from({ length: 97 }, (_, i) => i + '号又再次到站。').join('\n')
  await enter(long)
  await open(24)
  await boxes.first().check()
  await page.click('#batch-next')
  await boxes.first().check()
  await page.click('#batch-prev')
  check(await boxes.first().isChecked(), 'Page change lost selection')
  await apply.click()
  check((await saved()).content === long.replace('0号又', '0号').replace('24号又', '24号'), 'Applied unchecked rows')
  await page.click('#undo')
  await open(24)
  await page.check('#batch-all')
  check((await page.locator('#batch-count').innerText()).includes('97'), 'Select all only selected one page')
  await apply.click()
  check((await saved()).content === long.replaceAll('又再次', '再次'), 'Cross-page replacement failed')
  await page.click('#undo')
  check((await saved()).content === long, 'Long draft not restored')

  // Exercise the editor paste path without reading or writing the OS clipboard.
  const large = Array.from({ length: 20000 }, (_, i) => i + '号又再次进行了讨论。').join('\n')
  await page.click('#filename')
  await page.click('#new')
  await page.locator('.cm-content').evaluate((el, text) => {
    const data = new DataTransfer()
    data.setData('text/plain', text)
    el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))
  }, large)
  await open(24)
  await page.check('#batch-all')
  check((await page.locator('#batch-count').innerText()).includes('40000'), 'Incomplete large selection')
  check(await page.locator('#batch-page').evaluate(el => el.clientHeight < 24), 'Wrapped page number')
  await apply.click()
  check((await saved()).content === large.replaceAll('又再次进行了讨论', '再次讨论了'), 'Large batch incomplete')
  await page.click('#undo')
  check((await saved()).content === large, 'Large paste and batch merged in undo history')

  await page.setViewportSize({ width: 1280, height: 760 })
  await enter('又再次抬头。')
  const session = await page.context().newCDPSession(page)
  await session.send('Input.imeSetComposition', { text: '候选', selectionStart: 2, selectionEnd: 2 })
  await page.evaluate(() => document.querySelector('#open-batch').click())
  check(!await page.locator('#batch').isVisible(), 'Preview opened with uncommitted input')
  await session.send('Input.insertText', { text: '确认。' })
  await session.detach()
  await open(1)
  check((await preview.innerText()).includes('确认。'), 'Missing committed text')
  await page.keyboard.press('Escape')
  await closed()
  check(!problems.length, problems.join(', '))
  return 'Batch preview, contrast, reopen, privacy, filtering, undo/redo, plain text, pagination and IME passed'
}

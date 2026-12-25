// Run with Playwright CLI run-code --filename=tests/editing.js in a fresh Chromium session.
async page => {
  if (!/^http:\/\/127\.0\.0\.1:\d+\/$/.test(page.url())) throw new Error('Use an isolated loopback preview')
  page.setDefaultTimeout(5000)
  const failures = []
  const check = (ok, label) => { if (!ok) failures.push(label) }
  page.on('pageerror', () => failures.push('Uncaught page error'))
  const body = () => page.locator('.cm-content').innerText()
  const newDraft = async text => {
    await page.click('#filename')
    await page.click('#new')
    await page.keyboard.insertText(text)
  }

  // Generate an actual browser composition so a native historyUndo can fire.
  const session = await page.context().newCDPSession(page)
  const committed = '屋檐下的雨停了。'
  await newDraft(committed)
  await session.send('Input.imeSetComposition', { text: '候选', selectionStart: 2, selectionEnd: 2 })
  check(await body() === committed + '候选', 'Missing candidate')
  await page.keyboard.press('ControlOrMeta+z')
  check(await body() === committed + '候选', 'Undo removed text during composition')
  await session.send('Input.insertText', { text: '天晴了。' })
  await session.detach()
  const final = committed + '天晴了。'
  check(await body() === final, 'Lost committed text')
  await page.keyboard.press('ControlOrMeta+z')
  check(await body() !== final, 'Undo stayed blocked after composition')
  await page.keyboard.press('ControlOrMeta+Shift+z')
  check(await body() === final, 'Redo failed after composition')

  // Delay just the file read. The editor stays interactive until it resolves.
  const incoming = '又再次推开乙稿里的门。'
  for (const action of ['rewrite', 'rename', 'settings', 'report', 'batch']) {
    await newDraft('又再次移动甲稿里的椅子。')
    if (action === 'rename' || action === 'settings') await page.click('.ignore')
    await page.evaluate(text => {
      const file = new File([text], '乙稿.md')
      const bytes = file.arrayBuffer()
      file.arrayBuffer = () => new Promise(resolve => { window.finishRead = () => resolve(bytes) })
      const transfer = new DataTransfer()
      transfer.items.add(file)
      const input = document.querySelector('#upload')
      input.files = transfer.files
      input.dispatchEvent(new Event('change', { bubbles: true }))
    }, incoming)
    if (action === 'rewrite') {
      await page.click('.customize')
      await page.fill('#value', '仅用于甲稿')
    } else if (action === 'rename') {
      await page.click('#filename')
      await page.click('#rename')
      await page.fill('#value', '甲稿新名')
    } else if (action === 'batch') {
      await page.click('#open-batch')
      await page.check('#batch-all')
    } else {
      await page.click(action === 'settings' ? '#settings' : '#open-report')
    }
    await page.locator('dialog[open]').waitFor()
    await page.evaluate(() => window.finishRead())
    await page.waitForFunction(() => document.querySelector('#filename span').textContent === '乙稿.md')
    check(!await page.locator('dialog[open]').count(), 'Stale dialog after import: ' + action)
    if (action === 'batch') {
      check(!await page.locator('#batch-items li').count(), 'Old draft left in batch preview')
      check(await page.locator('#batch-apply').isDisabled(), 'Stale batch could still be applied')
    }
    if (await page.locator('#edit-dialog').isVisible()) await page.click('#edit-form .ink')
    if (await page.locator('dialog[open]').count()) await page.keyboard.press('Escape')
    check(await body() === incoming, 'Rewrite leaked into new draft')
    check(await page.locator('#filename span').innerText() === '乙稿.md', 'Rename leaked into new draft')
    check(await page.locator('#count').innerText() === '1', 'Ignored match leaked into new draft')
    await page.click('#open-report')
    check(await page.locator('#report-items li').count() === 1, 'Report uses stale matches')
    await page.keyboard.press('Escape')
  }
  if (failures.length) throw new Error(failures.join(', '))
  return 'Composition, undo/redo, pending import, rewrite, rename, ignored match and report checks passed'
}

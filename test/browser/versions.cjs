/** 比較版本與翻車檢查：存一個版本 → 改車 → 並排看差值 → 換回 → 復原；展開整車資訊看得到翻車檢查。桌機與手機。 */
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright'); const assert = require('node:assert/strict');
(async () => {
  const b = await chromium.launch(process.env.CHROMIUM ? { args: ['--use-gl=swiftshader'] } : { channel: 'msedge' });
  try { for (const width of [1320, 390]) {
    const phone = width < 500, p = await (await b.newContext({ viewport: { width, height: phone ? 844 : 900 }, isMobile: phone, hasTouch: phone })).newPage(), errors = []; p.setDefaultTimeout(90000); p.on('pageerror', e => errors.push(e.message)); p.on('dialog', d => d.accept());
    const idle = async () => { await p.waitForTimeout(300); await p.waitForFunction(() => !document.querySelector('.mr-busy')); await p.waitForTimeout(500); }, parts = () => p.evaluate(async () => (await import('/js/blocks/state.js')).S.comps.length), d = p.locator('dialog[open]'), row = async name => d.locator('tr', { hasText: name }).locator('td,th').allTextContents();
    await p.goto(`${process.env.TEST_URL || 'http://127.0.0.1:8000'}/blocks.html`); await p.waitForFunction(() => window.blocks); await p.evaluate(() => window.blocks.openRobot()); await p.waitForSelector('#stagePanel'); await p.evaluate(async () => (await import('/js/blocks/my-robot-ui.js')).addSlot('arm'));
    await p.evaluate(() => window.blocks.stage(2, 'chassis')); await p.locator('[data-module=four-wheel-box-chassis]').click(); await idle(); const bare = await parts();
    await p.evaluate(() => window.blocks.openVersions()); await d.waitFor(); await d.getByRole('button', { name: '存成版本' }).click(); assert.match(await d.innerText(), /版本 1/); await p.keyboard.press('Escape');
    await p.evaluate(() => window.blocks.stage(2, 'arm')); await p.locator('[data-module=swap-tool-arm]').click(); await p.waitForFunction(() => document.querySelector('#stagePanel .sg-go')?.textContent === '放這裡'); await p.locator('#stagePanel .sg-go').click(); await idle(); const full = await parts(); assert.ok(full > bare);
    await p.evaluate(() => window.blocks.stage(3)); await p.waitForTimeout(1200); await p.locator('.machine-summary summary').click(); await p.waitForFunction(() => /重心離輪子外緣還有|會往/.test(document.querySelector('.machine-summary').textContent)); await p.locator('.machine-summary summary').click();
    await p.evaluate(() => window.blocks.openVersions()); await d.waitFor(); const servo = await row('舵機'); assert.deepEqual(servo.slice(1), ['0', '1', '+1']); assert.match((await row('重量'))[3], /^\+/); assert.ok(await d.evaluate(e => e.scrollWidth <= e.clientWidth), '不用左右捲'); if (process.env.SHOT_DIR) await p.screenshot({ path: `${process.env.SHOT_DIR}/versions-${width}.png` });
    await d.getByRole('button', { name: '換回這個版本' }).click(); await p.waitForTimeout(900); assert.equal(await parts(), bare, '換回存的版本'); await p.evaluate(() => window.blocks.undo()); await p.waitForTimeout(700); assert.equal(await parts(), full, '換回可以復原'); assert.deepEqual(errors, []); console.log(`PASS versions ${width}`); await p.context().close();
  } } finally { await b.close(); }
})().catch(e => { console.error(e); process.exit(1); });

/** 組立那一步的「馬達夠不夠力」：放手臂 → 填夾著的重量 → 變成不夠力並說明 → 清掉；桌機與手機。 */
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright'); const assert = require('node:assert/strict');
(async () => {
  const b = await chromium.launch(process.env.CHROMIUM ? { args: ['--use-gl=swiftshader'] } : { channel: 'msedge' });
  try { for (const width of [1320, 390]) {
    const phone = width < 500, p = await (await b.newContext({ viewport: { width, height: phone ? 844 : 900 }, isMobile: phone, hasTouch: phone })).newPage(), errors = []; p.setDefaultTimeout(90000); p.on('pageerror', e => errors.push(e.message));
    const idle = async () => { await p.waitForTimeout(250); await p.waitForFunction(() => !document.querySelector('.mr-busy')); await p.waitForTimeout(400); }, go = p.locator('#stagePanel .sg-go'), level = v => p.waitForFunction(v => document.querySelector(`#loadCheck [data-load=${v}]`), v), fill = async v => { const i = p.locator('[data-key=load]'); await i.fill(v); await i.press('Enter'); };
    await p.goto(`${process.env.TEST_URL || 'http://127.0.0.1:8000'}/blocks.html`); await p.waitForFunction(() => window.blocks); await p.evaluate(() => window.blocks.openRobot()); await p.waitForSelector('#stagePanel'); await p.evaluate(async () => (await import('/js/blocks/my-robot-ui.js')).addSlot('arm'));
    await p.evaluate(() => window.blocks.stage(2, 'chassis')); await p.locator('.sg-card').first().click(); await idle(); await p.evaluate(() => window.blocks.stage(3)); await p.waitForTimeout(1200); assert.equal(await p.locator('#loadCheck').count(), 0, '沒有會動的機構就不顯示');
    await p.evaluate(() => window.blocks.stage(2, 'arm')); await p.locator('[data-module=swap-tool-arm]').click(); await p.waitForFunction(() => document.querySelector('#stagePanel .sg-go')?.textContent === '放這裡'); await go.click(); await p.waitForTimeout(300); await idle();
    await p.evaluate(() => window.blocks.stage(3)); await level('green'); await fill('1500'); await level('red'); assert.match(await p.locator('#loadCheck [data-load=red]').textContent(), /舉不動|太吃力/); assert.equal(await p.evaluate(async () => (await import('/js/blocks/state.js')).S.topo.robot.props.loadG), 1500);
    if (process.env.SHOT_DIR) { await p.locator('#loadCheck').scrollIntoViewIfNeeded(); await p.screenshot({ path: `${process.env.SHOT_DIR}/load-${width}.png` }); }
    await fill(''); await level('green'); assert.deepEqual(errors, []); console.log(`PASS load-check ${width}`); await p.context().close();
  } } finally { await b.close(); }
})().catch(e => { console.error(e); process.exit(1); });

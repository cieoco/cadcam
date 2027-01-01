/** 機構說明：專案選單打開 → 看到文字 → 點一行，3D 那個零件亮起來 → 複製 → 關閉；只看不改作品。桌機與手機。規格見 docs/SDD-MECH-LANG.md，只能增加、不能放寬。 */
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright'), assert = require('node:assert/strict');
const shots = process.env.SHOT_DIR;
(async () => {
  const b = await chromium.launch(process.env.CHROMIUM ? { args: ['--use-gl=swiftshader'] } : { channel: 'msedge' });
  try { for (const width of [1320, 390]) {
    const phone = width < 500, p = await (await b.newContext({ viewport: { width, height: phone ? 844 : 900 }, isMobile: phone, hasTouch: phone })).newPage(), errors = []; p.setDefaultTimeout(60000); p.on('pageerror', e => errors.push(e.message));
    const idle = async () => { await p.waitForTimeout(400); await p.waitForFunction(() => !document.querySelector('.mr-busy')); await p.waitForTimeout(700); };
    await p.goto(`${process.env.TEST_URL || 'http://127.0.0.1:8000'}/blocks.html`); await p.waitForFunction(() => window.blocks); await p.evaluate(() => window.blocks.openRobot()); await p.waitForSelector('#stagePanel');
    await p.evaluate(() => window.blocks.stage(2, 'chassis')); await p.locator('[data-module=four-wheel-box-chassis]').first().click(); await idle();
    await p.evaluate(async () => (await import('/js/blocks/my-robot-ui.js')).addSlot('arm')); await p.evaluate(() => window.blocks.stage(2, 'arm')); await p.locator('#stagePanel [data-module=swap-tool-arm]').first().click();
    await p.waitForFunction(() => /放這裡/.test(document.querySelector('#stagePanel .sg-go')?.textContent || '')); await p.locator('#stagePanel .sg-go').click(); await idle();
    const state = () => p.evaluate(async () => { const { S } = await import('/js/blocks/state.js'); return JSON.stringify([S.comps, S.modules, S.undoStack.length]); }), was = await state();
    await p.evaluate(() => window.blocks.openMech()); const d = p.locator('#mechText'); await d.waitFor(); const text = await d.innerText();
    assert.match(text, /M5 舵機 -60~60度/); assert.match(text, /轉軸在/); assert.doesNotMatch(text, /Blank\d|Mod\d|undefined/);
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth), false); if (shots) await p.screenshot({ path: `${shots}/mech-${width}.png` });
    const row = d.locator('[data-parts]').filter({ hasText: '帶動' }).filter({ hasText: 'M5' }).first(); await row.click(); assert.equal(await row.getAttribute('aria-pressed'), 'true'); await p.waitForTimeout(600); if (shots) await p.screenshot({ path: `${shots}/mech-pick-${width}.png` });
    const copy = d.locator('[data-act=copy]'); assert.ok(await copy.evaluate(e => e.getBoundingClientRect().height >= 44)); await d.locator('[data-act=close]').click(); await d.waitFor({ state: 'hidden' });
    assert.equal(await state(), was, '只看，不改作品'); assert.deepEqual(errors, []); console.log('PASS mech-text', width); await p.context().close();
  } } finally { await b.close(); }
})().catch(e => { console.error(e); process.exit(1); });

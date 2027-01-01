// 四輪雙層底盤改大小：填數字 → 組立 → 尺寸對、機構還在、一次復原；太小時說明並維持原樣（docs/SDD-ROBOT-MODULE-SPACE.md）
const assert = require('node:assert/strict'), { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const base = process.env.TEST_URL || 'http://127.0.0.1:8000', shots = process.env.SHOT_DIR;
(async () => {
  const b = await chromium.launch(process.env.CHROMIUM ? { args: ['--use-gl=swiftshader'] } : { channel: 'msedge' });
  try { for (const width of process.env.WIDTH ? [Number(process.env.WIDTH)] : [1320, 390]) {
    const phone = width < 500, p = await (await b.newContext({ viewport: { width, height: phone ? 844 : 900 }, isMobile: phone, hasTouch: phone })).newPage(), errors = []; p.setDefaultTimeout(60000); p.on('pageerror', e => errors.push(e.message));
    const idle = async () => { await p.waitForTimeout(500); await p.waitForFunction(() => !document.querySelector('.mr-busy')); await p.waitForTimeout(900); };
    const size = () => p.evaluate(async () => { const { S } = await import('/js/blocks/state.js'), { readSpace } = await import('/js/blocks/robot-space.js'), { workNow } = await import('/js/blocks/my-robot-ui.js'); const c = readSpace(workNow(), S.topo.robot).ch; return [c.A, c.B, S.modules.length]; });
    await p.goto(base + '/blocks.html'); await p.waitForFunction(() => window.blocks); await p.evaluate(() => window.blocks.openRobot()); await p.waitForSelector('#stagePanel');
    await p.evaluate(() => window.blocks.stage(2, 'chassis')); await p.locator('[data-module=four-wheel-chassis]').first().click(); await idle();
    await p.evaluate(async () => (await import('/js/blocks/my-robot-ui.js')).addSlot('arm')); await p.evaluate(() => window.blocks.stage(2, 'arm')); await p.locator('#stagePanel [data-module=swap-tool-arm]').first().click(); await idle();
    const go = p.locator('#stagePanel .sg-go'); await p.waitForFunction(() => /放這裡/.test(document.querySelector('#stagePanel .sg-go')?.textContent || '')); await go.click(); await idle();
    const was = await size(); await p.evaluate(() => window.blocks.stage(2, 'chassis')); await p.waitForTimeout(600);
    const open = async () => { const more = p.getByRole('button', { name: /改尺寸|改車體大小/ }).first(); if (!await more.isVisible()) await p.locator('#stagePanel summary').first().click(); await more.click(); await p.waitForTimeout(1500); await p.locator('[data-sp="chassis/cols"]').waitFor(); };
    const set = async (k, v) => { const i = p.locator(`[data-sp="chassis/${k}"]`); await i.fill(String(v)); await i.press('Enter'); await p.waitForTimeout(700); };
    await open(); await set('cols', was[0] + 32); await set('rows', was[1] + 16); if (shots) await p.screenshot({ path: `${shots}/chassis-${width}.png` });
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth), false); await p.getByRole('button', { name: '組立', exact: true }).last().click(); await idle();
    assert.deepEqual((await size()).slice(0, 2), [was[0] + 32, was[1] + 16]); assert.ok((await size())[2] >= was[2], '機構還在'); if (shots) await p.screenshot({ path: `${shots}/chassis-done-${width}.png` });
    await p.evaluate(() => window.blocks.undo()); await p.waitForTimeout(1200); assert.deepEqual(await size(), was, '一次復原');
    await p.evaluate(() => window.blocks.stage(2, 'chassis')); await p.waitForTimeout(600); await open(); await set('cols', 90); assert.deepEqual(await size(), was, '太小：說明並維持原樣');
    assert.deepEqual(errors, []); console.log('PASS chassis-size', width); await p.context().close();
  } } finally { await b.close(); }
})().catch(e => { console.error(e); process.exit(1); });

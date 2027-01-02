/** 角碼生成器：選形狀、角度、孔數，看到立體預覽，下載 STL；手機不左右捲。規格見 docs/SDD-MECH-LANG.md「角碼生成器」，只能增加、不能放寬。 */
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright'), assert = require('node:assert/strict'), fs = require('node:fs');
(async () => {
  const b = await chromium.launch(process.env.CHROMIUM ? { args: ['--use-gl=swiftshader'] } : { channel: 'msedge' });
  try { for (const width of [1320, 390]) {
    const phone = width < 500, p = await b.newPage({ viewport: { width, height: phone ? 844 : 900 }, isMobile: phone, hasTouch: phone, acceptDownloads: true }), errors = []; p.on('pageerror', e => errors.push(e.message)); p.setDefaultTimeout(60000); const hit = l => phone ? l.tap() : l.click();
    await p.goto(`${process.env.TEST_URL || 'http://127.0.0.1:8000'}/blocks.html`); await p.waitForFunction(() => window.blocks); await p.evaluate(() => window.blocks.openBracketMaker()); const d = p.locator('#bracketMaker'); await d.waitFor();
    assert.ok(await d.locator('[data-shape]').count() >= 4, '四種形狀'); assert.ok(await d.locator('[data-angle]').count() >= 5, '常用角度快選'); await hit(d.locator('[data-angle="75"]')); assert.equal(await d.locator('[name=angle]').inputValue(), '75'); assert.ok(await d.locator('canvas').isVisible(), '立體預覽');
    await d.locator('[name=angle]').fill('10'); await d.locator('[name=angle]').blur(); await p.waitForTimeout(300); assert.match(await d.innerText(), /30.*150/, '超出範圍說原因'); assert.equal(await d.locator('[data-act=stl]').isDisabled(), true); await hit(d.locator('[data-angle="75"]')); await p.waitForTimeout(600);
    for (const e of await d.locator('button:visible').all()) assert.ok((await e.boundingBox()).height >= 43.5, '按鈕至少 44 px'); assert.equal(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, '不左右捲'); if (process.env.SHOT_DIR) await p.screenshot({ path: `${process.env.SHOT_DIR}/bracket-maker-${width}.png` });
    const [file] = await Promise.all([p.waitForEvent('download'), hit(d.locator('[data-act=stl]'))]); assert.match(file.suggestedFilename(), /75.*\.stl$/); assert.ok(fs.statSync(await file.path()).size > 1000); assert.deepEqual(errors, []); console.log('PASS bracket-maker', width); await p.close();
  } } finally { await b.close(); }
})().catch(e => { console.error(e); process.exit(1); });

/** 機構說明：貼上文字 → 驗算六關 → 放進作品 → 一次復原；寫錯說第幾行。桌機與手機。規格見 docs/SDD-MECH-LANG.md，只能增加、不能放寬。 */
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright'), assert = require('node:assert/strict'), fs = require('node:fs');
const shots = process.env.SHOT_DIR, text = fs.readFileSync('library/crank-rocker-sweeper.mech.txt', 'utf8');
(async () => {
  const b = await chromium.launch(process.env.CHROMIUM ? { args: ['--use-gl=swiftshader'] } : { channel: 'msedge' });
  try { for (const width of [1320, 390]) {
    const phone = width < 500, p = await (await b.newContext({ viewport: { width, height: phone ? 844 : 900 }, isMobile: phone, hasTouch: phone })).newPage(), errors = []; p.setDefaultTimeout(60000); p.on('pageerror', e => errors.push(e.message)); p.on('dialog', d => d.accept());
    await p.goto(`${process.env.TEST_URL || 'http://127.0.0.1:8000'}/blocks.html`); await p.waitForFunction(() => window.blocks); const count = () => p.evaluate(async () => (await import('/js/blocks/state.js')).S.comps.length), was = await count();
    await p.evaluate(() => window.blocks.openMech()); const d = p.locator('#mechText'); await d.waitFor(); await d.locator('[data-act=write]').click(); const box = d.locator('#mechWrite'); await box.waitFor();
    await box.fill(text.replace('轉軸在', '黏在')); await d.locator('[data-act=check]').click(); await d.locator('[data-error]').waitFor(); assert.match(await d.locator('[data-error]').innerText(), /第 ?\d+ ?行/); assert.equal(await d.locator('[data-act=use]').isEnabled().catch(() => false), false, '寫錯不能放進作品');
    const gate = fs.readFileSync('library/twin-gate.mech.txt', 'utf8');
    await box.fill(gate.replace('閘門座板(16,7) 轉軸在 右門(3)', ''));
    await d.locator('[data-act=check]').click();
    assert.match(await d.locator('[data-gate="5"][data-state=fail]').innerText(), /右門/);
    assert.ok(await d.locator('[data-act=use]').isDisabled(), '漏接轉軸不能放進作品');
    assert.equal(await count(), was, '驗算失敗不改作品');
    await box.fill(text); await d.locator('[data-act=check]').click(); await d.locator('[data-gate="6"]').waitFor(); assert.equal(await d.locator('[data-gate]').count(), 6); assert.equal(await d.locator('[data-gate][data-state=fail]').count(), 0); assert.equal(await count(), was, '驗算時不改作品');
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth), false); const use = d.locator('[data-act=use]'); assert.ok(await use.evaluate(e => e.getBoundingClientRect().height >= 44)); if (shots) await p.screenshot({ path: `${shots}/mech-write-${width}.png` });
    await use.click(); await p.waitForFunction(async n => true, was); await p.waitForTimeout(1500); assert.ok(await count() >= 4, '放進作品'); if (shots) await p.screenshot({ path: `${shots}/mech-write-done-${width}.png` });
    await p.evaluate(() => window.blocks.undo()); await p.waitForTimeout(800); assert.equal(await count(), was, '一次復原'); assert.deepEqual(errors, []); console.log('PASS mech-write', width); await p.context().close();
  } } finally { await b.close(); }
})().catch(e => { console.error(e); process.exit(1); });

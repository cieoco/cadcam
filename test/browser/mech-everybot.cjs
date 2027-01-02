/** 118 板件版貼進工具：立體圖只有真的零件，不多畫 TT 馬達與底板，不誤報互撞，名稱是中文，重量合理。規格見 docs/SDD-MECH-LANG.md「118 整車」，只能增加、不能放寬。 */
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright'), assert = require('node:assert/strict'), fs = require('node:fs');
(async () => {
  const b = await chromium.launch(process.env.CHROMIUM ? { args: ['--use-gl=swiftshader'] } : { channel: 'msedge' });
  try { for (const [n, heavy] of [['three-roller-intake', 2200], ['drafts/everybot-catapult', 1100]]) {
    const p = await b.newPage({ viewport: { width: 1320, height: 900 } }), errors = []; p.on('pageerror', e => errors.push(e.message)); p.on('dialog', d => d.accept()); p.setDefaultTimeout(60000);
    await p.goto(`${process.env.TEST_URL || 'http://127.0.0.1:8000'}/blocks.html`); await p.waitForFunction(() => window.blocks); await p.evaluate(() => window.blocks.openMech()); const d = p.locator('#mechText'); await d.waitFor(); await d.locator('[data-act=write]').click();
    await d.locator('#mechWrite').fill(fs.readFileSync(`library/${n}.mech.txt`, 'utf8')); await d.locator('[data-act=check]').click(); await d.locator('[data-gate="6"]').waitFor({ timeout: 120000 }); await d.locator('[data-act=use]').click(); await p.waitForTimeout(1500);
    await p.evaluate(() => window.blocks.setMode('bench')); await p.waitForTimeout(6000); const text = await p.locator('body').innerText();
    assert.doesNotMatch(text, /撞到|有干涉/, n + '：沒有互撞就不說互撞'); assert.doesNotMatch(text, /axle-|motor-body:|Sprocket\d|Blank\d|Disk\d/, n + '：不露出程式代號');
    const g = Number(/(?:約|至少) ([\d,.]+) g/.exec(text)?.[1].replace(',', '')); assert.ok(g > 300 && g < heavy, `${n}：重量合理 ${g} g`);
    if (process.env.SHOT_DIR) await p.screenshot({ path: `${process.env.SHOT_DIR}/${n.replace('drafts/', '')}.png` }); assert.deepEqual(errors, []); console.log('PASS', n, g, 'g'); await p.close();
  } } finally { await b.close(); }
})().catch(e => { console.error(e); process.exit(1); });

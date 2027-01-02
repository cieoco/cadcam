/** 老師認可的文字範例出現在功能的機構選單，點一下裝到車上，一次復原，重開還在。桌機與手機。規格見 docs/SDD-MECH-LANG.md「範例庫進選單」，只能增加、不能放寬。 */
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright'), assert = require('node:assert/strict'), { place } = require('./_place.cjs');
const base = process.env.TEST_URL || 'http://127.0.0.1:8000', shots = process.env.SHOT_DIR;
(async () => {
  const b = await chromium.launch(process.env.CHROMIUM ? { args: ['--use-gl=swiftshader'] } : { channel: 'msedge' });
  try { for (const width of [1320, 390]) {
    const phone = width < 500, p = await b.newPage({ viewport: { width, height: phone ? 844 : 900 }, isMobile: phone, hasTouch: phone }), errors = []; p.on('pageerror', e => errors.push(e.message)); p.setDefaultTimeout(60000);
    const hit = s => phone ? p.locator(s).first().tap() : p.locator(s).first().click(), idle = async () => { await p.waitForTimeout(300); await p.locator('#stagePanel:not(.mr-busy)').waitFor(); await p.waitForTimeout(500); };
    const state = () => p.evaluate(async () => { const { S } = await import('/js/blocks/state.js'), { groupsOf } = await import('/js/blocks/my-robot.js'), ids = S.topo.robot.slots.storage || []; return { ids: groupsOf(S.modules, S.topo.robot, 'storage').length, mount: ids.some(id => S.modules.find(m => m.id === id)?.mount), comps: S.comps.length, undo: S.undoStack.length }; });
    await p.goto(base + '/blocks.html'); await p.locator('#stagePanel .sg-go').waitFor(); await hit('#stagePanel .sg-go'); await hit('[data-module=four-wheel-box-chassis]'); await idle(); await place(p); await idle();
    await hit('#stageNav [data-step="1"]'); await hit('.sg-add summary'); await hit('[data-add=storage]'); await p.waitForTimeout(600);
    const card = p.locator('#stagePanel [data-library="twin-gate.mech.txt"]'); await card.waitFor(); assert.match(await card.innerText(), /對開閘門/); assert.match(await card.innerText(), /難度/); assert.equal(await p.locator('#stagePanel [data-library="speedup-thrower.mech.txt"]').count(), 0);
    await card.scrollIntoViewIfNeeded(); if (shots) await p.screenshot({ path: `${shots}/mech-menu-${width}.png` }); assert.equal(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, '不左右捲');
    const was = await state(); await hit('#stagePanel [data-library="twin-gate.mech.txt"]'); await p.waitForFunction(async n => (await import('/js/blocks/state.js')).S.comps.length > n, was.comps); await idle(); assert.equal(await p.locator('.sg-acts [data-act=move]').innerText(), '先放旁邊', '和現成機構一樣，先看建議的位置'); await place(p); await idle(); const now = await state();
    assert.ok(now.ids === 1 && now.mount, '裝在車上，屬於這個功能'); if (shots) await p.screenshot({ path: `${shots}/mech-menu-done-${width}.png` });
    await p.waitForTimeout(1500); await p.reload(); await p.locator('#stagePanel .sg-go').waitFor(); await p.waitForTimeout(2500); assert.ok((await state()).mount, '重開還在車上');
    await hit('#stageNav [data-step="2"]'); await p.waitForTimeout(600); await hit('#stagePanel [data-module=barrier-gate]'); await idle(); await place(p); await idle(); assert.equal((await state()).ids, 1, '點別的就換掉，不會多一組');
    assert.deepEqual(errors, []); console.log('PASS mech-menu', width); await p.close();
  } } finally { await b.close(); }
})().catch(e => { console.error(e); process.exit(1); });

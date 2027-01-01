/** 直接在車上設計：立板 → 從孔拉桿 → 加末端板 → 裝舵機 → 回頭改 → 復原 → 重開；桌機用滑鼠拖，手機用手指點。全程不離開 3D。 */
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict'), fs = require('node:fs');
const base = process.env.TEST_URL || 'http://127.0.0.1:8000', dir = process.env.SHOT_DIR || 'output/own-in-car';
(async () => {
  fs.mkdirSync(dir, { recursive: true }); const b = await chromium.launch(process.env.CHROMIUM ? { args: ['--use-gl=swiftshader'] } : { channel: 'msedge' });
  try { for (const width of [1320, 390]) {
    const phone = width < 500, p = await (await b.newContext({ viewport: { width, height: phone ? 844 : 900 }, isMobile: phone, hasTouch: phone })).newPage(), errors = []; p.setDefaultTimeout(90000); p.on('pageerror', e => errors.push(e.message));
    const S = f => p.evaluate(`(async()=>{const {S}=await import('/js/blocks/state.js');const own=S.modules.find(m=>/^own-/.test(m.source||''));const mine=S.comps.filter(c=>c.moduleId===own?.id);return (${f})(S,own,mine);})()`), head = () => p.locator('#stagePanel h2').textContent(), go = p.locator('#stagePanel .sg-go'), title = t => p.waitForFunction(t => document.querySelector('#stagePanel h2')?.textContent.includes(t), t);
    const idle = async () => { await p.waitForTimeout(250); await p.waitForFunction(() => !document.querySelector('.mr-busy')); await p.waitForTimeout(500); }, spot = q => p.evaluate(q => { const s = document.getElementById('ownLines').getBoundingClientRect(), n = document.querySelector(`#ownLines ${q}`); return n && [s.left + +n.getAttribute('cx'), s.top + +n.getAttribute('cy')]; }, q), tap = ([x, y]) => phone ? p.touchscreen.tap(x, y) : p.mouse.click(x, y), shot = n => p.screenshot({ path: `${dir}/${n}-${width}.png` });
    const drag = async ([x, y], [u, v]) => { await p.mouse.move(x, y); await p.mouse.down(); await p.mouse.move((x + u) / 2, (y + v) / 2, { steps: 4 }); await p.mouse.move(u, v, { steps: 4 }); await p.mouse.up(); };
    const goText = t => p.waitForFunction(t => document.querySelector('#stagePanel .sg-go')?.textContent.includes(t), t), holeId = (u, v, n = 0) => S(`(S,o,m)=>m[${n}].holes.find(h=>h.u===${u}&&(h.v||0)===${v}).id`);
    await p.goto(`${base}/blocks.html`); await p.waitForFunction(() => window.blocks); await p.evaluate(() => window.blocks.openRobot()); await p.waitForSelector('#stagePanel');
    await p.evaluate(async () => (await import('/js/blocks/my-robot-ui.js')).addSlot('arm')); await p.evaluate(() => window.blocks.stage(2, 'chassis')); await p.locator('.sg-card').first().click(); await idle();

    // 1 立板：先看、改大小、再放
    await p.evaluate(() => window.blocks.stage(2, 'arm')); await p.locator('[data-act=own]').click(); await goText('放這裡'); await p.waitForTimeout(700); await shot('1-plate'); assert.equal(await p.locator('#ownLines [data-knob]').count(), 2, '建議的位置上有兩個把手');
    if (!phone) { const k = await spot('[data-knob=rows]'); await drag(k, [k[0], k[1] - 14]); await p.waitForTimeout(400); assert.ok(await S('(S,o,m)=>S.topo.params[m[0].r1Param]') > 48, '往上拖，板子變高'); } else { await p.locator('[data-key="own/rows"]').fill('8'); await p.locator('[data-key="own/rows"]').press('Enter'); await p.waitForTimeout(400); assert.equal(await S('(S,o,m)=>S.topo.params[m[0].r1Param]'), 56); }
    const rows = await S('(S,o,m)=>S.topo.params[m[0].r1Param]/8+1'), undo0 = await S('S=>S.undoStack.length'); await goText('放這裡'); await go.click(); await title('拉出桿子'); await idle(); await p.waitForTimeout(1200);
    assert.ok(await S('(S,o)=>!!o.mount'), '板子裝在車上'); assert.equal(await S('S=>S.undoStack.length'), undo0, '放入和裝上是同一步'); assert.equal(await p.evaluate(() => document.body.dataset.mode), 'bench', '沒有離開 3D');

    const emptyPlate = await p.evaluate(async () => ({
      work: (await import('/js/blocks/my-robot-ui.js')).workNow(),
      robot: (await import('/js/blocks/state.js')).S.topo.robot
    }));
    // 2 從孔拉桿
    const from = await spot(`[data-hole="${await holeId(56, 40)}"]`); if (!phone) await drag(from, [from[0] + 230, from[1] + 30]); else { await tap(from); await title('桿子多長'); await p.locator('[data-key="own/holes"]').fill('12'); await p.locator('[data-key="own/holes"]').press('Enter'); await shot('2-bar'); await go.click(); }
    await title('改「桿子」'); await idle(); assert.ok(await S('(S,o,m)=>m.length===2&&m[1].p1.id===m[0].holes.find(h=>h.u===56&&h.v===40).id'), '桿子用插銷接在那個孔'); await shot('2-bar-done');
    await p.locator('[data-key="own/len"]').fill('14'); await p.locator('[data-key="own/len"]').press('Enter'); await p.waitForTimeout(400); await idle(); assert.equal(await S('(S,o,m)=>S.topo.params[m[1].lenParam]'), 104, '數字改長度');

    // 3 末端板
    await p.locator('[data-tool=plate]').click(); await title('點桿子上的一個孔'); await p.waitForTimeout(500); await tap(await spot(`[data-hole="${await S('(S,o,m)=>m[1].p2.id')}"]`)); await goText('放好板子'); await shot('3-end'); await go.click(); await title('改「末端板」'); await idle(); assert.equal(await S('(S,o,m)=>m.length'), 3);

    // 4 舵機：先看建議，再確認
    await p.locator('[data-tool=mg995]').click(); await title('點一個插銷'); const pin = await S('(S,o,m)=>m[1].p1.id'); await p.waitForTimeout(400); await tap(await spot(`[data-node="${pin}"]`)); await goText('確認裝舵機'); await p.waitForTimeout(400); assert.equal(await S('(S,o,m)=>m.some(c=>c.motorMount)'), false, '還沒確認，作品沒變'); await shot('4-servo');
    assert.ok(await p.locator('#ownLines [data-knob=swing]').count(), '角度有把手'); await go.click(); await title('改「舵機」'); await idle(); assert.deepEqual(await S('(S,o,m)=>[m[1].servoStart,m[1].servoEnd,m[1].motorMount.face]'), [0, 90, 'back']); await shot('5-done');
    assert.deepEqual(await p.locator('#ownSteps button').evaluateAll(l => l.map(q => q.firstChild.textContent)), ['底板', '桿子', '末端板', '插銷', '插銷', '舵機']);

    // 5 回頭改、擋下會撞的、復原
    await p.locator('[data-key="own/to"]').fill('45'); await p.locator('[data-key="own/to"]').press('Enter'); await p.waitForTimeout(400); await idle(); assert.equal(await S('(S,o,m)=>m[1].servoEnd'), 45);
    // 兩種寬度共用剛調好的舵機，確認前不寫入，拆裝各復原一次。
    const mirrorButton = name => p.locator('#stagePanel').getByRole('button', { name, exact: true });
    const add = mirrorButton('做成左右對開'), remove = mirrorButton('拿掉對開');
    const motorStep = p.locator('#ownSteps button').filter({ hasText: /^舵機/ });
    const mirrorStep = p.locator('#ownSteps button').filter({ hasText: /^對開\s*\d/ });
    const fits = async b => { await b.waitFor(); await p.waitForTimeout(800); await b.waitFor(); const r = await b.evaluate(e => ({ height: Math.round(e.getBoundingClientRect().height * 10) / 10, over: document.documentElement.scrollWidth - innerWidth, right: Math.round(e.getBoundingClientRect().right - innerWidth) })); assert.ok(r.height >= 44 && r.over <= 0 && r.right <= 0, JSON.stringify(r)); };
    await fits(add); await add.click(); await goText('確認對開'); await fits(go);
    assert.equal(await S('(S,o,m)=>m.length'), 3, '建議還沒套用');
    await go.click(); await idle();
    assert.equal(await head(), '左右對開', await p.locator('#stagePanel').innerText());
    assert.equal(await S('(S,o,m)=>m.length'), 6); await shot('5-mirror');
    await motorStep.click(); await fits(remove);
    await mirrorStep.click(); await title('左右對開');
    assert.equal(await mirrorStep.getAttribute('aria-current'), 'step');
    await remove.click(); await idle();
    assert.equal(await S('(S,o,m)=>m.length'), 3);
    for (const n of [6, 3]) {
      await p.evaluate(() => window.blocks.undo());
      await p.waitForTimeout(600);
      assert.equal(await S('(S,o,m)=>m.length'), n, '拆裝各復原一次');
    }
    await motorStep.click(); await title('改「舵機」');
    await p.locator('[data-key="own/from"]').fill('-120'); await p.locator('[data-key="own/from"]').press('Enter'); await p.waitForTimeout(400); await idle(); assert.match(await p.locator('.sg-note.bad').textContent(), /沒有改：.*會撞到/); assert.equal(await S('(S,o,m)=>m[1].servoStart'), 0, '會撞就不改');
    await p.evaluate(() => window.blocks.undo()); await p.waitForTimeout(600); assert.equal(await S('(S,o,m)=>m[1].servoEnd'), 90, '一次復原');
    await p.locator('#ownSteps button').first().click(); await title('改「底板」'); await p.locator('[data-key="own/cols"]').fill('13'); await p.locator('[data-key="own/cols"]').press('Enter'); await p.waitForTimeout(500); await idle(); assert.deepEqual(await S('(S,o,m)=>[S.topo.params[m[0].gParam],S.topo.params[m[0].r1Param]/8+1,!!o.mount,m.length]'), [96, rows, true, 3], '改底板會重新裝好');

    // 6 太重：從「馬達夠不夠力」直接去加齒輪減速，底板自動加大；拿掉減速回到原來
    await p.evaluate(() => window.blocks.stage(3)); const load = p.locator('[data-key=load]'); await load.fill('600'); await load.press('Enter'); await p.locator('#loadCheck [data-act=gear]').click(); await title('改「舵機」'); const before = await S('(S,o,m)=>m.length');
    await p.locator('[data-key="own/teeth"]').selectOption('24'); await p.waitForTimeout(300); await idle(); await title('再帶 24 齒'); assert.match(await p.locator('.sg-note').first().textContent(), /力氣是原來的 2 倍.*底板加大到/); assert.deepEqual(await S("(S,o,m)=>[m.filter(c=>c.type==='gear').map(c=>c.teeth).join(),!!o.mount,m.length]"), ['12,24', true, before + 2]); await shot('7-gear');
    await p.evaluate(() => window.blocks.stage(3)); await p.waitForFunction(() => document.querySelector('#loadCheck [data-load]')); assert.equal(await p.locator('#loadCheck [data-load=red]').count(), 0, '減速後舉得動'); await p.evaluate(() => window.blocks.undo()); await p.waitForTimeout(700); assert.equal(await S('(S,o,m)=>m.length'), before, '加減速是一步'); await p.evaluate(() => window.blocks.redo()); await p.waitForTimeout(700); await p.evaluate(() => window.blocks.stage(2, 'arm')); await p.locator('#stagePanel').getByRole('button', { name: '繼續設計這個機構' }).click(); await title('做好了');

    // 7 試動、結束、重開
    await goText('試動看看'); await go.click(); await goText('停止模擬'); await p.waitForTimeout(1500); await go.click(); await p.waitForTimeout(500); assert.equal(await p.locator('.sg-note.bad').count(), 0, '模擬沒有互撞');
    await p.waitForTimeout(1500); await p.reload(); await p.waitForFunction(() => window.blocks); await p.waitForTimeout(1500); await p.evaluate(() => window.blocks.stage?.(2, 'arm')); await p.waitForTimeout(1500); assert.deepEqual(await S('(S,o,m)=>[m.length,!!o.mount,m.filter(c=>c.type==="gear").length]'), [5, true, 2], '重開還在');
    await p.locator('#stagePanel').getByRole('button', { name: '繼續設計這個機構' }).click(); await title('做好了'); await shot('6-again'); 
    // 8 沿用剛裝好的底板，準備 E5 的兩組孔距，實際點孔、預覽、確認和拆除。
    for (const [kind, name] of [['slide', '滑軌'], ['syringe', '針筒']]) {
      const slide = kind === 'slide';
      await p.evaluate(async ({ seed, slide }) => {
        const { apply, refresh } = await import('/js/blocks/my-robot-ui.js');
        const { resizePart, addBar, settle, isOwn } = await import('/js/blocks/own-ops.js');
        const id = seed.work.modules.find(isOwn).id, plate = seed.work.comps.find(c => c.moduleId === id);
        let r = slide ? { ok: true, work: seed.work } : resizePart(seed.work, id, plate.id, { cols: 19, rows: 13 });
        if (!r.ok) throw Error(r.reason);
        if (!slide) {
          const hole = r.work.comps.find(c => c.id === plate.id).holes.find(h => h.u === 128 && h.v === 64);
          r = addBar(r.work, id, { hostId: plate.id, holeId: hole.id, holes: 9, deg: 90 });
          if (!r.ok) throw Error(r.reason);
        }
        const s = await settle(r.work, seed.robot, 'arm', id, { redo: true });
        if (s.hit) throw Error(s.hit);
        apply(s.work, s.robot || seed.robot); refresh();
      }, { seed: emptyPlate, slide });
      await idle();
      const tool = p.locator('[data-tool=' + kind + ']');
      await fits(tool); await tool.click(); await title('點底板'); await p.waitForTimeout(600);
      const before = await S('(S,o,m)=>m.length');
      await tap(await spot('[data-hole="' + await holeId(slide ? 40 : 32, slide ? 24 : 64) + '"]'));
      if (!slide) {
        await title('點桿子');
        await tap(await spot('[data-hole="' + await S('(S,o,m)=>m[1].p2.id') + '"]'));
      }
      await goText('確認裝' + name);
      assert.equal(await S('(S,o,m)=>m.length'), before);
      if (slide) assert.match(await p.locator('.sg-note').first().textContent(), /放不下.*底板加大到 \d+ × \d+ 孔/);
      await shot('8-' + kind + '-ask');
      await go.click(); await idle(); await title('改「' + name); await shot('8-' + kind);
      await p.locator('#ownSteps button').filter({ hasText: name }).first().click();
      if (slide) {
        const length = p.locator('[data-key="own/stroke"]');
        await length.fill('48'); await length.press('Enter'); await goText('確認裝滑軌');
        await go.click(); await idle(); await title('改「滑軌');
        assert.equal(await length.inputValue(), '48');
      }
      const drop = p.locator('#stagePanel').getByRole('button', { name: '拿掉' + name });
      await fits(drop); await drop.click(); await idle();
      assert.equal(await S('(S,o,m)=>m.length'), before);
    }
    assert.deepEqual(errors, []); console.log(`PASS own-in-car ${width}`); await p.context().close();
  } } finally { await b.close(); }
})().catch(e => { console.error(e); process.exit(1); });

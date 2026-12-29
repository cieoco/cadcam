// 對齊、置中、貼齊（SDD-ROBOT-MODULE-SPACE）：結果一定能固定、不碰到別人，做不到就說差多少。
import { check, report } from './_harness.mjs';
import { startRobot } from './_robot-rig.mjs';
import { planRobot } from '../js/blocks/robot-space.js';
import { checkSpace, UNO_HOLES } from '../js/blocks/space.js';
import { turned, DECK_KIT } from '../js/blocks/electronics.js';
import { alignLine, goalsOf, linesOf, rectsOf, tellLine } from '../js/blocks/align.js';
import { alignTo, axesOf, canAlign, partners, snapPoint, targetOf, tellAlign } from '../js/blocks/align.js';

const at = (p, k) => p.items.find(i => i.key === k), say = (p, k, a, h) => tellAlign(alignTo(p, k, a, h), a, h);
const box = await startRobot({ chassis: 'four-wheel-box-chassis', arm: 'swap-tool-arm' }, { electronics: {} }); await box.build(); const p = planRobot(box.work, box.robot).plan;
const host = 'board-host-direct', blockly = 'board-blockly', bat = 'board-battery-2s-compact';
for (const [name, plan] of [['箱形底盤', p]]) for (const i of plan.items.filter(canAlign)) for (const axis of axesOf(i)) for (const how of ['lo', 'mid', 'hi']) {
  const r = alignTo(plan, i.key, axis, how); if (r.why) continue; const moved = plan.items.map(q => q.key === i.key ? { ...q, ...r.patch } : q), bad = checkSpace(plan.ch, moved, null).issues.filter(q => q.level === 'error' && q.keys.includes(i.key)); if (bad.length) check(`${name} ${i.key} ${axis}/${how} 的結果合法`, false, bad.map(q => q.text).join(''));
}
check('箱形底盤：每個對齊結果都放得下、不互撞', true);
check('置中：手臂在頂板正中；貼左、貼右左右對稱', alignTo(p, at(p, host) && p.items[0].key, 'x', 'mid').off === 0 && (l => l[0] === -l[1])(['lo', 'hi'].map(h => alignTo(p, p.items[0].key, 'y', h).patch.y)));
check('貼邊遇到別的板子就貼著它，並說是誰', (r => r.by === '二板主控' && /已貼著|已經貼著/.test(tellAlign(r, 'x', 'lo')))(alignTo(p, blockly, 'x', 'lo')) && (r => r.by === 'Blockly 配件板 A15')(alignTo(p, host, 'x', 'hi')), say(p, blockly, 'x', 'lo') + say(p, host, 'x', 'hi'));
check('反例：正中間有別的板子，不硬搬，說出原因', /不能前後置中/.test(say(p, host, 'x', 'mid')) && /重疊/.test(say(p, host, 'x', 'mid')), say(p, host, 'x', 'mid'));
check('孔格對不到正中時說差幾 mm', /離正中 4 mm/.test(say(p, blockly, 'x', 'mid')), say(p, blockly, 'x', 'mid'));

const car = await startRobot({ chassis: 'mecanum-chassis', arm: 'swap-tool-arm' }, { electronics: DECK_KIT }); await car.build(); const m = planRobot(car.work, car.robot).plan, drive = 'board-drive', r2 = 'board-r2', a17 = 'board-battery-3s';
check('DRIVE 預設用原有 4 孔；左右置中後在開口正中，兩個方向都合法', at(m, drive).uno && (r => r.patch.y === 0 && r.off === 0 && Math.abs(r.patch.x) <= 2)(alignTo(m, drive, 'y', 'mid')), JSON.stringify(alignTo(m, drive, 'y', 'mid')));
const gap = (x, y) => { const t = turned(at(m, drive).board, 1); return Math.min(...t.holes.flatMap(h => UNO_HOLES.map(q => Math.hypot(x - t.w / 2 + h.x - q[0], y - t.h / 2 + h.y - q[1])))); };
check('移開後新鑽的孔離車體原有的孔至少 6 mm', ['x', 'y'].flatMap(a => ['lo', 'mid', 'hi'].map(h => alignTo(m, drive, a, h))).every(r => r.why || gap(r.patch.x, r.patch.y) >= 6 - 0.05), ['x', 'y'].flatMap(a => ['lo', 'mid', 'hi'].map(h => { const r = alignTo(m, drive, a, h); return r.patch ? gap(r.patch.x, r.patch.y).toFixed(1) : 'x'; })).join());
check('立板：前後與高低各三種，落在能鑽孔的位置；太高的板子只說離正中多少', axesOf(at(m, r2)).join() === 'x,z' && ['lo', 'mid', 'hi'].every(h => !alignTo(m, r2, 'z', h).why) && /離正中/.test(say(m, a17, 'z', 'lo')), say(m, a17, 'z', 'lo'));
const pick = partners(m, r2), side = alignTo(m, r2, 'x', drive); check('和別的板子對齊：同一個方向才列；對齊後中心相同', pick.some(q => q.key === a17 && q.axis === 'z') && !pick.some(q => q.key === drive && q.axis === 'z') && Math.abs(side.patch.x - at(m, drive).x) <= side.off + 0.05 && /對齊|最近能固定/.test(tellAlign(side, 'x', drive, '底盤板 DRIVE')), JSON.stringify(side));

const near = snapPoint(p, p.items[0].key, { x: 5, y: -6 }), free = snapPoint(p, p.items[0].key, { x: 24, y: 0 }); check('拖曳：靠近正中或邊緣就吸過去並給輔助線，離得遠不吸', near.x === 0 && near.y === -8 && near.lines.length === 2 && !free.lines.some(l => l.axis === 'x'), JSON.stringify([near, free]));
check('孔格對不到的中心不當成對齊', !snapPoint(p, p.items[0].key, { x: 7, y: 0 }).lines.some(l => /Blockly/.test(l.text)));
// 在 3D 點邊線：邊對邊、中心對中心
const line = (plan, key, axis, side) => linesOf(rectsOf(plan).find(r => r.key === key)).find(l => l.axis === axis && l.side === side), after = (plan, key, patch) => rectsOf({ ...plan, items: plan.items.map(q => q.key === key ? { ...q, uno: false, ...patch } : q) }).find(r => r.key === key);
const ee = alignLine(m, r2, 'lo', line(m, a17, 'x', 'lo')); check('邊對邊：主控 R2 的後緣對電池的後緣，差多少就說多少', !ee.why && Math.abs(after(m, r2, ee.patch).range.x[0] - line(m, a17, 'x', 'lo').value) <= ee.off + 0.06, tellLine(ee, line(m, a17, 'x', 'lo')));
const cc = alignLine(m, drive, null, line(m, 'room-cabin', 'y', 'mid')), near2 = alignLine(m, drive, null, line(m, 'room-cabin', 'y', 'hi')); check('點中間：對中線用中心，對邊線用移動較少的那一邊', cc.side === 'mid' && cc.patch.y === 0 && near2.side === 'hi' && after(m, drive, near2.patch).range.y[1] <= 66.05, JSON.stringify([cc, near2]));
check('只列其他項目與自己那片板，不能移的方向說不能移', goalsOf(m, r2).map(r => r.key).includes('wall-L') && !goalsOf(m, r2).some(r => /wall-R|plate|room/.test(r.key)) && goalsOf(p, blockly).some(r => r.key === 'room-cabin') && !!alignLine(m, r2, null, line(m, drive, 'y', 'lo')).why);
check('反例：對過去會撞到別的板，說出原因', /對不齊：.*重疊/.test(tellLine(alignLine(p, host, 'mid', line(p, blockly, 'x', 'mid')), line(p, blockly, 'x', 'mid'))));
// 真的套用：組立後位置就是算出來的位置
const go = alignTo(p, bat, 'y', 'hi'); box.robot.space.place = Object.fromEntries(p.items.map(i => [i.key, { zone: i.zone, x: i.x, y: i.y, ...(Number.isFinite(i.turn) ? { turn: i.turn } : {}), ...(i.key === bat ? go.patch : { auto: true }) }])); const done = await box.build(), now = at(done.plan, bat); check('套用後電池真的在新位置，仍鎖在底板', now.y === go.patch.y && box.robot.space.boards.some(b => b.id === 'battery-2s-compact') && !done.failed.length, JSON.stringify([go, now.x, now.y]));
check('手臂末端的夾爪與貼車頭的進料不能搬', !canAlign({ on: 'M1', x: 0 }) && !canAlign({ fitted: true, x: 0 }) && !!targetOf(p, host, 'x', 'lo'));
// 上下：銅柱高度
import { BOARDS } from '../js/blocks/board-specs.js';
import { lowGap, minStand, standOf } from '../js/blocks/board-stack.js';
import { boardBoxes } from '../js/blocks3d/board-boxes.js';
import { addBoardsToPack } from '../js/blocks/electronics.js';
check('貼底板：最下面的電路板仍離板 5 mm 以上，而且比標準低', BOARDS.every(b => lowGap(b.id, minStand(b.id)) >= 5 && minStand(b.id) < standOf(b.id)));
const lift = async (rig, key, stand, more) => { const q = planRobot(rig.work, rig.robot).plan, i = at(q, key); rig.robot.space.place[key] = more || (i.uno ? { zone: i.zone, stand } : { zone: i.zone, x: i.x, y: i.y, ...(Number.isFinite(i.z) ? { z: i.z } : {}), turn: i.turn, stand }); const r = await rig.build(); return { r, b: rig.robot.space.boards.find(b => `board-${b.id}` === key), i: at(planRobot(rig.work, rig.robot).plan, key) }; };
const flat = { pose: { matrix: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] }, geometry: { thicknessMm: 3 } }, height = b => boardBoxes([{ ...flat, partId: b.part }], [b])[0].center[b.side ? 'y' : 'z'];
const was = car.robot.space.boards.find(b => b.id === 'drive'), mid = alignTo(m, drive, 'y', 'mid').patch, down = await lift(car, drive, 18, { zone: 'cabin', ...mid, turn: 1, stand: 18 });
check('DRIVE 置中後貼底板：3D 真的降低，存檔記得，D1 R32 不穿過底板', height(was) - height(down.b) === 10 && down.i.stand === 18 && height(down.b) - 0.8 - 12.6 >= -26 + 5, JSON.stringify([height(was), height(down.b)]));
check('製作包寫實際的銅柱高度', /銅柱 18 mm/.test(addBoardsToPack('</body>', car.robot)));
const wallUp = await lift(car, r2, 30); check('立板上的板子也能調，往外移', Math.abs(height(wallUp.b)) === 107.5 + 30 + 0.8 - (Math.sign(height(wallUp.b)) > 0 ? -0.4 : 0.4), `${height(wallUp.b)}`);
const two = await startRobot({ chassis: 'mecanum-chassis' }, { electronics: { kit: 'two' } }); await two.build(); const h1 = two.robot.space.boards.find(b => b.id === 'host-direct'), low2 = await lift(two, host, 5); check('二板主控貼底板時仍用原有的 4 孔', low2.i.uno && height(h1) - height(low2.b) === 10 && /原有的 4 孔.*銅柱 5 mm/.test(low2.b.note), low2.b.note);
const b2 = await lift(box, blockly, 30); check('箱形底盤加長銅柱：車艙要的淨高跟著增加', b2.i.stand === 30 && b2.r.plan.ch.cabin.height >= 69, `${b2.r.plan.ch.cabin.height}`);
report('align');

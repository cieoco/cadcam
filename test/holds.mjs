// 記住接在誰身上（SDD-WORKBENCH-UI「一致的操作」第三包）：車體變大、對象搬走後仍對齊；做不到就留在原地並說明；能放開；存檔重開還在。
import { check, report } from './_harness.mjs';
import { startRobot } from './_robot-rig.mjs';
import { planRobot, placeOf } from '../js/blocks/robot-space.js';
import { addHold, alignLine, holdFrom, alignTo, keptHold, linesOf, rectsOf, renameHolds, tellHolds } from '../js/blocks/align.js';
import { DECK_KIT } from '../js/blocks/electronics.js';

const rect = (p, k) => rectsOf(p).find(r => r.key === k), line = (p, k, a, s) => linesOf(rect(p, k)).find(l => l.axis === a && l.side === s), item = (p, k) => p.items.find(i => i.key === k);
const box = await startRobot({ chassis: 'four-wheel-box-chassis', arm: 'swap-tool-arm' }, { electronics: {} }); await box.build(); const p = planRobot(box.work, box.robot).plan, arm = p.items.find(i => !i.board).key;
const r = alignLine(p, arm, null, line(p, 'plate-top', 'x', 'hi')), place = placeOf(p, box.robot.space.place); place[arm] = { zone: item(p, arm).zone, ...r.patch }; addHold(place, arm, { axis: 'x', side: r.side, to: 'plate-top', at: 'hi' }); box.robot.space.place = JSON.parse(JSON.stringify(place));
const edge = q => Math.abs(rect(q, arm).range.x[1] - rect(q, 'plate-top').range.x[1]), a = await box.build(), now = planRobot(box.work, box.robot).plan;
check('貼頂板前緣：裝好後記住關係', box.robot.space.place[arm].hold?.x === 'hi|plate-top|hi' && edge(now) <= 4.05 && !a.failed.length, `${JSON.stringify(box.robot.space.place[arm])} ${edge(now)}`);
box.robot.space.lock = { ...now.spec, cols: now.spec.cols + 8, rows: now.spec.rows + 4 }; const big = planRobot(box.work, box.robot).plan;
check('車體加長 64 mm：手臂跟著前緣走，不是留在原來的座標', big.ch.A - now.ch.A === 64 && Math.abs(item(big, arm).x - item(now, arm).x - 32) <= 4.05 && edge(big) <= 4.05 && big.ok, `${item(now, arm).x} → ${item(big, arm).x}`);
const built = await box.build(), again = planRobot(box.work, box.robot).plan; check('真的組起來後位置不變，再算一次也不會跑', !built.failed.length && item(again, arm).x === item(big, arm).x && box.robot.space.place[arm].hold?.x === 'hi|plate-top|hi', `${item(again, arm).x}`);
check('存檔重開，關係還在', box.reopen().topo?.robot?.space?.place[arm]?.hold?.x === 'hi|plate-top|hi' || box.reopen().robot?.space?.place[arm]?.hold?.x === 'hi|plate-top|hi');
const free = structuredClone(box.robot); delete free.space.place[arm].hold; free.space.lock.cols -= 4; check('放開後就不跟', item(planRobot(box.work, free).plan, arm).x === item(again, arm).x);

const car = await startRobot({ chassis: 'mecanum-chassis' }, { electronics: DECK_KIT }); await car.build(); const m = planRobot(car.work, car.robot).plan, r2 = 'board-r2', bat = 'board-battery-3s', at = (o, base = car.robot) => { const q = structuredClone(base); q.space.place = { ...placeOf(m, q.space.place), ...o }; return planRobot(car.work, q).plan; };
const wall = (x, more) => ({ zone: 'sideL', x, y: 0, z: item(m, r2).z, turn: item(m, r2).turn, ...more }), follow = x => at({ [r2]: wall(0, { hold: { x: 'mid|board-battery-3s|mid' } }), [bat]: { zone: 'sideR', x, y: 0, z: item(m, bat).z, turn: item(m, bat).turn } }), c = (q, k) => (rect(q, k).range.x[0] + rect(q, k).range.x[1]) / 2;
const f1 = follow(4.5), f2 = follow(36.5); check('對齊另一塊板：那塊搬走，這塊跟著走', Math.abs(c(f2, bat) - c(f1, bat)) > 10 && Math.abs(c(f2, r2) - c(f2, bat)) <= 12 && Math.abs(c(f2, r2) - c(f1, r2)) > 5, JSON.stringify([c(f1, r2), c(f1, bat), c(f2, r2), c(f2, bat)]));
check('卡片寫得出對齊著誰', /前後中心 ↔「3 串完整版 A17」前後中心/.test(tellHolds(f2, r2)[0]?.text));
const loop = { a: { hold: { x: 'mid|b|mid' } }, b: { hold: { x: 'mid|c|mid' } }, c: {} }; addHold(loop, 'c', { axis: 'x', side: 'mid', to: 'a', at: 'mid' }); check('不會互相追：繞一圈時放開舊的那條', loop.c.hold.x === 'mid|a|mid' && !loop.b.hold && loop.a.hold.x === 'mid|b|mid', JSON.stringify(loop));
check('自己往那個方向搬就放開，另一個方向留著', JSON.stringify(keptHold({ x: 0, y: 0, hold: { x: 'lo|q|lo', y: 'mid|q|mid' } }, { x: 8, y: 0 })) === '{"hold":{"y":"mid|q|mid"}}' && JSON.stringify(keptHold({ x: 0, hold: { x: 'lo|q|lo' } }, { x: 8 })) === '{}');
check('換一個機構後，跟著它的板子改跟新的', renameHolds({ k: { hold: { x: 'mid|Mod2|mid' } } }, 'Mod2', 'Mod9').k.hold.x === 'mid|Mod9|mid');
const gone = at({ [r2]: wall(0, { hold: { x: 'mid|board-x|mid' } }) }); check('對象不在了：關係自動清掉，位置不變', !item(gone, r2).hold && !tellHolds(gone, r2).length);
const crowd = at({ [bat]: { zone: 'sideR', x: 4.5, y: 0, z: item(m, bat).z, turn: item(m, bat).turn, hold: { x: 'lo|wall-R|hi' } } }), held = item(crowd, bat); check('反例：對過去放不下，留在原地並說原因', !!held.heldWhy?.x && held.x === 4.5 && !!held.hold && tellHolds(crowd, bat)[0].why.length > 3, JSON.stringify(held.heldWhy));
check('對齊按鈕也記：貼邊記邊、和別人對齊記對方；被擋住就不記', holdFrom(m, r2, 'x', 'lo', alignTo(m, r2, 'x', 'lo'))?.to === 'wall-L' && holdFrom(m, r2, 'x', bat, { off: 0 })?.to === bat && holdFrom(m, r2, 'x', 'lo', { off: 30 }) === null);
report('holds');

// 固定麥輪底盤放進「我的機器人」：外形照 STEP、機構只鎖在前後橫板原有的孔、撞得到側板、電控放得下。
import { check, report } from './_harness.mjs';
import { startRobot } from './_robot-rig.mjs';
import { chassisSpace, planRobot, SEAT_SOURCE } from '../js/blocks/robot-space.js';
import { solidsAt } from '../js/blocks/seat-rule.js';
import { DECK_KIT, addBoardsToPack, turned } from '../js/blocks/electronics.js';
import { BOARDS } from '../js/blocks/board-specs.js';
import { wallSeat, UNO_SEATS } from '../js/blocks3d/mecanum-solids.js';
import { checkMaterialInterference } from '../js/blocks/material-interference.js';

const id = 'mecanum-chassis', bare = await startRobot({ chassis: id }), ch = chassisSpace(bare.work, bare.group('chassis').ids), size = [0, 1, 2].map(i => ch.box.hi[i] - ch.box.lo[i]);
check('外形與 STEP 相差 1 mm 內（335.9 × 310.7 × 165.2）', [335.9, 310.7, 165.2].every((v, i) => Math.abs(size[i] - v) < 1), size.join(' × '));
check('只有前、後兩片橫板，沒有整片頂板', !ch.resizable && ch.decks.length === 2 && bare.work.comps.length === 2 && ch.decks[0].x === 96 && ch.decks[1].x === -96);
const s = solidsAt(bare.work, {}); check('原車體本身不互撞', checkMaterialInterference(s.model).status === 'pass');
const box = (x, y, z) => ({ partId: 'probe', moduleId: 'probe', pickKey: 'probe', geometry: { id: 'probe', partId: 'probe', kind: 'triangle', thicknessMm: 4, outlines: [[{ x, y }, { x: x + 10, y }, { x: x + 10, y: y + 10 }, { x, y: y + 10 }]], holes: [], cutouts: [] }, pose: { partId: 'probe', matrix: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, z, 1] } }), hits = b => checkMaterialInterference({ ...s.model, materialParts: [...s.model.materialParts, b] }).findings.flatMap(f => f.partIds).filter(p => p !== 'probe').map(p => p.split('/')[0]).join();
check('碰到側板或麥輪會報出來，旁邊的空位不會', hits(box(0, 100, 60)) === '車體側板' && hits(box(107, 130, -12)) === '麥輪' && hits(box(0, 60, 60)) === '');

const decks = JSON.stringify(bare.work.comps.map(c => c.holes.map(h => [h.u, h.v, h.diameter])));
/** 底盤的孔一個都沒變，而且這一組每顆鎖在橫板上的螺絲都對到原有的孔。 */
const onOwnHoles = r => { const own = r.work.comps.filter(c => c.boxPanel?.chassisDeck), ids = new Set(own.map(c => c.id)), bolts = r.work.modules.flatMap(m => m.mount?.face?.selection?.axles || []).filter(a => ids.has(a.a[0])); return JSON.stringify(own.map(c => c.holes.map(h => [h.u, h.v, h.diameter]))) === decks && bolts.length >= 4 && bolts.every(a => own.find(c => c.id === a.a[0]).holes.some(h => Math.hypot(h.u - a.a[1], h.v - a.a[2]) < 1e-6)); };
const seats = r => r.work.modules.filter(m => m.source === SEAT_SOURCE).length;

const car = await startRobot({ chassis: id, arm: 'swap-tool-arm', gripper: 'fused-gear-gripper' }, { electronics: DECK_KIT }), plan = planRobot(car.work, car.robot), zone = k => plan.plan.items.find(i => i.key === `board-${k}`)?.zone;
check('算進四顆輪馬達的電控路數', plan.need.chassis === 4);
check('主控左立板、電源右立板、底盤控制板中間、Blockly 橫板', plan.plan.ok && zone('r2') === 'sideL' && zone('battery-3s') === 'sideR' && zone('drive') === 'cabin' && zone('blockly') === 'deck', plan.plan.issues.map(i => i.text).join(''));
const only = await startRobot({ chassis: id }, { electronics: { ...DECK_KIT, blockly: 3 } }), many = await only.build(), spots = many.plan.items.filter(i => /blockly/.test(i.key));
check('只有底盤也裝 Blockly 板；三塊都在橫板上、各有一片托板、不互撞', spots.length === 3 && spots.every(i => i.zone === 'deck') && !many.failed.length && only.robot.space.boards.filter(b => /^blockly/.test(b.id)).length === 3 && await only.clash(only.reopen()) === '', many.said.join(''));
only.robot.electronics.blockly = 1; await only.build(); check('減回一塊：多的板子和托板一起拿掉', only.robot.space.boards.filter(b => /^blockly/.test(b.id)).length === 1 && !('board-blockly-2' in only.robot.space.place) && only.work.modules.filter(x => /^tray-blockly/.test(x.source || '')).length === 1);
const bat = k => BOARDS.find(b => b.id === k), seat = wallSeat(turned(bat('battery-3s'), 1)), onWall = ([x, z]) => [39, 55, 71, 87].includes(z) && Math.abs((x + 72) % 16) < 1e-6;
check('三串完整版：用立板原有的 4 個孔，不蓋到提把', seat.keep.length === 4 && seat.keep.every(onWall) && seat.z + 42 <= 100 && seat.holes.length === 1, JSON.stringify(seat));
check('二串完整版：兩側都對得到原有的孔，不用鑽', (q => q.keep.length === 5 && !q.holes.length && new Set(q.keep.map(p => p[0])).size === 2)(wallSeat(turned(bat('battery-2s'), 1))));
const host = wallSeat(turned(bat('r2'), 1), { mirror: true }), apart = host.holes.flatMap(([x, z]) => [39, 55, 71, 87].flatMap(v => Array.from({ length: 10 }, (_, n) => Math.hypot(x - 16 * n + 72, z - v))));
check('主控 R2 新鑽的 3 孔離原有孔至少留 3 mm', host.holes.length === 3 && Math.min(...apart) >= 7.1, JSON.stringify(host.holes));
check('左立板從外面看是鏡射：孔的左右順序相反', (a => Math.sign(a[0][0] - a[1][0]) === -Math.sign(turned(bat('r2'), 1).holes[0].x - turned(bat('r2'), 1).holes[1].x))(host.holes));
// 底盤 2026 STEP 中間板原有 4 孔 ↔ UNO 孔位；DRIVE 的位置由 drive-interposer.kicad_pcb 的排針換算
const uno = [[13.97, 2.54], [15.24, 50.8], [66.04, 7.62], [66.04, 35.56]].map(([u, v]) => [29.67 - v, u - 63]), step = [[27.13, -49.03], [-21.13, -47.76], [22.05, 3.04], [-5.89, 3.04]];
check('中間板原有的 4 孔就是 D1 R32 的固定孔', uno.every((p, n) => Math.hypot(p[0] - step[n][0], p[1] - step[n][1]) < 0.02));
const D = UNO_SEATS.drive, corner = [48.13 - 72, 0 - 76.44]; check('DRIVE 的中心與排針換算一致', Math.hypot(D.x - (corner[0] + 36), D.y - (corner[1] + 48)) < 0.1);
const armAt = plan.plan.items.find(q => q.fn === 'arm'); check('手臂跨過中間那疊電路板，自動墊高', armAt.lift === 35 && plan.plan.items.find(q => q.key === 'board-drive').uno);
const r = await car.build(); check('手臂與夾爪都裝上，只用原有的孔', /加 35 mm 隔柱/.test(r.said.join('')) && !r.failed.length && onOwnHoles(car) && seats(car) === 0, r.said.join(''));
check('存檔重開後全行程不互撞', await car.clash(car.reopen()) === '');
const again = await car.build(); check('再按一次組立，什麼都不重做', !again.failed.length && !again.said.some(t => /已裝在/.test(t)), again.said.join(''));

const lift = await startRobot({ chassis: id, lift: 'scissor-lift' }), l = await lift.build();
check('直立機構自動配一片小底座', !l.failed.length && seats(lift) === 1 && onOwnHoles(lift) && await lift.clash(lift.reopen()) === '', l.said.join(''));
await lift.swap('lift', 'apriltag-rack-lift'); const l2 = await lift.build(); check('換成平放的機構，小底座跟著拿掉', !l2.failed.length && seats(lift) === 0, l2.said.join(''));
const aim = await startRobot({ chassis: id, aim: 'gear-turret' }), t = await aim.build(); check('孔位湊不上 16 mm 的也用小底座', !t.failed.length && seats(aim) === 1 && onOwnHoles(aim), t.said.join(''));

const grip = await startRobot({ chassis: id, gripper: 'fused-gear-gripper' }), g1 = await grip.build(); check('沒有手臂時夾爪裝在車頭', !g1.failed.length && seats(grip) === 1, g1.said.join(''));
await grip.put('arm', 'swap-tool-arm'); grip.robot.space.place[grip.group('gripper').root] = { zone: 'wrist' }; const g2 = await grip.build();
check('改裝到手臂末端時拿掉小底座', !g2.failed.length && seats(grip) === 0, g2.said.join(''));

const roller = await startRobot({ chassis: id, intake: 'dual-roller-intake' }), q = await roller.build(); check('只配外包側板底盤的進料：說明原因與替代', q.failed.length === 1 && /收放滾輪進料/.test(q.said.join('')), q.said.join(''));
// 微調：預設位置可以改，撞到原有的孔就取最近能鑽的；回預設就刪掉那一筆
const tune = p => { const robot = structuredClone(car.robot); robot.space.place['board-battery-3s'] = p; return planRobot(car.work, robot).plan; }, find = q => q.items.find(n => n.key === 'board-battery-3s'), b0 = find(plan.plan), t1 = tune({ zone: 'sideR', x: b0.x + 16, y: 0, z: b0.z, turn: b0.turn }), b1 = find(t1), b2 = find(tune({ zone: 'sideR', x: b0.x + 3, y: 0, z: b0.z + 2, turn: b0.turn }));
check('電源板往前移一格孔，仍用原有的孔', t1.ok && Math.abs(b1.x - b0.x - 16) < 1e-6 && b1.z === b0.z && b1.wall.keep.length === 4, JSON.stringify([b0.x, b1.x, b1.z]));
check('稍微偏開時會吸回原有的孔', Math.abs(b2.x - b0.x) < 1e-6 && b2.z === b0.z, JSON.stringify([b2.x, b2.z]));
check('兩塊板疊在同一側會擋下', (q => q.ok && q.items.find(i => i.key === 'board-battery-3s').zone === 'sideL')(tune({ zone: 'sideL' })) === false);
const pack = addBoardsToPack('<body></body>', car.robot); check('製作包寫出用哪些原有的孔、哪些要新鑽', /右立板外側，用原有的 4 個孔/.test(pack) && /中間板原有的 4 孔，不用新鑽/.test(pack) && /左立板外側，要新鑽 3 個/.test(pack));
const two = await startRobot({ chassis: id, arm: 'swap-tool-arm' }, { electronics: {} }), k = await two.build(); check('改選二板也放得下', !k.failed.length && k.plan.ok, k.said.join(''));
report('mecanum-robot');

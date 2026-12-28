// 固定麥輪底盤放進「我的機器人」：外形照 STEP、機構只鎖在前後橫板原有的孔、撞得到側板、電控放得下。
import { check, report } from './_harness.mjs';
import { startRobot } from './_robot-rig.mjs';
import { chassisSpace, planRobot, SEAT_SOURCE } from '../js/blocks/robot-space.js';
import { solidsAt } from '../js/blocks/seat-rule.js';
import { DECK_KIT, addBoardsToPack, turned } from '../js/blocks/electronics.js';
import { BOARDS } from '../js/blocks/board-specs.js';
import { wallSeat } from '../js/blocks3d/mecanum-solids.js';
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
check('主控左立板、電源右立板、底盤控制板中間、Blockly 橫板', plan.plan.ok && zone('host-nodemcu') === 'sideL' && zone('battery-3s') === 'sideR' && zone('drive') === 'cabin' && zone('blockly') === 'deck', plan.plan.issues.map(i => i.text).join(''));
const only = await startRobot({ chassis: id }, { electronics: DECK_KIT }); check('還沒加機構就不需要 Blockly 板', !planRobot(only.work, only.robot).plan.items.some(i => i.key === 'board-blockly'));
const bat = BOARDS.find(b => b.id === 'battery-3s'), seat = wallSeat(bat.h, bat.w, turned(bat, 1).holes), apart = seat.holes.flatMap(([x, z]) => [39, 55, 71, 87].flatMap(v => Array.from({ length: 10 }, (_, i) => Math.hypot(x - 16 * i + 72, z - v))));
check('立板新鑽的孔離原有孔至少留 3 mm', Math.min(...apart) >= 2.5 + 1.6 + 3 && seat.holes.every(([, z]) => z > 25 && z < 107), JSON.stringify(seat));
const r = await car.build(); check('手臂與夾爪都裝上，只用原有的孔', !r.failed.length && onOwnHoles(car) && seats(car) === 0, r.said.join(''));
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
const tune = p => { const robot = structuredClone(car.robot); robot.space.place['board-battery-3s'] = p; return planRobot(car.work, robot).plan; }, b0 = plan.plan.items.find(i => i.key === 'board-battery-3s'), t1 = tune({ zone: 'sideR', x: 16, y: 0, z: b0.z, turn: b0.turn }), b1 = t1.items.find(i => i.key === 'board-battery-3s'), b2 = tune({ zone: 'sideR', x: 0, y: 0, z: b0.z + 5, turn: b0.turn }).items.find(i => i.key === 'board-battery-3s');
check('電源板可以往前移一格孔', t1.ok && b1.x === 16 && b1.z === b0.z && b1.wallHoles.every((h, i) => Math.abs(h[0] - b0.wallHoles[i][0] - 16) < 1e-6), JSON.stringify([b0.x, b0.z, b1.x, b1.z]));
check('鑽到原有孔的位置會移到最近能鑽的地方', b2.z !== b0.z + 5 && Math.hypot(b2.x, b2.z - b0.z - 5) < 8 && !b2.noWall, JSON.stringify([b2.x, b2.z]));
check('兩塊板疊在同一側會擋下', (q => q.ok && q.items.find(i => i.key === 'board-battery-3s').zone === 'sideL')(tune({ zone: 'sideL' })) === false);
const pack = addBoardsToPack('<body></body>', car.robot); check('製作包寫出立板與中間要新鑽的孔', /右立板外側，要新鑽 4 個/.test(pack) && /車體中間的控制板位置，要新鑽 4 個/.test(pack) && /左立板外側，固定孔待量/.test(pack));
const two = await startRobot({ chassis: id, arm: 'swap-tool-arm' }, { electronics: {} }), k = await two.build(); check('改選二板也放得下', !k.failed.length && k.plan.ok, k.said.join(''));
report('mecanum-robot');

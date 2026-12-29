// Blockly 板裝在機構上：只選放得下的板面，跟著機構移動與拆裝，放不下就留在車體。
import { check, report } from './_harness.mjs';
import { startRobot } from './_robot-rig.mjs';
import { DECK_KIT, addBoardsToPack } from '../js/blocks/electronics.js';
import { planRobot } from '../js/blocks/robot-space.js';
import { solidsAt, motorRanges, poses } from '../js/blocks/seat-rule.js';
import { boardBoxes } from '../js/blocks3d/board-boxes.js';
import { facing } from '../js/blocks3d/board-face.js';
import { withRiders } from '../js/blocks/board-carry.js';

const car = (picks, place, more = {}) => startRobot({ chassis: 'mecanum-chassis', ...picks }, { electronics: { ...DECK_KIT, ...more } }).then(r => { r.robot.space = { place }; return r; });
const onArm = { 'board-blockly': { zone: 'on', host: 'arm', auto: true } }, shown = r => r.robot.space.boards.find(b => b.id === 'blockly'), fnOf = (r, id) => Object.entries(r.robot.slots).find(([, v]) => v.includes(r.work.comps.find(c => c.id === id)?.moduleId))?.[0];
const arm = await car({ arm: 'swap-tool-arm', gripper: 'fused-gear-gripper' }, onArm), built = await arm.build(), own = shown(arm);
check('裝在手臂上：鎖在手臂自己的板，不用托板，存檔記著是手臂', fnOf(arm, own.part) === 'arm' && !arm.work.modules.some(m => m.source === 'tray-blockly') && arm.robot.space.place['board-blockly'].host === 'arm' && !built.failed.length, built.said.join(''));
const plate = arm.work.comps.find(c => c.id === own.part), row = arm.robot.space.drilled.find(d => d.part === own.part);
check('四個固定孔都鑽在那片板的 8 mm 孔格上', row.holes.length === 4 && row.holes.every(([u, v]) => plate.holes.some(h => h.manufactured && Math.hypot(h.u - u, h.v - v) < 1e-6)));

// 用立體模型核對：全行程都不碰到手臂和夾爪；板子的孔對到鑽的孔；元件面朝外
const boxAt = angles => { const s = solidsAt(arm.work, angles); return { s, b: boardBoxes(s.model.materialParts, arm.robot.space.boards).find(b => b.board === 'blockly') }; };
const mine = new Set(withRiders(arm.work.modules, arm.group('arm').ids)), ranges = motorRanges(arm.work.comps), hits = new Set(); let turnedWith = true, first = null;
for (const angles of poses(ranges)) {
  const { s, b } = boxAt(angles), n = facing(b).n; first ||= b.center; turnedWith &&= Math.hypot(b.center.x - first.x, b.center.y - first.y, b.center.z - first.z) < 1e-6;
  for (const p of s.solids) {
    if (p.partId === own.part || String(p.partId).startsWith(`${own.part}/`) || !mine.has(p.moduleId)) continue; const m = p.pose.matrix, q = p.geometry.outlines.flat().flatMap(o => [0, p.geometry.thicknessMm].map(z => { const d = [0, 1, 2].map(i => m[i] * o.x + m[4 + i] * o.y + m[8 + i] * z + m[12 + i] - [b.center.x, b.center.y, b.center.z][i]); return [...b.axes.slice(0, 2), n].map(e => d[0] * e.x + d[1] * e.y + d[2] * e.z); }));
    const lo = [0, 1, 2].map(i => Math.min(...q.map(v => v[i]))), hi = [0, 1, 2].map(i => Math.max(...q.map(v => v[i]))); if (lo[0] < b.size.x / 2 && hi[0] > -b.size.x / 2 && lo[1] < b.size.y / 2 && hi[1] > -b.size.y / 2 && lo[2] < 38 && hi[2] > -1) hits.add(p.partId);
  }
}
check('手臂和夾爪全行程都不碰到板子', !hits.size, [...hits].join());
check('那片板不會動，板子也不會甩來甩去', turnedWith);
const { s, b } = boxAt(poses(ranges)[0]), base = s.model.materialParts.find(p => p.partId === own.part).pose.matrix, away = facing(b).n, side = (b.center.x - base[12]) * away.x + (b.center.y - base[13]) * away.y + (b.center.z - base[14]) * away.z; check('元件面朝外，離板面一支銅柱', side > own.stand - 1 && side < own.stand + 6, `${side}`);
check('存檔重開不互撞', await arm.clash(arm.reopen()) === '');
check('製作包寫明鎖在哪片板、會一起拆裝', /可換夾爪舉臂.*一起拆裝/.test(addBoardsToPack('<body></body>', arm.robot)));

// 移動手臂：板子跟著移動同樣的距離
const seat = arm.robot.space.place[arm.group('arm').root], before = { ...boxAt(poses(ranges)[0]).b.center }, spot = JSON.stringify(arm.robot.space.place['board-blockly']);
arm.robot.space.place[arm.group('arm').root] = { zone: seat.zone, x: seat.x - 16, y: seat.y }; const moved = await arm.build(), after = boxAt(poses(motorRanges(arm.work.comps))[0]).b.center, now = arm.robot.space.place[arm.group('arm').root];
check('移動手臂，Blockly 板跟著走一樣的距離，孔位不變', !moved.failed.length && Math.abs(Math.hypot(after.x - before.x, after.y - before.y) - Math.hypot(now.x - seat.x, now.y - seat.y)) < 0.05 && now.x !== seat.x && JSON.stringify(arm.robot.space.place['board-blockly']) === spot, `${JSON.stringify(before)} ${JSON.stringify(after)} ${JSON.stringify(now)}`);
await arm.swap('arm', 'geared-reduction-lift'); await arm.build(); check('換另一支手臂，板子還在手臂上', fnOf(arm, shown(arm).part) === 'arm');

// 沒有放得下的板面：留在車體並說明
const six = await car({ arm: 'vex-iq-armbot-sixbar-arm' }, onArm), n = await six.build();
check('反例：六連桿手臂沒有放得下的板面，改放車體並說明', fnOf(six, shown(six).part) !== 'arm' && six.robot.space.place['board-blockly'].zone === 'deck' && /沒有放得下的板面/.test(n.said.join('')), n.said.join(''));
const none = await car({}, onArm); await none.build(); check('反例：沒有手臂時，板子放車體', none.robot.space.place['board-blockly'].zone === 'deck' && !!shown(none));

// 車體放不下第 3 塊時，裝在機構上就放得下
const full = await car({ arm: 'swap-tool-arm', gripper: 'fused-gear-gripper' }, {}, { blockly: 3 }), over = planRobot(full.work, full.robot).plan;
full.robot.space.place = { 'board-blockly-3': { zone: 'on', host: 'arm', auto: true } }; const fits = await full.build();
check('車體放不下 3 塊；第 3 塊裝在手臂上就全部放得下', !over.ok && fits.plan.ok && full.robot.space.boards.filter(q => /^blockly/.test(q.id)).length === 3, fits.plan.issues.map(i => i.text).join(''));
report('board-carry');

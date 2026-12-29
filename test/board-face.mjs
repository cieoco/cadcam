// 電控板的實際板面：尺寸與孔位等於 KiCad 整理檔，圖檔與接頭齊全，3D 朝向讓板面上的孔落在真的鎖的孔上。
import { check, report } from './_harness.mjs';
import { existsSync, readFileSync } from 'node:fs';
import { startRobot } from './_robot-rig.mjs';
import { BOARDS, KITS, boardById } from '../js/blocks/board-specs.js';
import { BATTERIES, DECK_KIT } from '../js/blocks/electronics.js';
import { PORTS } from '../js/blocks/board-ports.js';
import { facing, faceImage, hasFace } from '../js/blocks3d/board-face.js';
import { planRobot } from '../js/blocks/robot-space.js';

const root = new URL('../', import.meta.url), geo = JSON.parse(readFileSync(new URL('test/fixtures/board-geometry.json', root), 'utf8'));
const NAME = { 'arm-interposer': 'arm', 'drive-interposer': 'drive', 'ball-sorter-interposer': 'sorter', 'interposer-A15-power-draft': 'blockly', wemos_r32_master_shield: 'r2', 'battery-2s-18650-A22': 'battery-2s', 'battery-2s-18650-compact-A1': 'battery-2s-compact', 'battery-2s-18650-slim-A1': 'battery-2s-slim', 'battery-3s-18650-A17': 'battery-3s', 'battery-3s-18650-compact-A2': 'battery-3s-compact' };
const key = l => JSON.stringify(l.map(p => [p.x, p.y, p.d]).sort((a, b) => a[0] - b[0] || a[1] - b[1]));
check('十塊板的外形、孔位與孔徑等於 KiCad 整理檔', geo.boards.length === 10 && geo.boards.every(g => { const b = boardById(NAME[g.id]), at = q => g.holes.filter(h => h[3] === q).map(([x, y, d]) => ({ x, y, d })); return b.w === g.width_x && b.h === g.height_y && key([...b.holes, ...b.more || []]) === key(at(false)) && key(b.align || []) === key(at(true)); }));

const used = [...new Set([...KITS.flatMap(k => k.boards), ...BATTERIES.map(b => b.id || b)])], drawn = used.filter(hasFace);
check('可選的板子除了二板主控都有實際板面', used.filter(id => !hasFace(id)).join() === 'host-direct', used.join());
check('正、反面圖都在，單張不超過 80 KB', drawn.every(id => [false, true].every(k => { const f = new URL(faceImage(id, k), root); return existsSync(f) && readFileSync(f).length < 80e3; })));
check('接頭都在板子範圍內，編號不互相蓋住', drawn.every(id => PORTS[id]?.length > 2 && PORTS[id].every(([t, use, x, y], i) => t && use && x > 0 && y > 0 && x < boardById(id).w && y < boardById(id).h && PORTS[id].every((q, k) => k === i || Math.hypot(q[2] - x, q[3] - y) > 7.2))));

// 朝向：把板檔的孔依 u、v 換到所鎖的板上，必須等於實際鑽的孔。
const axes = [{ x: 1, y: 0, z: 0 }, { x: 0, y: 1, z: 0 }, { x: 0, y: 0, z: 1 }];
const spots = b => { const f = facing({ at: b, axes }), s = boardById(b.id); return s.holes.map(p => { const [a, c] = [p.x - s.w / 2, p.y - s.h / 2]; return [b.x + b.w / 2 + f.u.x * a + f.v.x * c, b.y + b.h / 2 + f.u.y * a + f.v.y * c]; }); };
const same = (p, q) => p.length === q.length && p.every(a => q.some(b => Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.06));
const box = 'four-wheel-box-chassis';
for (const [name, plan] of [['二板', { kit: 'two', battery: 'battery-2s' }], ['三板', { kit: 'three', battery: 'battery-3s-compact' }]]) {
  const r = await startRobot({ chassis: box, arm: 'swap-tool-arm' }, { electronics: plan }), b = await r.build(), straight = r.robot.space.boards.filter(q => r.robot.space.drilled.some(d => d.part === q.part));
  check(`${name}：板面上的孔就是底板鑽的孔`, !b.failed.length && straight.length > 1 && straight.every(q => r.robot.space.drilled.some(d => same(spots(q), d.holes))), JSON.stringify(straight.map(q => [q.id, q.u, q.v, q.under, spots(q)[0]])) + JSON.stringify(r.robot.space.drilled.map(d => d.holes[0])));
  check(`${name}：正面朝上`, straight.every(q => facing({ at: q, axes }).n.z === (q.under ? -1 : 1)));
  check(`${name}：重開後朝向還在`, JSON.stringify(r.reopen().robot?.space?.boards ?? r.robot.space.boards) === JSON.stringify(r.robot.space.boards));
}
const car = await startRobot({ chassis: 'mecanum-chassis', arm: 'swap-tool-arm' }, { electronics: DECK_KIT }); await car.build(); const items = planRobot(car.work, car.robot).plan.items;
for (const id of ['r2', 'battery-3s']) {
  const q = car.robot.space.boards.find(b => b.id === id), i = items.find(k => k.key === `board-${id}`), wall = { ...q, y: q.z }, f = facing({ at: q, axes: [axes[0], axes[2]] }), s = boardById(id);
  const at = [...s.holes, ...s.more || []].map(p => [i.x + f.u.x * (p.x - s.w / 2) + f.v.x * (p.y - s.h / 2), i.z + f.u.z * (p.x - s.w / 2) + f.v.z * (p.y - s.h / 2)]);
  check(`麥輪底盤 ${id}：立板用到的孔都在板面的孔上，正面朝外`, [...i.wall.keep, ...i.wall.holes].every(h => at.some(a => Math.hypot(a[0] - h[0], a[1] - h[1]) < 0.06)) && f.n.y === q.side, JSON.stringify([i.wall.keep, at, f.n, wall.side]));
}
report('board-face');

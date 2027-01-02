// 內建範例「118 Everybot 板件版」：三板與三串電源板都在指定的位置，投球臂全程不碰到 Blockly 板，接合都成立。
import { readFileSync } from 'node:fs';
import { check, report } from './_harness.mjs';
import { startRobot } from './_robot-rig.mjs';
import { normalizeSnapshot } from '../js/blocks/schema.js';
import { prepareMotorParts, readStoredProject } from '../js/blocks/project-envelope.js';
import { jointsHold, motorRanges, solidsAt } from '../js/blocks/seat-rule.js';

void startRobot;
const raw = JSON.parse(readFileSync(new URL('../examples/everybot-118.json', import.meta.url), 'utf8'));
await prepareMotorParts(raw);
const w = normalizeSnapshot(readStoredProject(raw)), r = w.robot, board = id => r.space.boards.find(b => b.id === id);
check('功能分工有存下來', ['chassis', 'intake', 'shooter'].every(f => r.slots[f]?.length) && r.props.ballMm === 42);
check('用三板加三串電源板', r.electronics.kit === 'three' && r.electronics.battery === 'battery-3s' && r.space.boards.length === 4);
check('主控與電源在兩側立板、底盤控制板在中間', board('r2').side === 1 && board('battery-3s').side === -1 && r.space.place['board-drive'].zone === 'cabin');
const b = board('blockly'), plate = w.comps.find(c => c.id === b.part), sites = r.space.drilled.find(d => d.part === b.part).holes;
check('Blockly 板鎖在進料的板子上，四個孔都會加工', r.slots.intake.includes(plate.moduleId) && sites.length === 4 && sites.every(([u, v]) => plate.holes.some(h => Math.abs(h.u - u) < 1e-6 && Math.abs(h.v - v) < 1e-6 && h.manufactured)));
check('鑽孔後榫槽與長軸仍成立', jointsHold(w));
const ranges = motorRanges(w.comps), own = new Set(r.slots.intake); let hit = '';
for (let k = 0; k <= 10 && !hit; k++) {
  const { model, solids } = solidsAt(w, Object.fromEntries([...ranges].map(([m, [lo, hi]]) => [m, lo + (hi - lo) * k / 10]))), host = model.materialParts.find(p => p.partId === b.part), M = host.pose.matrix, t = host.geometry.thicknessMm;
  const at = v => [0, 1, 2].map(j => v.reduce((s, q, i) => s + (q - M[12 + i]) * M[4 * j + i], 0)), box = [[b.x, b.x + b.w], [b.y, b.y + b.h], b.under ? [-64, -b.stand + 5] : [t + b.stand - 5, t + 64]];
  hit = solids.filter(p => p.moduleId && !own.has(p.moduleId)).find(p => { const m = p.pose.matrix, q = p.geometry.outlines.flat().flatMap(o => [0, p.geometry.thicknessMm].map(z => at([0, 1, 2].map(i => m[i] * o.x + m[4 + i] * o.y + m[8 + i] * z + m[12 + i])))); return box.every(([lo, hi], i) => Math.min(...q.map(v => v[i])) < hi && Math.max(...q.map(v => v[i])) > lo); })?.partId || '';
}
check('投球臂甩動全程不碰到 Blockly 板', !hit, hit);
report('everybot-118-example');

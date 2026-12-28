// 固定麥輪底盤放進「我的機器人」：外形照 STEP、機構裝得上、撞得到側板、電控放得下。
import { check, report } from './_harness.mjs';
import { startRobot } from './_robot-rig.mjs';
import { chassisSpace, planRobot } from '../js/blocks/robot-space.js';
import { solidsAt } from '../js/blocks/seat-rule.js';
import { checkMaterialInterference } from '../js/blocks/material-interference.js';
import { TOP_BOLTS } from '../js/blocks3d/mecanum-solids.js';

const id = 'mecanum-chassis', bare = await startRobot({ chassis: id }), g = bare.group('chassis'), ch = chassisSpace(bare.work, g.ids), size = [0, 1, 2].map(i => ch.box.hi[i] - ch.box.lo[i]);
check('外形與 STEP 相差 1 mm 內（335.9 × 310.7 × 165.2）', [335.9, 310.7, 165.2].every((v, i) => Math.abs(size[i] - v) < 1), size.join(' × '));
check('固定尺寸；上裝板 269 × 189 mm', !ch.resizable && ch.A === 269 && ch.B === 189);
const s = solidsAt(bare.work, {}), part = f => s.model.materialParts.filter(f), top = part(p => bare.work.comps.find(c => c.id === p.partId)?.standardBlank)[0];
check('原車體本身不互撞', checkMaterialInterference(s.model).status === 'pass');
const world = (p, h) => [0, 1, 2].map(i => p.pose.matrix[i] * h.x + p.pose.matrix[4 + i] * h.y + p.pose.matrix[12 + i]), holes = top.geometry.holes.map(h => world(top, h)), decks = part(p => p.chassisDeck).flatMap(p => p.geometry.holes.map(h => ({ at: world(p, h), r: h.r })));
const slack = holes.map(h => Math.min(...decks.map(d => Math.hypot(d.at[0] - h[0], d.at[1] - h[1]) - (d.r - 1.5 + 0.2))));
check('上裝板 8 孔都對得上橫板的孔，M3 穿得過', holes.length === TOP_BOLTS.length && slack.every(v => v <= 1e-6), slack.map(v => v.toFixed(2)).join(' '));

const car = await startRobot({ chassis: id, arm: 'swap-tool-arm', gripper: 'fused-gear-gripper' }, { electronics: {} }), plan = planRobot(car.work, car.robot);
check('算進四顆輪馬達的電控路數', plan.need.chassis === 4);
check('手臂與三塊電控板在上裝板上不重疊', plan.plan.ok && plan.plan.items.filter(i => i.board).every(i => i.zone === 'deck'), plan.plan.issues.map(i => i.text).join(''));
const r = await car.build(); check('手臂與夾爪都裝上', !r.failed.length, r.said.join(''));
check('存檔重開後全行程不互撞', await car.clash(car.reopen()) === '');
const roller = await startRobot({ chassis: id, intake: 'dual-roller-intake' }), q = await roller.build();
check('只配外包側板底盤的進料：說明原因、不中斷', q.failed.length === 1 && /先放在旁邊/.test(q.said.join('')), q.said.join(''));
const box = (x, y, z) => ({ partId: 'probe', moduleId: 'probe', pickKey: 'probe', geometry: { id: 'probe', partId: 'probe', kind: 'triangle', thicknessMm: 4, outlines: [[{ x, y }, { x: x + 10, y }, { x: x + 10, y: y + 10 }, { x, y: y + 10 }]], holes: [], cutouts: [] }, pose: { partId: 'probe', matrix: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, z, 1] } }), hits = b => checkMaterialInterference({ ...s.model, materialParts: [...s.model.materialParts, b] }).findings.flatMap(f => f.partIds).filter(p => p !== 'probe').map(p => p.split('/')[0]).join();
check('碰到側板或麥輪會報出來，旁邊的空位不會', hits(box(0, 100, 60)) === '車體側板' && hits(box(107, 130, -12)) === '麥輪' && hits(box(0, 60, 60)) === '', [hits(box(0, 100, 60)), hits(box(107, 130, -12)), hits(box(0, 60, 60))].join('|'));
const crowded = await startRobot({ chassis: id, shooter: 'flywheel-hood' }, { electronics: {} }), c = await crowded.build();
check('板面放不下的電控板不硬鎖，並說明', /沒有空位/.test(c.said.join('')) && !c.robot.space.drilled, c.said.join(''));
report('mecanum-robot');

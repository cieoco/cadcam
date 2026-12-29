// 平行連桿舉臂：末端全程水平、夾得到地上的球、七款夾爪與兩種底盤都裝得上，還能帶自己的 Blockly 板。
import { check, report } from './_harness.mjs';
import { startRobot } from './_robot-rig.mjs';
import { onChassis } from './_parallel-arm.mjs';
import { liveCard } from '../js/blocks/robot-space.js';
import { solidsAt } from '../js/blocks/seat-rule.js';
import recipe from '../recipes/parallel-arm.mjs';
import { buildRecipe } from '../tools/blocks-agent-api.mjs';

const made = await buildRecipe({ recipe }); check('配方：一個自由度、全行程不互撞、切得出來', made.ok && made.check.dof.mobility === 1 && made.check.motion.motors[0].ok && made.check.machining.ok, made.message || '');
const bare = await startRobot({ arm: 'parallel-arm' }), work = bare.work, seat = work.comps.find(c => c.name === '末端座板'), tilt = [], high = [];
for (let a = -85; a <= 80; a += 5) { const p = solidsAt(work, { 1: a }).model.materialParts.find(q => q.partId === seat.id).pose.matrix; tilt.push(Math.hypot(p[8], p[9]), Math.hypot(p[1], p[2])); high.push(p[14]); }
check('末端座板全程水平，也不會左右轉', Math.max(...tilt) < 1e-6, `${Math.max(...tilt)}`);
check('升降行程約 180 mm，最低在安裝面以下', Math.max(...high) - Math.min(...high) > 175 && Math.min(...high) < -50, `${Math.min(...high)} ${Math.max(...high)}`);
const old = await startRobot({ arm: 'swap-tool-arm' }), tip = old.work.comps.find(c => c.name === '末端座板'), lean = a => { const m = solidsAt(old.work, { 1: a }).model.materialParts.find(q => q.partId === tip.id).pose.matrix; return Math.hypot(m[8], m[9]); };
check('對照：原本的單支舉臂末端會傾斜', lean(-60) > 0.4);
const card = liveCard(work, bare.group('arm').ids, { moduleId: 'parallel-arm', zone: 'front' });
check('動作範圍分開算：座板上方不低於安裝面，往下擺的都在車頭外側', card.sweep.length === 2 && card.sweep[0].lo[2] > 0 && card.sweep[1].lo[0] >= card.seatMm[0] / 2 - 0.1 && card.sweep[1].lo[2] < -50, JSON.stringify(card.sweep));

await onChassis('mecanum-chassis');
report('parallel-arm');

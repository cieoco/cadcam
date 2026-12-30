// 引用的機構整組改尺寸（docs/SDD-MODULE-RESIZE.md）：平行連桿舉臂。原理不變、裝得回去、放不下不改、逐件改過不覆蓋。
import { check, report } from './_harness.mjs';
import { startRobot } from './_robot-rig.mjs';
import { KNOBS, knobsOf, preview, resizeModule, valuesOf } from '../js/blocks/module-resize.js';
import { solidsAt, poses, motorRanges } from '../js/blocks/seat-rule.js';
import { planResize } from '../js/blocks/resize-plan.js';
import { buildRecipe } from '../js/blocks/work-builder.js';

const id = 'parallel-arm', k = KNOBS[id];
for (const [link, up] of [[12, 14], [24, 14], [18, 20], [12, 20], [24, 20]]) { const r = await buildRecipe({ recipe: k.recipe({ link, up }) }); check(`範圍的角落 臂長 ${(link - 1) * 8}、軸高 ${(up - 1) * 8}：動得了、全行程不互撞、切得出來`, r.ok && r.check.motion.motors[0].ok && r.check.machining.ok, r.message || ''); }
check('數字換格數：不是 8 的倍數或超出範圍就不收', valuesOf(id, { link: 136, up: 104 }).link === 18 && valuesOf(id, { link: 137, up: 104 }) === null && valuesOf(id, { link: 192, up: 104 }) === null);
for (const [chassis, gripper] of [['four-wheel-box-chassis', 'fused-gear-gripper'], ['mecanum-chassis', 'fused-gear-gripper']]) {
  const rig = await startRobot({ chassis, arm: id, gripper }); await rig.build(); const g = rig.group('arm'), info = await knobsOf(rig.work, rig.robot, g), before = JSON.stringify([rig.work, rig.robot]);
  check(`${chassis}：剛引用時讀得到尺寸，和範例相同`, info && !info.edited && !info.changed.length && !info.broken && info.fields.map(f => f.value).join() === '136,104', JSON.stringify(info));
  const r = await resizeModule(rig.work, rig.robot, g, id, { link: 22, up: 15 }); check(`${chassis}：臂長 168、軸高 112，裝得回去，夾爪也跟著`, r.ok && JSON.stringify([rig.work, rig.robot]) === before, r.reason);
  if (!r.ok) continue; const place = rig.robot.space.place[g.root]; rig.work = r.work; rig.robot = r.robot; const g2 = rig.group('arm'), now = await knobsOf(rig.work, rig.robot, g2), seat = rig.work.comps.find(c => c.name === '末端座板'), motor = [...motorRanges(rig.work.comps.filter(c => g2.ids.includes(c.moduleId))).keys()][0], rest = poses(motorRanges(rig.work.comps))[0], tilt = [];
  for (const a of [-80, -40, 0, 40, 75]) { const m = solidsAt(rig.work, { ...rest, [motor]: a }).model.materialParts.find(p => p.partId === seat.id).pose.matrix; tilt.push(Math.hypot(m[8], m[9])); }
  check(`${chassis}：改完末端仍全程水平，卡片讀得到改了什麼`, Math.max(...tilt) < 1e-6 && now.changed.map(f => `${f.was}→${f.value}`).join() === '136→168,104→112' && !now.edited && !now.broken, `${Math.max(...tilt)} ${JSON.stringify(now.changed)}`);
  check(`${chassis}：位置照舊，夾爪還在手臂上，不互撞，存檔重開讀得回`, rig.robot.space.place[g2.root].zone === place.zone && g2.ids.includes(rig.work.modules.find(m => m.id === rig.group('gripper').root).mount?.to.module) && await rig.clash(rig.reopen()) === '', JSON.stringify(rig.robot.space.place));
  const back = await resizeModule(rig.work, rig.robot, g2, id, now.base); check(`${chassis}：回得到原尺寸`, back.ok && !(await knobsOf(back.work, back.robot, { root: back.root, ids: back.robot.slots.arm })).changed.length, back.reason);
}
const small = await preview(id, { link: 12, up: 14 }), big = await preview(id, { link: 24, up: 14 }), high = await preview(id, { link: 18, up: 20 }), base = await preview(id, k.base);
check('先看：臂長越長伸越遠、舉越高、舉越輕；轉軸越高越搆不到地面', big.far > base.far && base.far > small.far && big.high > small.high && Math.abs(big.lift - 17 / 23) < 1e-9 && high.low > base.low && base.solids.length > 8 && base.from?.length === 16, JSON.stringify([small, base, big, high].map(q => [q.far, q.high, q.low, q.lift])));
const one = await startRobot({ chassis: 'four-wheel-box-chassis', arm: id }); await one.build(); const bar = one.work.comps.find(c => c.name === '下連桿（平行）'), cut = planResize(one.work, { componentId: bar.id, id: 'g', raw: 176, exact: true, topo: {} }); one.work = { ...one.work, comps: cut.comps, params: cut.params, modules: cut.modules };
const odd = await knobsOf(one.work, one.robot, one.group('arm')); check('反例：逐件把下連桿改長，指出末端會歪', /上連桿 136 mm、下連桿 176 mm 不等長/.test(odd.broken) && odd.edited, JSON.stringify([odd.broken, odd.edited]));
const no = await resizeModule(one.work, one.robot, one.group('arm'), id, k.base); check('反例：逐件改過的不整組重算，不蓋掉修改', !no.ok && /逐件改過/.test(no.reason));
const other = await startRobot({ chassis: 'four-wheel-box-chassis', arm: 'swap-tool-arm' }); check('還沒開放的機構回空，沿用逐件修改', await knobsOf(other.work, other.robot, other.group('arm')) === null);
report('module-resize');

// 整組改尺寸：夾爪與升降機構（docs/SDD-MODULE-RESIZE.md）。算式要和立體模型一致，裝得回去，逐件改過不覆蓋。
import { check, report } from './_harness.mjs';
import { startRobot } from './_robot-rig.mjs';
import { KNOBS, knobsOf, preview, resizeModule, valuesOf } from '../js/blocks/module-resize.js';
import { readFileSync } from 'node:fs';
import { gearedDualGap } from '../js/blocks/machines/geared-dual-gripper.js';
import { dualJawGap } from '../js/blocks/machines/dual-jaw-claw.js';
import jawRecipe from '../recipes/vex-v5-dual-jaw-claw.mjs';
import defaultRecipe from '../recipes/geared-dual-gripper.mjs';
import { prepareMotorParts, readStoredProject, storedProject } from '../js/blocks/project-envelope.js';
import { normalizeSnapshot, toSnapshot } from '../js/blocks/schema.js';
import { toMotorParts } from '../js/blocks/motor-part.js';
import { builtinTemplate } from '../js/blocks/builtin-templates.js';
import { loadUnitStarts } from '../js/blocks/examples.js';
import { templateWork } from '../js/blocks/seat-rule.js';
import { rackGuideTravel } from '../js/blocks/rack-limits.js';
import { rackPhaseShift } from '../js/blocks/gear-editor.js';
import tagRecipe from '../recipes/apriltag-rack-lift.mjs';
import { buildRecipe, closeWork, loadWork, checkWork, saveWork } from '../js/blocks/work-builder.js';

const dual = 'geared-dual-gripper';
const jaw = 'vex-v5-dual-jaw-claw';
async function sameExample(recipe, id = dual) {
  const original = readFileSync(new URL('../examples/' + id + '.json', import.meta.url), 'utf8').replaceAll('\r\n', '\n').trimEnd();
  const r = await buildRecipe({ recipe, check: false });
  if (!r.ok) return false;
  const { payload } = saveWork({ workId: r.workId });
  closeWork(r.workId);
  // 目錄範例經過讀回再存檔，正規化會依孔位 ID 補足 counter 並整理欄位順序。
  await prepareMotorParts(payload);
  const s = normalizeSnapshot(readStoredProject(payload));
  if (!s) return false;
  const saved = storedProject(toMotorParts(toSnapshot(s.comps, s, s.counter, s)));
  return JSON.stringify(saved, null, 2) === original;
}
check('立座夾爪：預設配方重產的 JSON 不變', await sameExample(defaultRecipe));
check('立座夾爪：80 mm 合到底還有空隙，再長一格會相撞', gearedDualGap({ arm: 10 }, -14) > 0 && gearedDualGap({ arm: 11 }, -14) < 0 && !valuesOf(dual, { arm: 88, open: 35 }));
check('連桿雙側夾爪：預設配方重產的 JSON 不變', await sameExample(jawRecipe, jaw));
check('連桿雙側夾爪：再長一格指尖投影會重疊', dualJawGap({ link: 6, finger: 9 }, -30) > 0 && dualJawGap({ link: 6, finger: 10 }, -30) < 0 && !valuesOf(jaw, { link: 48, finger: 80 }));
// 舊滑台只有定位錨點。裝車另以工作台可選、有底座的齒條標靶架驗收。
await loadUnitStarts();
const slide = 'rack-lift', tag = 'apriltag-rack-lift', block = 'block-gear-gripper', fused = 'fused-gear-gripper';
check('齒條標靶架：原配方與目錄 JSON 相同', await sameExample(tagRecipe, tag));
for (const [id, original, next] of [[slide, 118, 139], [tag, 67, 51], [block, 90, 45], [fused, 50, 30]]) {
  const k = KNOBS[id], field = k.fields[0], fn = field.id === 'open' ? 'gripper' : 'lift';
  const input = n => valuesOf(id, { [field.id]: n });
  const baseline = JSON.stringify(builtinTemplate(id));
  check(id + '：界外與半格都不接受', !input(field.min - field.step) && !input(field.max + field.step) && !input(field.min + field.step / 2));
  if (k.catalog) check(id + '：預設與目錄逐欄相同', JSON.stringify(k.recipe()) === baseline);
  for (const n of id === slide ? [118, 139, 160] : [field.min, field.max]) {
    const v = input(n), recipe = k.recipe(v);
    let lo = 0, hi = n, workId;
    if (k.catalog) {
      const w = templateWork(recipe);
      if (id === slide) {
        const rack = w.comps.find(c => c.type === 'rack'), gear = w.comps.find(c => c.id === rack.pinion);
        const length = w.params[rack.lenParam], guide = rackGuideTravel(rack.slot.length, rack.slot.width);
        const shift = rackPhaseShift(rack, gear, { length: length + 2 * rack.endMargin, module: gear.module, teeth: gear.teeth, axisDeg: rack.axisDeg });
        const pins = rack.framePins.map(key => w.comps.find(c => c.p1.id === key).p1.y - rack.p1.y);
        check('滑台 ' + n + '：兩端導銷都在槽內，雙孔保留原間距', Math.round(guide.travel) === n &&
          pins.every(y => Math.abs(y - shift) + guide.halfTravel <= rack.slot.length / 2) &&
          Math.abs(rack.holes.find(h => h.id === 'LiftOutputB').u - length / 2 - 9.75) < 1e-6);
        hi = guide.halfTravel * 180 / (Math.PI * w.params[gear.radiusParam]);
        lo = -hi;
      }
      // 預覽用的滑台沒有加工設定（fabrication 為 null），依正式存檔流程省略空設定。
      const loaded = await loadWork({ json: toSnapshot(w.comps, w, w.counter, w) });
      if (!loaded.ok) throw new Error(id + ' ' + n + '：' + loaded.message);
      workId = loaded.workId;
    } else {
      [lo, hi] = recipe.designs.垂直升降立塔.motors[0].servo;
      ({ workId } = await buildRecipe({ recipe, check: false }));
    }
    const steps = Math.ceil(hi - lo), sampleAngles = Array.from({ length: steps + 1 }, (_, i) => lo + (hi - lo) * i / steps);
    const r = await checkWork({ workId, sampleAngles });
    closeWork(workId);
    check(id + ' ' + n + '：全行程每度含兩端、加工與材料干涉', r.ok && r.motion.motors[0]?.ok && r.machining.ok &&
      r.material.status === 'pass' && r.material.posesChecked >= sampleAngles.length, JSON.stringify(r.issues || r.message));
    const view = await preview(id, v, hi);
    check(id + ' ' + n + '：讀回欄位與預覽數字', field.of(v[field.id]) === n && view.solids.length > 0 &&
      view.facts.every(f => Number.isFinite(f.value)) && view.lift === 1 &&
      (fn === 'lift' ? view.facts[0].value === n : view.facts[0].value > view.facts[1].value));
  }
  const rig = await startRobot({ ...(id === slide ? {} : { chassis: 'four-wheel-box-chassis' }), [fn]: id });
  if (id !== slide) await rig.build();
  const g = rig.group(fn), info = await knobsOf(rig.work, rig.robot, g);
  check(id + '：剛引用讀得回原尺寸', info && !info.edited && !info.broken && !info.changed.length && info.fields[0].value === original, JSON.stringify(info));
  const before = JSON.stringify([rig.work, rig.robot]);
  const resized = await resizeModule(rig.work, rig.robot, g, id, input(next));
  check(id + '：整組改尺寸，原件不變', resized.ok && before === JSON.stringify([rig.work, rig.robot]), resized.reason);
  if (!resized.ok) continue;
  rig.work = resized.work; rig.robot = resized.robot;
  const group = rig.group(fn), saved = rig.reopen(), now = await knobsOf(saved, rig.robot, group);
  check(id + '：保存重開讀得回新尺寸', !now.edited && !now.broken && now.fields[0].value === next && group.name === g.name, JSON.stringify(now));
  if (id !== slide) check(id + '：裝回車上不互撞', !!saved.modules.find(m => m.id === group.root).mount && await rig.clash(saved) === '');
  const odd = structuredClone(saved), parts = odd.comps.filter(c => group.ids.includes(c.moduleId));
  if (id === block) parts.find(c => c.standardBlank?.kind === 'arms').standardBlank.arms[1].holes++;
  else if (id === fused) parts.find(c => c.shape === 'jaw').jawTipLength++;
  else parts.find(c => c.type === 'rack').slot.length -= 2;
  const bad = await knobsOf(odd, rig.robot, group);
  check(id + '：逐件改過提示原因且拒絕覆蓋', bad.edited && !!bad.broken && !(await resizeModule(odd, rig.robot, group, id, k.base)).ok);
  const back = await resizeModule(saved, rig.robot, group, id, k.base);
  const restored = back.ok && await knobsOf(back.work, back.robot, { root: back.root, ids: back.robot.slots[fn] });
  check(id + '：改回原尺寸後整組相同，目錄不變', restored && !restored.edited && !restored.broken && !restored.changed.length &&
    JSON.stringify(builtinTemplate(id)) === baseline && (k.catalog ? JSON.stringify(k.recipe(restored.values)) === baseline : await sameExample(k.recipe(restored.values), id)), back.reason);
}
const CASES = [
  [jaw, 'gripper', { link: 56, finger: 56 }, '48,64', [6, 7].flatMap(link => [4, 9, 5, 6, 7, 8].map(finger => ({ link, finger })))],
  [dual, 'gripper', { arm: 64, open: 45 }, '72,35', [{ arm: 6, open: 10 }, { arm: 6, open: 60 }, { arm: 10, open: 10 }, { arm: 10, open: 60 }]],
  ['compact-parallel-claw', 'gripper', { link: 64, tip: 64 }, '40,56', [{ link: 5, tip: 5 }, { link: 9, tip: 5 }, { link: 5, tip: 9 }, { link: 9, tip: 9 }]],
  ['compact-crab-claw', 'gripper', { arm: 88, open: 45 }, '72,30', [{ arm: 8, open: 10 }, { arm: 8, open: 60 }, { arm: 15, open: 10 }, { arm: 15, open: 60 }]],
  ['rack-parallel-gripper', 'gripper', { open: 80, finger: 96 }, '101,80', [{ finger: 8, open: 11 }, { finger: 8, open: 60 }, { finger: 16, open: 11 }, { finger: 16, open: 60 }]],
  ['scissor-lift', 'lift', { layers: 3, arm: 128 }, '2,96', [{ arm: 11, layers: 1 }, { arm: 11, layers: 3 }, { arm: 19, layers: 1 }, { arm: 19, layers: 3 }]]
];
/** 輪廓點換成世界座標。 */
const world = (p, q, h) => { const m = p.pose.matrix; return [0, 1, 2].map(i => m[i] * q.x + m[4 + i] * q.y + m[8 + i] * h + m[12 + i]); };
for (const [id, fn, mm, was, corners] of CASES) {
  const k = KNOBS[id];
  // 立座每一種爪長都掃到最大角度，較小的張開角度共用這段行程。
  const cases = id === dual ? [...corners, ...[7, 8, 9].map(arm => ({ arm, open: 60 }))] : corners;
  for (const v of cases) {
    const recipe = k.recipe(v);
    if (id === jaw) recipe.sampleAngles = Array.from({ length: 61 }, (_, i) => i - 30);
    if (id === dual) recipe.sampleAngles = Array.from({ length: v.open + 15 }, (_, i) => i - 14);
    const r = await buildRecipe({ recipe }), f = k.fields.map(q => q.of(v[q.id])); check(`${id} 範圍的角落 ${f.join('／')}：在範圍內、動得了、全行程不互撞、切得出來`, k.fields.every((q, i) => f[i] >= q.min && f[i] <= q.max && !((f[i] - q.min) % q.step)) && r.ok && r.check.dof.mobility === 1 && r.check.motion.motors[0].ok && r.check.machining.ok && r.check.material.status === 'pass', r.message || JSON.stringify([f, r.check?.material?.status])); }
  for (const f of k.fields) { let ok = true; for (let v = f.min; v <= f.max; v += f.step) if (f.of(f.to(v)) !== v) ok = false; check(`${id} ${f.label}：畫面上的每個數字換過去再換回來都一樣`, ok); }
  const rig = await startRobot({ chassis: 'four-wheel-box-chassis', ...(fn === 'gripper' && id !== dual ? { arm: 'parallel-arm' } : {}), [fn]: id }); await rig.build(); const g = rig.group(fn), info = await knobsOf(rig.work, rig.robot, g), before = JSON.stringify([rig.work, rig.robot]);
  check(`${id}：剛引用時讀得到尺寸，和範例相同`, info && !info.edited && !info.changed.length && !info.broken && info.fields.map(f => f.value).join() === was, JSON.stringify(info));
  const r = await resizeModule(rig.work, rig.robot, g, id, valuesOf(id, mm)); check(`${id}：改完裝得回車上，輸入不變`, r.ok && JSON.stringify([rig.work, rig.robot]) === before, r.reason); if (!r.ok) continue;
  rig.work = r.work; rig.robot = r.robot; const g2 = rig.group(fn), now = await knobsOf(rig.work, rig.robot, g2);
  check(`${id}：讀得回新尺寸、名稱照舊、不互撞`, !now.edited && !now.broken && now.fields.every(f => f.value === mm[f.id]) && g2.name === g.name && !!rig.work.modules.find(m => m.id === g2.root).mount && await rig.clash(rig.reopen()) === '', JSON.stringify(now.fields));
  const back = await resizeModule(rig.work, rig.robot, g2, id, now.base); check(`${id}：回得到原尺寸`, back.ok && !(await knobsOf(back.work, back.robot, { root: back.root, ids: back.robot.slots[fn] })).changed.length, back.reason);
  if (id === jaw && back.ok) {
    const restored = await knobsOf(back.work, back.robot, { root: back.root, ids: back.robot.slots[fn] });
    check('連桿雙側夾爪：還原後整組和原範例相同', !restored.edited && !restored.broken && await sameExample(k.recipe(restored.values), jaw));
    check('連桿雙側夾爪：指尖淨距與夾力比例', k.facts(k.base).map(f => f.value).join() === '123,8' && k.lift(now.values, k.base) === 64 / 56);
    const changed = structuredClone(rig.work);
    changed.comps.find(q => g2.ids.includes(q.moduleId) && q.name === '右側彎臂夾指').standardBlank.arms[1].holes++;
    check('單改右指長後警告並拒絕覆蓋', !!k.broken(changed, g2.ids) && !(await resizeModule(changed, rig.robot, g2, id, k.base)).ok);
  }
  if (id === dual && back.ok) {
    const restored = await knobsOf(back.work, back.robot, { root: back.root, ids: back.robot.slots[fn] });
    check('立座夾爪：還原後整組和原範例相同', !restored.edited && !restored.broken && await sameExample(k.recipe(restored.values)));
    check('立座夾爪：原尺寸的爪尖開口與夾力比例', k.facts(restored.values).map(f => f.value).join() === '136,8' && k.lift(restored.values, k.base) === 1 && k.lift(now.values, k.base) > 1);
  }
  // 把左右（或其中一支）改成不一樣長：要警告，也不能整組重算
  const odd = structuredClone(rig.work), c = odd.comps.find(q => g2.ids.includes(q.moduleId) && /左側傳動連桿|左側同步夾指|左側 138|左側平行從動桿|^左夾指|剪刀臂 A/.test(q.name)); if (c.standardBlank.arms) c.standardBlank.arms[id === dual ? 1 : 0].holes++; else if (c.lenParam) odd.params[c.lenParam] += 8; else { const p = odd.params[c.gParam] > odd.params[c.r1Param] ? c.gParam : c.r1Param; odd.params[p] += 8; }
  const bad = await knobsOf(odd, rig.robot, g2), no = await resizeModule(odd, rig.robot, g2, id, k.base); check(`反例 ${id}：逐件改成不一樣長會警告，也不整組覆蓋`, /不一樣長|不等長/.test(bad.broken) && bad.edited && !no.ok && /逐件改過/.test(no.reason), JSON.stringify([bad.broken, bad.edited]));
}
// 畫面上寫的數字＝立體模型量到的
{
  const { rackGripperGap } = await import('../js/blocks/machines/rack-parallel-gripper.js'), { crabClawGap } = await import('../js/blocks/machines/compact-crab-claw.js'), { parallelClawGap } = await import('../js/blocks/machines/compact-parallel-claw.js'), { scissorHeights } = await import('../js/blocks/machines/scissor-lift.js');
  const { solidsAt, templateWork } = await import('../js/blocks/seat-rule.js'), { template } = await import('../js/blocks/robot-assemble.js');
  const pointsOf = async (id, v, angle) => { const rec = KNOBS[id].recipe(v), { t } = await template(`check-${id}-${JSON.stringify(v)}`, { ...rec, assembly: [{ place: Object.keys(rec.designs)[0], as: 'M', plane: 'xy' }] }), w = templateWork(t), motor = w.comps.find(c => c.motorMount).motorMount.motor, s = solidsAt(w, { [motor]: angle }); return name => { const c = w.comps.find(q => q.name.startsWith(name)), p = s.model.materialParts.find(q => q.partId === c.id); return p.geometry.outlines[0].map(q => world(p, q, 0)); }; };
  const near = (a, b) => Math.abs(a - b) < 1;
  for (const v of [KNOBS[jaw].base, { link: 7, finger: 9 }]) for (const a of [-30, 0, 30]) {
    const rec = KNOBS[jaw].recipe(v);
    const { t } = await template('jaw-gap-' + v.link, { ...rec, assembly: [{ place: Object.keys(rec.designs)[0], as: 'M', plane: 'xy' }] });
    const w = templateWork(t), motor = w.comps.find(c => c.motorMount).motorMount.motor;
    const { model } = solidsAt(w, { [motor]: a });
    const tipX = (side, sign) => {
      const c = w.comps.find(q => q.name === side + '側彎臂夾指'), p = model.materialParts.find(q => q.partId === c.id);
      const half = w.params[c.r1Param] / 2;
      return world(p, { x: half, y: sign * Math.sqrt(3) * half }, 0)[0];
    };
    check(`連桿雙側夾爪 ${v.link} 格在 ${a}°：兩指尖水平淨距與模型一致`, near(tipX('右', -1) - tipX('左', 1) - 13, dualJawGap(v, a)));
  }
  for (const [v, a] of [[{ arm: 11, open: 30 }, -30], [{ arm: 14, open: 30 }, -30], [{ arm: 14, open: 50 }, 12]]) { const at = await pointsOf('compact-crab-claw', v, a), tip = n => { const list = at(n), far = Math.max(...list.map(q => q[0])); return list.filter(q => q[0] > far - 12).map(q => q[1]); }, l = Math.max(...tip('左側 138°')), r = Math.min(...tip('右側 138°')); check(`蟹爪 ${JSON.stringify(v)} 在 ${a}°：開口算式和模型相差不到 1 mm`, near(r - l, crabClawGap(v, a)), `${(r - l).toFixed(2)} ${crabClawGap(v, a).toFixed(2)}`); }
  for (const [v, a] of [[{ link: 5, tip: 7 }, -32], [{ link: 9, tip: 9 }, -32], [{ link: 8, tip: 6 }, 20]]) { const at = await pointsOf('compact-parallel-claw', v, a), l = Math.max(...at('左側單體').map(q => q[1])), r = Math.min(...at('右側單體').map(q => q[1])); check(`平行夾爪 ${JSON.stringify(v)} 在 ${a}°：開口算式和模型相差不到 1 mm`, near(r - l, parallelClawGap(v, a)), `${(r - l).toFixed(2)} ${parallelClawGap(v, a).toFixed(2)}`); }
  for (const a of [-60, 35]) { const at = await pointsOf('rack-parallel-gripper', { finger: 13, open: 35 }, a), tipOf = pts => { const top = Math.max(...pts.map(q => q[1])); return pts.filter(q => q[1] > top - 20).map(q => q[0]); }, r = Math.min(...tipOf(at('右夾指'))), l = Math.max(...tipOf(at('左夾指'))); check(`齒條夾爪在 ${a}°：開口算式和模型相差不到 1 mm`, near(r - l, rackGripperGap(a)), `${(r - l).toFixed(2)} ${rackGripperGap(a).toFixed(2)}`); }
  for (const v of [{ arm: 13, layers: 2 }, { arm: 17, layers: 3 }]) { const tops = []; for (const a of [-65, 65]) { const at = await pointsOf('scissor-lift', v, a), id = v.layers === 1 ? '下層' : '上層', all = at(`${id}剪刀臂 A`), top = Math.max(...all.map(q => q[1])), other = Math.max(...at(`${id}剪刀臂 B`).map(q => q[1])); tops.push(top - 40); check(`剪刀 ${JSON.stringify(v)} 在 ${a}°：頂端兩邊一樣高`, Math.abs(top - other) < .01); } const h = scissorHeights(v); check(`剪刀 ${JSON.stringify(v)}：升高多少和模型一致`, near(Math.abs(tops[0] - tops[1]), h.high - h.low), `${Math.abs(tops[0] - tops[1]).toFixed(2)} ${(h.high - h.low).toFixed(2)}`); }
}
report('module-resize-more');

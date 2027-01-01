// 整組改尺寸：齒條升降、標靶升降架與兩種齒輪夾爪（由 module-resize-more.mjs 拆出，避免超過單支測試的時間上限）。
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
report('module-resize-gear');

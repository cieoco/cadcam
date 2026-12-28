// 積木接合通則（SDD-MY-ROBOT 第 4 節）：接合位置由程式從空孔算出，不為個別機構列表。
// 手臂末端依序換上七種夾爪；底盤頂板驗平放與直立各一，另加反例。
import { check, report } from './_harness.mjs';
import { buildRecipe, saveWork, inspectModule } from '../tools/blocks-agent-api.mjs';
import armRecipe from '../recipes/swap-arm.mjs';
import chassisRecipe from '../recipes/four-wheel-box-chassis.mjs';
import { normalizeSnapshot, toSnapshot } from '../js/blocks/schema.js';
import { readStoredProject, prepareMotorParts } from '../js/blocks/project-envelope.js';
import { builtinTemplate } from '../js/blocks/builtin-templates.js';
import { RULE, SEAT_HINTS, freeHoles, findSeats, joinBySeat, motionIssue, motorRanges } from '../js/blocks/seat-rule.js';
import { prepareScopedExport } from '../js/blocks/export-scope.js';

await inspectModule({ moduleId: 'scissor-lift', id: 'scissor-lift' });   // 載入內建範本
const load = async recipe => { const b = await buildRecipe({ recipe, check: false }), raw = saveWork({ workId: b.workId }).payload; await prepareMotorParts(raw); return normalizeSnapshot(readStoredProject(raw)); };
const template = async id => { const t = builtinTemplate(id); await prepareMotorParts(t); return t; };
const arm = await load(armRecipe), armIds = new Set(arm.modules.map(m => m.id)), rest = w => JSON.stringify([w.comps.filter(c => armIds.has(c.moduleId)).map(c => ({ ...c, holes: c.holes?.map(({ manufactured, ...h }) => h) })), w.modules.filter(m => armIds.has(m.id)).map(({ outputs, ...m }) => m)]);
const reopen = w => normalizeSnapshot(JSON.parse(JSON.stringify(toSnapshot(w.comps, { params: w.params, assemblyMembers: w.assemblyMembers }, w.counter, { modules: w.modules, fabrication: w.fabrication, activeMotor: '1', motorAngles: {} }))));

let work = arm, previous = null;
const base = rest(arm), GRIPPERS = ['block-gear-gripper', 'fused-gear-gripper', 'geared-dual-gripper', 'vex-v5-dual-jaw-claw', 'compact-parallel-claw', 'compact-crab-claw', 'rack-parallel-gripper'];
for (const id of GRIPPERS) {
  if (previous && previous.length > 1) { work = arm; previous = null; }   // 多片組成的先整組拆掉
  const t = await template(id), input = JSON.stringify(work), got = await joinBySeat(work, { hostPart: '末端座板', template: t, replace: previous?.[0] || null, aim: { forward: SEAT_HINTS[id]?.forward || { a: 1, b: 0 }, to: { a: 1, b: 0 }, place: 'front' }, posture: SEAT_HINTS[id]?.posture });
  if (!got.ok) { check(`${id}：裝得上手臂末端`, false, got.reason); continue; }
  const face = got.way === 'face', bolts = face ? got.work.modules.find(m => m.id === got.moduleId).mount.face.selection.axles : [];
  check(`${id}：${face ? `四顆 M3，孔距 ${got.seat.spanMm.join(' × ')} mm` : '直立角碼'}；輸入不變`, JSON.stringify(work) === input && (!face || bolts.length === 4 && bolts.every(a => a.locked) && Math.max(...got.seat.spanMm) >= RULE.minSpanMm));
  check(`${id}：手臂零件不變，沒有殘留前一個夾爪`, rest(got.work) === base && got.work.comps.length === arm.comps.length + t.comps.length);
  check(`${id}：馬達編號不重複，全部有行程`, motorRanges(got.work.comps).size === motorRanges(arm.comps).size + motorRanges(t.comps).size);
  const again = reopen(got.work), issue = again ? motionIssue(again, new Set(got.moduleIds)) : '讀不回來';
  check(`${id}：存檔重開後，手臂 × 夾爪交叉姿態不互撞`, issue === '', issue);
  const out = prepareScopedExport({ ...again, topo: again, exportSettings: again.fabrication.export }, { scope: 'assembly', focus: arm.modules[0].id }, 'dxf');
  check(`${id}：DXF 可輸出`, out.files.length > 0 && out.files.every(f => f.text && !/NaN|Infinity/.test(f.text)));
  previous = got.moduleIds; work = got.work;
}

const chassis = await load(chassisRecipe), deck = chassis.comps.filter(c => /雙層車架/.test(c.name)).at(-1).id;
const flat = await joinBySeat(chassis, { hostPart: deck, template: await template('geared-reduction-lift') });
check('底盤頂板：帶底座的舉臂平放，底面螺絲凸出時自動加 5 mm 隔柱', flat.ok && flat.way === 'face' && flat.seat.gapMm === 5, flat.reason);
check('底盤上下板共用設計：兩片都開同樣四孔', flat.ok && new Set(flat.work.comps.filter(c => /雙層車架/.test(c.name)).map(c => c.holes.filter(h => h.manufactured).map(h => [h.u, h.v].join()).join(';'))).size === 1);
const up = await joinBySeat(chassis, { hostPart: deck, template: await template('scissor-lift') });
check('底盤頂板：背後有馬達的剪刀架直立，用兩組榫槽', up.ok && up.way === 'tab-nut', up.reason);
const wheel = await joinBySeat(chassis, { hostPart: deck, template: await template('flywheel-hood'), tries: 3 });
check('反例：底座太寬的發射座放不下，且不會被硬立起來', !wheel.ok && /平放/.test(wheel.reason), wheel.reason);
const intake = await joinBySeat(chassis, { hostPart: deck, template: await template('dual-roller-intake'), posture: SEAT_HINTS['dual-roller-intake'].posture });
check('反例：只能平放的進料沒有共同空孔時，說明原因', !intake.ok && /共同的空孔/.test(intake.reason), intake.reason);
check('反例：不是標準板不能承接', !(await joinBySeat(arm, { hostPart: '12 齒主動齒輪', template: await template('compact-crab-claw') })).ok);
const map = freeHoles(arm, arm.comps.find(c => c.name === '末端座板'), { reachMm: 8 });
check('空孔圖：板角三個定位點與手臂底下的孔不算空孔', !map.free[0][0] && !map.free[0][8] && !map.free[8][0] && !map.free[4][0]);
check('沒有空孔就沒有位置', findSeats(map, { ...map, free: map.free.map(r => r.map(() => false)) }).length === 0);
report('seat-rule');

// 積木接合通則（SDD-MY-ROBOT 第 4 節）：接合位置由程式從空孔算出，不為個別機構列表。
// 共用：手臂末端依序換上 GRIPPERS。由 seat-rule.mjs 與 seat-rule-more.mjs 各跑一部分，避免超過單支時間上限。
import { check } from './_harness.mjs';
import { buildRecipe, saveWork, inspectModule } from '../tools/blocks-agent-api.mjs';
import armRecipe from '../recipes/swap-tool-arm.mjs';
import { normalizeSnapshot, toSnapshot } from '../js/blocks/schema.js';
import { readStoredProject, prepareMotorParts } from '../js/blocks/project-envelope.js';
import { builtinTemplate } from '../js/blocks/builtin-templates.js';
import { RULE, SEAT_HINTS, joinBySeat, motionIssue, motorRanges } from '../js/blocks/seat-rule.js';
import { prepareScopedExport } from '../js/blocks/export-scope.js';

export async function swapGrippers(GRIPPERS) {
await inspectModule({ moduleId: 'scissor-lift', id: 'scissor-lift' });   // 載入內建範本
const load = async recipe => { const b = await buildRecipe({ recipe, check: false }), raw = saveWork({ workId: b.workId }).payload; await prepareMotorParts(raw); return normalizeSnapshot(readStoredProject(raw)); };
const template = async id => { const t = builtinTemplate(id); await prepareMotorParts(t); return t; };
const arm = await load(armRecipe), armIds = new Set(arm.modules.map(m => m.id)), rest = w => JSON.stringify([w.comps.filter(c => armIds.has(c.moduleId)).map(c => ({ ...c, holes: c.holes?.map(({ manufactured, ...h }) => h) })), w.modules.filter(m => armIds.has(m.id)).map(({ outputs, ...m }) => m)]);
const reopen = w => normalizeSnapshot(JSON.parse(JSON.stringify(toSnapshot(w.comps, { params: w.params, assemblyMembers: w.assemblyMembers }, w.counter, { modules: w.modules, fabrication: w.fabrication, activeMotor: '1', motorAngles: {} }))));

let work = arm, previous = null;
const base = rest(arm);
for (const id of GRIPPERS) {
  if (previous && previous.length > 1) { work = arm; previous = null; }   // 多片組成的先整組拆掉
  const t = await template(id), input = JSON.stringify(work), got = await joinBySeat(work, { hostPart: '末端座板', template: t, replace: previous?.[0] || null, aim: { forward: SEAT_HINTS[id]?.forward || { a: 1, b: 0 }, to: { a: 1, b: 0 }, place: 'front' }, posture: SEAT_HINTS[id]?.posture });
  if (!got.ok) { check(`${id}：裝得上手臂末端`, false, got.reason); continue; }
  const face = got.way === 'face', bolts = face ? got.work.modules.find(m => m.id === got.moduleId).mount.face.selection.axles : [];
  check(`${id}：${face ? `四顆 M3，孔距 ${got.seat.spanMm.join(' × ')} mm` : '直立角碼'}；輸入不變`, JSON.stringify(work) === input && (!face || bolts.length === 4 && bolts.every(a => a.locked) && Math.max(...got.seat.spanMm) >= RULE.minSpanMm));
  check(`${id}：手臂零件不變，沒有殘留前一個夾爪`, rest(got.work) === base && got.work.comps.length === arm.comps.length + t.comps.length);
  check(`${id}：馬達編號不重複，全部有行程`, motorRanges(got.work.comps).size === motorRanges(arm.comps).size + motorRanges(t.comps).size);
  const again = reopen(got.work), issue = again ? await motionIssue(again, new Set(got.moduleIds)) : '讀不回來';
  check(`${id}：存檔重開後，手臂 × 夾爪交叉姿態不互撞`, issue === '', issue);
  const out = prepareScopedExport({ ...again, topo: again, exportSettings: again.fabrication.export }, { scope: 'assembly', focus: arm.modules[0].id }, 'dxf');
  check(`${id}：DXF 可輸出`, out.files.length > 0 && out.files.every(f => f.text && !/NaN|Infinity/.test(f.text)));
  previous = got.moduleIds; work = got.work;
}

}

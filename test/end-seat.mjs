// 末端座（SDD-MY-ROBOT P0）：同一支手臂，五種夾爪逐一互換；手臂 × 夾爪交叉姿態都不互撞，換掉夾爪不動到其他零件。
import { check, report } from './_harness.mjs';
import { buildRecipe, saveWork, inspectModule } from '../tools/blocks-agent-api.mjs';
import recipe from '../recipes/swap-arm.mjs';
import { normalizeSnapshot, toSnapshot } from '../js/blocks/schema.js';
import { readStoredProject, prepareMotorParts } from '../js/blocks/project-envelope.js';
import { builtinTemplate } from '../js/blocks/builtin-templates.js';
import { mountOnEndSeat, seatSites, END_SEAT, END_SEAT_MODULES } from '../js/blocks/seats.js';
import { faceCandidateModel } from '../js/blocks/face-candidate.js';
import { withPivotHardware } from '../js/blocks3d/pivot-hardware.js';
import { motorCollisionParts } from '../js/blocks3d/motor-collision.js';
import { checkMaterialInterference } from '../js/blocks/material-interference.js';
import { prepareScopedExport } from '../js/blocks/export-scope.js';

const HOLES = 4, ARM = [-60, -30, 0, 30, 60];
await inspectModule({ moduleId: 'scissor-lift', id: 'scissor-lift' });   // 載入內建範本
const built = await buildRecipe({ recipe });
check('空手臂建立並通過檢查（含五個姿態的互撞）', built.ok && built.check.material.status === 'pass' && built.check.material.posesChecked === 5, built.message || '');
const raw = saveWork({ workId: built.workId }).payload; await prepareMotorParts(raw);
const arm = normalizeSnapshot(readStoredProject(raw)), seat = arm.modules.find(m => arm.comps.some(c => c.moduleId === m.id && c.name === '末端座板'));
const hostModule = seat.id, armIds = new Set(arm.modules.map(m => m.id));
const hits = (w, armDeg, gripDeg, motor) => {
  const s = faceCandidateModel({ work: { ...w, activeMotor: '1' } }, { theta: armDeg, motorAngles: { 1: armDeg, [motor]: gripDeg } });
  if (!s?.model || s.solveValidity?.valid === false) return ['無解'];
  const axle = (s.model.geometryDiagnostics || []).filter(d => d.code === 'axle_invalid'); if (axle.length) return axle.map(d => d.reason);
  const m = withPivotHardware(s.model), have = new Set((m.collisionParts || []).map(p => p.partId));
  return checkMaterialInterference({ ...m, collisionParts: [...(m.collisionParts || []), ...motorCollisionParts(m, w.fabrication).filter(p => !have.has(p.partId))] }).findings.map(f => f.partIds.join('+'));
};
const rest = w => JSON.stringify([w.comps.filter(c => armIds.has(c.moduleId)), w.modules.filter(m => armIds.has(m.id))]);

let work = arm, first = null, previous = null;
for (const moduleId of Object.keys(END_SEAT_MODULES)) {
  const template = builtinTemplate(moduleId); await prepareMotorParts(template);
  const input = JSON.stringify(work), got = await mountOnEndSeat(work, { hostModule, hostPart: '末端座板', hostStart: 1, template, moduleId });
  if (!got.ok) { check(`${moduleId}：裝得上`, false, got.reason); continue; }
  check(`${moduleId}：裝上末端座，輸入作品不變`, JSON.stringify(work) === input && got.work.modules.length === arm.modules.length + 1);
  if (previous) check(`${moduleId}：換掉前一個夾爪，零件與參數沒有殘留`, got.replaced.join() === previous && got.work.comps.length === arm.comps.length + template.comps.length && Object.keys(got.work.params).length === Object.keys({ ...arm.params }).length + Object.keys(template.params).length, `${Object.keys(got.work.params).length}`);
  if (!first) first = rest(got.work); else check(`${moduleId}：手臂與座板逐字不變`, rest(got.work) === first);
  const mine = got.work.comps.filter(c => c.moduleId === got.moduleId), plate = mine.find(c => c.standardBlank?.kind === 'plate'), drive = mine.find(c => c.motorMount), motor = String(drive.motorMount.motor);
  check(`${moduleId}：四顆 M3 全部鎖固，馬達編號不與手臂重複`, got.work.modules.at(-1).mount.face.selection.axles.length === HOLES && got.work.modules.at(-1).mount.face.selection.axles.every(a => a.locked) && motor !== '1' && plate.holes.filter(h => h.manufactured).length >= HOLES);
  const lo = drive.servoStart, hi = drive.servoEnd, bad = [];
  for (const a of ARM) for (const g of [lo, (lo + hi) / 2, hi]) { const h = hits(got.work, a, g, motor); if (h.length) bad.push(`臂${a}/爪${g}：${h.slice(0, 2).join('、')}`); }
  check(`${moduleId}：手臂 5 姿態 × 夾爪 3 開合（${lo}～${hi}°）都不互撞`, Number.isFinite(lo) && Number.isFinite(hi) && !bad.length, bad.slice(0, 4).join('；'));
  const again = normalizeSnapshot(JSON.parse(JSON.stringify(toSnapshot(got.work.comps, { params: got.work.params, assemblyMembers: got.work.assemblyMembers }, got.work.counter, { modules: got.work.modules, fabrication: got.work.fabrication, activeMotor: '1', motorAngles: {} }))));
  check(`${moduleId}：存檔重開後四孔仍對齊`, !!again && !hits(again, 0, (lo + hi) / 2, motor).length);
  const out = prepareScopedExport({ ...again, topo: again, exportSettings: again.fabrication.export }, { scope: 'assembly', focus: hostModule }, 'dxf');
  check(`${moduleId}：DXF 可輸出`, out.files.length > 0 && out.files.every(f => f.text && !/NaN|Infinity/.test(f.text)));
  previous = got.moduleId; work = got.work;
}

// 反例
const t = builtinTemplate('compact-crab-claw'); await prepareMotorParts(t);
check('沒有末端座的模組：說明原因、不硬裝', !(await mountOnEndSeat(arm, { hostModule, hostPart: '末端座板', hostStart: 1, template: t, moduleId: 'rack-parallel-gripper' })).ok);
const small = structuredClone(arm), sp = small.comps.find(c => c.name === '末端座板'); small.params[sp.r1Param] = 40;
check('座板不夠寬：拒絕', (await mountOnEndSeat(small, { hostModule, hostPart: '末端座板', hostStart: 1, template: t, moduleId: 'compact-crab-claw' })).reason?.includes('太小'));
check('末端座是 48 × 8 mm', END_SEAT.acrossCells * 8 === 48 && END_SEAT.depthCells * 8 === 8 && seatSites(arm.comps.find(c => c.name === '末端座板'), arm.params, { start: 1 }, END_SEAT, true).length === HOLES);
report('end-seat');

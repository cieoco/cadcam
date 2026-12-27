/** 共同安裝座（docs/SDD-MY-ROBOT.md 第 4 節）：兩片標準板面對面、8 mm 孔格對齊，用同一組 M3 鎖住。
 *  末端座＝48 × 8 mm 四孔，在夾爪座板的後緣兩排、手臂末端座板的前緣兩排。純資料，不改輸入作品。 */
import { instantiateTemplate, unmountModule, referencedParamKeys } from './module-operations.js';
import { buildFaceCandidate } from './face-candidate.js';
import { pointKeysFor } from './part-types.js';
import { prepareMotorParts } from './project-envelope.js';

const P = 8, clone = v => structuredClone(v), fail = reason => ({ ok: false, reason });
export const END_SEAT = Object.freeze({ id: 'end', name: '末端座', acrossCells: 6, depthCells: 1 });   // 48 × 8 mm

/** 各夾爪的後緣在座板哪一側、第一孔在第幾格（0 起算）。只列全行程都不碰到螺絲頭與螺帽的位置。 */
export const END_SEAT_MODULES = Object.freeze({
  'block-gear-gripper': { rear: 'back', start: 4 },        // 座板 16 孔寬，偏中心 4 mm
  'fused-gear-gripper': { rear: 'back', start: 1 },        // 座板 10 孔寬，偏中心 4 mm
  'vex-v5-dual-jaw-claw': { rear: 'back', start: 5 },
  'compact-parallel-claw': { rear: 'left', start: 3 },
  'compact-crab-claw': { rear: 'left', start: 3 }
});

const cells = (c, params) => ({ cols: Math.round(params[c.gParam] / P) + 1, rows: Math.round(params[c.r1Param] / P) + 1 });
const plateOf = (comps, moduleId, partId) => comps.find(c => c.moduleId === moduleId && c.standardBlank?.kind === 'plate' && (!partId || c.id === partId || c.name === partId));

/** 四孔在座板上的位置（mm，自板角第一孔起算）。順序固定：沿寬度由右到左（面朝前方看），每處先後緣再前緣。 */
export function seatSites(plate, params, { rear, start }, seat = END_SEAT, host = false) {
  const { cols, rows } = cells(plate, params), out = [];
  for (const i of [0, seat.acrossCells]) for (const j of [0, seat.depthCells]) {
    if (host) out.push([cols - 1 - seat.depthCells + j, start + i]);                 // 承接板：前緣（＋u）最外兩排
    else if (rear === 'left') out.push([j, start + i]);
    else out.push([start + seat.acrossCells - i, j]);                                // 後緣在下方：轉 −90° 後朝前
  }
  return out.every(([u, v]) => u >= 0 && v >= 0 && u < cols && v < rows) ? out.map(([u, v]) => [u * P, v * P]) : null;
}
const drill = (plate, sites) => ({ ...plate, holes: plate.holes.map(h => sites.some(([u, v]) => Math.abs(h.u - u) < 1e-6 && Math.abs(h.v - v) < 1e-6) ? { ...h, manufactured: true } : h) });

/** 把模組範本裝到承接板的末端座；同一座上已有的模組會換掉，其他零件逐字不動。 */
export async function mountOnEndSeat(source, { hostModule, hostPart, hostStart, template, moduleId }) {
  const spec = END_SEAT_MODULES[moduleId];
  if (!spec) return fail('這個模組還沒有末端座，不能直接換上。');
  if (template?.kind !== 'blocks-module') return fail('末端座目前只接受單一設計的模組。');
  let work = clone(source); work.params = work.params || work.topo?.params || {};
  const host = plateOf(work.comps, hostModule, hostPart);
  if (!host) return fail('找不到末端座板。');
  const hostSites = seatSites(host, work.params, { start: hostStart }, END_SEAT, true);
  if (!hostSites) return fail('末端座板太小，放不下 48 × 8 mm 的四個孔。');
  const old = work.modules.filter(m => m.mount?.face?.selection?.axles?.some(a => a.a[0] === host.id && hostSites.some(([u, v]) => a.a[1] === u && a.a[2] === v)));
  for (const m of old) {
    if (work.modules.some(q => q.mount?.to?.module === m.id)) return fail(`「${m.name}」上還接有其他設計，請先拆下。`);
    const off = unmountModule(work.comps, work.modules, m.id, work.params); if (!off.ok) return fail('原本的夾爪無法拆下。');
    const gone = work.comps.filter(c => c.moduleId === m.id), comps = off.comps.filter(c => c.moduleId !== m.id), keep = new Set(referencedParamKeys(comps)), drop = referencedParamKeys(gone);
    work = { ...work, comps, modules: off.modules.filter(q => q.id !== m.id), params: Object.fromEntries(Object.entries(work.params).filter(([k]) => keep.has(k) || ![...drop].includes(k))) };
    if (work.assemblyMembers) work.assemblyMembers = work.assemblyMembers.filter(id => id !== m.id);
  }
  const tokens = new Set(work.modules.map(m => m.id)), motors = new Set();
  JSON.stringify(work.comps, (k, v) => { if (k === 'physicalMotor' || k === 'motor' && typeof v === 'string') motors.add(String(v)); else if (k === 'id' && typeof v === 'string') tokens.add(v); return v; });
  Object.keys(work.params).forEach(k => tokens.add(k));
  const made = instantiateTemplate(template, { counter: Number(work.counter) || 0, existingTokens: tokens, usedMotorIds: [...motors] });
  const plate = made.comps.find(c => c.standardBlank?.kind === 'plate'), params = { ...work.params, ...made.params }, sites = seatSites(plate, params, spec);
  if (!sites) return fail('夾爪座板放不下 48 × 8 mm 的四個孔。');
  // 只開座的四孔；板件中心對中心換算成位移，旋轉只有 0° 或 −90°。
  work = { ...work, params, counter: made.counter, comps: [...work.comps.map(c => c.id === host.id ? drill(c, hostSites) : c), ...made.comps.map(c => c === plate ? drill(c, sites) : c)], modules: [...work.modules, made.module],
    ...(work.assemblyMembers ? { assemblyMembers: [...work.assemblyMembers, made.module.id] } : {}) };
  delete work.topo;
  await prepareMotorParts(work);
  const mid = c => { const n = cells(c, params); return [(n.cols - 1) * P / 2, (n.rows - 1) * P / 2]; }, hc = mid(host), cc = mid(plate), turns = spec.rear === 'left' ? 0 : 3;
  const local = [sites[0][0] - cc[0], sites[0][1] - cc[1]], turned = turns ? [local[1], -local[0]] : local;
  const selection = { hostFace: 'top', childFace: 'bottom', alignU: 0, alignV: 0, offsetU: hostSites[0][0] - hc[0] - turned[0], offsetV: hostSites[0][1] - hc[1] - turned[1], gap: 0, quarterTurns: turns,
    axles: hostSites.map((s, i) => ({ a: [host.id, ...s], b: [plate.id, ...sites[i]], locked: true, gap: 0 })) };
  const candidate = buildFaceCandidate(work, { childId: made.module.id, hostEndpoint: { moduleId: hostModule, partId: host.id }, childEndpoint: { partId: plate.id }, selection });
  return candidate.ok ? { ok: true, work: clone(candidate.work), moduleId: made.module.id, replaced: old.map(m => m.id), candidate } : fail(candidate.reason);
}

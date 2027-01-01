/** 直接在車上設計（D2）：在自己的機構裡加板、從孔拉桿、裝舵機、改尺寸。純資料，不改輸入，無 DOM，用到才載入。
 *  每個動作都沿用設計頁同一套計算：標準積木、插銷、馬達安裝。座標是這個機構自己那一面的 2D 座標。 */
import { makeStandardBlank, standardGearHoles } from './standard-blank.js';
import { planInsertPin } from './pin-ops.js';
import { actuatorHostPoints, actuatorPoint, fixedPlate, planMotorInstallation, quickMotorChoices } from './actuator-installation.js';
import { planActuatorPlateHoles } from './actuator-plate-holes.js';
import { compileTopology } from '../core/topology.js';
import { solveTopology } from '../multilink/solver.js';
import { assembleRobot, insert, swapSlot } from './robot-assemble.js';
import { SEAT_SOURCE } from './robot-space.js';
import { motionIssue, motorRanges, takeOff } from './seat-rule.js';
import { assign, groupsOf } from './my-robot.js';
import { release } from './my-robot-join.js';
import { planResize } from './resize-plan.js';
import { OWN_FLAT, OWN_UPRIGHT } from './module-card.js';

export const P = 8, PLATE = Object.freeze({ cols: 11, rows: 7, least: 3, most: 40 }), BAR = Object.freeze({ least: 2, most: 40 }), END = Object.freeze({ cols: 9, rows: 7 });
const fail = reason => ({ ok: false, reason }), whole = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
export const sizeMm = n => (n - 1) * P + 13;
export const isOwn = m => m?.source === OWN_UPRIGHT || m?.source === OWN_FLAT;
const mine = (work, id) => work.comps.filter(c => c.moduleId === id);
const freshId = work => { const used = JSON.stringify([work.comps, Object.keys(work.params)]); let n = Number(work.counter) || 0; do n++; while (used.includes(`"Blank${n}`)); return n; };

/** 開一個新的自己設計的機構：一片固定的板。up：立起來（舵機可以裝在背面）或平放。 */
export function startOwn(work, robot, fn, { cols = PLATE.cols, rows = PLATE.rows, up = true, name = '' } = {}) {
  if (![cols, rows].every(v => whole(v, PLATE.least, PLATE.most))) return fail(`板子每邊 ${PLATE.least}–${PLATE.most} 孔。`);
  const made = makeStandardBlank({ kind: 'plate', columns: cols, rows, n: 1 }); if (!made.ok) return fail(made.message);
  made.comp.p1.type = made.comp.p2.type = 'fixed'; made.comp.name = '底板';
  const added = insert(work, { kind: 'blocks-module', v: 1, name: name || '自己設計', comps: [made.comp], params: made.params }), root = added.ids[0];
  added.work.modules = added.work.modules.map(m => m.id === root ? { ...m, source: up ? OWN_UPRIGHT : OWN_FLAT } : m);
  return { ok: true, work: added.work, robot: assign(robot, fn, [root]), root };
}
/** 這個機構目前每個接點的位置；馬達停在 angles（沒給就用 0 度）。 */
export function pointsOf(work, id, angles = {}) {
  const comps = mine(work, id), r = solveTopology(compileTopology(comps, { params: work.params }, new Set()), { thetaDeg: 0, motorAngles: Object.fromEntries([...motorRanges(comps).keys()].map(m => [m, angles[m] ?? 0])), _prevPoints: {} });
  const out = {}; for (const c of comps) for (const p of actuatorHostPoints(c)) out[p.id] = r?.points?.[p.id] || out[p.id] || { x: p.x, y: p.y };
  return out;
}
// topo：前一次接合留下的舊尺寸表，不能帶著走
const back = ({ topo, ...work }, id, comps, params) => ({ ...work, comps: [...work.comps.filter(c => c.moduleId !== id), ...comps.map(c => ({ ...c, moduleId: id }))], params: { ...work.params, ...params } });
/** 從某片零件的孔拉一根桿：連接的孔自動加插銷。holes 是桿子的孔數，deg 是方向。 */
export function addBar(work, id, { hostId, holeId, holes, deg = 0 }) {
  if (!whole(holes, BAR.least, BAR.most)) return fail(`桿子 ${BAR.least}–${BAR.most} 孔。`);
  const comps = mine(work, id), host = comps.find(c => c.id === hostId), hole = host && actuatorHostPoints(host).find(p => p.id === holeId || p.key === holeId); if (!hole) return fail('請點一個孔。');
  const points = pointsOf(work, id), at = points[hole.id], n = freshId(work), made = makeStandardBlank({ kind: 'bar', columns: holes, n, origin: { x: at.x, y: at.y } }); if (!made.ok) return fail(made.message);
  const a = deg * Math.PI / 180, bar = { ...made.comp, moduleId: id, name: '桿子' }; bar.p2 = { ...bar.p2, x: at.x + (holes - 1) * P * Math.cos(a), y: at.y + (holes - 1) * P * Math.sin(a) };
  const list = [...comps, bar], params = { ...work.params, ...made.params }, r = planInsertPin({ comps: list, params, modules: work.modules, counter: n, points: { ...points, [bar.p1.id]: { ...at }, [bar.p2.id]: { x: bar.p2.x, y: bar.p2.y } }, theta: 0, motorAngles: {} }, { ownerId: bar.id, otherId: host.id, from: bar.p1.id, to: hole.id });
  if (!r.ok) return fail(r.message);
  return { ok: true, work: { ...back(work, id, r.comps, r.params || params), counter: n }, id: bar.id, pin: hole.id };
}
/** 在會動的零件上加一片板（例如夾爪的座板）：沿著那根桿子，用兩個插銷固定，會跟著一起動。 */
export function addPlate(work, id, { hostId, holeId, cols = END.cols, rows = END.rows }) {
  if (![cols, rows].every(v => whole(v, PLATE.least, PLATE.most))) return fail(`板子每邊 ${PLATE.least}–${PLATE.most} 孔。`);
  const comps = mine(work, id), host = comps.find(c => c.id === hostId), points = pointsOf(work, id); if (!host || host.id === comps[0].id) return fail('底板不會動。請點桿子上的孔，板子才會跟著桿子走。');
  const list = actuatorHostPoints(host).map(p => ({ id: p.id, ...points[p.id] })), one = list.find(p => p.id === holeId); if (!one) return fail('請點一個孔。');
  const a = points[host.p1.id], b = points[host.p2.id], L = Math.hypot(b.x - a.x, b.y - a.y), ux = (b.x - a.x) / L, uy = (b.y - a.y) / L, s = (one.x - a.x) * ux + (one.y - a.y) * uy, sign = s >= 16 - 1e-6 ? 1 : -1;   // 第二個插銷往根部退 16 mm
  const two = list.find(p => Math.hypot(p.x - one.x + sign * 16 * ux, p.y - one.y + sign * 16 * uy) < 1e-3); if (!two) return fail('這根桿子太短，要有兩個相距 16 mm 的孔才能把板子固定住。');
  const n = freshId(work), made = makeStandardBlank({ kind: 'plate', columns: cols, rows, n }); if (!made.ok) return fail(made.message);
  const deg = Math.atan2(uy, ux) * sign, mid = Math.floor((rows - 1) / 2) * P, cs = Math.cos(deg), sn = Math.sin(deg), o = { x: two.x + mid * sn, y: two.y - mid * cs }, put = p => ({ ...p, x: o.x + p.x * cs - p.y * sn, y: o.y + p.x * sn + p.y * cs });   // 板子中線對齊桿子
  let plate = { ...made.comp, moduleId: id, name: '末端板' }; plate = { ...plate, p1: put(plate.p1), p2: put(plate.p2), p3: put(plate.p3) };
  let next = { ...back(work, id, [...comps, plate], made.params), counter: n };
  for (const [u, to] of [[0, two.id], [16, one.id]]) {
    const own = mine(next, id).find(c => c.id === plate.id), from = actuatorHostPoints(own).find(p => Math.abs((p.u ?? (p.key === 'p1' ? 0 : -1)) - u) < 1e-6 && Math.abs((p.v ?? 0) - mid) < 1e-6), r = from && planInsertPin({ comps: mine(next, id), params: next.params, modules: next.modules, counter: n, points: pointsOf(next, id), theta: 0, motorAngles: {} }, { ownerId: plate.id, otherId: host.id, from: from.id, to });
    if (!r?.ok) return fail(r?.message || '板子上沒有對得到的孔。'); next = back(next, id, r.comps, r.params);
  }
  return { ok: true, work: next, id: plate.id };
}
/** 在有插銷的孔裝馬達：外殼找不會動的那片，帶動會動的那根；轉不進去就換方向。face 可指定裝正面或背面。 */
export function addMotor(work, id, { nodeId, type = 'mg995', face, start = 0, end = 90, outputId = '' }) {
  const comps = mine(work, id), points = pointsOf(work, id), source = { comps, params: work.params, fabrication: work.fabrication, counter: work.counter, moduleId: id }, stay = c => { const h = comps.find(q => q.id === c.hostId); return !h ? 0 : fixedPlate(h, comps) ? 3 : [h.p1, h.p2].every(q => q?.type === 'fixed') ? 2 : h.type === 'triangle' ? 1 : 0; };
  const list = quickMotorChoices(comps, outputId).filter(c => c.nodeId === nodeId && c.hostId !== 'world').sort((a, b) => stay(b) - stay(a)); if (!list.length) return fail('這個孔還沒有會動的桿子。先從這個孔拉一根桿，再裝馬達。');
  const faces = face ? [face] : work.modules.find(m => m.id === id)?.source === OWN_FLAT ? ['front', 'back'] : ['back', 'front'], used = new Set(motorRanges(work.comps).keys()); let motorId = 1; while (used.has(String(motorId))) motorId++;
  let why = '';
  for (const side of faces) for (const pick of list) for (const turn of [{ reversed: false, angleDeg: 0 }, { reversed: true, angleDeg: 0 }, { reversed: false, angleDeg: 90 }, { reversed: false, angleDeg: -90 }]) {
    const r = planMotorInstallation(source, { ...pick, ...turn, type, face: side, start, end, motorId: String(motorId), angle: 0 }, points, {});
    if (!r.ok || r.mountIssue || !r.simulation.ok) { why ||= r.message || r.mountIssue || r.simulation?.message; continue; }
    const holes = planActuatorPlateHoles({ ...source, comps: r.comps, modules: work.modules }, { assembly: true }); if (!holes.ok) { why ||= holes.message; continue; }
    return { ok: true, work: { ...back(work, id, holes.comps, r.params), ...(r.fabrication ? { fabrication: r.fabrication } : {}) }, motor: r.motor, center: r.center, outputId: pick.outputId, hostId: pick.hostId, face: side };
  }
  return fail(why || '這裡裝不下。');
}
const slots = c => [c.p1, c.p2, c.p3, ...(c.holes || []), ...(c.standardBlank?.mountHoles || [])].filter(Boolean);
const MOTOR = ['isInput', 'physicalMotor', 'motorType', 'motorCarrier', 'motorMount', 'phaseOffset', 'servoStart', 'servoEnd'];
/** 拿掉馬達：桿子與插銷留著，外殼佔用的孔還回來。 */
export function dropMotor(work, id, motor) {
  const comps = structuredClone(mine(work, id)), out = comps.find(c => String(c.motorMount?.motor) === String(motor)); if (!out) return fail('找不到這顆馬達。');
  const center = out.motorMount.center, still = new Set(comps.filter(c => fixedPlate(c, comps)).flatMap(c => [c.p1.id, c.p2.id]));
  for (const c of comps) { for (const p of slots(c)) if (p.id === center) { delete p.physicalMotor; if (p.type === 'fixed' && !still.has(center)) p.type = 'floating'; } if (c.motorMountPoint === center) { delete c.motorMountPoint; delete c.frameSeparate; } }
  for (const k of MOTOR) delete out[k]; out.isInput = false;
  const holes = planActuatorPlateHoles({ comps, params: work.params, modules: work.modules, fabrication: work.fabrication }, { assembly: true });
  return { ok: true, work: back(work, id, holes.ok ? holes.comps : comps) };
}
/** 拿掉一片零件，連同它帶的馬達，以及拿掉之後沒有接在底板上的零件。 */
export function dropPart(work, id, partId) {
  let next = work; const base = mine(work, id)[0]; if (partId === base.id) return fail('底板是整個機構的底，不能單獨拿掉；要重來請拿掉整個機構。');
  for (const g of reductionsOf(work, id)) if ([g.small, g.big, g.bar].includes(partId)) { const r = dropReduction(next, id, g.motor); if (!r.ok) return r; next = r.work; if (partId !== g.bar) return { ok: true, work: next, gone: 2 }; }
  for (const c of mine(next, id)) if (c.id === partId && c.motorMount || c.motorMount?.frameBody === partId) { const r = dropMotor(next, id, c.motorMount.motor); if (!r.ok) return r; next = r.work; }
  const left = mine(next, id).filter(c => c.id !== partId), keep = new Set([base.id]); for (let n = -1; n !== keep.size;) { n = keep.size; const ids = new Set(left.filter(c => keep.has(c.id)).flatMap(c => slots(c).map(p => p.id))); for (const c of left) if (slots(c).some(p => ids.has(p.id))) keep.add(c.id); }
  for (const c of left) if (!keep.has(c.id) && c.motorMount) { const r = dropMotor(next, id, c.motorMount.motor); if (r.ok) next = r.work; }
  const gone = mine(next, id).length - keep.size; next = { ...next, comps: next.comps.filter(c => c.moduleId !== id || keep.has(c.id)) };
  return { ok: true, work: next, gone };
}
/** 改板子或桿子的孔數。桿子固定在接著的那一端，板子左右對稱長大、下緣不動。 */
export function resizePart(work, id, partId, { cols, rows, down = false }) {   // down：往下加高，上緣不動
  let next = work; const gear = mine(work, id).find(c => c.type === 'gear' && c.mesh && mine(work, id).some(b => b.id === partId && b.type === 'bar' && slots(b).some(p => p.id === c.p2.id)));
  for (const [axis, n] of [['g', cols], ['r1', rows]]) {
    if (n === undefined) continue; const c = next.comps.find(q => q.id === partId), bar = c.type === 'bar', lim = bar ? BAR : PLATE; if (!whole(n, lim.least, lim.most)) return fail(bar ? `桿子 ${BAR.least}–${BAR.most} 孔。` : `板子每邊 ${PLATE.least}–${PLATE.most} 孔。`);
    if (Math.round(next.params[bar ? c.lenParam : axis === 'g' ? c.gParam : c.r1Param] / P) + 1 === n) continue;
    const r = planResize({ comps: next.comps, modules: next.modules, params: next.params, fabrication: next.fabrication }, { componentId: partId, id: axis, raw: (n - 1) * P, exact: true, topo: {}, ...(down && axis === 'r1' ? { basis: 'end' } : {}) }); if (!r.ok) return fail(r.message);
    if (gear) { const q = actuatorHostPoints(r.comps.find(c => c.id === partId)), [a, b] = [gear.p1, gear.p2].map(p => q.find(h => h.id === p.id)); if (!a || !b || Math.abs(Math.hypot(a.x - b.x, a.y - b.y) - gear.pinRadius) > 1e-5) return fail('改這個長度會動到齒輪的插銷。先拿掉齒輪減速再改。'); }
    next = { ...next, comps: r.comps, params: r.params, modules: r.modules || next.modules };
  }
  return { ok: true, work: next };
}
/** 桿子換方向；只有一個插銷、還沒裝馬達時可以轉。 */
export function turnBar(work, id, partId, deg) {
  const comps = structuredClone(mine(work, id)), bar = comps.find(c => c.id === partId), used = q => comps.some(c => c !== bar && slots(c).some(p => p.id === q.id)), end = used(bar.p1) ? 'p1' : 'p2', free = end === 'p1' ? 'p2' : 'p1'; if (bar.motorMount || used(bar[free]) || (bar.holes || []).some(used)) return fail('這根桿子已經接了別的零件，方向由接點決定。');
  const at = pointsOf(work, id)[bar[end].id], L = work.params[bar.lenParam], a = deg * Math.PI / 180; Object.assign(bar[end], { x: at.x, y: at.y }); Object.assign(bar[free], { x: at.x + L * Math.cos(a), y: at.y + L * Math.sin(a) });
  return { ok: true, work: back(work, id, comps) };
}
/** 加完零件之後檢查會不會撞；裝在車上的先試著墊高或重新找位置（still：不重新裝）。回傳 { work, robot, hit, moved }。 */
export async function settle(work, robot, fn, id, { redo = false, still = false, tick } = {}) {
  const g = groupsOf(work.modules, robot, fn).find(q => q.ids.includes(id)), root = g && work.modules.find(m => m.id === g.root); if (!root) return { work, robot, hit: '' };
  let hit = redo ? '要重新裝' : await motionIssue(work, new Set(g.ids), tick, 20); if (!hit || !root.mount || still) return { work, robot, hit: root.mount ? hit : '' };
  let base = release(work, g.root) || work, bot = robot;
  if (root.source === SEAT_SOURCE) {   // 小底座是照機構大小配的：拿掉，重新配一片
    const free = release(base, id), keep = g.ids.filter(q => q !== g.root); if (free) { base = takeOff(free, [g.root]); bot = swapSlot(robot, fn, g.ids, keep); }
  }
  const r = await assembleRobot(base, bot, { tick }); if (!r) return { work, robot, hit };
  const now = groupsOf(r.work.modules, r.robot, fn).find(q => q.ids.includes(id)); if (!now || !r.work.modules.find(m => m.id === now.root).mount) return { work, robot, hit: redo ? r.said.join('') : hit };
  hit = await motionIssue(r.work, new Set(now.ids), tick, 20); return hit ? { work, robot, hit } : { work: r.work, robot: r.robot, hit: '', moved: true, said: r.said };
}
/** 舵機轉的範圍會撞到：找一個不會撞的，先縮小、再換方向。 */
export async function safeSwing(work, robot, fn, id, request, tick) {
  const { start = 0, end = 90, type = 'mg995' } = request, half = Math.trunc(end / 10) * 5, flat = work.modules.find(m => m.id === id)?.source === OWN_FLAT;
  const list = type !== 'mg995' || request.exact ? [[start, end]] : [[start, end], [start, half], [Math.trunc(half / 2), end], [0, -90], [0, -45], [-45, 45]].filter(([a, b], i, all) => a !== b && all.findIndex(q => q[0] === a && q[1] === b) === i);
  let first = '';
  for (const [n, [a, b]] of list.entries()) {
    const r = addMotor(work, id, { ...request, start: a, end: b }); if (!r.ok) return r;
    const s = await settle(r.work, robot, fn, id, { still: !flat || n > 0, tick }); if (!s.hit) return { ...r, ...s, start: a, end: b, was: first }; first ||= s.hit;
  }
  return { ...fail(first), hit: first };
}
/** 做過的步驟：從零件讀回來，不另外存。 */
export function stepsOf(work, id) {
  const comps = mine(work, id), count = new Map(), out = [], holes = (c, k) => Math.round(work.params[c[k]] / P) + 1, no = new Map();
  for (const c of comps) for (const q of new Set(actuatorHostPoints(c).map(p => p.id))) count.set(q, (count.get(q) || 0) + 1);
  const seen = new Set(), label = (c, base) => { const n = (no.get(base) || 0) + 1; no.set(base, n); return n > 1 ? `${base} ${n}` : base; };
  for (const c of comps) {
    const plate = c.standardBlank?.kind === 'plate', bar = c.type === 'bar' && c.standardBlank, gear = c.type === 'gear'; if (c.type === 'anchor') continue;
    out.push({ kind: plate ? 'plate' : bar ? 'bar' : gear ? 'gear' : 'part', id: c.id, name: label(c, (c.name || '零件').replace(/（.*）/, '')), size: plate ? `${holes(c, 'gParam')} × ${holes(c, 'r1Param')} 孔` : bar ? `${holes(c, 'lenParam')} 孔` : gear ? `${c.teeth} 齒` : '' });
    for (const q of new Set(actuatorHostPoints(c).map(p => p.id))) if (count.get(q) > 1 && !seen.delete(q)) seen.add(q); else if (count.get(q) > 1) { const p = { id: q }; if (!comps.some(q => q.motorMount?.center === p.id)) out.push({ kind: 'pin', id: p.id, name: '插銷', size: '' }); }
  }
  const geared = reductionsOf(work, id);   // 有減速時寫桿子轉的角度
  for (const c of comps) if (c.motorMount) out.push({ kind: 'motor', id: String(c.motorMount.motor), part: c.id, name: c.motorType === 'mg995' ? '舵機' : '馬達', size: c.motorType === 'mg995' ? (g => g ? `${g.start}–${g.end}°` : `${c.servoStart}–${c.servoEnd}°`)(geared.find(g => g.small === c.id)) : '' });
  return out;
}
export { actuatorPoint };
/** 大齒輪可以選的齒數：12 齒小齒輪帶動，慢幾倍、力氣就大幾倍。 */
export const TEETH = Object.freeze([16, 20, 24, 28, 32, 36]);
const PINION = 12, MODULE = 4, GEAR_PIN = 16, TURNS = [{ reversed: false, angleDeg: 0 }, { reversed: true, angleDeg: 0 }, { reversed: false, angleDeg: 90 }, { reversed: false, angleDeg: -90 }];
const dropKeys = (o, keys) => { const q = { ...o }; for (const k of keys) delete q[k]; return q; };
/** 加齒輪減速：舵機改接 12 齒小齒輪，teeth 齒的大齒輪和桿子一起轉，軸就是桿子原來的孔。底板不夠大時 grow 會加大底板。
 *  桿子轉的範圍不變；舵機要轉超過 180 度時縮到 180 度，寫在 note。 */
export async function addReduction(work, id, { motor, teeth, grow = true }, tick = () => {}) {
  if (!TEETH.includes(teeth)) return fail(`大齒輪可以選 ${TEETH.join('、')} 齒。`);
  const all = mine(work, id), base = all[0], bar = all.find(c => String(c.motorMount?.motor) === String(motor));
  if (!bar || bar.type !== 'bar' || !bar.standardBlank || bar.motorType !== 'mg995') return fail('只能加在舵機直接帶動的桿子上。'); if (bar.motorMount.frameBody !== base.id) return fail('這顆舵機不是裝在底板上，不能這樣加齒輪。');
  const axle = bar.motorMount.center, end = bar.p1.id === axle ? 'p1' : 'p2', L = work.params[bar.lenParam], far = end === 'p1' ? bar.p2 : bar.p1, pinU = end === 'p1' ? GEAR_PIN : L - GEAR_PIN, second = Math.abs(L - GEAR_PIN) < 1e-6 ? far : (bar.holes || []).find(h => Math.abs(h.u - pinU) < 1e-6 && Math.abs(h.v || 0) < 1e-6);
  if (!second) return fail('這根桿子太短，要有離軸 16 mm 的孔才能把齒輪固定住。');
  const gap = (PINION + teeth) * MODULE / 2, ratio = teeth / PINION, from = Math.min(bar.servoStart, bar.servoEnd), to = Math.max(bar.servoStart, bar.servoEnd), need = (to - from) * ratio, span = Math.min(180, need), mid = -(from + to) / 2 * ratio, note = need > 180.001 ? `舵機最多轉 180 度，桿子改成轉 ${Math.round(180 / ratio)} 度。` : '';
  let why = '', tries = 0; const freed = dropMotor(work, id, motor); if (!freed.ok) return freed;   // 先歸還舵機原本佔用的孔，再照新的軸心重算
  for (const size of [null, ...(grow ? growths(work, base, axle, gap, teeth) : [])]) {
    let made = { ok: true, work: freed.work }; if (size) { const now = Math.round(work.params[base.r1Param] / P) + 1; if (size.down) made = resizePart(made.work, id, base.id, { rows: now + size.down, down: true }); if (made.ok) made = resizePart(made.work, id, base.id, { cols: size.cols, rows: size.rows }); } if (!made.ok) { why ||= made.reason; continue; }
    if (!size && !work.modules.some(m => m.id === id && m.source === OWN_FLAT)) { const v = actuatorHostPoints(base).find(p => p.id === axle)?.v ?? 0; if (v + 6.5 < outer(teeth)) { why ||= `${teeth} 齒的齒輪半徑 ${Math.round(outer(teeth))} mm，軸離板子下緣只有 ${Math.round(v + 6.5)} mm，會卡到車體。`; continue; } }
    const bed = made.work, comps = mine(bed, id), plate = comps[0], at = pointsOf(bed, id), o = at[axle], tip = at[far.id], deg = Math.atan2(tip.y - o.y, tip.x - o.x), taken = new Set(comps.slice(1).flatMap(c => slots(c).map(p => p.id)));
    const spots = actuatorHostPoints(plate).filter(p => !taken.has(p.id) && p.id !== plate.p1.id && p.id !== plate.p2.id && !(plate.standardBlank.mountHoles || []).some(h => h.id === p.id) && Math.abs(Math.hypot(at[p.id].x - o.x, at[p.id].y - o.y) - gap) < 1e-3).sort((a, b) => Math.sign(tip.x - o.x || 1) * (at[a.id].x - at[b.id].x));   // 先試桿子的反方向，才不會擋住桿子
    // 加大立板後才會重做下緣榫槽。優先同高的軸孔，避免斜向孔把舵機帶到螺絲槽旁。
    if (size && size.down) spots.sort((a, b) => Math.abs(at[a.id].y - o.y) - Math.abs(at[b.id].y - o.y));
    for (const spot of spots) for (const turn of TURNS) {
      if (++tries > 24) break; const n = freshId(bed), h = at[spot.id], small = `Gear${n}`, big = `Gear${n + 1}`;
      const list = comps.map(c => { const q = structuredClone(c); for (const p of slots(q)) if (p.id === axle) { delete p.physicalMotor; } else if (p.id === spot.id) { p.type = 'fixed'; p.physicalMotor = String(motor); } return c.id === bar.id ? { ...dropKeys(q, MOTOR), isInput: false } : c.id === plate.id ? { ...q, motorMountPoint: spot.id, frameSeparate: true } : q; });
      list.push({ id: small, type: 'gear', moduleId: id, color: '#e74c3c', name: '主動齒輪', p1: { id: spot.id, type: 'fixed', x: h.x, y: h.y, physicalMotor: String(motor) }, p2: { id: `${small}.P`, type: 'floating', x: h.x + GEAR_PIN, y: h.y }, radiusParam: `GR${n}`, pinRadius: GEAR_PIN, standardBlank: { kind: 'gear' }, holes: [], teeth: PINION, module: MODULE, phase: 0, motorType: 'mg995', servoStart: mid - span / 2, servoEnd: mid + span / 2, motorMount: { ...bar.motorMount, ...turn, center: spot.id, outputBody: small } },
        { id: big, type: 'gear', moduleId: id, color: '#3b82f6', name: '減速齒輪', p1: { id: axle, type: 'fixed', x: o.x, y: o.y }, p2: { id: second.id, type: 'floating', x: o.x + GEAR_PIN * Math.cos(deg), y: o.y + GEAR_PIN * Math.sin(deg) }, radiusParam: `GR${n + 1}`, pinRadius: GEAR_PIN, teeth, module: MODULE, phase: deg * 180 / Math.PI, mesh: small, standardBlank: { kind: 'gear' }, holes: standardGearHoles({ id: big, teeth, module: MODULE }) });
      for (const c of list) for (const p of slots(c)) if (p.id === axle) p.type = 'fixed';
      const params = { ...bed.params, [`GR${n}`]: PINION * MODULE / 2, [`GR${n + 1}`]: teeth * MODULE / 2 }, holes = planActuatorPlateHoles({ comps: list, params, modules: bed.modules, fabrication: bed.fabrication }, { assembly: true }); if (!holes.ok || holes.issues?.length) { why ||= holes.message || holes.issues[0].message; continue; }
      const next = { ...back(bed, id, holes.comps, params), ...(holes.fabrication ? { fabrication: holes.fabrication } : {}), counter: n + 1 };
      if (size) return { ok: true, work: next, teeth, note, size, redo: true };   // 底板變大要重新裝車，互撞交給 settle
      const hit = await motionIssue(next, new Set([id]), tick, 20); if (hit) { why ||= hit; continue; }
      return { ok: true, work: next, teeth, note, small, big };
    }
  }
  return fail(why || `底板上找不到離轉軸 ${gap} mm 的孔，放不下小齒輪。`);
}
/** 底板加大多少才裝得下：先讓大齒輪不超出下緣（不然會卡到車體），再往右或往上找離軸 gap 的孔；選加得少的。 */
function growths(work, base, axle, gap, teeth) {
  const p = actuatorHostPoints(base).find(q => q.id === axle), u = p?.u ?? 0, v = p?.v ?? 0, cols = Math.round(work.params[base.gParam] / P) + 1, rows = Math.round(work.params[base.r1Param] / P) + 1, low = Math.max(0, Math.ceil((outer(teeth) - v - 6.5) / P)), wide = Math.max(cols, Math.ceil((u + gap) / P) + 2), tall = Math.max(rows, Math.ceil((v + gap) / P) + 2), left = u - gap >= 0;
  return [...(left && low ? [{ cols, rows: rows + low, down: low }] : []), { cols: wide, rows: rows + low, down: low }, { cols, rows: tall + low, down: low }].filter(s => (s.cols > cols || s.rows > rows) && s.cols <= PLATE.most && s.rows <= PLATE.most).sort((a, b) => a.cols * a.rows - b.cols * b.rows);
}
const outer = teeth => teeth * MODULE / 2 + MODULE + 1;
/** 目前有哪些齒輪減速：{ motor, teeth, small, big, bar, start, end }；start、end 是桿子轉的角度。 */
export function reductionsOf(work, id) {
  const comps = mine(work, id); return comps.filter(c => c.type === 'gear' && c.motorMount).flatMap(small => { const big = comps.find(c => c.mesh === small.id), bar = big && comps.find(c => c.type === 'bar' && [c.p1.id, c.p2.id].includes(big.p1.id)); if (!bar) return []; const k = -small.teeth / big.teeth, ends = [small.servoStart * k, small.servoEnd * k].map(v => Math.round(v)).sort((a, b) => a - b); return [{ motor: String(small.motorMount.motor), teeth: big.teeth, small: small.id, big: big.id, bar: bar.id, start: ends[0], end: ends[1] }]; });
}
/** 拿掉齒輪減速：舵機直接帶動桿子，底板大小不變。 */
export function dropReduction(work, id, motor) {
  const g = reductionsOf(work, id).find(q => q.motor === String(motor)); if (!g) return fail('這顆舵機沒有接齒輪減速。'); const comps = mine(work, id), small = comps.find(c => c.id === g.small), big = comps.find(c => c.id === g.big), off = dropMotor(work, id, motor); if (!off.ok) return off;
  const bare = { ...off.work, comps: off.work.comps.filter(c => c.id !== small.id && c.id !== big.id).map(c => c.moduleId !== id ? c : { ...structuredClone(c) }) }; for (const c of mine(bare, id)) if (c !== mine(bare, id)[0]) for (const p of slots(c)) if (p.id === big.p1.id) p.type = 'floating';
  return addMotor(bare, id, { nodeId: big.p1.id, outputId: g.bar, face: small.motorMount.face, start: g.start, end: g.end });
}
/** 桿子的另一端也接到一個孔（閉環，例如平行連桿）；兩孔要已經對齊。 */
export function joinEnd(work, id, barId, hostId, holeId) {
  const comps = mine(work, id), bar = comps.find(c => c.id === barId), r = planInsertPin({ comps, params: work.params, modules: work.modules, counter: work.counter, points: pointsOf(work, id), theta: 0, motorAngles: {} }, { ownerId: barId, otherId: hostId, from: bar.p2.id, to: holeId });
  return r.ok ? { ok: true, work: back(work, id, r.comps, r.params) } : fail(r.message);
}
/** 換成立起來或平放。 */
export const standOwn = (work, id, up) => ({ ...work, modules: work.modules.map(m => m.id === id ? { ...m, source: up ? OWN_UPRIGHT : OWN_FLAT } : m) });

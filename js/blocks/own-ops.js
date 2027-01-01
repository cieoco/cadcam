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
import { tagLiftRecipe } from './machines/apriltag-rack-lift.js';
import { syringeAttachmentHoles } from '../core/syringe.js';
import { planSyringeInstallation } from './syringe-installation.js';
import { scanSyringe } from './syringe-operations.js';
import { syringeClampShape } from './syringe-shape.js';
import { rackPhaseShift } from './gear-editor.js';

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
export function addMotor(work, id, { nodeId, type = 'mg995', face, start = 0, end = 90, outputId = '', orientation }) {
  const comps = mine(work, id), points = pointsOf(work, id), source = { comps, params: work.params, fabrication: work.fabrication, counter: work.counter, moduleId: id }, stay = c => { const h = comps.find(q => q.id === c.hostId); return !h ? 0 : fixedPlate(h, comps) ? 3 : [h.p1, h.p2].every(q => q?.type === 'fixed') ? 2 : h.type === 'triangle' ? 1 : 0; };
  const list = quickMotorChoices(comps, outputId).filter(c => c.nodeId === nodeId && c.hostId !== 'world').sort((a, b) => stay(b) - stay(a)); if (!list.length) return fail('這個孔還沒有會動的桿子。先從這個孔拉一根桿，再裝馬達。');
  const faces = face ? [face] : work.modules.find(m => m.id === id)?.source === OWN_FLAT ? ['front', 'back'] : ['back', 'front'], used = new Set(motorRanges(work.comps).keys()); let motorId = 1; while (used.has(String(motorId))) motorId++;
  let why = '';
  for (const side of faces) for (const pick of list) for (const turn of [{ reversed: false, angleDeg: 0 }, { reversed: true, angleDeg: 0 }, { reversed: false, angleDeg: 90 }, { reversed: false, angleDeg: -90 }]) {
    const r = planMotorInstallation(source, { ...pick, ...turn, type, orientation: orientation ?? pick.orientation, face: side, start, end, motorId: String(motorId), angle: 0 }, points, {});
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
  const slide = slidesOf(work, id).find(s => s.motor === String(motor));
  if (slide) return dropSlide(work, id, slide.id);
  const pair = mirrorsOf(work, id).find(q => q.motor === String(motor));
  if (pair) {
    const off = dropMirror(work, id, pair.bar);
    if (!off.ok) return off;
    if (!pair.reduced) return dropMotor(off.work, id, motor);
    return removeReduction(off.work, id, motor, false);
  }
  const comps = structuredClone(mine(work, id)), out = comps.find(c => String(c.motorMount?.motor) === String(motor)); if (!out) return fail('找不到這顆馬達。');
  const center = out.motorMount.center, still = new Set(comps.filter(c => fixedPlate(c, comps)).flatMap(c => [c.p1.id, c.p2.id]));
  for (const c of comps) { for (const p of slots(c)) if (p.id === center) { delete p.physicalMotor; if (p.type === 'fixed' && !still.has(center)) p.type = 'floating'; } if (c.motorMountPoint === center) { delete c.motorMountPoint; delete c.frameSeparate; } }
  for (const k of MOTOR) delete out[k]; out.isInput = false;
  const holes = planActuatorPlateHoles({ comps, params: work.params, modules: work.modules, fabrication: work.fabrication }, { assembly: true });
  return { ok: true, work: back(work, id, holes.ok ? holes.comps : comps) };
}
/** 拿掉一片零件，連同它帶的馬達，以及拿掉之後沒有接在底板上的零件。 */
export function dropPart(work, id, partId) {
  const slide = slidesOf(work, id).find(s => s.parts.includes(partId));
  if (slide) return dropSlide(work, id, slide.id);
  for (const c of mine(work, id)) if (c.type === 'syringe') {
    if (partId === c.id) return dropSyringe(work, id, c.id);
    if ([c.b.componentId, c.outputId].includes(partId)) {
      const off = dropSyringe(work, id, c.id);
      if (!off.ok) return off;
      const r = dropPart(off.work, id, partId);
      return r.ok ? { ...r, gone: work.comps.length - r.work.comps.length } : r;
    }
  }
  const pair = mirrorsOf(work, id).find(q => [q.bar, q.other, q.driver, q.follower].includes(partId));
  if (pair) {
    const off = dropMirror(work, id, pair.bar);
    if (!off.ok || (partId !== pair.bar && !(pair.reduced && partId === pair.driver))) return off;
    const r = dropPart(off.work, id, partId);
    return r.ok ? { ...r, gone: work.comps.length - r.work.comps.length } : r;
  }
  let next = work; const base = mine(work, id)[0]; if (partId === base.id) return fail('底板是整個機構的底，不能單獨拿掉；要重來請拿掉整個機構。');
  for (const g of reductionsOf(work, id)) if ([g.small, g.big, g.bar].includes(partId)) { const r = dropReduction(next, id, g.motor); if (!r.ok) return r; next = r.work; if (partId !== g.bar) return { ok: true, work: next, gone: work.comps.length - next.comps.length }; }
  for (const c of mine(next, id)) if (c.id === partId && c.motorMount || c.motorMount?.frameBody === partId) { const r = dropMotor(next, id, c.motorMount.motor); if (!r.ok) return r; next = r.work; }
  const left = mine(next, id).filter(c => c.id !== partId), keep = new Set([base.id]);
  for (let n = -1; n !== keep.size;) {
    n = keep.size;
    const ids = new Set(left.filter(c => keep.has(c.id)).flatMap(c => slots(c).map(p => p.id)));
    for (const c of left) if (slots(c).some(p => ids.has(p.id)) || (c.type === 'rack' && keep.has(c.pinion))) keep.add(c.id);
  }
  for (const c of left) if (!keep.has(c.id) && c.motorMount) { const r = dropMotor(next, id, c.motorMount.motor); if (r.ok) next = r.work; }
  for (const c of left) if (c.type === 'syringe') {
    if (!keep.has(c.b.componentId) || (c.outputId && !keep.has(c.outputId))) return fail('請先拿掉針筒。');
    keep.add(c.id);
  }
  const gone = mine(next, id).length - keep.size; next = { ...next, comps: next.comps.filter(c => c.moduleId !== id || keep.has(c.id)) };
  return { ok: true, work: next, gone };
}
/** 改板子或桿子的孔數。桿子固定在接著的那一端，板子左右對稱長大、下緣不動。 */
export function resizePart(work, id, partId, options) {
  if (slidesOf(work, id).some(s => s.host === partId || s.parts.includes(partId))) return fail('請先拿掉滑軌，再改板子或行程。');
  if (mine(work, id).some(c => c.type === 'syringe' && [c.a.componentId, c.b.componentId, c.outputId].includes(partId))) return fail('請先拿掉針筒，再改安裝孔所在的零件。');
  const pair = pairOf(work, id, partId);
  if (!pair) return resizeOne(work, id, partId, options);
  if (options.cols < 3) return fail('對開需要離軸 16 mm 的固定孔。');
  let next = work;
  for (const [key, wheel] of [[pair.bar, pair.driver], [pair.other, pair.follower]]) {
    // 三孔桿用末端作定位銷。跨過三孔時把銷移到同距離的新孔。
    const gear = next.comps.find(c => c.id === wheel);
    const swap = options.cols === 3 || next.params[next.comps.find(c => c.id === key).lenParam] === GEAR_PIN;
    const bare = swap ? { ...next, comps: next.comps.map(c => c === gear ? { ...c, p2: { ...c.p2, id: wheel + '.P' } } : c) } : next;
    const r = resizeOne(bare, id, key, options);
    if (!r.ok) return r;
    next = r.work;
    if (swap) {
      const arm = next.comps.find(c => c.id === key), pin = gearPin(arm, next.params[arm.lenParam]);
      if (!pin) return fail('對開需要離軸 16 mm 的固定孔。');
      next = { ...next, comps: next.comps.map(c => c.id === wheel ? { ...c, p2: { ...c.p2, id: pin.id } } : c) };
    }
  }
  return armsClear(next, id, pair) ? { ok: true, work: next } : fail('改長後兩根對開桿會互撞。');
}
function resizeOne(work, id, partId, { cols, rows, down = false, left = false }) {
  let next = work; const gear = mine(work, id).find(c => c.type === 'gear' && c.mesh && mine(work, id).some(b => b.id === partId && b.type === 'bar' && slots(b).some(p => p.id === c.p2.id)));
  for (const [axis, n] of [['g', cols], ['r1', rows]]) {
    if (n === undefined) continue; const c = next.comps.find(q => q.id === partId), bar = c.type === 'bar', lim = bar ? BAR : PLATE; if (!whole(n, lim.least, lim.most)) return fail(bar ? `桿子 ${BAR.least}–${BAR.most} 孔。` : `板子每邊 ${PLATE.least}–${PLATE.most} 孔。`);
    if (Math.round(next.params[bar ? c.lenParam : axis === 'g' ? c.gParam : c.r1Param] / P) + 1 === n) continue;
    const r = planResize({ comps: next.comps, modules: next.modules, params: next.params, fabrication: next.fabrication }, { componentId: partId, id: axis, raw: (n - 1) * P, exact: true, topo: {}, ...((axis === 'r1' ? down : left) ? { basis: 'end' } : {}) }); if (!r.ok) return fail(r.message);
    if (gear) { const q = actuatorHostPoints(r.comps.find(c => c.id === partId)), [a, b] = [gear.p1, gear.p2].map(p => q.find(h => h.id === p.id)); if (!a || !b || Math.abs(Math.hypot(a.x - b.x, a.y - b.y) - gear.pinRadius) > 1e-5) return fail('改這個長度會動到齒輪的插銷。先拿掉齒輪減速再改。'); }
    next = { ...next, comps: r.comps, params: r.params, modules: r.modules || next.modules };
  }
  return { ok: true, work: next };
}
/** 桿子換方向；只有一個插銷、還沒裝馬達時可以轉。 */
export function turnBar(work, id, partId, deg) {
  const pair = pairOf(work, id, partId);
  if (pair) {
    if (!Number.isFinite(deg)) return fail('請輸入有效角度。');
    const list = structuredClone(mine(work, id)), get = key => list.find(c => c.id === key);
    for (const [arm, wheel] of [[pair.bar, pair.driver], [pair.other, pair.follower]]) {
      const c = get(arm), gear = get(wheel);
      if (slots(c).some(p => p.id !== c.p1.id && list.some(t => t !== c && t !== gear && slots(t).some(h => h.id === p.id))))
        return fail('對開桿還接了其他零件，方向由接點決定。');
      aimArm(c, gear, work.params[c.lenParam], arm === partId ? deg : 180 - deg);
    }
    const next = back(work, id, list);
    return armsClear(next, id, pair) ? { ok: true, work: next } : fail('這個方向會讓兩根對開桿互撞。');
  }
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
  const slides = slidesOf(work, id);
  const comps = mine(work, id), count = new Map(), out = [], holes = (c, k) => Math.round(work.params[c[k]] / P) + 1, no = new Map();
  for (const c of comps) for (const q of new Set(actuatorHostPoints(c).map(p => p.id))) count.set(q, (count.get(q) || 0) + 1);
  const seen = new Set(), label = (c, base) => { const n = (no.get(base) || 0) + 1; no.set(base, n); return n > 1 ? `${base} ${n}` : base; };
  for (const c of comps) {
    const slide = slides.find(s => s.id === c.id);
    if (slide || c.type === 'syringe') {
      out.push({ kind: slide ? 'slide' : 'syringe', id: c.id, name: slide ? '滑軌' : '針筒', size: (slide?.stroke ?? c.spec.stroke) + ' mm' });
      continue;
    }
    if (slides.some(s => s.parts.includes(c.id))) continue;
    const plate = c.standardBlank?.kind === 'plate', bar = c.type === 'bar' && c.standardBlank, gear = c.type === 'gear'; if (c.type === 'anchor') continue;
    out.push({ kind: plate ? 'plate' : bar ? 'bar' : gear ? 'gear' : 'part', id: c.id, name: label(c, (c.name || '零件').replace(/（.*）/, '')), size: plate ? `${holes(c, 'gParam')} × ${holes(c, 'r1Param')} 孔` : bar ? `${holes(c, 'lenParam')} 孔` : gear ? `${c.teeth} 齒` : '' });
    for (const q of new Set(actuatorHostPoints(c).map(p => p.id))) if (count.get(q) > 1 && !seen.delete(q)) seen.add(q); else if (count.get(q) > 1) { const p = { id: q }; if (!comps.some(q => q.motorMount?.center === p.id)) out.push({ kind: 'pin', id: p.id, name: '插銷', size: '' }); }
  }
  for (const q of mirrorsOf(work, id)) out.push({ kind: 'mirror', id: q.bar, name: '對開', size: q.teeth + ' 齒' });
  const geared = reductionsOf(work, id);   // 有減速時寫桿子轉的角度
  for (const c of comps) if (c.motorMount && !slides.some(s => s.gear === c.id)) out.push({ kind: 'motor', id: String(c.motorMount.motor), part: c.id, name: c.motorType === 'mg995' ? '舵機' : '馬達', size: c.motorType === 'mg995' ? (g => g ? `${g.start}–${g.end}°` : `${c.servoStart}–${c.servoEnd}°`)(geared.find(g => g.small === c.id)) : '' });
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
  const comps = mine(work, id); return comps.filter(c => c.type === 'gear' && c.motorMount).flatMap(small => { const big = comps.find(c => c.mesh === small.id && c.teeth > small.teeth), bar = big && comps.find(c => c.type === 'bar' && [c.p1.id, c.p2.id].includes(big.p1.id)); if (!bar) return []; const k = -small.teeth / big.teeth, ends = [small.servoStart * k, small.servoEnd * k].map(v => Math.round(v)).sort((a, b) => a - b); return [{ motor: String(small.motorMount.motor), teeth: big.teeth, small: small.id, big: big.id, bar: bar.id, start: ends[0], end: ends[1] }]; });
}
/** 拿掉齒輪減速：舵機直接帶動桿子，底板大小不變。 */
export function dropReduction(work, id, motor) {
  const pair = mirrorsOf(work, id).find(q => q.reduced && q.motor === String(motor));
  if (pair) {
    const off = dropMirror(work, id, pair.bar);
    return off.ok ? dropReduction(off.work, id, motor) : off;
  }
  return removeReduction(work, id, motor, true);
}
function removeReduction(work, id, motor, restoreMotor) {
  const g = reductionsOf(work, id).find(q => q.motor === String(motor)); if (!g) return fail('這顆舵機沒有接齒輪減速。'); const comps = mine(work, id), small = comps.find(c => c.id === g.small), big = comps.find(c => c.id === g.big), off = dropMotor(work, id, motor); if (!off.ok) return off;
  const bare = { ...off.work, comps: off.work.comps.filter(c => c.id !== small.id && c.id !== big.id).map(c => c.moduleId !== id ? c : { ...structuredClone(c) }) }; for (const c of mine(bare, id)) if (c !== mine(bare, id)[0]) for (const p of slots(c)) if (p.id === big.p1.id) p.type = 'floating';
  if (!restoreMotor) {
    for (const p of bare.comps.find(c => c.moduleId === id).holes) if (p.id === big.p1.id) p.type = 'floating';
    return { ok: true, work: bare };
  }
  return addMotor(bare, id, { nodeId: big.p1.id, outputId: g.bar, face: small.motorMount.face, start: g.start, end: g.end });
}
/** 桿子的另一端也接到一個孔（閉環，例如平行連桿）；兩孔要已經對齊。 */
export function joinEnd(work, id, barId, hostId, holeId) {
  const comps = mine(work, id), bar = comps.find(c => c.id === barId), r = planInsertPin({ comps, params: work.params, modules: work.modules, counter: work.counter, points: pointsOf(work, id), theta: 0, motorAngles: {} }, { ownerId: barId, otherId: hostId, from: bar.p2.id, to: holeId });
  return r.ok ? { ok: true, work: back(work, id, r.comps, r.params) } : fail(r.message);
}
/** 換成立起來或平放。 */
export const standOwn = (work, id, up) => ({ ...work, modules: work.modules.map(m => m.id === id ? { ...m, source: up ? OWN_UPRIGHT : OWN_FLAT } : m) });

/** 等齒數外嚙合，兩側各有一根共用軸心與定位銷的桿。減速時共用大輪。 */
export function mirrorsOf(work, id) {
  const list = mine(work, id), gears = list.filter(c => c.type === 'gear');
  const arm = g => list.find(c => c.type === 'bar' && c.p1.id === g.p1.id && slots(c).some(p => p.id === g.p2.id));
  const pairs = [];
  for (const b of gears) {
    const a = gears.find(g => g.id === b.mesh && g.teeth === b.teeth);
    if (!a) continue;
    const bar = arm(a), other = arm(b), root = a.mesh ? gears.find(g => g.id === a.mesh) : a;
    if (bar && other && root?.motorMount) pairs.push({ bar: bar.id, other: other.id, driver: a.id, follower: b.id,
      motor: String(root.motorMount.motor), teeth: a.teeth, reduced: !!a.mesh });
  }
  return pairs;
}
const pairOf = (work, id, part) => mirrorsOf(work, id).find(q => q.bar === part || q.other === part);
const gearPin = (bar, length) => length === GEAR_PIN ? bar.p2 : bar.holes.find(h => h.u === GEAR_PIN && !h.v);
function aimArm(bar, gear, length, deg) {
  const t = deg * Math.PI / 180, at = r => ({ x: gear.p1.x + r * Math.cos(t), y: gear.p1.y + r * Math.sin(t) });
  Object.assign(bar.p1, at(0)); Object.assign(bar.p2, at(length));
  Object.assign(gear.p2, at(GEAR_PIN)); gear.phase = deg;
}
// 對稱桿跨過中線就會相撞。檢查整段角度內最靠近中線的位置，包含水平極值。
function armsClear(work, id, pair) {
  const list = mine(work, id), get = key => list.find(c => c.id === key);
  const a = get(pair.driver), b = get(pair.follower), motor = a.mesh ? get(a.mesh) : a;
  const k = a.mesh ? -motor.teeth / a.teeth : 1, dx = b.p1.x - a.p1.x;
  const [lo, hi] = [motor.servoStart, motor.servoEnd].map(v => a.phase + v * k + (dx < 0 ? 180 : 0)).sort((x, y) => x - y);
  const reach = Math.ceil(lo / 360) * 360 <= hi ? 1 : Math.max(0, ...[lo, hi].map(v => Math.cos(v * Math.PI / 180)));
  return Math.abs(dx) - 2 * work.params[get(pair.bar).lenParam] * reach >= 13;
}

export async function addMirror(work, id, { bar, grow = true }, tick = () => {}) {
  const list = mine(work, id), base = list[0], source = list.find(c => c.id === bar);
  if (pairOf(work, id, bar)) return fail('這根桿子已經有對開。');
  const reduction = reductionsOf(work, id).find(q => q.bar === bar);
  const motor = reduction ? list.find(c => c.id === reduction.small) : source;
  if (source?.type !== 'bar' || source.standardBlank?.kind !== 'bar' || motor?.motorType !== 'mg995' || motor.motorMount?.frameBody !== base.id)
    return fail('請先用底板上的舵機帶動標準桿子。');
  const big = reduction && list.find(c => c.id === reduction.big), axle = big?.p1.id ?? motor.motorMount.center;
  const length = work.params[source.lenParam], origin = actuatorHostPoints(base).find(p => p.id === axle);
  if (source.p1.id !== axle || !origin) return fail('對開需要從底板的轉軸孔拉出桿子。');
  if (!gearPin(source, length)) return fail('桿子太短，對開需要離軸 16 mm 的固定孔。');
  const cols = work.params[base.gParam] / P + 1, rows = work.params[base.r1Param] / P + 1;
  const u = origin.u ?? (origin.key === 'p2' ? (cols - 1) * P : 0), v = origin.v ?? (origin.key === 'p3' ? (rows - 1) * P : 0);
  const flat = work.modules.some(m => m.id === id && m.source === OWN_FLAT);
  let why = '';
  for (const teeth of big ? [big.teeth] : TEETH) {
    const gap = teeth * MODULE, down = flat ? 0 : Math.max(0, Math.ceil((outer(teeth) - v - 6.5) / P));
    const sides = [-1, 1].map(side => ({ side, extra: Math.max(0, (gap - (side < 0 ? u : (cols - 1) * P - u)) / P) })).sort((a, b) => a.extra - b.extra);
    for (const { side, extra } of sides) {
      const size = extra || down ? { cols: cols + extra, rows: rows + down, down } : null;
      if (size && (!grow || size.cols > PLATE.most || size.rows > PLATE.most)) continue;
      const changed = size ? resizePart(work, id, base.id, { ...size, down: !!down, left: side < 0 }) : { ok: true, work };
      if (!changed.ok) { why ||= changed.reason; continue; }
      const bed = changed.work, comps = structuredClone(mine(bed, id)), plate = comps[0], first = comps.find(c => c.id === bar);
      const grid = actuatorHostPoints(plate), o = grid.find(p => p.id === axle);
      if (!o) continue;
      const h = grid.find(p => Math.abs(p.x - o.x - side * gap) < 1e-5 && Math.abs(p.y - o.y) < 1e-5);
      if (!h || !plate.holes.some(p => p.id === h.id) || comps.slice(1).some(c => slots(c).some(p => p.id === h.id))) continue;
      const n = freshId(bed), made = makeStandardBlank({ kind: 'bar', columns: length / P + 1, n, origin: h });
      if (!made.ok) return fail(made.message);
      const other = made.comp, params = { ...bed.params, ...made.params };
      other.moduleId = id; other.name = '對開桿'; other.p1.id = h.id;
      const wheel = (arm, at, num) => {
        const key = 'Gear' + num, radiusParam = 'GR' + num;
        params[radiusParam] = gap / 2;
        return { id: key, type: 'gear', moduleId: id, name: '對開齒輪', color: '#3b82f6',
          p1: { id: at.id, x: at.x, y: at.y, type: 'fixed' }, p2: { id: gearPin(arm, length).id, type: 'floating' },
          teeth, module: MODULE, radiusParam, pinRadius: GEAR_PIN, standardBlank: { kind: 'gear' },
          holes: standardGearHoles({ id: key, teeth, module: MODULE }) };
      };
      const a = big ? comps.find(c => c.id === big.id) : wheel(first, o, n + 1), b = wheel(other, h, n + 2);
      if (!big) {
        a.p1.physicalMotor = String(motor.motorMount.motor);
        Object.assign(a, { motorType: motor.motorType, servoStart: motor.servoStart, servoEnd: motor.servoEnd,
          motorMount: { ...motor.motorMount, outputBody: a.id } });
        for (const key of MOTOR) delete first[key];
        first.isInput = false; delete first.p1.physicalMotor;
        aimArm(first, a, length, motor.phaseOffset ?? 0);
        comps.push(a);
      }
      b.mesh = a.id; aimArm(other, b, length, 180 - a.phase);
      comps.push(other, b);
      for (const c of comps) for (const p of slots(c)) if (p.id === axle || p.id === h.id) p.type = 'fixed';
      const holes = planActuatorPlateHoles({ comps, params, modules: bed.modules, fabrication: bed.fabrication }, { assembly: true });
      if (!holes.ok || holes.issues?.length) { why ||= holes.message || holes.issues?.[0]?.message; continue; }
      const next = { ...back(bed, id, holes.comps, params), counter: n + 2, ...(holes.fabrication ? { fabrication: holes.fabrication } : {}) };
      const pair = pairOf(next, id, bar);
      if (!pair || !armsClear(next, id, pair)) { why ||= '兩根桿子在舵機行程內會互撞。'; continue; }
      // 加大後舊榫槽位置已失效，先單獨掃描機構，裝車由 settle 重做。
      const scan = size ? { ...next, comps: mine(next, id), modules: next.modules.filter(m => m.id === id).map(m => dropKeys(m, ['mount'])), assemblyMembers: [id] } : next;
      const hit = await motionIssue(scan, new Set([id]), tick, 10);
      if (hit) { why ||= hit; continue; }
      return { ok: true, work: next, ...pair, size, redo: !!size };
    }
  }
  return fail((why || '底板同高的空格孔放不下對開齒輪。') + (big ? '請先拿掉齒輪減速。' : ''));
}

export function dropMirror(work, id, bar) {
  const q = pairOf(work, id, bar);
  if (!q) return fail('這根桿子沒有對開。');
  const comps = structuredClone(mine(work, id)), get = key => comps.find(c => c.id === key);
  const a = get(q.driver), b = get(q.follower), first = get(q.bar), other = get(q.other);
  const gone = [other, b];
  if (!q.reduced) {
    gone.push(a);
    Object.assign(first, { isInput: true, physicalMotor: q.motor, phaseOffset: a.phase, motorType: a.motorType,
      servoStart: a.servoStart, servoEnd: a.servoEnd, motorMount: { ...a.motorMount, outputBody: first.id } });
    first.p1.physicalMotor = q.motor;
  }
  const left = comps.filter(c => !gone.includes(c));
  if (left.some(c => slots(c).some(p => slots(other).some(t => t.id !== b.p1.id && t.id === p.id)))) return fail('請先拿掉接在對開桿上的零件。');
  for (const p of slots(comps[0])) if (p.id === b.p1.id || (!q.reduced && p.id === a.p1.id && p.u != null)) p.type = 'floating';
  const next = back(work, id, left);
  for (const c of gone) delete next.params[c.radiusParam || c.lenParam];
  return { ok: true, work: next, gone: gone.length };
}

// E5：用齒條的 pinion 與兩個共孔找回整組，存檔不需要另存步驟。
export function slidesOf(work, id) {
  const list = mine(work, id);
  return list.filter(c => c.type === 'rack').flatMap(r => {
    const g = list.find(c => c.id === r.pinion);
    const plate = list.find(c => c.standardBlank?.kind === 'plate' && r.holes?.length === 2 &&
      r.holes.every(h => slots(c).some(p => p.id === h.id)));
    if (!plate || !g?.motorMount) return [];
    return [{ id: r.id, gear: g.id, host: g.motorMount.frameBody, motor: String(g.motorMount.motor),
      parts: [r.id, g.id, plate.id], stroke: Math.round((g.servoEnd - g.servoStart) * work.params[g.radiusParam] * Math.PI / 180) }];
  });
}

export async function addSlide(work, id, { hostId, holeId, stroke = 64, deg = 90, alone = false }, tick) {
  const comps = mine(work, id), host = comps.find(c => c.id === hostId);
  if (!host || !fixedPlate(host, comps)) return fail('滑軌要裝在固定的標準板上。');
  if (!whole(stroke / P, 1, 8)) return fail('行程請填 8 到 64 mm 的 8 mm 倍數，舵機轉角限 ±60°。');
  if (!Number.isFinite(deg) || deg % 90) return fail('雙導銷要對準孔格，請選 90° 的倍數。');
  const grid = actuatorHostPoints(host).filter(p => !host.standardBlank.mountHoles?.some(h => h.id === p.id));
  const center = grid.find(p => p.id === holeId || p.key === holeId);
  const busy = p => !p || comps.some(c => c !== host && (c.framePins?.includes(p.id) || slots(c).some(h => h.id === p.id)));
  if (busy(center)) return fail('請選底板上空著的舵機軸孔。');
  const tower = tagLiftRecipe({ stroke }).designs.垂直升降立塔;
  const [, wheel, rail] = tower.parts, [start, end] = tower.motors[0].servo;
  const radius = wheel.teeth * wheel.module / 2, a = deg * Math.PI / 180;
  const x = Math.round(Math.cos(a)), y = Math.round(Math.sin(a));
  // u 沿滑行方向，v 朝齒輪外側。導銷與滑板都沿用配方的局部孔距。
  const at = (u, v) => ({ x: center.x + u * x + v * y, y: center.y + u * y - v * x });
  const pins = rail.framePins.map(({ hole }) => {
    const pos = at((hole[1] - wheel.hole[1]) * P, (hole[0] - wheel.hole[0]) * P);
    return grid.find(p => Math.hypot(p.x - pos.x, p.y - pos.y) < 1e-5);
  });
  if (pins.some(busy)) return fail('放不下滑軌，軸心側邊 48 mm 需有相距 32 mm 的兩個空導銷孔。');
  const n = freshId(work), gear = { id: 'Gear' + n, type: 'gear', moduleId: id, name: '滑軌小齒輪', color: wheel.color,
    p1: { id: center.id, type: 'fixed', ...at(0, 0) }, p2: { id: 'GP' + n, type: 'floating', x: center.x + wheel.pinRadius, y: center.y },
    radiusParam: 'GR' + n, pinRadius: wheel.pinRadius, teeth: wheel.teeth, module: wheel.module, phase: 0, standardBlank: { kind: 'gear' } };
  gear.holes = standardGearHoles(gear);
  const rack = { id: 'Rack' + n, type: 'rack', moduleId: id, name: '滑軌', color: rail.color, pinion: gear.id,
    p1: { id: 'RK' + n, type: 'floating', ...at(0, radius) }, lenParam: 'RKL' + n, axisDeg: deg, sign: rail.sign,
    slot: rail.slot, bodyHeight: rail.bodyHeight, endMargin: 12, framePins: pins.map(p => p.id),
    holes: rail.rackHoles.map(h => ({ ...h, id: h.id + n, type: 'floating' })) };
  // 加工導槽會隨齒形移相。調整小齒輪零位，把偏移留在兩端各 2 mm 的餘裕內。
  const shift = rackPhaseShift(rack, gear, { ...wheel, length: rail.length + 2 * rack.endMargin, axisDeg: deg });
  const phase = (1 - shift) / radius;
  gear.phase = phase * 180 / Math.PI;
  gear.p2.x = center.x + gear.pinRadius * Math.cos(phase);
  gear.p2.y = center.y + gear.pinRadius * Math.sin(phase);
  const made = makeStandardBlank({ kind: 'plate', columns: 11, rows: 11, n });
  if (!made.ok) return fail(made.message);
  const plate = made.comp, first = rack.holes[0];
  plate.name = '滑板'; plate.moduleId = id;
  for (const p of [plate.p1, plate.p2, plate.p3]) Object.assign(p, at(first.u + p.y, radius - first.v + p.x - 40));
  for (const h of rack.holes) plate.holes.find(p => p.u === 40 && p.v === h.u - first.u).id = h.id;
  const bare = back(work, id, [...comps, gear], { [gear.radiusParam]: radius });
  const drive = addMotor(bare, id, { nodeId: center.id, outputId: gear.id, face: 'back', orientation: y ? 'vertical' : 'horizontal', start, end });
  if (!drive.ok) return drive;
  const mounted = mine(drive.work, id).find(c => c.id === hostId);
  if (pins.some(p => mounted.standardBlank.mountHoles?.some(h => h.id === p.id))) return fail('導銷和舵機安裝孔重疊。');
  const next = { ...back(drive.work, id, [...mine(drive.work, id), rack, plate], { ...made.params, [rack.lenParam]: rail.length }), counter: n };
  for (const angle of [start, 0, end]) {
    const points = pointsOf(next, id, { [drive.motor]: angle }), travel = radius * angle * Math.PI / 180;
    for (const p of [plate.p1, plate.p2, plate.p3]) {
      const q = points[p.id];
      if (!q || Math.hypot(q.x - p.x - x * travel, q.y - p.y - y * travel) > .001) return fail('滑板兩孔無法跟隨齒條走完整行程。');
    }
  }
  // 底板剛加大時車上的榫槽還是舊的，先只看機構自己，裝車由 settle 重做。
  const scan = alone ? { ...next, comps: mine(next, id), modules: next.modules.filter(m => m.id === id).map(m => dropKeys(m, ['mount'])), assemblyMembers: [id] } : next;
  const hit = await motionIssue(scan, new Set([id]), tick, 5);
  if (hit) return fail(hit);
  return { ok: true, work: next, id: rack.id, rack: rack.id, plate: plate.id, gear: gear.id, motor: drive.motor, start, end, stroke };
}

export function dropSlide(work, id, key) {
  const slide = slidesOf(work, id).find(s => s.parts.includes(key) || s.motor === String(key));
  if (!slide) return fail('找不到這組滑軌。');
  const parts = mine(work, id).filter(c => slide.parts.includes(c.id)), gear = parts.find(c => c.id === slide.gear);
  const nodes = new Set(parts.flatMap(c => slots(c).map(p => p.id)));
  nodes.delete(gear.p1.id);
  const left = mine(work, id).filter(c => !parts.includes(c));
  if (work.modules.some(m => m.mount?.to?.module === id && slide.parts.includes(m.mount.face?.hostPart))) return fail('請先拆下滑板承載的機構。');
  if (left.some(c => slots(c).some(p => nodes.has(p.id)) || slide.parts.includes(c.motorMount?.frameBody) ||
      slide.parts.includes(c.b?.componentId) || c.mesh === gear.id)) return fail('請先拿掉接在滑板或齒輪上的零件。');
  const bare = back(work, id, [...left, gear]);
  const off = dropMotor(bare, id, slide.motor);
  if (!off.ok) return off;
  const next = back(off.work, id, mine(off.work, id).filter(c => c.id !== gear.id));
  for (const c of parts) for (const k of ['radiusParam', 'lenParam', 'gParam', 'r1Param', 'r2Param']) if (c[k]) delete next.params[c[k]];
  return { ok: true, work: next, gone: parts.length };
}

/** 選的孔放得下就用；放不下時找最近的孔，還不行就加大底板。回傳已裝車的結果，moved／size 說明改了什麼，仍由學生確認。 */
export async function fitSlide(work, robot, fn, id, opts, tick) {
  const first = await addSlide(work, id, opts, tick);
  if (first.ok) { const s = await settle(first.work, robot, fn, id, { tick }); if (!s.hit) return { ...first, ...s }; first.reason = s.hit; }
  const base = mine(work, id)[0], { stroke = 64, deg = 90 } = opts;
  if (opts.hostId !== base?.id || !whole(stroke / P, 1, 8) || deg % 90) return fail(first.reason);
  const grid = actuatorHostPoints(base), want = grid.find(p => p.id === opts.holeId || p.key === opts.holeId), cols = Math.round(work.params[base.gParam] / P) + 1, rows = Math.round(work.params[base.r1Param] / P) + 1;
  const upright = Math.abs(deg % 180) === 90, low = upright ? 6 + stroke / P : 11, flat = work.modules.some(m => m.id === id && m.source === OWN_FLAT);   // 滑板走到最低時還高過車體要留的排數
  const sizes = [[cols, rows], [Math.max(cols, upright ? 9 : 13), Math.max(rows, low + (upright ? 5 : 4))], [Math.max(cols, 15), Math.max(rows, low + 7)]].filter(([c, r], i, all) => c <= PLATE.most && r <= PLATE.most && !all.slice(0, i).some(q => q[0] === c && q[1] === r));
  let tries = 0;
  for (const [c, h] of sizes) {
    const size = c === cols && h === rows ? null : { cols: c, rows: h }, bed = size ? resizePart(work, id, base.id, size) : { ok: true, work }; if (!bed.ok) continue;
    const plate = mine(bed.work, id)[0], far = p => Math.hypot((p.u ?? 0) - (want?.u ?? 0), (p.v ?? 0) - (want?.v ?? 0));
    for (const p of actuatorHostPoints(plate).filter(p => flat || (p.v ?? 0) >= low * P).sort((a, b) => far(a) - far(b))) {
      if (tries > 5) break;
      const r = await addSlide(bed.work, id, { ...opts, holeId: p.id, alone: !!size }, tick); if (!r.ok) { if (/互撞/.test(r.reason)) tries++; continue; }
      tries++; const s = await settle(r.work, robot, fn, id, { redo: !!size, tick }); if (s.hit) continue;
      return { ...r, ...s, holeId: p.id, size, moved: p.id !== want?.id };
    }
    tries = 0;
  }
  return fail(first.reason + (flat ? '平放的板子下面常放不下舵機，可以先把板子立起來。' : ''));
}
/** 針筒同樣先試學生選的兩個孔，放不下就找最近的一組。 */
export async function fitSyringe(work, robot, fn, id, opts, tick) {
  const first = await addSyringe(work, id, opts, tick);
  if (first.ok) { const s = await settle(first.work, robot, fn, id, { tick }); if (!s.hit) return { ...first, ...s }; first.reason = s.hit; }
  const key = (c, k) => actuatorHostPoints(c).find(p => p.id === k || p.key === k)?.id, rows0 = Math.round(work.params[mine(work, id)[0].r1Param] / P) + 1;
  for (const rows of [0, rows0 + 6]) {   // 先找現在的孔；底板往上加高 6 排再找一次
    let bed = { work, robot };
    if (rows) {
      const big = rows > PLATE.most || opts.hostId !== mine(work, id)[0].id ? fail('') : resizePart(work, id, opts.hostId, { rows }); if (!big.ok) break;
      bed = await settle(big.work, robot, fn, id, { redo: true, tick }); if (bed.hit) break;
    }
    const host = mine(bed.work, id).find(c => c.id === opts.hostId), bar = mine(bed.work, id).find(c => c.id === opts.barId), at = pointsOf(bed.work, id); if (!host || !bar) break;
    const a0 = key(host, opts.holeId), b0 = key(bar, opts.barHoleId), gap = (p, q) => at[p] && at[q] ? Math.hypot(at[p].x - at[q].x, at[p].y - at[q].y) : 1e6, axle = slots(bar).find(p => slots(host).some(q => q.id === p.id))?.id;
    // 推桿前後各走 10 mm，推力離軸心都要有 14 mm（三角形的高），不然推不動。
    const can = q => {
      const d = gap(q.a, q.b); if (d < 52 || d > 95) return false; if (!axle) return true;
      const c = gap(q.a, axle), r = gap(q.b, axle), lever = x => { const s = (x + c + r) / 2; return 2 * Math.sqrt(Math.max(0, s * (s - x) * (s - c) * (s - r))) / x; };
      return r > 15 && Math.min(lever(d - 10), lever(d), lever(d + 10)) >= 14;
    };
    const pairs = actuatorHostPoints(host).flatMap(a => actuatorHostPoints(bar).map(b => ({ a: a.id, b: b.id, far: gap(a.id, a0) + gap(b.id, b0) + ((a.v ?? 0) < 32 ? 60 : 0) }))).filter(can).sort((p, q) => p.far - q.far);   // 太低的孔容易撞到車體，排後面
    let tries = 0;
    for (const q of pairs) {
      if (++tries > 10) break;
      const r = await addSyringe(bed.work, id, { ...opts, holeId: q.a, barHoleId: q.b }, tick); if (!r.ok) continue;
      const s = await settle(r.work, bed.robot, fn, id, { tick }); if (!s.hit) return { ...r, ...s, holeId: q.a, barHoleId: q.b, moved: true, size: rows ? { rows } : null };
    }
  }
  return fail(first.reason + '這根桿子附近沒有放得下的位置，可以先把桿子轉成往上。');
}

export async function resizeSyringe(work, id, key, stroke, tick) {
  const comps = structuredClone(mine(work, id)), c = comps.find(q => q.type === 'syringe' && q.id === key);
  if (!c || !Number.isFinite(stroke) || stroke <= 0 || stroke > 20 || stroke < c.extension)
    return fail('行程要能容納目前的伸出量，最多 20 mm。');
  c.spec.stroke = stroke;
  const scan = scanSyringe(comps, work.params, key);
  if (!scan.ok) return fail(scan.message);
  const next = back(work, id, comps), hit = await motionIssue(next, new Set([id]), tick, 5);
  return hit ? fail(hit) : { ok: true, work: next, id: key, stroke };
}

export async function addSyringe(work, id, { hostId, holeId, barId, barHoleId }, tick) {
  const comps = mine(work, id), host = comps.find(c => c.id === hostId), bar = comps.find(c => c.id === barId);
  if (!host || !fixedPlate(host, comps) || bar?.type !== 'bar' || bar.motorMount) return fail('請選固定板與沒有馬達驅動的活動桿。');
  const ref = (c, key) => {
    const p = syringeAttachmentHoles(c, work.params).find(h => h.id === key || h.key === key);
    return p && { componentId: c.id, u: p.u, v: p.v };
  };
  const a = ref(host, holeId), b = ref(bar, barHoleId);
  if (!a || !b) return fail('找不到固定環或推桿要接的孔。');
  const points = pointsOf(work, id);
  const seat = host.holes?.find(h => h.u === a.u && h.v === a.v);
  if (seat && (seat.manufactured || seat.type === 'fixed' || comps.some(c => c !== host &&
      (c.framePins?.includes(seat.id) || slots(c).some(p => p.id === seat.id))))) return fail('固定環需要一個空格孔。');
  let n = freshId(work), why = '';
  while (work.comps.some(c => c.id === 'Syringe' + n)) n++;
  const newId = 'Syringe' + n;
  for (const mountMode of ['pivot', 'fixed-axis']) for (const face of ['front', 'back']) for (const pivotEar of mountMode === 'pivot' ? [1, -1] : [undefined]) {
    // 單耳與格孔同心，按既有已鑽孔規則合併成一孔，避免拿自身的孔做避讓。
    const source = { ...work, comps };
    if (mountMode === 'pivot' && seat) {
      const diameter = 2 * syringeClampShape('pivot').holeRadius;
      source.comps = comps.map(c => c !== host ? c : { ...host, holes: host.holes.map(h => h === seat ? { ...h, manufactured: true, diameter } : h) });
    }
    const r = planSyringeInstallation(source, { a, b, newId, mountMode, face, pivotEar }, points);
    if (!r.ok) { why ||= r.message; continue; }
    const scan = scanSyringe(r.comps, r.params, newId);
    if (!scan.ok) { why = scan.message; continue; }
    const next = { ...back(work, id, r.comps, r.params), counter: n };
    const hit = await motionIssue(next, new Set([id]), tick, 5);
    if (hit) { why = hit; continue; }
    return { ok: true, work: next, id: newId, syringe: newId, face, mountMode, stroke: r.syringe.spec.stroke };
  }
  return fail(why || '這兩個孔裝不下能走完整行程的針筒。');
}

export function dropSyringe(work, id, key) {
  const comps = mine(work, id), c = comps.find(q => q.type === 'syringe' && q.id === key);
  if (!c) return fail('找不到這支針筒。');
  const left = structuredClone(comps.filter(q => q !== c));
  if (c.mountMode === 'pivot') {
    const host = left.find(q => q.id === c.a.componentId);
    const seat = host?.holes?.find(h => h.u === c.a.u && h.v === c.a.v && h.manufactured);
    if (seat) { delete seat.manufactured; seat.diameter = 3.2; }
  }
  const r = planActuatorPlateHoles({ ...work, comps: left }, { assembly: true });
  return r.ok ? { ok: true, work: back(work, id, r.comps), gone: 1 } : fail(r.message);
}

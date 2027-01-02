/** 馬達夠不夠力：機構每轉一點，所有零件的重量被抬高多少，就是馬達要出多少力（虛功）。純資料，無 DOM，用到才載入。
 *  由整台的立體模型算，所以手臂上的夾爪、螺絲、舵機和夾著的東西都算進去。只算慢慢舉起的力，沒有算摩擦和加速。 */
import { geometryProps, materialDensity, PLYWOOD_DENSITY_KG_M3 } from './part-mass.js';
import { memberStock } from './member-stock.js';
import { BOUGHT_G, STEEL_KG_M3 } from './machine-summary.js';
import { motorRanges, solidsAt } from './seat-rule.js';
import { functionById, groupsOf, owners } from './my-robot.js';
import { defaultSpecIdForMotorType, getActuatorSpec, nmmToKgfcm, thresholdsFor } from '../core/actuator-specs.js';

const G = 9.80665e-3, EFFICIENCY = 0.9, STEP = 1, MOVES = new Set(['arm', 'lift', 'gripper', 'aim', 'intake', 'shooter', 'storage']);   // G：每 1 g 的重量（N）
/** 每個實體的重量與重心（自己的座標）；馬達依外形體積分攤標示重量。 */
function masses(work, at) {
  const byId = new Map(work.comps.map(c => [c.id, c])), out = new Map(), motors = new Map();
  for (const p of at.solids) {
    const g = p.geometry, props = geometryProps(g), volume = props.areaMm2 * g.thicknessMm, id = String(p.partId), local = [props.u, props.v, g.thicknessMm / 2], c = byId.get(id) || byId.get(id.split('/')[0]);
    if (/^(servo|motor)-body:/.test(id)) { const key = id.replace(/:(gearbox|can)$/, ''), m = motors.get(key) || motors.set(key, { volume: 0, list: [], g: id.startsWith('servo') ? BOUGHT_G.mg995 : id === key ? BOUGHT_G.n20 : BOUGHT_G.tt }).get(key); m.volume += volume; m.list.push([id, volume, local]); continue; }
    if (!(volume > 0) || p.reference) continue;
    out.set(id, { g: c?.wheelWidthMm !== undefined ? BOUGHT_G.wheel : volume * (c ? materialDensity(memberStock(c).material) ?? PLYWOOD_DENSITY_KG_M3 : STEEL_KG_M3) * 1e-6, local });
  }
  for (const m of motors.values()) for (const [id, v, local] of m.list) out.set(id, { g: m.g * v / m.volume, local });
  return out;
}
/** 整台的位能（N·mm）；up 是世界座標裡朝上的方向。 */
function energy(at, list, up, load) {
  let sum = 0; const z = (m, p) => [0, 1, 2].reduce((s, i) => s + up[i] * (m[i] * p[0] + m[4 + i] * p[1] + m[8 + i] * p[2] + m[12 + i]), 0);
  for (const p of at.solids) { const q = list.get(String(p.partId)); if (q) sum += q.g * G * z(p.pose.matrix, q.local); if (load?.part === p.partId) sum += load.g * G * z(p.pose.matrix, load.local); }
  return sum;
}
/** 夾著的東西掛在哪裡：夾爪（沒有就手臂、升降）裡動得最遠的那一點。other 是另一個姿勢。 */
function loadAt(work, robot, at, other, grams) {
  if (!(grams > 0) || !other) return null; const own = owners(work.modules, robot), of = new Map(work.comps.map(c => [c.id, own.get(c.moduleId)])), fn = ['gripper', 'arm', 'lift'].find(f => groupsOf(work.modules, robot, f).length); if (!fn) return null;
  const then = new Map(other.model.materialParts.map(p => [p.partId, p.pose.matrix])), put = (m, q) => [0, 1, 2].map(i => m[i] * q.x + m[4 + i] * q.y + m[12 + i]); let best = null;
  for (const p of at.model.materialParts) { if (of.get(p.partId) !== fn || !then.has(p.partId)) continue; for (const q of p.geometry.outlines.flat()) { const a = put(p.pose.matrix, q), b = put(then.get(p.partId), q), d = Math.hypot(...a.map((v, i) => v - b[i])); if (!best || d > best.d + 1e-6) best = { d, part: p.partId, local: [q.x, q.y, 0] }; } }
  return best && { ...best, g: grams, fn };
}
/** 每顆機構馬達：{ motor, fn, type, need（kgf·cm）, spec, stall, use, level, at（度）, from, to }。loadG：夾著的東西幾克。 */
export function loadCheck(work, robot, { loadG = 0, samples = 9 } = {}) {
  const own = owners(work.modules, robot), ranges = motorRanges(work.comps), rest = Object.fromEntries([...ranges].map(([m, [a, b]]) => [m, b - a >= 359 ? 0 : a])), base = solidsAt(work, rest); if (!base) return null;
  const up = base.model.viewUp === 'z' ? [0, 0, 1] : [0, 1, 0], list = masses(work, base), load = loadAt(work, robot, base, solidsAt(work, Object.fromEntries([...ranges].map(([m, [a, b]]) => [m, b - a >= 359 ? 0 : b]))), loadG), rows = [], jobs = [];
  for (const c of work.comps) { const f = own.get(c.moduleId), motor = String(c.motorMount?.motor || c.physicalMotor || c.p1?.physicalMotor || ''); if (!motor || !MOVES.has(f) || !ranges.has(motor) || jobs.some(j => j.motor === motor)) continue; jobs.push({ motor, fn: f, type: c.motorType || c.p1?.motorType || 'tt' }); }
  // 其他馬達停在哪裡會最吃力：手臂各關節互相影響，每顆都試最小、中間、最大。
  const lift = jobs.filter(j => ['arm', 'lift'].includes(j.fn)).map(j => j.motor);
  for (const j of jobs) {
    const [a, b] = ranges.get(j.motor), span = b - a, others = lift.filter(m => m !== j.motor).slice(0, 2), poses = others.reduce((all, m) => all.flatMap(p => { const [lo, hi] = ranges.get(m); return [lo, (lo + hi) / 2, hi].map(v => ({ ...p, [m]: v })); }), [rest]), n = Math.max(3, Math.min(samples, Math.ceil(span / 10) + 1)); let need = 0, at = a;
    for (const p of poses) for (let i = 0; i < n; i++) { const d = Math.min(b - STEP, Math.max(a, a + span * i / (n - 1) - STEP / 2)), lo = solidsAt(work, { ...p, [j.motor]: d }), hi = solidsAt(work, { ...p, [j.motor]: d + STEP }); if (!lo || !hi) continue; const t = Math.abs(energy(hi, list, up, load) - energy(lo, list, up, load)) / (STEP * Math.PI / 180) / EFFICIENCY; if (t > need) { need = t; at = Math.round(d + STEP / 2); } }
    const twin = work.comps.some(({axleSet:a}) => a?.motor?.farSeat && a.motor.id === 'M'+j.motor);
    const spec = getActuatorSpec(defaultSpecIdForMotorType(j.type)), stall = spec.stallTorqueNmm * (twin ? 2 : 1);
    const use = need / stall, [g, y] = thresholdsFor(spec);
    rows.push({ ...j, ...(twin ? {twin} : {}), label: functionById(j.fn).label, need: nmmToKgfcm(need), stall: nmmToKgfcm(stall), spec: spec.label, use, level: use > y ? 'red' : use > g ? 'yellow' : 'green', at });
  }
  return { rows, load, loadG };
}
const n1 = v => Math.round(v * 10) / 10;
/** 給學生看的一句話。 */
export const tellLoad = r => `${r.label}（M${r.motor}）最吃力時要 ${n1(r.need)} kg·cm，${r.twin ? '假設雙馬達平均分擔，合計堵轉扭矩' : '這顆最多'} ${n1(r.stall)}：${r.use >= 1 ? '舉不動。' : r.level === 'red' ? '太吃力，會發燙或掉下來。' : r.level === 'yellow' ? '舉得動，但不能久撐。' : '夠力。'}`;
/** 不夠力時先試什麼。 */
export const loadHint = r => r.level === 'green' ? '' : ['arm', 'lift'].includes(r.fn) ? '先把臂長縮短，或減輕末端的東西；再不夠就加齒輪減速。' : '先減輕它帶動的零件，或加齒輪減速。';

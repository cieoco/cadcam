// 機構描述語言的測試資料：真正組好的車，加上所有範例檔。
import fs from 'node:fs';
import { startRobot } from './_robot-rig.mjs';
import { normalizeSnapshot } from '../js/blocks/schema.js';
import { planActuatorPlateHoles } from '../js/blocks/actuator-plate-holes.js';
export async function gripperCar() {
  const rig = await startRobot({ chassis: 'four-wheel-box-chassis' });
  await rig.put('arm', 'swap-tool-arm'); await rig.put('gripper', 'compact-parallel-claw'); await rig.build(); return rig;
}
export function exampleWorks() {
  const out = [];
  for (const f of fs.readdirSync('examples').filter(f => f.endsWith('.json')).sort()) {
    const raw = JSON.parse(fs.readFileSync('examples/' + f, 'utf8')), w = raw.project || raw;
    if (Array.isArray(w.comps)) out.push([f.replace('.json', ''), normalizeSnapshot(w)]);
  }
  return out;
}
/** 畫面重畫後的樣子：馬達佔用的孔移到 standardBlank.mountHoles。 */
export const drawn = w => { const r = planActuatorPlateHoles(w, { assembly: true }); return r.ok ? { ...w, comps: r.comps } : w; };
/** 去掉 id，只留名稱，用來比對「除了 id 以外相同」。 */
export function noIds(m) {
  const name = new Map(m.parts.map(p => [p.id, p.name])), n = id => name.get(id) ?? id;
  const sorted = o => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined).sort(([p], [q]) => p < q ? -1 : 1)), at = o => o && { ...o, part: n(o.part) };   // 欄位順序不算差異；另一端的板（farOn、farPart）也換成名稱
  return { parts: m.parts.map(({ id, group, ...p }) => p), motors: m.motors.map(q => sorted({ ...q, on: at(q.on), farOn: at(q.farOn), drives: n(q.drives) })), relations: m.relations.map(r => sorted({ ...r, a: n(r.a), b: n(r.b), ...(r.farPart ? { farPart: n(r.farPart) } : {}) })), unknown: m.unknown.length };
}

/** 兩份作品是不是同一個機構：逐片比面積與厚度，再把每顆馬達轉過整個範圍，比對所有零件中心的相對位置（誤差 0.1 mm）。零件用描述裡的名稱對應，不看 id。回傳空字串＝相同，否則說出哪裡不同。 */
export async function sameMachine(a, b, steps = 5) {
  const { solidsAt, motorRanges } = await import('../js/blocks/seat-rule.js'), { describe } = await import('../js/blocks/mech-lang/read.js');
  const side = w => { const m = describe(w), name = new Map(m.parts.map(p => [p.id, p.name])); return { w, name, ranges: [...motorRanges(w.comps)].sort((p, q) => Number(p[0]) - Number(q[0])) }; }, A = side(a), B = side(b);
  const names = s => [...s.name.values()].sort().join('|'); if (names(A) !== names(B)) return '零件不同';
  if (JSON.stringify(A.ranges) !== JSON.stringify(B.ranges)) return `馬達範圍不同：${JSON.stringify(A.ranges)} → ${JSON.stringify(B.ranges)}`;
  const look = (s, angles) => {
    const at = solidsAt(s.w, angles); if (!at) return null; const out = new Map();
    for (const p of at.solids) {
      const n = s.name.get(p.partId), loop = p.geometry?.outlines?.[0]; if (!n || !loop?.length) continue; let area = 0, x = 0, y = 0;
      loop.forEach((q, i) => { const r = loop[(i + 1) % loop.length], k = q.x * r.y - r.x * q.y; area += k / 2; x += (q.x + r.x) * k / 6; y += (q.y + r.y) * k / 6; }); x /= area; y /= area;
      const t = p.pose.matrix, z = (p.geometry.thicknessMm || 0) / 2, v = [0, 1, 2].map(i => t[i] * x + t[4 + i] * y + t[8 + i] * z + t[12 + i]); out.set(n, { v, area: Math.abs(area), thick: p.geometry.thicknessMm });
    }
    return out;
  };
  const rest = Object.fromEntries(A.ranges.map(([m, [lo, hi]]) => [m, Math.max(lo, Math.min(hi, 0))])), poses = [rest]; for (const [m, [lo, hi]] of A.ranges) for (let i = 0; i < steps; i++) poses.push({ ...rest, [m]: lo + (hi - lo) * i / (steps - 1) });
  for (const pose of poses) {
    const p = look(A, pose), q = look(B, pose); if (!p || !q) { if (!p !== !q) return `姿態 ${JSON.stringify(pose)} 只有一邊解得出來`; continue; }
    if (p.size !== q.size) return `立體零件數不同：${p.size} → ${q.size}`; const list = [...p.keys()];
    for (const n of list) { if (!q.has(n)) return `少了 ${n}`; if (Math.abs(p.get(n).area - q.get(n).area) > 2 || p.get(n).thick !== q.get(n).thick) return `${n} 的外形不同：${p.get(n).area.toFixed(1)} → ${q.get(n).area.toFixed(1)} mm²`; }
    const gap = (s, i, j) => Math.hypot(...s.get(i).v.map((c, k) => c - s.get(j).v[k]));
    for (const i of list) for (const j of list) if (i < j && Math.abs(gap(p, i, j) - gap(q, i, j)) > 0.1) return `姿態 ${JSON.stringify(pose)}：${i} 和 ${j} 相距 ${gap(p, i, j).toFixed(1)} → ${gap(q, i, j).toFixed(1)} mm`;
  }
  return '';
}

/** 單一底板、從文字做得回來的範例。 */
export const SINGLE = ['block-servo-sweeper', 'compact-crab-claw', 'compact-parallel-claw', 'rack-parallel-gripper', 'scissor-lift', 'vex-iq-fling-catapult-arm', 'vex-iq-linq-scoop-lift', 'vex-v5-dual-jaw-claw', 'crank-slider-pusher'];

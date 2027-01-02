// 角碼生成器：給角度、形狀、孔數，產生可以直接列印的 STL（docs/SDD-MECH-LANG.md「角碼生成器」）。這是規格，只能增加、不能放寬。
import { check, report } from './_harness.mjs';
import { BRACKET_SHAPES, makeBracket } from '../js/blocks/bracket-maker.js';
const sub = (a, b) => a.map((v, i) => v - b[i]), cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0), add = (a, b, k = 1) => a.map((v, i) => v + b[i] * k), len = a => Math.hypot(...a);
const tris = m => m.triangles.map(t => t.map(i => m.vertices[i]));
const tight = m => { const e = new Map(); for (const t of m.triangles) for (let i = 0; i < 3; i++) { const k = `${t[i]},${t[(i + 1) % 3]}`; e.set(k, (e.get(k) || 0) + 1); } return [...e].every(([k, n]) => n === 1 && e.get(k.split(',').reverse().join()) === 1); };
const volume = m => tris(m).reduce((s, [a, b, c]) => s + dot(a, cross(b, c)) / 6, 0);
const inside = (m, p) => { const d = [0.5773, 0.5871, 0.5674]; let n = 0; for (const [a, b, c] of tris(m)) { const e1 = sub(b, a), e2 = sub(c, a), h = cross(d, e2), q = dot(e1, h); if (Math.abs(q) < 1e-12) continue; const s = sub(p, a), u = dot(s, h) / q; if (u < 0 || u > 1) continue; const r = cross(s, e1), v = dot(d, r) / q; if (v < 0 || u + v > 1) continue; if (dot(e2, r) / q > 1e-9) n++; } return n % 2 === 1; };
check('形狀至少有：L 形、L 形加肋、三面角、U 形', ['l', 'l-rib', 'corner', 'u'].every(id => BRACKET_SHAPES.some(s => s.id === id && /[\u4e00-\u9fff]/.test(s.label))));
const good = (o, wings) => {
  const n = JSON.stringify(o), b = makeBracket(o); check(`${n}：做得出來`, b.ok, b.reason); if (!b.ok) return;
  check(`${n}：封閉、面朝外，切片軟體不必修補`, tight(b.mesh) && volume(b.mesh) > 0); check(`${n}：每片翼都有孔`, new Set(b.holes.map(h => h.wing)).size === wings);
  for (const h of b.holes) { const side = Math.abs(h.axis[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0], u = cross(h.axis, side).map(v => v / len(cross(h.axis, side))); check(`${n}：孔 ${h.wing} 是通的，孔邊有料`, Math.abs(len(h.axis) - 1) < 1e-6 && !inside(b.mesh, h.center) && !inside(b.mesh, add(h.center, u, h.diameter / 2 - 0.15)) && [u, u.map(v => -v)].some(w => inside(b.mesh, add(h.center, w, h.diameter / 2 + 0.6)))); }
  const rows = Map.groupBy(b.holes, h => h.wing); check(`${n}：同一翼的孔距是 8 mm 的倍數`, [...rows.values()].every(g => g.every(h => { const d = len(sub(h.center, g[0].center)); return [d, d / Math.SQRT2, d / Math.sqrt(5)].some(q => Math.abs(q / 8 - Math.round(q / 8)) < 1e-4); })));
  return b;
};
for (const angle of [30, 75, 80, 90, 120, 150]) { const b = good({ shape: 'l', angle, along: 2, out: 1 }, 2); if (!b) continue; const [A, B] = ['A', 'B'].map(w => b.holes.find(h => h.wing === w).axis), got = Math.acos(Math.min(1, Math.abs(dot(A, B)))) * 180 / Math.PI; check(`夾角 ${angle} 度`, Math.abs(got - Math.min(angle, 180 - angle)) < 0.05, got.toFixed(2)); check(`夾角 ${angle} 度：檔名寫得出角度`, b.name.includes(String(angle)) && /\.stl$/.test(b.name) && /^[\w.-]+$/.test(b.name)); }
good({ shape: 'l', angle: 90, along: 3, out: 2 }, 2); const plain = makeBracket({ shape: 'l', angle: 90, along: 3, out: 2 }), rib = good({ shape: 'l-rib', angle: 90, along: 3, out: 2 }, 2); check('加肋比較多料', rib && volume(rib.mesh) > volume(plain.mesh)); good({ shape: 'l-rib', angle: 120, along: 3, out: 1 }, 2); good({ shape: 'corner', along: 2, out: 2 }, 3); const u = good({ shape: 'u', along: 2, out: 1, gap: 20 }, 3);
if (u) { const g = Map.groupBy(u.holes, h => h.wing), [p, q] = [...g.values()].filter((v, i, all) => all.some(w => w !== v && Math.abs(Math.abs(dot(w[0].axis, v[0].axis)) - 1) < 1e-6)); check('U 形兩側平行，內距照填的 20 mm', Math.abs(Math.abs(dot(sub(p[0].center, q[0].center), p[0].axis)) - (20 + u.wallMm)) < 0.05); }
for (const [o, re] of [[{ shape: 'l', angle: 20 }, /30.*150/], [{ shape: 'l', angle: 72.5 }, /整數/], [{ shape: 'l', angle: 90, along: 0 }, /孔/], [{ shape: 'u', gap: 1 }, /mm/], [{ shape: '??' }, /形狀/]]) { const b = makeBracket(o); check(`${JSON.stringify(o)}：說出原因`, b.ok === false && re.test(b.reason), b.reason); }
report('bracket-maker');

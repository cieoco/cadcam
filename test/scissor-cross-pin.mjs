// 剪刀交叉中點：兩端已插銷的剪刀臂，在中間孔已對齊時可再插入鉸點；接回後整段舵機角度都解得出、剪刀會升降。
import { check, report } from './_harness.mjs';
import { readFileSync } from 'node:fs';
import { normalizeSnapshot } from '../js/blocks/schema.js';
import { loadMotorPartIO } from '../js/blocks/project-envelope.js';
import { planInsertPin } from '../js/blocks/pin-ops.js';
import * as Model from '../js/blocks/model.js';
import { compileTopology } from '../js/core/topology.js';
import { solveTopology } from '../js/multilink/solver.js';
import { checkWork } from '../js/blocks/integrity.js';

await loadMotorPartIO();
const snap = normalizeSnapshot(JSON.parse(readFileSync(new URL('../examples/scissor-lift.json', import.meta.url), 'utf8')).project);
const comps = structuredClone(snap.comps), params = structuredClone(snap.params);
const rename = (id, from, to) => { const h = comps.find(c => c.id === id).holes.find(h => h.id === from); h.id = to; };
rename('Blank6', 'Blank7_H48_0', 'Blank6_H48_0');   // 拆開下層交叉中點
rename('Blank8', 'Blank9_H48_0', 'Blank8_H48_0');   // 拆開上層交叉中點
const work = c => ({ comps: c, params, points: Model.pointCoords(c), theta: 0 });
const sweep = c => { const topo = compileTopology(c, { params }, new Set()); const tops = []; let ok = 0;
  for (let t = -65; t <= 65; t += 5) { const f = solveTopology(topo, { thetaDeg: t }); if (f.isValid !== false && Number.isFinite(f.points?.['Blank8.B']?.y)) { ok++; tops.push(f.points['Blank8.B'].y); } }
  return { ok, n: 27, rise: tops.length ? Math.max(...tops) - Math.min(...tops) : 0 }; };
check('拆開中點後剪刀不能被滑塊推動（多餘自由度）', sweep(comps).ok < 27 || sweep(comps).rise < 1);

const before = JSON.stringify(comps);
const far = work(structuredClone(comps)); far.points = { ...far.points, Blank6_H48_0: { x: far.points.Blank6_H48_0.x + 2, y: far.points.Blank6_H48_0.y } };
const bad = planInsertPin(far, { ownerId: 'Blank6', otherId: 'Blank7', from: 'Blank6_H48_0', to: 'Blank7_H48_0' });
check('兩孔相差 2 mm：拒絕並說明相差多少，作品不變', !bad.ok && /相差 2 mm/.test(bad.message) && JSON.stringify(comps) === before, bad.message);

const r1 = planInsertPin(work(comps), { ownerId: 'Blank6', otherId: 'Blank7', from: 'Blank6_H48_0', to: 'Blank7_H48_0' });
check('下層交叉中點：兩端已插銷的臂可插入鉸點', r1.ok, r1.message);
const r2 = r1.ok && planInsertPin(work(r1.comps), { ownerId: 'Blank8', otherId: 'Blank9', from: 'Blank8_H48_0', to: 'Blank9_H48_0' });
check('上層交叉中點：同樣可插入', r2?.ok, r2?.message);
if (r2?.ok) {
  const s = sweep(r2.comps);
  check('接回後舵機 −65°～65° 全部解得出', s.ok === s.n, s);
  check('剪刀頂端隨舵機升降（高度變化 > 20 mm）', s.rise > 20, s);
  const keep = ['Blank6', 'Blank7', 'Blank8', 'Blank9'].every(id => { const a = r2.comps.find(c => c.id === id), b = snap.comps.find(c => c.id === id); return Math.abs(a.p2.x - b.p2.x) < 1e-6 && Math.abs(a.p2.y - b.p2.y) < 1e-6; });
  check('兩孔已重合：剪刀臂不移動', keep);
}
// 手作偏差：下層 A 的上端繞滑塊點轉一點點（桿長不變），中間孔相差約 0.2 mm；插入後端點移到求解位置，一致性檢查無矛盾
{
  const c2 = structuredClone(comps), a = c2.find(c => c.id === 'Blank6'), pts = Model.pointCoords(c2), o = pts.SP5, b = pts['Blank6.B'], ang = 0.2 / 48;
  const nb = { x: o.x + (b.x - o.x) * Math.cos(ang) - (b.y - o.y) * Math.sin(ang), y: o.y + (b.x - o.x) * Math.sin(ang) + (b.y - o.y) * Math.cos(ang) };
  for (const c of c2) for (const k of ['p1', 'p2', 'p3']) if (c[k]?.id === 'Blank6.B') Object.assign(c[k], nb);
  const w = work(c2), gap = Math.hypot(w.points.Blank6_H48_0.x - w.points.Blank7_H48_0.x, w.points.Blank6_H48_0.y - w.points.Blank7_H48_0.y);
  const r = planInsertPin(w, { ownerId: 'Blank6', otherId: 'Blank7', from: 'Blank6_H48_0', to: 'Blank7_H48_0' });
  const bad = r.ok ? checkWork({ comps: r.comps, params, modules: snap.modules || [] }).filter(i => i.severity === 'contradiction') : [];
  check('中間孔相差約 0.2 mm 也能插入，插入後無一致性矛盾', gap > 0.15 && gap < 0.25 && r.ok && bad.length === 0, JSON.stringify([gap, r.message, bad.map(i => i.message)]));
}
report('scissor-cross-pin');

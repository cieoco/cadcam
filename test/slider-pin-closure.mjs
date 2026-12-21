// 曲柄滑塊閉環：桿件一端已接曲柄，另一端用插銷接滑塊工作孔時，滑塊沿軌道移到桿長位置；搆不到時不改作品。
import { check, report } from './_harness.mjs';
import { getExample } from '../js/blocks/examples.js';
import { normalizeSnapshot } from '../js/blocks/schema.js';
import { S } from '../js/blocks/state.js';
import { planInsertPin } from '../js/blocks/pin-ops.js';
import * as Model from '../js/blocks/model.js';
import * as Tools from '../js/blocks/tools.js';
import { compileTopology } from '../js/core/topology.js';
import { solveTopology } from '../js/multilink/solver.js';

const start = normalizeSnapshot(getExample('slider-crank-practice').snapshot);
const coords = () => Model.pointCoords(S.comps);
const svg = new EventTarget(); svg.style = {}; svg.appendChild = () => {};
Tools.init({ svg, draw() {}, rebuild() {}, pushUndo() {}, pause() {}, cancelMotorMode() {}, deselectLink() {}, selectLink() {}, selectTriangle() {}, selectSlider() {}, setBanner() {}, clearBanner() {},
  worldFromEvent: e => e.world, pointCoords: coords, displayPointCoords: coords,
  nearestDisplayToPoint(world, exclude = [], maxDist = 13) { return Object.entries(coords()).find(([id, p]) => !exclude.includes(id) && Math.hypot(p.x - world.x, p.y - world.y) < maxDist)?.[0] || null; },
  snapWorld: () => 13, mobilePrompt: () => false, promptText: text => text });

/** 從曲柄端 A 畫一根桿到 end（不碰 P3），先插銷接 A，回傳桿件 id 與另一端孔 id。 */
function drawFromCrank(end) {
  S.comps = structuredClone(start.comps); S.topo = { params: structuredClone(start.params) }; S.counter = start.counter;
  Tools.startDrawLink(); Tools.startLinkAt(coords().A); Tools.finishDrawLink({ world: end });
  const id = S.comps.at(-1).id, bar = S.comps.find(c => c.id === id);
  const host = S.comps.find(c => c.id !== id && [c.p1, c.p2, c.p3].some(p => p?.id === 'A'));
  const r = planInsertPin({ comps: S.comps, params: S.topo.params, points: coords() }, { ownerId: id, otherId: host.id, from: bar.p1.id, to: 'A' });
  check('第一插銷接曲柄端', r.ok, r.message); S.comps = r.comps; S.topo.params = r.params;
  return { id, free: S.comps.find(c => c.id === id).p2.id };
}
const slider = () => S.comps.find(c => c.type === 'slider');
const p3 = coords().P3 || coords()[slider()?.p3?.id];

{ // 正向：桿長 100，另一端落在 P3 上方 40 mm 處，接回 P3 時滑塊移到桿長位置
  const sl0 = normalizeSnapshot(getExample('slider-crank-practice').snapshot).comps.find(c => c.type === 'slider');
  const A = Model.pointCoords(start.comps).A, end = { x: A.x + 96, y: A.y + 28 };
  const { id, free } = drawFromCrank(end), L = S.topo.params[S.comps.find(c => c.id === id).lenParam];
  const before = JSON.stringify(S.comps.filter(c => c.id !== id && c.type !== 'slider'));
  const r = planInsertPin({ comps: S.comps, params: S.topo.params, points: coords() }, { ownerId: id, otherId: slider().id, from: free, to: sl0.p3.id });
  check('桿孔未對齊滑塊工作孔也能接上', r.ok, r.message);
  if (r.ok) {
    S.comps = r.comps; S.topo.params = r.params;
    const pts = Model.pointCoords(S.comps), sl = slider(), q = pts[sl.p3.id], a = pts.A;
    check('滑塊點與曲柄端距離等於桿長', Math.abs(Math.hypot(q.x - a.x, q.y - a.y) - L) < 1e-6, [L, Math.hypot(q.x - a.x, q.y - a.y)]);
    const b = pts[sl.p1.id], e = pts[sl.p2.id], cross = (e.x - b.x) * (q.y - b.y) - (e.y - b.y) * (q.x - b.x);
    check('滑塊點留在軌道線上', Math.abs(cross) < 1e-6);
    check('桿長與其他零件不變', Math.abs(S.topo.params[S.comps.find(c => c.id === id).lenParam] - L) < 1e-9 && JSON.stringify(S.comps.filter(c => c.id !== id && c.type !== 'slider')) === before);
    check('兩端都接上（A 與滑塊工作孔）', new Set([S.comps.find(c => c.id === id).p1.id, S.comps.find(c => c.id === id).p2.id]).has(sl.p3.id));
    const topo = compileTopology(S.comps, S.topo, new Set()); let solved = 0;
    for (let t = 0; t <= 360; t += 10) { const f = solveTopology(topo, { thetaDeg: t }); if (f.isValid !== false && Number.isFinite(f.points?.[sl.p3.id]?.x)) solved++; }
    check('全圈可求解', solved === 37, solved);
  }
}
{ // 反例：桿太短，搆不到軌道
  const A = Model.pointCoords(start.comps).A, { id, free } = drawFromCrank({ x: A.x + 8, y: A.y + 8 });
  const sl0 = slider(), before = JSON.stringify(S.comps);
  const r = planInsertPin({ comps: S.comps, params: S.topo.params, points: coords() }, { ownerId: id, otherId: sl0.id, from: free, to: sl0.p3.id });
  check('桿太短：拒絕並說明搆不到行程，作品不變', !r.ok && /搆不到/.test(r.message) && JSON.stringify(S.comps) === before, r.message);
}
{ // 反向：桿件先接滑塊工作孔，再接曲柄端 A
  S.comps = structuredClone(start.comps); S.topo = { params: structuredClone(start.params) }; S.counter = start.counter;
  const sl = slider(), q = coords()[sl.p3.id], A = coords().A;
  Tools.startDrawLink(); Tools.startLinkAt(q); Tools.finishDrawLink({ world: { x: q.x - 60, y: q.y + 70 } });
  const id = S.comps.at(-1).id, bar = S.comps.find(c => c.id === id), L = S.topo.params[bar.lenParam];
  let r = planInsertPin({ comps: S.comps, params: S.topo.params, points: coords() }, { ownerId: id, otherId: sl.id, from: bar.p1.id, to: sl.p3.id });
  check('反向：第一插銷接滑塊工作孔', r.ok, r.message); S.comps = r.comps; S.topo.params = r.params;
  const host = S.comps.find(c => c.id !== id && [c.p1, c.p2, c.p3].some(p => p?.id === 'A'));
  r = planInsertPin({ comps: S.comps, params: S.topo.params, points: coords() }, { ownerId: id, otherId: host.id, from: S.comps.find(c => c.id === id).p2.id, to: 'A' });
  check('反向：再接曲柄端時滑塊補位閉環', r.ok, r.message);
  if (r.ok) { S.comps = r.comps; S.topo.params = r.params; const pts = Model.pointCoords(S.comps), p = pts[slider().p3.id];
    check('反向：曲柄端不動、滑塊點與 A 距離等於桿長', Math.abs(Math.hypot(p.x - pts.A.x, p.y - pts.A.y) - L) < 1e-6 && Math.abs(pts.A.x - A.x) < 1e-9 && Math.abs(pts.A.y - A.y) < 1e-9);
    const topo = compileTopology(S.comps, S.topo, new Set()); let ok = 0; for (let t = 0; t <= 360; t += 10) { const f = solveTopology(topo, { thetaDeg: t }); if (f.isValid !== false) ok++; }
    check('反向：全圈可求解', ok === 37, ok); }
}
report('slider-pin-closure');

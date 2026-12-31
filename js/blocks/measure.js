// 3D 量測的計算：兩個點到的東西（孔、邊、面）相距多少。純資料，無 DOM；座標是整台車的 mm：x 前後、y 左右、z 高低。
const sub = (a, b) => a.map((v, i) => v - b[i]), add = (a, b, k = 1) => a.map((v, i) => v + b[i] * k), dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0), len = a => Math.hypot(...a), unit = a => { const l = len(a) || 1; return a.map(v => v / l); };
const along = (a, b) => Math.abs(dot(a, b)) > .9995, across = (a, b) => Math.abs(dot(a, b)) < .03;
export const KIND = Object.freeze({ hole: '孔', edge: '邊', face: '面' });

/** 一片板在 3D 裡的孔與直邊。part：materialParts 的一項；孔取兩面的圓心，邊取兩面輪廓上 6 mm 以上的直線。 */
export function featuresOf(part) {
  const m = part.pose.matrix, at = (x, y, z) => [0, 1, 2].map(i => m[i] * x + m[4 + i] * y + m[8 + i] * z + m[12 + i]), n = unit([m[8], m[9], m[10]]), t = part.geometry.thicknessMm, holes = [], edges = [];
  for (const h of part.geometry.holes || []) if (Number.isFinite(h.r)) for (const z of [0, t]) holes.push({ kind: 'hole', part: part.partId, p: at(h.x, h.y, z), n, r: h.r });
  for (const ring of part.geometry.outlines || []) ring.forEach((a, i) => { const b = ring[(i + 1) % ring.length]; if (Math.hypot(b.x - a.x, b.y - a.y) < 6) return; for (const z of [0, t]) edges.push({ kind: 'edge', part: part.partId, a: at(a.x, a.y, z), b: at(b.x, b.y, z) }); });
  return { holes, edges };
}
/** 量兩個東西：{ mm, how, from, to, parts:{x,y,z} }。平行的量垂直距離，其他量點到的兩點。 */
export function measure(a, b) {
  let from = a.p, to = b.p, how = '兩點距離'; const d = sub(b.p, a.p), dir = e => unit(sub(e.b, e.a));
  const flat = (n, text) => { const k = dot(d, n); if (Math.abs(k) > .05) { to = add(a.p, n, k); how = text; } }, line = (e, p, drop) => { const u = dir(e); let q = add(e.a, u, dot(sub(p, e.a), u)); if (drop && across(drop, u)) q = add(q, drop, -dot(sub(q, p), drop)); return q; };
  const pair = [a.kind, b.kind].sort().join();
  if (pair === 'hole,hole' && along(a.n, b.n)) { const q = add(b.p, a.n, -dot(d, a.n)); if (len(sub(q, a.p)) > .05) { to = q; how = '孔距（中心到中心）'; } else how = '同一軸線，相隔'; }
  else if (pair === 'edge,hole') { const h = a.kind === 'hole' ? a : b, e = h === a ? b : a, q = line(e, h.p, h.n); if (len(sub(q, h.p)) > .05) { [from, to] = h === a ? [h.p, q] : [q, h.p]; how = '孔中心到邊'; } }
  else if (pair === 'edge,edge' && along(dir(a), dir(b))) { const q = line(b, a.p); if (len(sub(q, a.p)) > .05) { to = q; how = '兩邊距離'; } }
  else if (pair === 'face,face' && along(a.n, b.n)) flat(a.n, '兩面距離');
  else if (pair === 'edge,face') { const f = a.kind === 'face' ? a : b, e = f === a ? b : a; if (across(f.n, dir(e))) flat(f.n, '邊到面'); }
  else if (pair === 'face,hole') { const f = a.kind === 'face' ? a : b; flat(f.n, '孔中心到面'); }
  const v = sub(to, from), mm = len(v); if (mm < .05) how = '同一個位置'; return { mm, how, from, to, parts: { x: Math.abs(v[0]), y: Math.abs(v[1]), z: Math.abs(v[2]) } };
}
const f1 = v => String(Math.round(v * 10) / 10);
export const tellMeasure = r => r.how === '同一個位置' ? r.how : `${r.how} ${f1(r.mm)} mm`;
export const tellParts = r => `前後 ${f1(r.parts.x)}・左右 ${f1(r.parts.y)}・高低 ${f1(r.parts.z)}`;

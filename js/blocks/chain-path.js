import {openBeltTangents} from './transmission-geometry.js';
export const SPROCKET_THICKNESS = 2.8;
// 閉合鏈路徑（外公切線＋包角弧），首尾不重複。
export function chainContour(c1, r1, c2, r2) {
  const t = openBeltTangents(c1, r1, c2, r2);
  if (t.length < 2) return [];
  const arc = (c, r, from, to, away) => {
    const a0 = Math.atan2(from.y - c.y, from.x - c.x);
    let ccw = Math.atan2(to.y - c.y, to.x - c.x) - a0;
    while (ccw < 0) ccw += Math.PI * 2;
    const cw = ccw - Math.PI * 2;
    const mid = d => Math.hypot(c.x + Math.cos(a0 + d / 2) * r - away.x, c.y + Math.sin(a0 + d / 2) * r - away.y);
    const delta = mid(ccw) >= mid(cw) ? ccw : cw;
    const n = Math.max(8, Math.round(Math.abs(delta) / (Math.PI * 2) * 96));
    return Array.from({ length: n }, (_, i) => ({ x: c.x + Math.cos(a0 + delta * (i + 1) / n) * r, y: c.y + Math.sin(a0 + delta * (i + 1) / n) * r }));
  };
  return [t[0].a, t[0].b, ...arc(c2, r2, t[0].b, t[1].b, c1), t[1].a, ...arc(c1, r1, t[1].a, t[0].a, c2).slice(0,-1)];
}
export function chainRollerPoints(c1, r1, c2, r2, links) {
  const path = chainContour(c1, r1, c2, r2);
  if (!path.length) return [];
  const seg = path.map((p, i) => Math.hypot(path[(i + 1) % path.length].x - p.x, path[(i + 1) % path.length].y - p.y));
  const total = seg.reduce((a, b) => a + b, 0);
  const out = [];
  let i = 0, acc = 0;
  for (let k = 0; k < links; k++) {
    const target = total * k / links;
    while (i < seg.length - 1 && acc + seg[i] < target) { acc += seg[i]; i++; }
    const f = seg[i] > 0 ? (target - acc) / seg[i] : 0, a = path[i], b = path[(i + 1) % path.length];
    out.push({ x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f });
  }
  return out;
}

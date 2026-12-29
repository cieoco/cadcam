/** 刀心路徑：把封閉輪廓往材料外側偏移 d，切掉自交的迴圈，並量出刀子切不到、會留下多少料。純計算，按下 CNC 才載入。 */
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
export const areaOf = p => { let s = 0; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; s += a.x * b.y - b.x * a.y; } return s / 2; };
export const boxOf = pts => { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const p of pts) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); } return { x0, y0, x1, y1 }; };
export function inside(pt, ring) { let r = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const a = ring[i], b = ring[j]; if ((a.y > pt.y) !== (b.y > pt.y) && pt.x < (b.x - a.x) * (pt.y - a.y) / (b.y - a.y) + a.x) r = !r; } return r; }
export function toRing(p, ring) {
  let m = Infinity;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length], dx = b.x - a.x, dy = b.y - a.y, l = dx * dx + dy * dy, t = l ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l)) : 0;
    m = Math.min(m, Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy));
  }
  return m;
}
const clean = pts => { const out = []; for (const p of pts) if (!out.length || dist(out[out.length - 1], p) > 1e-6) out.push({ x: p.x, y: p.y }); while (out.length > 1 && dist(out[0], out[out.length - 1]) <= 1e-6) out.pop(); return out; };

/** side：'outside' 切零件外形，'inside' 切開口。回傳封閉路徑（可能不只一條）與切不到的留料。 */
export function offsetLoops(points, d, side) {
  let p = clean(points); if (p.length < 3) return { loops: [], left: Infinity };
  // 一律走成「材料在左、刀在右」。
  if (areaOf(p) > 0 !== (side === 'outside')) p.reverse();
  const n = p.length, dir = p.map((a, i) => { const b = p[(i + 1) % n], l = dist(a, b); return { x: (b.x - a.x) / l, y: (b.y - a.y) / l }; }), raw = [];
  for (let i = 0; i < n; i++) {
    const v = p[i], u0 = dir[(i + n - 1) % n], u1 = dir[i], cross = u0.x * u1.y - u0.y * u1.x, dot = u0.x * u1.x + u0.y * u1.y;
    const a0 = Math.atan2(-u0.x, u0.y), at = (a, r = d) => raw.push({ x: v.x + r * Math.cos(a), y: v.y + r * Math.sin(a) });
    if (cross > 1e-9 || dot < 0 && Math.abs(cross) <= 1e-9) { const sweep = Math.abs(Math.atan2(cross, dot)), k = Math.max(1, Math.ceil(sweep / (Math.PI / 30))), h = sweep / k / 2; at(a0); for (let j = 0; j < k; j++) at(a0 + h * (2 * j + 1), d / Math.cos(h)); at(a0 + sweep); }   // 切線折線，永遠不會吃進零件
    else if (cross < -1e-9) { at(a0); raw.push({ ...v }); at(Math.atan2(-u1.x, u1.y)); }   // 凹角繞回頂點，這一小段之後會被剪掉
    else at(a0);
  }
  const q = clean(raw), m = q.length, cuts = q.map(() => []), seg = q.map((a, i) => { const b = q[(i + 1) % m]; return { i, a, b, x0: Math.min(a.x, b.x), x1: Math.max(a.x, b.x), y0: Math.min(a.y, b.y), y1: Math.max(a.y, b.y) }; }), order = [...seg].sort((s, t) => s.x0 - t.x0);
  for (let i = 0; i < m; i++) for (let j = i + 1; j < m && order[j].x0 <= order[i].x1; j++) {
    const s = order[i], t = order[j]; if (t.y0 > s.y1 || t.y1 < s.y0) continue;
    const rx = s.b.x - s.a.x, ry = s.b.y - s.a.y, sx = t.b.x - t.a.x, sy = t.b.y - t.a.y, den = rx * sy - ry * sx; if (Math.abs(den) < 1e-12) continue;
    const wx = t.a.x - s.a.x, wy = t.a.y - s.a.y, f = (wx * sy - wy * sx) / den, g = (wx * ry - wy * rx) / den; if (f < -1e-9 || f > 1 + 1e-9 || g < -1e-9 || g > 1 + 1e-9) continue;
    const at = { x: s.a.x + f * rx, y: s.a.y + f * ry }; cuts[s.i].push({ f, at }); cuts[t.i].push({ f: g, at });
  }
  const tol = 1e-5, okay = pt => toRing(pt, p) >= d - tol && inside(pt, p) === (side === 'inside'), pieces = [];
  for (let i = 0; i < m; i++) {
    const stops = [{ f: 0, at: q[i] }, ...cuts[i].sort((a, b) => a.f - b.f), { f: 1, at: q[(i + 1) % m] }];
    for (let k = 0; k + 1 < stops.length; k++) { const a = stops[k].at, b = stops[k + 1].at; if (dist(a, b) > 1e-6 && okay({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })) pieces.push({ a, b, used: false }); }
  }
  const loops = []; let broken = false;
  for (const first of pieces) {
    if (first.used) continue; first.used = true; const pts = [first.a, first.b];
    for (;;) {
      const end = pts[pts.length - 1]; if (pts.length > 2 && dist(end, pts[0]) < .02) break;
      let best = null, bd = .02; for (const s of pieces) if (!s.used) { const e = dist(s.a, end); if (e < bd) { bd = e; best = s; } }
      if (!best) break; best.used = true; pts.push(best.b);
    }
    const ring = clean(pts), shut = dist(pts[0], pts[pts.length - 1]) < .02, len = ring.reduce((s, a, i) => s + dist(a, ring[(i + 1) % ring.length]), 0);
    if (!shut) { if (len > .5) broken = true; continue; }
    if (ring.length >= 3 && areaOf(ring) * (side === 'outside' ? 1 : -1) > 0) loops.push(ring);
  }
  if (side === 'outside' && loops.length > 1) { loops.sort((a, b) => areaOf(b) - areaOf(a)); loops.length = 1; }   // 被圍住的小口袋切不到，算進留料
  let left = loops.length ? 0 : Infinity, at = null;
  if (loops.length) p.forEach((a, i) => { const b = p[(i + 1) % n], k = Math.max(1, Math.ceil(dist(a, b) / 2)); for (let j = 0; j < k; j++) { const pt = { x: a.x + (b.x - a.x) * j / k, y: a.y + (b.y - a.y) * j / k }, r = Math.min(...loops.map(l => toRing(pt, l))) - d; if (r > left) { left = r; at = pt; } } });
  return { loops, left, at, broken };
}

/** 主刀切不到、要由小刀先清的那幾段：小刀沿同一輪廓走，只留主刀掃不到的部分。 */
export function restPaths(small, main, dSmall, dMain) {
  const out = [], limit = (dMain - dSmall) / 2 + .03;
  for (const loop of small) {
    const pts = []; loop.forEach((a, i) => { const b = loop[(i + 1) % loop.length], k = Math.max(1, Math.ceil(dist(a, b) / .5)); for (let j = 0; j < k; j++) pts.push({ x: a.x + (b.x - a.x) * j / k, y: a.y + (b.y - a.y) * j / k }); });
    const n = pts.length, far = pts.map(p => Math.min(...main.map(m => toRing(p, m))) > limit), keep = far.map((v, i) => v || far[(i + 1) % n] || far[(i + n - 1) % n]);
    if (keep.every(Boolean)) { out.push([...pts, pts[0]]); continue; }
    const start = keep.findIndex((v, i) => v && !keep[(i + n - 1) % n]); if (start < 0) continue;
    let run = []; for (let j = 0; j <= n; j++) { const i = (start + j) % n; if (keep[i] && j < n) run.push(pts[i]); else if (run.length) { if (run.length > 1) out.push(run); run = []; } }
  }
  return out;
}

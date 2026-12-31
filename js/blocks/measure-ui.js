/** 量距離：在 3D 點兩個孔、邊或面。只看不改，不進復原。計算在 measure.js；這裡負責找到點的東西、畫線與提示。 */
import { S } from './state.js';
import { el, button } from './my-robot-ui.js';
import { featuresOf, KIND, measure, tellMeasure, tellParts } from './measure.js';

const NS = 'http://www.w3.org/2000/svg';
const CSS = '#measureBtn{position:absolute;z-index:3;top:10px;left:96px;min-height:46px;padding:0 14px;font:inherit;font-size:14px;border:1px solid var(--l2);border-radius:var(--r);background:var(--chip);color:#dbe6ff;cursor:pointer}#measureBtn[hidden]{display:none}#measureBtn[aria-pressed=true]{background:var(--ac);border-color:var(--ac);color:var(--on)}.view-presets[open]~#measureBtn{display:none}#measureLines{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:4;overflow:hidden}#measureBar{position:absolute;left:50%;top:10px;transform:translateX(-50%);z-index:6;display:flex;align-items:center;gap:12px;max-width:min(560px,calc(100% - 340px));padding:6px 6px 6px 14px;background:var(--s2);border:1px solid var(--ac);border-radius:var(--r);color:var(--t1);font-size:15px;line-height:1.45}#measureBar[hidden]{display:none}#measureBar b{display:block;font-size:17px}#measureBar small{display:block;font-size:14px;color:var(--t2)}#measureBar button{min-height:44px;padding:0 14px;font:inherit;border:1px solid var(--l2);border-radius:var(--r);background:var(--s1);color:var(--t1);cursor:pointer;flex:none}@media(max-width:640px){#measureBar{top:auto;bottom:8px;left:8px;right:8px;transform:none;max-width:none;justify-content:space-between}}';
/** hooks：{ ready() 3D 可以點, ink() 顏色, changed() 開始或結束 } */
export function createMeasure(api, hooks) {
  let on = false, svg, bar, text, first = null, second = null, over = null, viewer = null, off = null, raf = 0, mouse = null, shape = '', cache = null;
  document.head.append(Object.assign(el('style', '', CSS), { id: 'measureCss' }));
  const xyz = p => ({ x: p[0], y: p[1], z: p[2] }), flat = list => viewer.projectPoints(list.map(xyz)), nameOf = id => (S.comps.find(c => c.id === id)?.name || '').replace(/（.*）/, '');
  function build() {
    if (svg) return; const host = document.getElementById('view3d');
    svg = document.createElementNS(NS, 'svg'); svg.id = 'measureLines'; svg.setAttribute('aria-hidden', 'true'); bar = Object.assign(el('div'), { id: 'measureBar', hidden: true }); text = el('div'); text.setAttribute('role', 'status'); bar.append(text, button('結束', () => stop())); host.append(svg, bar);
    host.addEventListener('pointermove', e => { if (e.pointerType !== 'mouse' || !on) return; mouse = e.buttons || bar.contains(e.target) ? null : [e.clientX, e.clientY]; raf ||= requestAnimationFrame(() => { raf = 0; if (!on) return; over = mouse && find(...mouse, 9); host.style.cursor = 'crosshair'; draw(); }); });
    host.addEventListener('pointerleave', () => { mouse = over = null; if (on) draw(); });
    document.addEventListener('keydown', e => { if (e.key !== 'Escape' || !on || document.querySelector('dialog[open]')) return; e.stopImmediatePropagation(); if (first) { clear(); say(); draw(); } else stop(); }, true);
  }
  const clear = () => { first = second = over = null; };
  const parts = () => (api.model()?.materialParts || []).filter(p => !p.xray);   // 透明的不擋，也不量
  const shapeOf = () => JSON.stringify((api.model()?.materialParts || []).map(p => [p.partId, p.pose.matrix.map(v => Math.round(v * 100)), p.geometry.holes?.length]));
  /** 點到什麼：近的孔優先，其次是邊，最後是面；被前面零件擋住的不算。 */
  function find(x, y, reach) {
    const list = parts(), solid = new Set(list.map(p => p.partId)), glass = new Set((api.model()?.materialParts || []).filter(p => p.xray).map(p => p.partId)), eye = viewer.getCameraPose().position, hit = viewer.hitsAt(x, y).find(h => !glass.has(h.partId)), far = p => Math.hypot(...p.map((v, i) => v - eye[i])), wall = hit ? hit.d : Infinity;
    if (cache?.list !== api.model()) cache = { list: api.model(), all: list.map(featuresOf) }; let best = null;
    for (const f of cache.all) for (const h of f.holes) { const [q, e] = flat([h.p, h.p.map((v, i) => v + (Math.abs(h.n[i]) < .7 ? h.r : 0))]); if (!q) continue; const d = Math.hypot(q.x - x, q.y - y), size = e ? Math.hypot(e.x - q.x, e.y - q.y) : 0; if (d > Math.max(reach, size) || far(h.p) > wall + 9) continue; if (!best || d < best.d - .5 || Math.abs(d - best.d) <= .5 && far(h.p) < far(best.at.p)) best = { d, at: h }; }
    if (best) return best.at;
    for (const f of cache.all) for (const e of f.edges) { const q = flat([e.a, e.b]); if (!q[0] || !q[1]) continue; const ux = q[1].x - q[0].x, uy = q[1].y - q[0].y, l2 = ux * ux + uy * uy; if (l2 < 100) continue; const k = Math.max(0, Math.min(1, ((x - q[0].x) * ux + (y - q[0].y) * uy) / l2)), d = Math.hypot(q[0].x + ux * k - x, q[0].y + uy * k - y); if (d > reach * .75) continue; const p = e.a.map((v, i) => v + (e.b[i] - v) * k); if (far(p) > wall + 2) continue; if (!best || d < best.d - .5 || Math.abs(d - best.d) <= .5 && far(p) < far(best.at.p)) best = { d, at: { ...e, p } }; }
    if (best) return best.at; return hit ? { kind: 'face', part: solid.has(hit.partId) ? hit.partId : null, p: hit.p, n: hit.n } : null;
  }
  const label = t => `${nameOf(t.part) ? `「${nameOf(t.part)}」的` : ''}${KIND[t.kind]}`;
  function say() {
    bar.hidden = !on; if (!on) return; if (first && second) { const r = measure(first, second); text.replaceChildren(el('b', '', tellMeasure(r)), el('small', '', tellParts(r))); }
    else text.replaceChildren(el('span', '', first ? `已選${label(first)}，再點第二個。` : '量距離：點一個孔、邊或面。'));
  }
  function draw() {
    if (!svg) return; svg.replaceChildren(); svg.style.display = on ? '' : 'none'; if (!on || !viewer) return; const host = svg.getBoundingClientRect(), ink = hooks.ink();
    const put = (tag, attrs, words) => { const n = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v); if (words) n.textContent = words; svg.append(n); }, dots = list => { const q = flat(list); return q.every(Boolean) ? q.map(p => [p.x - host.left, p.y - host.top]) : null; };
    const mark = (t, color, id) => { if (t.kind === 'edge') { const q = dots([t.a, t.b]); if (q) put('path', { d: `M${q.map(p => p.join(' ')).join('L')}`, stroke: color, 'stroke-width': 5, 'stroke-linecap': 'round', [`data-${id}`]: 'edge' }); return; } const q = dots([t.p]); if (q) { put('circle', { cx: q[0][0], cy: q[0][1], r: t.kind === 'hole' ? 9 : 5, fill: t.kind === 'hole' ? 'none' : color, stroke: color, 'stroke-width': 3, [`data-${id}`]: t.kind }); if (t.kind === 'hole') put('circle', { cx: q[0][0], cy: q[0][1], r: 2, fill: color }); } };
    if (first) mark(first, ink.pick, 'one'); if (second) mark(second, ink.pick, 'two');
    if (over) mark(over, ink.target, 'over'); if (!first || !second) return;
    const r = measure(first, second), q = dots([r.from, r.to]); if (!q) return; put('path', { d: `M${q.map(p => p.join(' ')).join('L')}`, stroke: ink.halo, 'stroke-width': 6, opacity: .7 }); put('path', { d: `M${q.map(p => p.join(' ')).join('L')}`, stroke: ink.target, 'stroke-width': 2.5, 'data-span': '' });
    const far = dots([second.p]); if (far && Math.hypot(far[0][0] - q[1][0], far[0][1] - q[1][1]) > 6 && r.to !== second.p) put('path', { d: `M${q[1].join(' ')}L${far[0].join(' ')}`, stroke: ink.guide, 'stroke-width': 1.5, 'stroke-dasharray': '5 4' });
    put('text', { x: (q[0][0] + q[1][0]) / 2 + 10, y: (q[0][1] + q[1][1]) / 2 - 10, fill: ink.target, stroke: ink.halo, 'stroke-width': 4, 'paint-order': 'stroke', 'font-size': 16, 'font-weight': 700, 'data-mm': '' }, `${Math.round(r.mm * 10) / 10} mm`);
  }
  function start() {
    build(); if (on || !hooks.ready()) return; on = true; clear(); shape = shapeOf(); const pull = document.querySelector('.vp-explode input'); if (Number(pull?.value) > 0) { pull.value = 0; pull.dispatchEvent(new Event('input', { bubbles: true })); }   // 分離檢視時的位置不是真的
    hooks.changed(); say(); draw();
  }
  function stop() { if (!on) return; on = false; clear(); document.getElementById('view3d').style.cursor = ''; say(); draw(); hooks.changed(); }
  return {
    on: () => on, start, stop, toggle: () => on ? stop() : start(),
    tap(x, y, kind) { if (!on) return false; const t = find(x, y, kind === 'mouse' ? 9 : 16); if (!t) return true; if (first && !second) second = t; else { first = t; second = null; } over = null; say(); draw(); return true; },
    /** 每次畫面更新後：接上目前的 3D；零件動過，之前點的就不算數。 */
    sync() {
      const v = api.viewer(); if (v && v !== viewer) { off?.(); viewer = v; off = v.subscribeProjection(() => { if (on) draw(); }); }
      if (!on) return; if (!hooks.ready()) { stop(); return; } const now = shapeOf(); if (now !== shape) { shape = now; if (first) { clear(); say(); } } draw();
    }
  };
}

/** Blockly 板裝在機構上（docs/SDD-ROBOT-MODULE-SPACE.md 第 3 節）：鎖在那個機構自己、不會動的標準板上，機構移動或拆裝時板子一起走。
 *  存檔：robot.space.place['board-<板子>'] = { zone:'on', host:功能, part, under, turn, a, b, stand }；a、b 是最靠左下那顆固定孔的格號。純資料，無 DOM，用到才載入。 */
import { basePlate, freeHoles, motorRanges, poses, solidsAt } from './seat-rule.js';
import { seatFrame } from './module-card.js';
import { STACK_CLEAR_MM, lowGap, stackOf } from './board-stack.js';
import { turned } from './electronics.js';

const P = 8, TAIL = 3, HEAD = 4, near = v => Math.round(v * 10) / 10;   // TAIL：焊腳；HEAD：另一面只有 M3 螺絲頭，留 4 mm；板子這一面是內牙銅柱
export const ON = 'on';
/** 這一組，加上接在它末端的東西（例如手臂上的夾爪）。 */
export const withRiders = (modules, ids) => { const out = new Set(ids); for (let n = -1; n !== out.size;) { n = out.size; for (const m of modules) if (out.has(m.mount?.to?.module)) out.add(m.id); } return [...out]; };

const cache = new Map();
/** 所有放得下的位置，好的在前。host：readSpace 的機構項目；board：boardInfo。
 *  四顆固定孔都要空著，整疊電路板在全行程不能碰到任何零件，也不能低於機構的安裝面。 */
export function carrySpots(work, host, board, stand = board.standMm) {
  const ids = withRiders(work.modules, host.ids), mine = new Set(ids), comps = work.comps.filter(c => mine.has(c.moduleId)), modules = work.modules.filter(m => mine.has(m.id)).map(m => m.mount && !mine.has(m.mount.to?.module) ? { ...m, mount: null } : m), used = JSON.stringify(comps), params = Object.fromEntries(Object.entries(work.params).filter(([k]) => used.includes(`"${k}"`)));
  const key = JSON.stringify([comps, modules, params, host.card.posture, host.card.forward, host.card.gapMm, board.w, board.h, stand]);
  if (cache.has(key)) return cache.get(key); if (cache.size > 20) cache.clear();
  const own = { ...work, comps, modules, params }, moving = new Set(host.card.tips.map(t => t.id)), first = new Set(host.ids), base = basePlate(comps.filter(c => first.has(c.moduleId)), modules.filter(m => first.has(m.id))), rest = solidsAt(own, poses(motorRanges(comps))[0]), out = [];
  const part = id => rest?.model.materialParts.find(p => p.partId === id), f = base && part(base.id) && seatFrame(part(base.id), base, params, host.card), tall = Math.max(STACK_CLEAR_MM, stand + 39);
  const low = stackOf(board.id).filter(s => s.z < 0).map(s => [{ x: s.x, y: s.y }, { x: s.x + 68.58, y: s.y + 53.34 }])[0];
  if (f && board.holes) for (const c of comps) {
    if (c.standardBlank?.kind !== 'plate' || !first.has(c.moduleId) || moving.has(c.id) || !part(c.id)) continue;
    if (Math.max(params[c.gParam], params[c.r1Param]) < 80 || Math.min(params[c.gParam], params[c.r1Param]) < 80) continue;   // Blockly 板的孔距是 80 × 80
    const M = part(c.id).pose.matrix, t = part(c.id).geometry.thicknessMm, solids = (map, under) => (under ? map.below : map.above).map(s => { const q = s.rings.flat(); return { lo: [Math.min(...q.map(p => p.x)), Math.min(...q.map(p => p.y)), under ? -s.z1 : s.z0 - t], hi: [Math.max(...q.map(p => p.x)), Math.max(...q.map(p => p.y)), under ? -s.z0 : s.z1 - t] }; });
    for (const under of [false, true]) {
      const map = freeHoles(own, c, under ? { upMm: HEAD, downMm: stand } : { upMm: stand, downMm: HEAD }); if (!map) continue;
      const block = solids(map, under), n = [f.x, f.y, f.z].map(e => (under ? -1 : 1) * (M[8] * e[0] + M[9] * e[1] + M[10] * e[2])), face = n[2] > 0.7 ? '上面' : n[2] < -0.7 ? '下面' : n[0] > 0.7 ? '前面' : n[0] < -0.7 ? '後面' : n[1] > 0 ? '左面' : '右面';
      const toFrame = b => { const pts = [b.lo[0], b.hi[0]].flatMap(x => [b.lo[1], b.hi[1]].flatMap(y => [b.lo[2], b.hi[2]].map(d => { const z = under ? -d : t + d, p = [0, 1, 2].map(i => M[i] * x + M[4 + i] * y + M[8 + i] * z + M[12 + i] - f.o[i]); return [f.x, f.y, f.z].map(e => p[0] * e[0] + p[1] * e[1] + p[2] * e[2]); }))); return { lo: [0, 1, 2].map(i => near(Math.min(...pts.map(p => p[i])))), hi: [0, 1, 2].map(i => near(Math.max(...pts.map(p => p[i])))) }; };
      for (let turn = 0; turn < 4; turn++) {
        const flip = (p, w) => under ? { x: w - p.x, y: p.y } : p, q = turned(board, turn), holes = q.holes.map(p => flip(p, q.w)), d1 = low && turned({ ...board, holes: low }, turn).holes.map(p => flip(p, q.w)), x0 = Math.min(...holes.map(p => p.x)), y0 = Math.min(...holes.map(p => p.y)), cells = holes.map(p => [Math.round((p.x - x0) / P), Math.round((p.y - y0) / P)]);
        const wide = Math.max(...cells.map(k => k[0])), high = Math.max(...cells.map(k => k[1]));
        for (let a = 0; a + wide < map.cols; a++) for (let b = 0; b + high < map.rows; b++) {
          if (!cells.every(([i, j]) => map.free[b + j][a + i])) continue;
          const x = map.ox + a * P - x0, y = map.oy + b * P - y0, boxes = [{ lo: [x, y, stand - TAIL], hi: [x + q.w, y + q.h, tall] }, ...(d1 ? [{ lo: [x + Math.min(d1[0].x, d1[1].x), y + Math.min(d1[0].y, d1[1].y), lowGap(board.id, stand) - TAIL], hi: [x + Math.max(d1[0].x, d1[1].x), y + Math.max(d1[0].y, d1[1].y), stand] }] : [])];
          if (boxes.some(m => block.some(s => [0, 1, 2].every(i => m.lo[i] < s.hi[i] - 0.05 && s.lo[i] < m.hi[i] - 0.05)))) continue;
          const box = toFrame({ lo: [x, y, 0], hi: [x + q.w, y + q.h, tall] }); if (box.lo[2] < -0.05) continue;
          const mid = [0, 1].map(i => (i ? y + q.h / 2 - map.oy - (map.rows - 1) * P / 2 : x + q.w / 2 - map.ox - (map.cols - 1) * P / 2));
          for (const v of [box.lo, box.hi]) v[2] = near(v[2] + (host.card.gapMm || 0));
          out.push({ part: c.id, under, turn, a, b, stand, x: near(x), y: near(y), w: q.w, h: q.h, sites: cells.map(([i, j]) => [map.ox + (a + i) * P, map.oy + (b + j) * P]), box, name: c.name || '板子', face, score: Math.abs(mid[0]) + Math.abs(mid[1]) + turn * 2 });
        }
      }
    }
  }
  out.sort((p, q) => p.score - q.score); cache.set(key, out); return out;
}
const apart = (p, q) => [0, 1, 2].some(i => p.lo[i] >= q.hi[i] - 0.05 || q.lo[i] >= p.hi[i] - 0.05);
/** 依存檔選一個位置：同一片、同一面、同方向裡離想要的格子最近的；沒有指定就用最好的。taken：同一個機構上已經放了的板子。 */
export function carrySpot(spots, want = {}, taken = []) {
  const free = spots.filter(s => taken.every(b => apart(s.box, b))), same = k => free.filter(s => k.every(q => want[q] === undefined || s[q] === want[q]));
  const list = [['part', 'under', 'turn'], ['part', 'under'], []].map(same).find(l => l.length) || []; if (!Number.isFinite(want.a) || !Number.isFinite(want.b)) return list[0] || null;
  return list.reduce((m, s) => { const d = Math.hypot(s.a - want.a, s.b - want.b); return !m || d < m.d ? { d, s } : m; }, null)?.s || null;
}
/** 依序試標準銅柱、再試較長的，回傳 { spots, spot, stand }；放不下 spot 是 null。custom：使用者自己填的銅柱。 */
export function carry(work, host, board, want = {}, taken = []) {
  let first = null; for (const stand of want.stand > 0 ? [want.stand] : [board.standMm, 25, 30]) { const spots = carrySpots(work, host, board, stand), spot = carrySpot(spots, want, taken); first ||= { spots, spot, stand }; if (spot) return { spots, spot, stand }; }
  return first;
}
/** 這個位置會不會碰到機構以外的東西（車體立板、別的機構）；回傳碰到的零件 id，沒有就是空的。只看靜止。 */
export function carryHits(work, ids, spot) {
  const mine = new Set(withRiders(work.modules, ids)), s = solidsAt(work, poses(motorRanges(work.comps))[0]), own = s?.model.materialParts.find(p => p.partId === spot.part); if (!own) return [];
  const M = own.pose.matrix, t = own.geometry.thicknessMm, tall = Math.max(STACK_CLEAR_MM, spot.stand + 39), at = v => { const d = v.map((k, i) => k - M[12 + i]); return [0, 1, 2].map(k => d[0] * M[4 * k] + d[1] * M[4 * k + 1] + d[2] * M[4 * k + 2]); }, other = new Set(work.comps.filter(c => !mine.has(c.moduleId)).map(c => c.id));
  return s.solids.filter(p => other.has(String(p.partId).split('/')[0]) || p.moduleId && !mine.has(p.moduleId)).filter(p => {
    const m = p.pose.matrix, q = p.geometry.outlines.flat().flatMap(o => [0, p.geometry.thicknessMm].map(z => at([0, 1, 2].map(i => m[i] * o.x + m[4 + i] * o.y + m[8 + i] * z + m[12 + i])))), z = q.map(v => spot.under ? -v[2] : v[2] - t);
    return Math.min(...q.map(v => v[0])) < spot.x + spot.w - 0.05 && Math.max(...q.map(v => v[0])) > spot.x + 0.05 && Math.min(...q.map(v => v[1])) < spot.y + spot.h - 0.05 && Math.max(...q.map(v => v[1])) > spot.y + 0.05 && Math.min(...z) < tall - 0.05 && Math.max(...z) > lowGap('blockly', spot.stand) - TAIL + 0.05;
  }).map(p => String(p.partId).split('/')[0]);
}
/** 可以選的板面（同一片同一面只列一次）。 */
export const carryFaces = spots => [...new Map(spots.map(s => [`${s.part}|${s.under}`, { part: s.part, under: s.under, label: `${s.name}・${s.face}` }])).values()];
/** 板子的右與上在那片板座標裡的方向；反面是鏡射。只供 3D 畫板面。 */
export function carryHeading({ turn, under }) { const d = [[1, 0], [0, 1], [-1, 0], [0, -1]], m = ([a, b]) => under ? [-a, b] : [a, b]; return { u: m(d[turn]), v: m(d[(turn + 1) % 4]) }; }
/** 存進 robot.space.place 的那一筆。 */
export const carryPlace = i => ({ zone: ON, host: i.host, part: i.part, under: i.under, turn: i.turn, a: i.a, b: i.b, ...(i.custom ? { stand: i.stand } : {}), ...(i.auto ? { auto: true } : {}) });

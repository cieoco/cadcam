/** 「搬」的目的地：能貼上去的面（立板、橫板、頂板、車體中間、別的機構），以及點在那一面時最近能鎖的孔位。
 *  純資料，無 DOM。放不放得下一律由 space.js／robot-space.js 判斷，這裡只負責找位置。 */
import { autoPlace, checkSpace } from './space.js';
import { extent, homesOf } from './align.js';
import { turnBox } from './module-card.js';

const P = 8, r1 = v => Math.round(v * 10) / 10, short = i => i.label.replace(/（.*）/, ''), wallZone = z => /^side/.test(z);
export const itemOf = (plan, key) => plan.items.find(i => i.key === key) || plan.carried?.find(i => i.key === key) || null;
const hostable = h => !h.board && !h.on && !h.fitted && !h.alone && !!h.card;
/** key 可以貼的面：{ id, label, zones, rect } 或裝在別的機構上 { id, label, host }。位置由車體算的（貼車頭的進料）回空的。 */
export function facesOf(plan, key) {
  const me = itemOf(plan, key), { ch } = plan; if (!me || me.fitted || me.alone) return [];
  const all = homesOf(ch), tops = all.filter(r => /^plate-/.test(r.key)), face = (rect, zones) => ({ id: rect.key, label: rect.label, zones, rect });
  if (!me.board) { const arm = me.fn === 'gripper' && plan.items.find(i => i.fn === 'arm' && hostable(i)); return [...tops.map(r => face(r, ['front', 'deck', 'rear'])), ...(arm ? [{ id: `on-${arm.key}`, label: '手臂末端', host: arm, wrist: true }] : [])]; }
  const room = all.find(r => r.key === 'room-cabin');
  return [...(ch.decks ? [face(all.find(r => r.key === 'wall-L'), ['sideL']), face(all.find(r => r.key === 'wall-R'), ['sideR'])] : []), ...(ch.cabin.width > 0 ? [face(room, ['cabin'])] : []), ...tops.map(r => face(r, ch.decks ? ['deck', 'rear'] : ['rear', 'deck'])),
    ...(/^board-blockly/.test(key) ? plan.items.filter(hostable).map(h => ({ id: `on-${h.key}`, label: `「${short(h)}」上`, host: h })) : [])];
}
const errorOf = (plan, keys) => plan?.issues.find(q => q.level === 'error' && q.kind !== 'limit' && q.keys.some(k => keys.includes(k)));
/** 這一面上離 p 最近、能固定又不碰到別人的位置。own：放在那一區時的項目。 */
function nearest(plan, own, rect, p) {
  const { ch } = plan, key = own.key, others = plan.items.filter(i => i.key !== key).map(({ auto, wall, noWall, uno, ...q }) => uno ? { ...q, x: undefined } : q), e = extent({ ...own, x: 0, y: 0 }, ch, plan.items); if (!e) return { why: '這個項目的位置是算出來的，不能移。' };
  const axes = Object.keys(rect.range), wall = wallZone(own.zone), fine = ch.decks && own.zone === 'cabin', step = fine ? 2 : P, past = wall || own.zone === 'cabin' ? 0 : ch.decks ? 24 : own.zone === 'front' ? 64 : 0;
  const lim = axes.map(a => { const lo = rect.range[a][0] - e[a][0], hi = rect.range[a][1] - e[a][1], mid = (lo + hi) / 2; return lo > hi ? [mid, mid] : [lo, hi]; }), want = axes.map((a, i) => Math.min(lim[i][1], Math.max(lim[i][0], p[a] - (e[a][0] + e[a][1]) / 2)));
  const list = (i, a) => { const extra = a === 'x' ? past : 0, lo = lim[i][0] - extra, hi = lim[i][1] + extra; if (wall) return [want[i]]; const at = fine ? want[i] : Math.round(want[i] / P) * P, out = []; for (let v = at - Math.floor((at - lo) / step + 1e-6) * step; v <= hi + 1e-6; v += step) out.push(r1(v)); return out.length ? out : [r1(at)]; };
  const spots = list(0, axes[0]).flatMap(a => list(1, axes[1]).map(b => [a, b])).sort((m, n) => Math.hypot(m[0] - want[0], m[1] - want[1]) - Math.hypot(n[0] - want[0], n[1] - want[1])); let why = '';
  const { auto, wall: w, noWall, uno, ...me } = own;
  for (const s of spots.slice(0, 700)) {
    const put = autoPlace(ch, [...others, { ...me, y: 0, [axes[0]]: s[0], [axes[1]]: s[1] }]), bad = errorOf(checkSpace(ch, put, null), [key]); if (bad) { why ||= bad.text; continue; }
    const at = put.find(i => i.key === key), off = r1(Math.hypot(...axes.map((a, i) => at[a] - want[i]))); return { at, off, patch: { ...(wall ? { y: 0 } : {}), ...Object.fromEntries(axes.map(a => [a, r1(at[a])])), ...(Number.isFinite(at.turn) ? { turn: at.turn } : {}) } };
  }
  return { why: why || '附近沒有能固定的位置。' };
}
/** 把 key 放到 face 上靠近 p 的地方。replan(places)：把幾個項目改成新的存檔位置後重算整台。
 *  回傳 { patch } 給車體上的位置、{ spot } 給裝在機構上的位置，加上 { at 預覽用的項目, off, swap }；放不下回 { why }。 */
export function landOn(plan, key, face, p, replan, turn = null) {   // turn：使用者選的朝向；沒選就維持現在的
  const now = plan.items.find(i => i.key === key) || null, { ch } = plan; let why = '';
  if (face.host) return onHost(plan, key, face, p, replan);
  const spin = Number.isInteger(turn) && turn !== (now?.turn || 0) ? { turn } : null;
  for (const zone of [...face.zones].sort((a, b) => (b === now?.zone) - (a === now?.zone))) {
    if (zone === now?.zone && !spin) { const r = nearest(plan, now, face.rect, p); if (!r.why) return r; why ||= r.why; continue; }
    const other = ch.decks && /^side|^cabin$/.test(zone) && now?.zone !== zone && plan.items.find(i => i.board && i.key !== key && i.zone === zone), face1 = now?.board || !now?.turn && !spin ? spin : { turn: spin ? turn : now.turn };
    if (other && !now) { why ||= `那裡已經有「${short(other)}」。`; continue; }
    const next = replan({ [key]: { zone, ...face1 }, ...(other ? { [other.key]: { zone: now.zone } } : {}) }), found = next?.items.find(i => i.key === key), own = found && face1 ? { ...found, ...face1 } : found; if (!own) { why ||= '這裡放不下。'; continue; }
    if (other || ch.decks && zone === 'cabin' && now?.zone !== zone) { const bad = errorOf(next, [key, ...(other ? [other.key] : [])]); if (bad) { why ||= bad.text; continue; } return { patch: { zone, ...face1 }, at: own, off: 0, ...(other ? { swap: short(other) } : {}) }; }
    const r = nearest(plan, own, face.rect, p); if (!r.why) return { ...r, patch: { zone, ...face1, ...r.patch } }; why ||= r.why;
  }
  return { why: why || '這裡放不下。' };
}
function onHost(plan, key, face, p, replan) {
  const h = face.host; if (face.wrist) { const next = replan({ [key]: { zone: 'wrist' } }), bad = errorOf(next, [key]); const own = next?.items.find(i => i.key === key); return bad || !own?.on ? { why: bad?.text || '手臂末端沒有能接的板。' } : { patch: { zone: 'wrist' }, box: boxOn(plan, h, own.card.rest), off: 0 }; }
  const base = { zone: 'on', host: h.fn }, next = replan({ [key]: { ...base, auto: true } }), got = next?.carried?.find(c => c.key === key && c.hostKey === h.key); if (!got) return { why: `「${short(h)}」上沒有一片夠大、孔空著、動作時又不會碰到的板。` };
  const apart = (a, b) => [0, 1, 2].some(i => a.lo[i] >= b.hi[i] - 0.05 || b.lo[i] >= a.hi[i] - 0.05), list = got.spots.filter(s => got.taken.every(b => apart(s.box, b)));
  const near = p?.screen ? list.map(s => ({ s, d: p.screen(boxOn(plan, h, s.box)) })).sort((a, b) => a.d - b.d || a.s.score - b.s.score).map(q => q.s) : list; let why = '';
  for (const s of near.slice(0, 5)) { const spot = { ...base, part: s.part, under: s.under, turn: s.turn, a: s.a, b: s.b }, bad = errorOf(replan({ [key]: spot }), [key, h.key]); if (bad) { why ||= bad.text; continue; } return { spot, box: boxOn(plan, h, s.box), off: 0, where: s.name }; }
  return { why: why || '這裡放不下。' };
}
/** 裝在機構上的方塊換成車體座標。 */
const boxOn = (plan, h, raw) => { const b = turnBox(raw, h.turn); const z = plan.ch.deckZ + (h.lift ? h.lift - (h.card.gapMm || 0) : 0); return { lo: [b.lo[0] + h.x, b.lo[1] + h.y, b.lo[2] + z], hi: [b.hi[0] + h.x, b.hi[1] + h.y, b.hi[2] + z] }; };
/** 機構的朝向：turn 0–3。 */
export const WAYS = Object.freeze(['車頭', '左邊', '車尾', '右邊']);
/** 自動排好的位置落在哪一面。 */
export function homeFace(plan, key) { const i = itemOf(plan, key), list = facesOf(plan, key); if (!i) return null; if (i.on) return list.find(f => f.wrist) || null; return list.filter(f => f.rect && f.zones.includes(i.zone)).sort((a, b) => { const d = f => Math.abs((f.rect.range.x[0] + f.rect.range.x[1]) / 2 - i.x); return d(a) - d(b); })[0] || null; }
/** 一句話說結果。 */
export function tellLand(r, face, done = false) {
  if (r.why) return `不能放到${face.label}：${r.why}`;
  const way = r.at?.card && !r.at.on ? `，朝${WAYS[r.at.turn || 0]}` : '';
  const put = done ? '已放到' : '放到', at = r.swap ? `，和「${r.swap}」對調` : r.off > 4 ? `，這是最近能鎖的孔位（差 ${Math.round(r.off)} mm）` : ''; return `${put}${face.label}${way}${at}。`;
}

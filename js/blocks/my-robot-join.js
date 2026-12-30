/** 我的機器人第 2 步：依接合通則把一格的機構裝到承接的功能上，以及換掉一格時保留其他格。純資料，無 DOM。
 *  承接的板子與孔都由幾何算出；這裡只決定「裝在哪個功能上」。 */
import { joinBySeat, solidsAt, motorRanges, takeOff, twins, SEAT_HINTS, FACING } from './seat-rule.js';
import { unmountModule } from './module-operations.js';
import { groupsOf, sourceEntry, functionById } from './my-robot.js';
import { hangsFrom } from './module-card.js';
import { deckCentre, decksOf } from '../blocks3d/mecanum-solids.js';

// 依序找第一個有選用的功能；那一格還空著就先等，不隨便裝到別處。
const HOSTS = { gripper: ['arm', 'lift', 'chassis'] };
/** 回傳 { fn, groups }；groups 空的表示承接的那一格還沒選機構。底盤不裝在別人身上，回 null。 */
export function hostOf(modules, robot, fn) {
  if (fn === 'chassis') return null;
  const at = (HOSTS[fn] || ['chassis']).find(k => k in robot.slots);
  return at ? { fn: at, groups: groupsOf(modules, robot, at) } : null;
}
const top = p => { const m = p.pose.matrix; return Math.max(...p.geometry.outlines.flat().map(q => m[2] * q.x + m[6] * q.y + m[14])); };
/** 可以承接的標準板，最合適的排前面。會動的機構取末端跟著動的板；底盤取最高的水平板。 */
export function hostPlates(work, ids, fn) {
  const key = `${fn}|${ids.join()}`, memo = known.get(work) || known.set(work, new Map()).get(work); if (memo.has(key)) return memo.get(key).slice();
  const out = findPlates(work, ids, fn); memo.set(key, out); return out.slice();
}
const known = new WeakMap();   // 同一份作品只算一次
function findPlates(source, ids, fn) {
  // 固定底盤：前、後兩片橫板都能承接，前面的優先。
  if (fn === 'chassis') { const decks = decksOf(source.comps.filter(c => ids.includes(c.moduleId))); if (decks.length) return decks; }
  // 會動的板只看這一組自己；底盤也只看自己，不必連上面的機構一起解。
  const own = new Set(ids), work = { ...source, comps: source.comps.filter(c => own.has(c.moduleId)), modules: source.modules.filter(m => own.has(m.id)).map(m => m.mount && !own.has(m.mount.to?.module) ? { ...m, mount: null } : m) };
  const mine = new Set(ids), comps = work.comps.filter(c => mine.has(c.moduleId)), plates = comps.filter(c => c.standardBlank?.kind === 'plate'), ranges = motorRanges(comps);
  const pose = i => solidsAt(work, Object.fromEntries([...motorRanges(work.comps)].map(([m, r]) => [m, ranges.has(m) ? r[i] : r[0]]))), a = pose(0), b = pose(1); if (!a || !b) return [];
  const of = (s, c) => s.model.materialParts.find(p => p.partId === c.id), big = c => Math.min(work.params[c.gParam] || 0, work.params[c.r1Param] || 0);
  if (fn === 'chassis') return plates.filter(c => of(a, c) && Math.abs(of(a, c).pose.matrix[10]) > 0.999).sort((x, y) => top(of(a, y)) - top(of(a, x)) || big(y) - big(x)).slice(0, 1);
  return plates.filter(c => { const p = of(a, c)?.pose.matrix, q = of(b, c)?.pose.matrix; return p && q && p.some((v, i) => Math.abs(v - q[i]) > 1e-3); }).sort((x, y) => big(y) - big(x)).slice(0, 2);
}
/** 把已在作品裡的一組裝上去。成功回傳 { ok, work, way, seat, host }；失敗 { ok:false, reason }，不改輸入。 */
export async function joinGroup(work, robot, group, fn, { tick, at = null, posture = null, hostFn = null, forward = null, lift = 0, turn = 0 } = {}) {
  const host = hostFn ? { fn: hostFn, groups: groupsOf(work.modules, robot, hostFn) } : hostOf(work.modules, robot, fn); if (!host) return { ok: false, reason: '沒有可以承接的功能。' };
  const label = functionById(host.fn).label; if (!host.groups.length) return { ok: false, wait: host.fn, reason: `先選${label}，選好會自動裝上。` };
  const entry = group.ids.map(id => sourceEntry(work.modules.find(m => m.id === id))).find(Boolean), hint = SEAT_HINTS[entry?.id] || {}; let why = '';
  for (const target of host.groups) {
    const under = host.fn === 'arm' && hangsFrom(target.ids.map(id => sourceEntry(work.modules.find(m => m.id === id))).find(Boolean)?.id, entry?.id);
    const plates = hostPlates({ ...work, comps: work.comps.filter(c => !group.ids.includes(c.moduleId)), modules: work.modules.filter(m => !group.ids.includes(m.id)) }, target.ids, host.fn);
    if (!plates.length) why ||= host.fn === 'arm' ? '這支手臂末端沒有座板；換成「可換夾爪舉臂」就能直接裝。' : `${label}沒有可以承接的標準板。`;
    // 兩片橫板：先試離選定位置近的那一片；位置換算成離那片孔群中心的距離。
    const local = plate => { if (!at || !plate.boxPanel) return at; const c = deckCentre(plate); return { x: at.x - c.x, y: at.y - c.y }; };
    if (at && plates[0]?.boxPanel) plates.sort((a, b) => Math.abs(local(a).x) - Math.abs(local(b).x));
    for (const plate of plates) for (const way of under ? ['hang', posture] : [posture]) {   // under：先試翻面裝在下面
      const r = await joinBySeat(work, { hostPart: plate.id, group: group.ids, posture: way || hint.posture, tick, lift, aim: { forward: forward || hint.forward || { a: 1, b: 0 }, to: FACING[turn], at: host.fn === 'chassis' ? local(plate) : null, place: host.fn === 'chassis' && fn !== 'intake' && fn !== 'gripper' ? 'center' : 'front' } });
      if (r.ok) return { ...r, host: host.fn };
      why ||= r.reason;
    }
    // 固定橫板只有原有的孔：選定位置對不上就改用最近的合格位置，前橫板優先。
    if (at && plates[0]?.boxPanel) for (const plate of decksOf(plates)) {
      const r = await joinBySeat(work, { hostPart: plate.id, group: group.ids, posture: posture || hint.posture, tick, lift, aim: { forward: forward || hint.forward || { a: 1, b: 0 }, to: FACING[turn], place: fn === 'intake' || fn === 'gripper' ? 'front' : 'center' } });
      if (r.ok) return { ...r, host: host.fn, moved: true };
    }
  }
  return { ok: false, reason: why };
}
export const wayText = r => r.way === 'face' ? `${r.seat.hang ? '翻面裝在座板下面，' : ''}四顆 M3${r.seat.gapMm ? `，加 ${r.seat.gapMm} mm 隔柱` : ''}` : r.way === 'tab-nut' ? '直立，兩組榫槽' : '直立，用角碼';

/** 直接裝在 ids 這一組上的別組設計。 */
export const riders = (modules, ids) => modules.filter(m => m.mount && !ids.includes(m.id) && ids.includes(m.mount.to?.module)).map(m => m.id);
/** 拆開兩個設計的接合：角色不變，並把只為這次接合開的四孔關掉。 */
export function release(work, id) {
  const child = work.modules.find(m => m.id === id), axles = child?.mount?.face?.selection?.axles || [];
  const r = unmountModule(work.comps, work.modules, id, work.params); if (!r.ok) return null;
  const used = new Set(r.modules.flatMap(m => (m.mount?.face?.selection?.axles || []).flatMap(a => [a.a, a.b]).map(p => p.join()))), shut = new Map();
  for (const a of axles) for (const [part, u, v] of [a.a, a.b]) { const plate = r.comps.find(c => c.id === part); if (plate) for (const t of twins(work, plate)) if (!used.has([t, u, v].join())) (shut.get(t) || shut.set(t, []).get(t)).push([u, v]); }
  // 共用設計只要有一份還在用，就全部保留。
  for (const c of r.comps) if (shut.has(c.id)) for (const t of twins(work, c)) for (const key of used) { const [part, u, v] = key.split(','); if (part === t) shut.set(c.id, shut.get(c.id).filter(q => q[0] !== Number(u) || q[1] !== Number(v))); }
  const comps = r.comps.map(c => shut.get(c.id)?.length ? { ...c, holes: c.holes.map(h => { if (!shut.get(c.id).some(([u, v]) => Math.abs(h.u - u) < 1e-6 && Math.abs(h.v - v) < 1e-6)) return h; const { manufactured, ...rest } = h; return rest; }) } : c);
  return { ...work, comps, modules: r.modules };
}
/** 拿掉一組：先拆下裝在它上面的別組（留在作品裡），再移除。回傳 { work, loose }。 */
export function removeGroup(source, ids) {
  let work = source; const loose = riders(work.modules, ids);
  for (const id of [...loose, ...work.modules.filter(m => ids.includes(m.id) && m.mount && !ids.includes(m.mount.to?.module)).map(m => m.id)]) { work = release(work, id); if (!work) return null; }
  return { work: takeOff(work, ids), loose };
}

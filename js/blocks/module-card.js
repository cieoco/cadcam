/** 模組卡（docs/SDD-ROBOT-MODULE-SPACE.md 第 3 節）：一個機構占多大、多重、幾顆馬達、放哪一區。純資料，無 DOM。
 *  尺寸、重量、馬達與能否承接都由立體模型算出；機構只說明區域、前方與平放或直立。
 *  座標：x 朝前、y 朝左、z 朝上；原點在座板孔格中心，z＝0 是座板貼著承接板的那一面。 */
import { solidsAt, motorRanges, basePlate, shelfSeat, SEAT_HINTS, RULE } from './seat-rule.js';
import { summarizeMachine } from './machine-summary.js';
import { wheelMotors, decksOf, deckFrame } from '../blocks3d/mecanum-solids.js';
export { wheelMotors };

export const ZONES = Object.freeze([
  { id: 'front', label: '車頭' }, { id: 'deck', label: '頂板' }, { id: 'cabin', label: '艙內' }, { id: 'rear', label: '車尾' }, { id: 'wrist', label: '手臂末端' }, { id: 'sideL', label: '左立板' }, { id: 'sideR', label: '右立板' }
].map(Object.freeze));
const ZONE_OF = { intake: 'front', arm: 'deck', lift: 'deck', shooter: 'deck', aim: 'deck', storage: 'deck' };
/** 末端會降到地面附近的手臂：貼著車頭裝；平放的夾爪翻面鎖在末端座板下面，舵機朝上才不會先碰到地。 */
const LOW_ARM = new Set(['parallel-arm']);
export const hangsFrom = (armId, clawId) => LOW_ARM.has(armId) && postureFor(clawId, 'wrist') === 'flat';
/** 功能的預設區域；fns＝這台機器人有哪些功能。底盤不放在區域裡，回 null。 */
export const defaultZone = (fn, fns = [], moduleId = '') => LOW_ARM.has(moduleId) ? 'front' : fn === 'gripper' ? (fns.includes('arm') ? 'wrist' : 'front') : ZONE_OF[fn] || null;
/** 底盤板面上要直立（下緣立在板上）的機構；其餘平放。座板背後有馬達，平放會撞到承接板。 */
/** 自己設計的機構沒有目錄資料：平放時底下凸出太多（座板背後有馬達），就當成要直立的。 */
export const OWN_UPRIGHT = 'own-upright', OWN_FLAT = 'own-flat', tooLow = card => !!card && card.rest.lo[2] < -RULE.gapsMm.at(-1);
const UPRIGHT = new Set([OWN_UPRIGHT, 'scissor-lift', 'vex-iq-linq-scoop-lift', 'geared-lift-arm', 'vex-iq-armbot-sixbar-arm', 'rack-parallel-gripper', 'block-gear-gripper', 'fused-gear-gripper', 'vex-v5-dual-jaw-claw', 'compact-parallel-claw', 'compact-crab-claw', 'vex-iq-fling-catapult-arm', 'vex-iq-vrex-walking-leg', 'crank-slider-pusher', 'block-servo-sweeper', 'roller-frame']);
/** 不適合裝在小底盤上的機構與原因；畫面直接說明，不去硬接。 */
export const STANDALONE = Object.freeze({ 'roller-frame': '本身已是整機大小（304 × 190 × 156 mm），背板與底板已用榫槽互鎖，沒有空的下緣可以再立在底盤上，請當獨立機台使用' });
const LOW_JAWS = '張合時夾指低於座板下緣，立在底盤上會碰到頂板。請加「手臂」功能，裝在手臂末端', WRIST_ONLY = new Set(['compact-parallel-claw', 'compact-crab-claw']);
/** 這個機構在這一區為什麼不能裝；可以裝回空字串。 */
export const cannotMount = (moduleId, zone) => STANDALONE[moduleId] || (zone !== 'wrist' && WRIST_ONLY.has(moduleId) ? LOW_JAWS : '');
/** 裝在手臂末端時只有齒條夾爪要直立。 */
export const postureFor = (moduleId, zone) => (zone === 'wrist' ? moduleId === 'rack-parallel-gripper' : UPRIGHT.has(moduleId)) ? 'upright' : 'flat';
export const forwardOf = moduleId => SEAT_HINTS[moduleId]?.forward || { a: 1, b: 0 };

const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** 座板姿態 → 模組座標系 { o, x, y, z }。 */
export function seatFrame(part, plate, params, { posture = 'flat', forward = { a: 1, b: 0 } } = {}) {
  const m = part.pose.matrix, col = i => [m[4 * i], m[4 * i + 1], m[4 * i + 2]], a = col(0), b = col(1), n = col(2), t = part.geometry.thicknessMm;
  const u = params[plate.gParam] / 2, v = params[plate.r1Param] / 2, org = [m[12], m[13], m[14]], at = (p, q, r) => org.map((w, i) => w + a[i] * p + b[i] * q + n[i] * r);
  if (posture === 'upright') return { o: at(u, -6.5, t / 2), x: a, y: cross(b, a), z: b };
  const x = a.map((w, i) => w * forward.a + b[i] * forward.b); return { o: at(u, v, 0), x, y: cross(n, x), z: n };
}
const empty = () => ({ lo: [Infinity, Infinity, Infinity], hi: [-Infinity, -Infinity, -Infinity] });
export function growBox(box, solids, f) {
  for (const p of solids) {
    const m = p.pose.matrix, h = p.geometry.thicknessMm, zs = p.geometry.solid ? [0, h, ...p.geometry.solid.profile.map(q => q[1])] : [0, h];
    for (const q of p.geometry.outlines.flat()) for (const z of zs) {
      const d = [0, 1, 2].map(i => m[i] * q.x + m[4 + i] * q.y + m[8 + i] * z + m[12 + i] - f.o[i]);
      [f.x, f.y, f.z].forEach((e, i) => { const w = dot(d, e); if (w < box.lo[i]) box.lo[i] = w; if (w > box.hi[i]) box.hi[i] = w; });
    }
  }
  return box;
}
/** 落在平面 x＝edge 前面（ahead）或後面的那一段的範圍；用來把伸出座板外、往下擺的手臂和座板上方分開算。 */
function growSide(box, solids, f, edge, ahead) {
  for (const p of solids) {
    const m = p.pose.matrix, h = p.geometry.thicknessMm, at = (q, z) => { const d = [0, 1, 2].map(i => m[i] * q.x + m[4 + i] * q.y + m[8 + i] * z + m[12 + i] - f.o[i]); return [dot(d, f.x), dot(d, f.y), dot(d, f.z)]; }, put = w => w.forEach((v, i) => { if (v < box.lo[i]) box.lo[i] = v; if (v > box.hi[i]) box.hi[i] = v; }), inside = w => ahead ? w[0] >= edge : w[0] <= edge;
    const line = (a, b) => { if (inside(a)) put(a); if (inside(b)) put(b); if (inside(a) !== inside(b)) { const t = (edge - a[0]) / (b[0] - a[0]); put(a.map((v, i) => i ? v + (b[i] - v) * t : edge)); } };
    for (const loop of p.geometry.outlines) loop.forEach((q, i) => { const n = loop[(i + 1) % loop.length]; line(at(q, 0), at(n, 0)); line(at(q, h), at(n, h)); line(at(q, 0), at(q, h)); });
  }
}
const round = b => ({ lo: b.lo.map(v => Math.round(v * 10) / 10), hi: b.hi.map(v => Math.round(v * 10) / 10) });
export const sizeOf = b => b.hi.map((v, i) => Math.round((v - b.lo[i]) * 10) / 10);

/** 全行程的取樣姿態。舵機同步走全程，另加每顆各自的兩端；連續轉的每 30° 一個。輪子轉動不改變外形，不取樣。 */
export function cardPoses(comps) {
  const r = [...motorRanges(comps)], servo = r.filter(([, [lo, hi]]) => hi > lo && hi - lo < 359), spin = r.filter(([, [lo, hi]]) => hi - lo >= 359);
  if (r.every(([, [lo, hi]]) => lo === hi)) return [Object.fromEntries(r.map(([m, [lo]]) => [m, lo]))];
  const n = spin.length ? 13 : 9, out = Array.from({ length: n }, (_, i) => Object.fromEntries(r.map(([m, [lo, hi]]) => [m, lo + (hi - lo) * i / (n - 1)])));
  if (servo.length > 1) for (let k = 0; k < 2 ** servo.length; k++) out.push(Object.fromEntries(r.map(([m, v]) => { const i = servo.findIndex(s => s[0] === m); return [m, i < 0 ? v[0] : v[(k >> i) & 1]]; })));
  return out;
}
/** 一組設計的模組卡。work 可含別的設計，只算 ids 這一組。算不出來回 null。
 *  tips：會動的標準板在各姿態的位置（模組座標），供手臂末端承接夾爪時換算占用。 */
export function cardOf(source, ids = source.modules.map(m => m.id), { moduleId = '', zone = 'deck' } = {}) {
  const mine = new Set(ids), work = { ...source, comps: source.comps.filter(c => mine.has(c.moduleId)), modules: source.modules.filter(m => mine.has(m.id)).map(m => m.mount && !mine.has(m.mount.to?.module) ? { ...m, mount: null } : m) };
  const shelf = moduleId === OWN_UPRIGHT && zone !== 'wrist' && shelfSeat(work);
  const plate = shelf?.plate || basePlate(work.comps, work.modules) || (zone === 'chassis' ? decksOf(work.comps)[0] : null); if (!plate) return null;   // 固定底盤沒有標準板，以橫板定座標
  const params = work.params || work.topo?.params || {}, how = shelf ? { posture: 'flat', forward: shelf.forward, shelf: { turn: shelf.sign > 0 ? 2 : 0 } } : { posture: postureFor(moduleId, zone), forward: forwardOf(moduleId) }, active = empty(), parts = [empty(), empty()], edge = (params[how.posture === 'flat' && how.forward.b ? plate.r1Param : plate.gParam] + 13) / 2, posed = { ...work, params };
  let rest = null, frame = null, sum = null, seen = 0; const plates = work.comps.filter(c => c.standardBlank?.kind === 'plate' && c.id !== plate.id), tracks = new Map(plates.map(c => [c.id, []]));
  for (const angles of cardPoses(work.comps)) {   // 靜止占用取行程起點
    const s = solidsAt(posed, angles); if (!s) continue;
    const part = id => s.model.materialParts.find(p => p.partId === id);
    frame ||= part(plate.id) && (plate.boxPanel ? deckFrame(part(plate.id)) : seatFrame(part(plate.id), plate, params, how)); if (!frame) return null;
    rest ||= growBox(empty(), s.solids, frame); growBox(active, s.solids, frame); if (zone !== 'chassis') parts.forEach((b, i) => growSide(b, s.solids, frame, edge, !!i)); seen++;
    sum ||= summarizeMachine(s.model, work.comps, work.fabrication);
    for (const c of plates) { const p = part(c.id); if (p) tracks.get(c.id).push(local(p, c, params, frame)); }
  }
  if (!seen) return null;
  // 平放時底面的螺絲凸出 10 mm 以內，接合會加隔柱：整組抬高，z＝0 才是承接板面。
  const low = -rest.lo[2], gapMm = zone !== 'chassis' && how.posture === 'flat' && low > 0 ? RULE.gapsMm.find(g => g >= low - 1e-6) || 0 : 0;
  const sweep = zone !== 'chassis' && active.lo[2] < -RULE.gapsMm.at(-1) && Number.isFinite(parts[1].lo[0]) && parts[0].lo[2] > active.lo[2] + 1 ? parts : null;   // 往下擺到座板以下：座板上方與車頭外側分開算
  if (gapMm) { for (const b of [rest, active, ...(sweep || [])]) { b.lo[2] += gapMm; b.hi[2] += gapMm; } for (const t of tracks.values()) for (const q of t) q[2] += gapMm; }
  const moves = t => t.some(q => q.some((v, i) => Math.abs(v - t[0][i]) > 1e-3)), tips = plates.filter(c => moves(tracks.get(c.id))).map(c => ({ id: c.id, name: c.name, cols: Math.round(params[c.gParam] / 8) + 1, rows: Math.round(params[c.r1Param] / 8) + 1, at: tracks.get(c.id) }));
  // 用長軸兩端座板的位置估算橫向中心，讓偏在一側的小底座避開車輪。
  const axle = work.comps.find(c => c.axleSet && !c.axleSet.shared)?.axleSet;
  if (axle) {
    const near = tracks.get(axle.near.part)?.[0], far = tracks.get(axle.far.part)?.[0];
    if (near && far) how.axleY = (near[1] + far[1]) / 2;
  }
  const c = sum.cgAt?.map((v, i) => v - frame.o[i]), cg = c ? [frame.x, frame.y, frame.z].map((e, i) => Math.round((dot(c, e) + (i === 2 ? gapMm : 0)) * 10) / 10) : null;
  return { rest: round(rest), active: round(active), ...(sweep ? { sweep: sweep.map(round) } : {}), cg, massG: Math.round(sum.massG), massAtLeast: sum.missing.length > 0, motors: sum.motors.tt + sum.motors.n20 + wheelMotors(work.comps), servos: sum.motors.mg995,
    ...how, zone, gapMm, seatMm: plate.boxPanel ? [278, 208.2] : [params[plate.gParam] + 13, params[plate.r1Param] + 13], hosts: tips.length > 0, tips };
}
/** 方塊轉幾個四分之一圈（由上往下看逆時針）；座標原點不變。 */
export function turnBox(b, q) { let { lo, hi } = b; for (let n = 0; n < (q || 0) % 4; n++) [lo, hi] = [[-hi[1], lo[0], lo[2]], [-lo[1], hi[0], hi[2]]]; return { lo: [...lo], hi: [...hi] }; }
const turnPoint = (p, q) => { let [x, y, z] = p; for (let n = 0; n < q % 4; n++) [x, y] = [-y, x]; return [x, y, z]; };
/** 換朝向後的模組卡：0 車頭、1 左、2 車尾、3 右。turned 供算座板占用。 */
export function turnCard(card, q) {
  if (!q) return card; const box = b => turnBox(b, q);
  return { ...card, turned: q, rest: box(card.rest), active: box(card.active), ...(card.sweep ? { sweep: card.sweep.map(box) } : {}), ...(card.cg ? { cg: turnPoint(card.cg, q) } : {}), tips: card.tips.map(t => ({ ...t, at: t.at.map(a => [0, 3, 6].flatMap(k => turnPoint(a.slice(k, k + 3), q))) })) };
}
/** 會動的板在模組座標的姿態：板中心（底面）與 u、v 方向，共 9 個數。 */
function local(p, c, params, f) {
  const s = seatFrame(p, c, params), d = s.o.map((v, i) => v - f.o[i]), into = v => [dot(v, f.x), dot(v, f.y), dot(v, f.z)];
  return [...into(d), ...into(s.x), ...into(s.y)];
}

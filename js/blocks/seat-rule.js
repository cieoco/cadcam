/** 積木接合通則（docs/SDD-MY-ROBOT.md 第 4 節）：兩片標準板面對面，8 mm 孔格對齊，
 *  用雙方在全行程都空著的共同孔鎖 M3。哪裡能接由幾何算出，不為個別機構列表。純資料，無 DOM。 */
import { axleHoles } from './used-holes.js';
import { DECK_GRID } from '../blocks3d/mecanum-solids.js';
import { faceCandidateModel } from './face-candidate.js';
import { withPivotHardware } from '../blocks3d/pivot-hardware.js';
import { motorCollisionParts } from '../blocks3d/motor-collision.js';
import { checkMaterialInterference } from './material-interference.js';
import { buildFaceCandidate } from './face-candidate.js';
import { instantiateTemplate, instantiateComposite, unmountModule, referencedParamKeys } from './module-operations.js';
import { prepareMotorParts } from './project-envelope.js';
import { normalizeSnapshot } from './schema.js';
import { TAB_NUT_DEFAULTS } from './tab-nut-geometry.js';

export const RULE = Object.freeze({
  pitchMm: 8,
  clearMm: 3.6,        // 孔中心到其他零件：M3 螺帽對角半徑 3.2 加 0.4 餘量
  webMm: 4.7,          // 孔中心到板邊、榫槽：M3 清孔半徑 1.7 加至少 3 mm 材料
  minBolts: 4,         // 兩排，每排兩顆，避免只靠一條線
  minSpanMm: 48,       // 至少一個方向的孔距
  gapsMm: Object.freeze([0, 5, 6, 8, 10]),   // 底面有凸出物時加的隔柱高度，由低到高試
  samples: 7
});
const P = RULE.pitchMm, EPS = 1e-6;

/** 機構唯一要自己說明的事；其餘都由幾何算出。
 *  forward：前方是座板的哪個方向（a＝沿 p1→p2，b＝與它垂直），預設 a。
 *  posture：flat 只能平放、upright 只能直立；沒寫就兩種都試。多片組成且底座平放的機構自動視為 flat。 */
const B = Object.freeze({ a: 0, b: 1 });
export const SEAT_HINTS = Object.freeze({
  'block-gear-gripper': { forward: B }, 'fused-gear-gripper': { forward: B }, 'geared-dual-gripper': { forward: B }, 'vex-v5-dual-jaw-claw': { forward: B }, 'rack-parallel-gripper': { forward: B },
  'dual-roller-intake': { posture: 'flat' }
});

const seg = (p, a, b) => { const dx = b.x - a.x, dy = b.y - a.y, t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy); };
const inside = (p, r) => { let y = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const a = r[i], b = r[j]; if ((a.y > p.y) !== (b.y > p.y) && p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x) y = !y; } return y; };
const dist = (p, r) => inside(p, r) ? 0 : Math.min(...r.map((a, i) => seg(p, a, r[(i + 1) % r.length])));
/** 一塊直柱體落在矩形 [x0,y0,x1,y1] 裡的那一段最低到哪裡；完全在外面回 Infinity。pts：每個角點依序是底面、頂面兩點；sizes：各輪廓的點數。 */
function lowInside(pts, sizes, [x0, y0, x1, y1]) {
  let low = Infinity, start = 0; const cut = (a, b) => {
    let t0 = 0, t1 = 1; for (const [k, lo, hi] of [['x', x0, x1], ['y', y0, y1]]) { const d = b[k] - a[k]; if (Math.abs(d) < 1e-9) { if (a[k] < lo || a[k] > hi) return; continue; } const p = (lo - a[k]) / d, q = (hi - a[k]) / d; t0 = Math.max(t0, Math.min(p, q)); t1 = Math.min(t1, Math.max(p, q)); }
    if (t0 <= t1) low = Math.min(low, a.z + (b.z - a.z) * t0, a.z + (b.z - a.z) * t1);
  };
  for (const n of sizes) { for (let i = 0; i < n; i++) { const a = 2 * (start + i), b = 2 * (start + (i + 1) % n); cut(pts[a], pts[b]); cut(pts[a + 1], pts[b + 1]); cut(pts[a], pts[a + 1]); } start += n; }
  return low;
}
const hull = pts => { const s = [...pts].sort((a, b) => a.x - b.x || a.y - b.y), half = q => { const h = []; for (const p of q) { while (h.length > 1 && (h.at(-1).x - h.at(-2).x) * (p.y - h.at(-2).y) - (h.at(-1).y - h.at(-2).y) * (p.x - h.at(-2).x) <= 0) h.pop(); h.push(p); } h.pop(); return h; }; return [...half(s), ...half(s.reverse())]; };

/** 每顆馬達的行程；連續轉的取整圈。只帶輪子的馬達轉到哪裡外形都一樣，記成 [0, 0]，不必取樣。 */
export function motorRanges(comps) {
  const out = new Map(), wheels = new Set(comps.filter(c => c.wheelWidthMm !== undefined).map(c => String(c.p1?.physicalMotor ?? c.physicalMotor)));
  for (const c of comps) { const m = c.motorMount?.motor ?? c.p1?.physicalMotor ?? c.physicalMotor; if (m === undefined || m === null) continue; const servo = Number.isFinite(c.servoStart) && Number.isFinite(c.servoEnd); if (servo || !out.has(String(m))) out.set(String(m), servo ? [c.servoStart, c.servoEnd] : wheels.has(String(m)) ? [0, 0] : [0, 360]); }
  return out;
}
const prepared = new WeakMap();   // 同一份作品連續算多個姿態：接合與零件外形只準備一次
// 預覽中的針筒只有外觀。沿用它的組立姿態，將筒身、固定環及推桿的外接盒交給材料干涉檢查。
function syringeEnvelopes(s) {
  const dx = Math.cos(s.angle), dy = Math.sin(s.angle);
  const box = (name, from, to, half, low, high) => {
    const matrix = s.matrix.slice(), partId = s.id + '/' + name;
    for (let i = 0; i < 3; i++) matrix[12 + i] += matrix[8 + i] * (s.z + low);
    const outline = [[from, -half], [to, -half], [to, half], [from, half]].map(([u, v]) =>
      ({ x: s.a.x + dx * u - dy * v, y: s.a.y + dy * u + dx * v }));
    return { partId, pickKey: partId, moduleId: 'syringe:' + s.id, ownerModule: s.moduleId, pose: { matrix },
      geometry: { kind: 'syringe', outlines: [outline], thicknessMm: high - low, holes: [], cutouts: [] } };
  };
  const out = [box('筒身', s.start, s.end, s.r, -s.r, s.r)];
  const r = s.rodWidth / 2, c = s.clamp;
  if (s.length > s.end) out.push(box('推桿', s.end, s.length, r, -r, r));
  if (c) out.push(box('固定環', -c.width / 2, c.width / 2, c.extent,
    s.mountSide > 0 ? c.baseZ : -c.outerRadius, s.mountSide > 0 ? c.outerRadius : -c.baseZ));
  return out;
}
/** 整件作品在一個姿態的所有實體（含五金與馬達）。work 算過後不可再改內容，要改就給新物件。 */
export function solidsAt(work, angles) {
  const first = Object.keys(angles)[0] || '1', cache = prepared.get(work) || prepared.set(work, {}).get(work), s = faceCandidateModel({ work: { ...work, activeMotor: first } }, { theta: angles[first] ?? 0, motorAngles: angles }, cache);
  if (!s?.model || s.solveValidity?.valid === false) return null;
  const model = withPivotHardware(s.model), have = new Set((model.collisionParts || []).map(p => p.partId));
  return { model, solids: [...model.materialParts, ...(model.collisionParts || []), ...motorCollisionParts(model, work.fabrication).filter(p => !have.has(p.partId)),
    ...(model.syringes || []).filter(s => s.fixed || s.pivot).flatMap(syringeEnvelopes)] };
}
const lostJoint = model => (model.geometryDiagnostics || []).find(d => ['axle_invalid', 'tab_nut_invalid', 'face_fastener_invalid'].includes(d.code));
/** 靜止時還接得住：長軸、榫槽與面的螺絲都成立（加鑽孔之後用）。 */
export const jointsHold = work => { const s = solidsAt(work, poses(motorRanges(work.comps))[0]); return !!s && !lostJoint(s.model); };
const still = ranges => [...ranges.values()].every(([lo, hi]) => lo === hi);
export const poses = (ranges, n = RULE.samples) => ranges.size ? Array.from({ length: still(ranges) ? 1 : n }, (_, i) => Object.fromEntries([...ranges].map(([m, [lo, hi]]) => [m, lo + (hi - lo) * i / Math.max(1, n - 1)]))) : [{}];

/** 承接板的孔格：第一孔位置、格數與板中心。固定底盤的橫板用原有的孔，其餘是標準板。 */
export function gridOf(plate, params) {
  if (plate.boxPanel?.chassisDeck) return DECK_GRID;
  const cols = Math.round(params[plate.gParam] / P) + 1, rows = Math.round(params[plate.r1Param] / P) + 1; return { cols, rows, ox: 0, oy: 0, cx: (cols - 1) * P / 2, cy: (rows - 1) * P / 2 };
}
/** 一片標準板的空孔圖：每個格孔在全行程是否空著，以及兩面凸出物的高度與輪廓（板的局部座標，第一孔為原點）。
 *  upMm、downMm：正面、背面要空出多長，兩面不同時才分開給。 */
export function freeHoles(work, plate, { reachMm = Infinity, upMm = reachMm, downMm = reachMm, fixedPose = null } = {}) {
  const params = work.params || work.topo?.params || {}, { cols, rows, ox, oy } = gridOf(plate, params), near8 = (h, o, k) => Math.abs((h[k] - o) / P - Math.round((h[k] - o) / P)) < 1e-3;
  const at0 = new Set((plate.holes || []).filter(h => near8(h, ox, 'u') && near8(h, oy, 'v')).map(h => `${Math.round((h.u - ox) / P)},${Math.round((h.v - oy) / P)}`));   // 板角三孔是定位點，不能指定加工
  // 軸承、聯軸器與法蘭座的專用孔不能再當共同空孔，即使孔心剛好落在格點。
  const reserved = axleHoles(work.comps).get(plate.id) || [];
  const free = Array.from({ length: rows }, (_, r) => Array.from({ length: cols }, (_, c) => at0.has(`${c},${r}`))), below = [], above = []; let seen = 0;
  for (const angles of poses(motorRanges(work.comps))) {
    const at = solidsAt(work, angles); if (!at) { if (fixedPose) return null; continue; } seen++;
    const own = at.model.materialParts.find(p => p.partId === plate.id); if (!own) return null;
    const M = own.pose.matrix, t = own.geometry.thicknessMm;
    if (fixedPose && M.some((v, i) => Math.abs(v - fixedPose[i]) > EPS)) return null;
    // 板的局部座標：匯出外形以 p1（第一孔）為原點、p1→p2 為 u。
    const loc = p => { const d = [p[0] - M[12], p[1] - M[13], p[2] - M[14]]; return { x: d[0] * M[0] + d[1] * M[1] + d[2] * M[2], y: d[0] * M[4] + d[1] * M[5] + d[2] * M[6], z: d[0] * M[8] + d[1] * M[9] + d[2] * M[10] }; };
    const others = at.solids.filter(p => p.partId !== plate.id && !p.tight).map(p => {
      const m = p.pose.matrix, h = p.geometry.thicknessMm, pts = p.geometry.outlines.flat().flatMap(q => [0, h].map(z => loc([0, 1, 2].map(i => m[i] * q.x + m[4 + i] * q.y + m[8 + i] * z + m[12 + i]))));
      const flat = Math.abs(Math.abs(m[8] * M[8] + m[9] * M[9] + m[10] * M[10]) - 1) < 1e-6;
      return { lowIn: rect => lowInside(pts, p.geometry.outlines.map(r => r.length), rect), z0: Math.min(...pts.map(q => q.z)), z1: Math.max(...pts.map(q => q.z)), rings: flat ? p.geometry.outlines.map((r, i) => r.map((_, k) => { const n = p.geometry.outlines.slice(0, i).reduce((s, x) => s + x.length, 0) + k; return { x: pts[2 * n].x, y: pts[2 * n].y }; })) : [hull(pts)] };
    });
    for (const s of others) { if (s.z0 < -EPS) below.push(s); if (s.z1 > t + EPS) above.push(s); }
    const near = others.filter(s => s.z0 < t + upMm && s.z1 > -downMm), marks = own.geometry.holes, cuts = (own.geometry.cutouts || []).map(c => (c.points || c).map(q => ({ x: q.x, y: q.y }))), rim = own.geometry.outlines[0];
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      if (!free[r][c]) continue;
      const p = { x: ox + c * P, y: oy + r * P };
      if (reserved.some(h => Math.hypot(h.u - p.x, h.v - p.y) < h.diameterMm / 2 + RULE.webMm) || !inside(p, rim) || Math.min(...rim.map((a, i) => seg(p, a, rim[(i + 1) % rim.length]))) < RULE.webMm || marks.some(h => Math.hypot(h.x - p.x, h.y - p.y) < h.r + 1.6 + 1.5 && Math.hypot(h.x - p.x, h.y - p.y) > .01) || cuts.some(q => dist(p, q) < RULE.webMm) || near.some(s => s.rings.some(g => dist(p, g) < RULE.clearMm))) free[r][c] = false;
    }
  }
  return seen ? { cols, rows, ox, oy, free, below, above, poses: seen } : null;
}

const turn = (n, q) => q === 0 ? n : q === 1 ? { a: -n.b, b: n.a } : q === 2 ? { a: -n.a, b: -n.b } : { a: n.b, b: -n.a };
/** 朝向：0 車頭、1 左、2 車尾、3 右（由上往下看逆時針）。 */
export const FACING = Object.freeze([{ a: 1, b: 0 }, { a: 0, b: 1 }, { a: -1, b: 0 }, { a: 0, b: -1 }].map(Object.freeze));
const quarter = to => Math.max(0, FACING.findIndex(v => v.a === to?.a && v.b === to?.b)), EDGE_RING = ['right', 'bottom', 'left', 'top'];
/** 平放時子件要轉幾個四分之一圈，前方才會朝 facing。 */
export const quartersFor = (forward, facing) => [0, 1, 2, 3].find(k => { const v = turn(forward, k), to = FACING[facing] || FACING[0]; return v.a === to.a && v.b === to.b; });
/** 找出子件在承接板上所有合格的位置，最好的排前面。
 *  aim：{ forward:{a,b} 子件的前方（格座標單位向量）, to:{a,b} 希望朝向, place:'front'|'center' }。 */
export function findSeats(host, child, { forward = { a: 1, b: 0 }, to = { a: 1, b: 0 }, place = 'center', at = null } = {}) {
  const q = [0, 1, 2, 3].find(k => { const v = turn(forward, k); return v.a === to.a && v.b === to.b; }), cells = [];
  for (let r = 0; r < child.rows; r++) for (let c = 0; c < child.cols; c++) if (child.free[r][c]) cells.push({ ...turn({ a: c, b: r }, q), c, r });
  const corner = [[0, 0], [child.cols - 1, child.rows - 1]].map(([a, b]) => turn({ a, b }, q)), lo = { a: Math.min(...corner.map(v => v.a)), b: Math.min(...corner.map(v => v.b)) }, hi = { a: Math.max(...corner.map(v => v.a)), b: Math.max(...corner.map(v => v.b)) }, out = [];
  for (let da = -hi.a; da < host.cols - lo.a; da++) for (let db = -hi.b; db < host.rows - lo.b; db++) {
    // at：空間配置選定的位置（座板中心離承接板中心，mm）；只看差距一格以內的位置。
    const ex = (da + (lo.a + hi.a) / 2 - (host.cols - 1) / 2) * P, ey = (db + (lo.b + hi.b) / 2 - (host.rows - 1) / 2) * P; if (at && Math.max(Math.abs(ex - at.x), Math.abs(ey - at.y)) > P + EPS) continue;
    const common = cells.map(v => ({ ...v, a: v.a + da, b: v.b + db })).filter(v => host.free[v.b]?.[v.a]);
    if (common.length < RULE.minBolts) continue;
    const bolts = widest(common, db + (lo.b + hi.b) / 2); if (!bolts) continue;
    const off = db + (lo.b + hi.b) / 2 - (host.rows - 1) / 2, along = place === 'front' ? host.cols - 1 - (da + lo.a) : Math.abs(da + (lo.a + hi.a) / 2 - (host.cols - 1) / 2);
    out.push({ quarterTurns: q, da, db, bolts: bolts.map(v => ({ host: [host.ox + v.a * P, host.oy + v.b * P], child: [v.c * P, v.r * P] })), spanMm: bolts.span.map(v => v * P), offCentreMm: off * P, x: ex, y: ey, score: at ? Math.hypot(ex - at.x, ey - at.y) * 100 - Math.min(12, bolts.span[0]) - Math.min(12, bolts.span[1]) : Math.abs(off) * 100 + along * (place === 'front' ? 10 : 20) - Math.min(12, bolts.span[0]) - Math.min(12, bolts.span[1]) });
  }
  return out.sort((x, y) => x.score - y.score);
}
/** 這一組的座板能不能直接鎖在 hostPart 上（只看孔，不看互撞）。 */
export function seatable(work, hostPart, ids) {
  const pick = f => ({ ...work, comps: work.comps.filter(c => f(c.moduleId)), modules: work.modules.filter(m => f(m.id)).map(m => m.mount && !f(m.mount.to?.module) ? { ...m, mount: null } : m) }), host = work.comps.find(c => c.id === hostPart), mine = new Set(ids), own = pick(id => mine.has(id)), base = basePlate(own.comps, own.modules);
  const a = freeHoles(pick(id => id === host.moduleId), host, { reachMm: 8 }), b = base && freeHoles(own, base); return !!a && !!b && [{ a: 1, b: 0 }, { a: 0, b: 1 }].some(forward => findSeats(a, b, { forward }).length > 0);
}
/** 共同空孔裡最寬的矩形四角；同樣寬時取對稱於子件中線的。 */
function widest(cells, axis) {
  const set = new Set(cells.map(v => `${v.a},${v.b}`)), rowsOf = new Map(); let best = null, top = 0;
  for (const v of cells) (rowsOf.get(v.b) || rowsOf.set(v.b, []).get(v.b)).push(v.a);
  const rows = [...rowsOf].map(([b, as]) => [b, as.sort((x, y) => x - y)]);
  for (const [b0, as] of rows) for (const [b1] of rows) if (b1 > b0) for (let i = 0; i < as.length; i++) for (let j = as.length - 1; j > i; j--) {
    const w = as[j] - as[i], h = b1 - b0, value = Math.min(w, h) * 100 + Math.max(w, h) - 3 * Math.abs(b0 + h / 2 - axis);
    if (Math.max(w, h) * P < RULE.minSpanMm || value <= top) continue;
    if (set.has(`${as[i]},${b1}`) && set.has(`${as[j]},${b1}`)) { top = value; best = [[as[i], b0], [as[i], b1], [as[j], b0], [as[j], b1]]; best.span = [w, h]; }
  }
  if (!best) return null;
  const pick = best.map(([a, b]) => cells.find(v => v.a === a && v.b === b)); pick.span = best.span; return pick;
}

/** 零件的前方：沒有宣告時不猜，由呼叫端指定。底板＝沒有安裝到別處的那個設計的標準板。 */
export function basePlate(comps, modules) {
  const root = modules.find(m => !m.mount) || modules[0], own = comps.filter(c => (!root || c.moduleId === root.id) && c.standardBlank?.kind === 'plate');
  return own[0] || null;
}

// 長軸座板直立時，沿根板的 v 軸向上。找出底面可貼住橫板的固定子板。
export function shelfSeat(work) {
  const root = basePlate(work.comps, work.modules);
  if (!root || !work.comps.some(c => c.axleSet?.near.part === root.id)) return null;
  const scene = solidsAt(work, poses(motorRanges(work.comps))[0]);
  const part = c => scene?.solids.find(p => p.partId === c.id), base = part(root);
  if (!base) return null;
  const m = base.pose.matrix, dot = (v, k) => v.reduce((s, x, i) => s + x * m[k + i], 0);
  for (const plate of work.comps) {
    if (plate.standardBlank?.kind !== 'plate' || plate.p1.type !== 'fixed' || plate.moduleId === root.moduleId) continue;
    const n = part(plate)?.pose.matrix;
    if (!n || dot(n.slice(8, 11), 4) < 1 - EPS) continue;
    const u = work.params[plate.gParam] / 2, v = work.params[plate.r1Param] / 2;
    const d = [0, 1, 2].map(i => n[12 + i] + u * n[i] + v * n[4 + i] - m[12 + i]);
    const x = dot(d, 0) - work.params[root.gParam] / 2, z = dot(d, 8) - base.geometry.thicknessMm / 2;
    const sign = Math.sign(x), a = -sign * dot(n.slice(0, 3), 0), b = -sign * dot(n.slice(4, 7), 0);
    const forward = FACING.find(f => Math.hypot(f.a - a, f.b - b) < EPS);
    if (!forward) continue;
    // 子組內固定的板仍可能跟著活動桿轉動。核對各姿態，邊緣榫槽五金另由接合後互撞檢查。
    const map = freeHoles(work, plate, { fixedPose: n, upMm: 60 });   // 座板先鎖好再裝上方的斜槽：只要留出起子的空間
    const inset = RULE.clearMm, contact = [inset, inset, 2 * u - inset, 2 * v - inset];
    if (!map || map.below.some(s => s.lowIn(contact) < -EPS)) continue;
    return { plate, map, forward, sign, x, z, height: dot(d, 4) + 6.5 };
  }
  return null;
}

const EDGE_TAB_MM = 83.15, EDGE_ACROSS = [0, 16, -16, 32, -32];   // 兩組 M3 榫槽需要的直邊；直立時沿承接板寬度方向可挪的位置
const clone = v => structuredClone(v), fail = (reason, extra = {}) => ({ ok: false, reason, ...extra });
/** 模組範本 → 可單獨求解的作品，用來算它自己的空孔圖。 */
export function templateWork(t) {
  const modules = t.kind === 'blocks-composite' ? t.modules : [{ id: 'M', name: t.name || 'M', outputs: [], mount: null }];
  return normalizeSnapshot({ v: 1, comps: t.kind === 'blocks-composite' ? t.comps : t.comps.map(c => ({ ...c, moduleId: 'M' })), modules, params: { theta: 0, ...t.params }, counter: 900, assemblyMembers: modules.map(m => m.id), ...(t.fabrication ? { fabrication: t.fabrication } : {}) });
}
const spread = ([lo, hi]) => hi - lo >= 359 ? [0, 90] : [lo, (lo + hi) / 2, hi];
/** 新裝的零件，加上外框碰得到它們的其他零件；更遠的不可能互撞，不必逐面核對。 */
function nearby(solids, mine) {
  const boxes = new Map(solids.map(p => {
    const m = p.pose.matrix, h = p.geometry.thicknessMm, lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    const zs = p.geometry.solid ? [Math.min(0, ...p.geometry.solid.profile.map(q => q[1])), Math.max(h, ...p.geometry.solid.profile.map(q => q[1]))] : [0, h];
    for (const q of p.geometry.outlines.flat()) for (const z of zs) for (let i = 0; i < 3; i++) { const v = m[i] * q.x + m[4 + i] * q.y + m[8 + i] * z + m[12 + i]; if (v < lo[i]) lo[i] = v; if (v > hi[i]) hi[i] = v; }
    return [p, { lo, hi }];
  }));
  const own = solids.filter(p => mine.has(p.ownerModule ?? p.moduleId)); if (!own.length) return new Set(solids);
  return new Set(solids.filter(p => { const b = boxes.get(p); return mine.has(p.moduleId) || !p.moduleId || own.some(o => { const a = boxes.get(o); return [0, 1, 2].every(i => a.lo[i] - 1 < b.hi[i] && b.lo[i] - 1 < a.hi[i]); }); }));
}
/** 承接側與新裝側的馬達各自取樣、交叉檢查；回傳第一個問題，沒有則為空字串。 */
export async function motionIssue(work, mine, tick = () => {}, dense = 0) {   // dense：自己這一組每隔幾度看一次；會轉整圈的桿子只看兩個角度不夠
  const own = motorRanges(work.comps.filter(c => mine.has(c.moduleId))), rest = motorRanges(work.comps.filter(c => !mine.has(c.moduleId)));
  // 承接側自己的零件彼此早已查過；只查新裝的零件、它們的五金，以及和它們有關的組合。
  // 承接側馬達的編號是「motor:孔 id」，用孔 id 完全比對。
  const known = new Set([...work.modules.filter(m => !mine.has(m.id)).map(m => m.id), ...work.comps.filter(c => !mine.has(c.moduleId)).flatMap(c => [c.p1, c.p2, c.p3, ...(c.holes || [])].filter(Boolean).map(h => `motor:${h.id}`))]), focus = p => !known.has(p.moduleId);
  const grid = r => r.size ? (still(r) ? [0] : [0, 1, 2]).map(i => Object.fromEntries([...r].map(([m, v]) => { const s = spread(v); return [m, s[Math.min(i, s.length - 1)]]; }))) : [{}];
  const span = Math.max(0, ...[...own.values()].map(([lo, hi]) => hi - lo)), steps = dense && span ? Math.ceil(span / dense) : 0, mineAt = steps ? Array.from({ length: steps + 1 }, (_, i) => Object.fromEntries([...own].map(([m, [lo, hi]]) => [m, lo + (hi - lo) * i / steps]))) : grid(own);
  // 伸出量存於零件，不能只換馬達角度或沿用另一伸出量的編譯快取。
  const pumps = work.comps.filter(c => c.type === 'syringe' && mine.has(c.moduleId) && c.spec?.stroke > 0);
  const internal = new Set(work.comps.filter(c => mine.has(c.moduleId) && (c.type === 'syringe' ||
    (c.type === 'rack' && work.comps.some(p => p.moduleId === c.moduleId && p.standardBlank?.kind === 'plate' &&
      c.holes?.some(h => p.holes?.some(q => q.id === h.id)))))).map(c => c.moduleId));
  function* strokes() {
    yield work;
    for (const pump of pumps) {
      const count = dense ? Math.ceil(pump.spec.stroke / 2) : 2;
      for (let i = 0; i <= count; i++) {
        const extension = pump.spec.stroke * i / count;
        if (extension === pump.extension) continue;
        yield { ...work, comps: work.comps.map(c => c === pump ? { ...c, extension } : c) };
      }
    }
  }
  for (const pose of strokes()) for (const a of grid(rest)) for (const b of mineAt) {
    await tick();
    const at = solidsAt(pose, { ...a, ...b }); if (!at) return '有姿態解不出來';
    const lost = lostJoint(at.model); if (lost) return lost.reason;
    const near = nearby(at.solids, mine), n = at.model.materialParts.length;
    // 同一模組的板件預設略過；比照齒條平行夾爪配方，逐片檢查。
    const materialParts = at.model.materialParts.filter(p => near.has(p)).map(p => internal.has(p.moduleId) ? { ...p, moduleId: p.partId } : p);
    const hit = checkMaterialInterference({ ...at.model, pairFilter: focus, materialParts, collisionParts: at.solids.slice(n).filter(p => near.has(p)) }).findings[0];
    if (hit) return `互撞：${hit.partIds.map(id => work.comps.find(c => c.id === String(id).split('/')[0])?.name || String(id).split('/')[0]).join('、')}`;
  }
  return '';
}
export function takeOff(work, ids) {
  const gone = new Set(ids), comps = work.comps.filter(c => !gone.has(c.moduleId)), keep = new Set(referencedParamKeys(comps)), drop = new Set(referencedParamKeys(work.comps.filter(c => gone.has(c.moduleId))));
  return { ...work, comps, modules: work.modules.filter(m => !gone.has(m.id)), params: Object.fromEntries(Object.entries(work.params).filter(([k]) => keep.has(k) || !drop.has(k))), ...(work.assemblyMembers ? { assemblyMembers: work.assemblyMembers.filter(id => !gone.has(id)) } : {}) };
}
const drill = (plate, sites) => ({ ...plate, holes: plate.holes.map(h => sites.some(([u, v]) => Math.abs(h.u - u) < 1e-6 && Math.abs(h.v - v) < 1e-6) ? { ...h, manufactured: true } : h) });

/** 共用設計的每一份都是同一片板：上下板同款時，兩片都會有這四孔。 */
export function twins(work, plate) {
  const own = work.modules.find(m => m.id === plate.moduleId), src = own?.designInstance?.sourceId || own?.id, back = own?.designInstance ? Object.entries(own.designInstance.tokens).find(([, v]) => v === plate.id)?.[0] : plate.id;
  return new Set(work.modules.flatMap(m => m.id === src ? [back] : m.designInstance?.sourceId === src ? [m.designInstance.tokens[back]] : []).concat(plate.id));
}
/** 依通則把一個模組裝到承接板上；replace 為要換下的設計。成功才回傳新作品，不改輸入。
 *  group：改為安裝作品裡已有的一組設計（id 不變），取代 template。tick：每算一步呼叫一次，讓畫面能更新。
 *  posture 'hang'：翻面鎖在承接板下面，子件的背面（舵機那面）朝上、貼著承接板底面。
 *  回傳的 seat 說明用了哪四孔、加多高的隔柱；失敗時 reason 說明最接近成功的原因。 */
export async function joinBySeat(source, { hostPart, template, aim = {}, replace = null, tries = 10, posture, group = null, lift = 0, tick = () => {} }) {   // lift：指定的隔柱高度（要跨過別的東西時）
  let work = clone(source); work.params = work.params || work.topo?.params || {}; delete work.topo;
  if (replace) {
    if (work.modules.some(m => m.mount?.to?.module === replace)) return fail('要換下的設計上還接有其他設計，請先拆下。');
    if (!unmountModule(work.comps, work.modules, replace, work.params).ok) return fail('原本的設計無法拆下。');
    work = takeOff(work, [replace]);
  }
  let made = null, mods = null, alone;
  if (group) {
    const ids = new Set(group), all = work; work = takeOff(all, group);
    mods = all.modules.filter(m => ids.has(m.id)); made = { comps: all.comps.filter(c => ids.has(c.moduleId)), counter: all.counter, params: Object.fromEntries(Object.entries(all.params).filter(([k]) => !(k in work.params))) };
    alone = normalizeSnapshot({ v: 1, comps: made.comps, modules: mods, params: { ...all.params, theta: 0 }, counter: all.counter, assemblyMembers: group, fabrication: all.fabrication });
  } else alone = templateWork(template);
  const host = work.comps.find(c => c.id === hostPart || c.name === hostPart); if (host?.standardBlank?.kind !== 'plate' && !host?.boxPanel?.chassisDeck) return fail('承接的零件不是標準板。');
  if (!alone) return fail('模組資料無法讀取。'); await prepareMotorParts(alone);
  const shelf = posture === 'flat' && shelfSeat(alone);
  const base = shelf?.plate || basePlate(alone.comps, alone.modules);
  if (shelf) aim = { ...aim, forward: shelf.forward };
  if (!base) return fail('這個模組沒有可以面對面接合的標準板。');
  const hang = posture === 'hang', root0 = alone.modules.find(m => !m.mount), way = hang ? 'face' : (posture || (alone.modules.length > 1 && (root0?.placementPlane || 'xy') === 'xy' ? 'flat' : '')) === 'flat' ? 'face' : posture === 'upright' ? 'edge' : 'any';
  await tick(); const hostMap = freeHoles(work, host, { reachMm: 8 }); await tick(); // 小底座先鎖好，機構再用 5 mm 以上隔柱架在上面：螺絲可以藏在中間，只看貼近底座 4 mm 內的東西。
  const childMap = shelf?.map || freeHoles(alone, base, root0?.source === 'deck-seat' ? { reachMm: 4 } : {}); if (!hostMap || !childMap) return fail('有姿態解不出來，無法判斷空孔。');
  // 翻面：子件左右鏡射後照一般規則找位置，再換回原本的孔
  const seats = way === 'edge' ? [] : !hang ? findSeats(hostMap, childMap, aim) : findSeats(hostMap, { ...childMap, free: [...childMap.free].reverse() }, { ...aim, forward: { a: aim.forward?.a ?? 1, b: -(aim.forward?.b ?? 0) } }).map(s => ({ ...s, bolts: s.bolts.map(b => ({ ...b, child: [b.child[0], (childMap.rows - 1) * P - b.child[1]] })) }));
  const tokens = new Set(work.modules.map(m => m.id)), motors = new Set(motorRanges(work.comps).keys());
  JSON.stringify(work.comps, (k, v) => { if (k === 'id' && typeof v === 'string') tokens.add(v); return v; }); Object.keys(work.params).forEach(k => tokens.add(k));
  if (!group) {
    const ctx = { counter: Number(work.counter) || 0, existingTokens: tokens, usedMotorIds: [...motors] }, single = template.kind !== 'blocks-composite';
    made = single ? instantiateTemplate(template, ctx) : instantiateComposite(template, ctx); mods = single ? [made.module] : made.modules;
  }
  const rootPlate = basePlate(made.comps, mods), plate = shelf ? made.comps[alone.comps.indexOf(base)] : rootPlate, root = rootPlate.moduleId, mine = new Set(mods.map(m => m.id)), params = { ...work.params, ...made.params };
  // 只看座板正下方那一段：手臂會伸出座板、往外側的低處擺，那不用墊高。
  const foot = [-6.5, -6.5, (childMap.cols - 1) * P + 6.5, (childMap.rows - 1) * P + 6.5];
  const under = childMap.below.filter(s => { const q = s.rings.flat(); return Math.max(...q.map(v => v.x)) > -6.5 && Math.min(...q.map(v => v.x)) < (childMap.cols - 1) * P + 6.5 && Math.max(...q.map(v => v.y)) > -6.5 && Math.min(...q.map(v => v.y)) < (childMap.rows - 1) * P + 6.5; });
  const lowest = Math.max(0, ...under.map(s => -s.lowIn(foot)).filter(Number.isFinite)), mid = m => [(m.cols - 1) * P / 2, (m.rows - 1) * P / 2], hc = [gridOf(host, work.params).cx, gridOf(host, work.params).cy], cc = mid(childMap); let why = seats.length || way === 'edge' ? '' : `找不到共同的空孔：需要四孔、至少一邊 ${RULE.minSpanMm} mm`;
  if (why && aim.at) { const far = findSeats(hostMap, childMap, { ...aim, at: null }).sort((a, b) => Math.hypot(a.x - aim.at.x, a.y - aim.at.y) - Math.hypot(b.x - aim.at.x, b.y - aim.at.y))[0]; if (far) why = `選定位置附近沒有四個共同空孔；最近的在前後 ${far.x}、左右 ${far.y} mm，請在「排空間」改位置`; }
  const same = twins(work, host);
  // 底面只有螺絲、螺帽凸出時先用剛好夠高的隔柱；凸出更多（馬達）就只能伸出板外，由互撞檢查決定。
  const heights = root0?.source === 'own-flat' ? [...RULE.gapsMm, 12, 15, 20] : RULE.gapsMm;   // 自己設計的平放板：插銷的螺絲會露出 10.5 mm
  const gaps = lift ? [lift] : lowest > 0 && lowest <= heights.at(-1) ? heights.filter(g => g >= lowest) : [0];
  for (const seat of seats.slice(0, tries)) for (const gap of gaps.slice(0, 1)) {
    const hs = seat.bolts.map(b => b.host), cs = seat.bolts.map(b => b.child), l = { a: cs[0][0] - cc[0], b: (hang ? -1 : 1) * (cs[0][1] - cc[1]) }, r = turn(l, seat.quarterTurns), shift = hs[0][1] - hc[1] - r.b;
    const next = { ...work, params, counter: made.counter, modules: [...work.modules, ...mods], comps: [...work.comps.map(c => same.has(c.id) && !c.boxPanel ? drill(c, hs) : c), ...made.comps.map(c => c.id === plate.id ? drill(c, cs) : c)], ...(work.assemblyMembers ? { assemblyMembers: [...work.assemblyMembers, ...mine] } : {}) };
    await prepareMotorParts(next);
    // 保留原有榫槽的父子方向。用根板定位，四支螺絲仍落在實際貼合的子板。
    let relations = {};
    if (shelf) {
      const q = (quarter(aim.to) + (shelf.sign > 0 ? 2 : 0)) % 4;
      const delta = turn({ a: shelf.x, b: -shelf.z }, q);
      const center = (hostFaces, childFaces, offsetMm) => ({ kind: 'center', hostFaces, childFaces, offsetMm });
      const side = ['right','left'], depth = ['top','bottom'];
      relations = { childFace: 'back', quarterTurns: q, faceRelations: [
        { kind: 'mate', hostFaces: ['top'], childFaces: ['back'], offsetMm: gap - shelf.height },
        center(side, q % 2 ? depth : side, hs[0][0] - hc[0] - r.a - delta.a),
        center(['front','back'], q % 2 ? side : depth, shift - delta.b)
      ] };
    }
    const built = buildFaceCandidate(next, { childId: root, hostEndpoint: { moduleId: host.moduleId, partId: host.id }, childEndpoint: { partId: rootPlate.id }, selection: { hostFace: hang ? 'bottom' : 'top', childFace: 'bottom', alignU: 0, alignV: 0, offsetU: hs[0][0] - hc[0] - r.a, offsetV: hang ? -shift : shift, gap, quarterTurns: hang ? (4 - seat.quarterTurns) % 4 : seat.quarterTurns, ...relations, axles: hs.map((h, i) => ({ a: [host.id, ...h], b: [plate.id, ...cs[i]], locked: true, gap })) } });
    if (!built.ok) { why ||= built.reason; continue; }
    const issue = await motionIssue(built.work, mine, tick); if (issue) { why ||= issue; continue; }
    return { ok: true, way: 'face', work: clone(built.work), moduleId: root, moduleIds: [...mine], seat: { ...seat, gapMm: gap, ...(hang ? { hang: true } : {}) } };
  }
  if (way === 'face') return fail(why ? `平放：${why}` : '沒有合格的位置。');
  // 第二條：座板直立，下緣立在承接板上。下緣夠長用兩組榫槽，不夠長用角碼。
  const long = (childMap.cols - 1) * P + 13 >= EDGE_TAB_MM, ways = long ? ['tab-nut', 'bracket'] : ['bracket']; let edgeWhy = '';
  const spots = aim.at ? [[0, 0], [0, P], [0, -P], [P, 0], [-P, 0]].map(([p, q]) => [aim.at.x + p, aim.at.y + q]) : EDGE_ACROSS.map(q => [0, q]);
  // 手臂末端：正中間裝不上時，角碼再往前移，讓直立的夾爪避開後面的腕架和連桿。
  const tried = [...ways.flatMap(kind => spots.map(p => [kind, ...p])), ...(aim.at || !ways.includes('bracket') ? [] : [24, 40].flatMap(p => EDGE_ACROSS.map(q => ['bracket', p, q])))];
  for (const [kind, along, across] of tried) {
    const next = { ...work, params, counter: made.counter, modules: [...work.modules, ...mods], comps: [...work.comps, ...made.comps], ...(work.assemblyMembers ? { assemblyMembers: [...work.assemblyMembers, ...mine] } : {}) };
    await prepareMotorParts(next);
    const spun = f => EDGE_RING[(['right', 'back', 'left', 'front'].indexOf(f) - quarter(aim.to) + 4) % 4];   // 朝車頭時座板的右端朝承接板的右；轉向就整圈挪
    const faceRelations = [{ kind: 'mate', hostFaces: ['top'], childFaces: ['back'], offsetMm: 0 }, { kind: 'center', hostFaces: ['front', 'back'], childFaces: ['front', 'back'].map(spun), offsetMm: across }, { kind: 'center', hostFaces: ['right', 'left'], childFaces: ['right', 'left'].map(spun), offsetMm: along }];
    const built = buildFaceCandidate(next, { childId: root, hostEndpoint: { moduleId: host.moduleId, partId: host.id }, childEndpoint: { partId: plate.id }, selection: { hostFace: 'top', childFace: 'back', alignU: 0, alignV: 0, offsetU: 0, offsetV: 0, gap: 0, quarterTurns: quarter(aim.to), faceRelations, ...(kind === 'bracket' ? { brackets: { enabled: true, childPart: plate.id, fitToEdge: true, offsets: {} } } : { fastener: { ...TAB_NUT_DEFAULTS, contactMode: 'actual', setCount: 2 } }) } });
    if (!built.ok) { edgeWhy ||= built.reason; continue; }
    const issue = await motionIssue(built.work, mine, tick); if (issue) { edgeWhy ||= issue; continue; }
    return { ok: true, way: kind, work: clone(built.work), moduleId: root, moduleIds: [...mine], seat: { acrossMm: across, x: along, y: across } };
  }
  return fail([why && `平放：${why}`, edgeWhy && `直立：${edgeWhy}`].filter(Boolean).join('；') || '沒有合格的位置。');
}

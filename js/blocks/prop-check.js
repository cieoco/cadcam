/** 比賽道具的檢查（docs/SDD-COMPETITION-PROPS.md）：夾爪夾得住多大的球、拿不拿得到地上的球、舉不舉得過籃口。
 *  全部由立體模型的幾何算出，不為個別夾爪列表；不算夾持力、摩擦、重量與球的變形。純資料，無 DOM。單位 mm。 */
import { basePlate, motorRanges, solidsAt } from './seat-rule.js';
import { growBox, postureFor, forwardOf, seatFrame } from './module-card.js';
import { deckFrame } from '../blocks3d/mecanum-solids.js';
import { chassisSpace } from './robot-space.js';
import { groupsOf } from './my-robot.js';

const STEP = 4, PLAY = 1, dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], add = (a, b, k = 1) => a.map((v, i) => v + b[i] * k);
/** 一片板（直柱體）在自己的座標裡；算點到它的最近距離與方向。 */
function prism(p) {
  const m = p.pose.matrix, col = i => [m[4 * i], m[4 * i + 1], m[4 * i + 2]], o = [m[12], m[13], m[14]], ax = [col(0), col(1), col(2)], h = p.geometry.thicknessMm, loops = p.geometry.outlines, pts = loops.flat(), mid = [(Math.min(...pts.map(q => q.x)) + Math.max(...pts.map(q => q.x))) / 2, (Math.min(...pts.map(q => q.y)) + Math.max(...pts.map(q => q.y))) / 2], rad = Math.max(...pts.map(q => Math.hypot(q.x - mid[0], q.y - mid[1])));
  return { far: (x, y) => Math.hypot(x - mid[0], y - mid[1]) - rad, local: w => { const d = add(w, o, -1); return ax.map(a => dot(a, d)); }, ax, h, loops };
}
/** 點 w 到直柱體的距離；limit 以外不細算。回傳 [距離, 由點指向最近點的方向]。 */
function reach(s, w, limit = Infinity) {
  const [x, y, z] = s.local(w), dz = z < 0 ? -z : z > s.h ? s.h - z : 0, far = Math.max(0, s.far(x, y)); if (Math.hypot(far, dz) > limit) return [Math.hypot(far, dz), null];
  let best = Infinity, bx = 0, by = 0, inside = false;
  for (const l of s.loops) for (let i = 0, j = l.length - 1; i < l.length; j = i++) {
    const a = l[j], b = l[i], ux = b.x - a.x, uy = b.y - a.y, k = Math.max(0, Math.min(1, ((x - a.x) * ux + (y - a.y) * uy) / (ux * ux + uy * uy || 1))), px = a.x + ux * k - x, py = a.y + uy * k - y, d = px * px + py * py; if (d < best) { best = d; bx = px; by = py; }
    if (a.y > y !== b.y > y && x < (b.x - a.x) * (y - a.y) / (b.y - a.y) + a.x) inside = !inside;
  }
  if (inside) { bx = by = 0; best = 0; } const d = Math.hypot(Math.sqrt(best), dz);
  return [d, d > 1e-6 ? s.ax[0].map((_, i) => (s.ax[0][i] * bx + s.ax[1][i] * by + s.ax[2][i] * dz) / d) : null];
}
/** 兩指要從左右兩邊夾；接觸點偏在球心後面太多（超過 15°）會把球往外擠。u：由球心指向接觸點。 */
const holds = (u, v, e, side) => !!u && !!v && dot(u, side) * dot(v, side) < 0 && Math.min(Math.abs(dot(u, side)), Math.abs(dot(v, side))) > 0.5 && Math.min(dot(u, e), dot(v, e)) > -0.26;
const alone = (work, ids) => { const mine = new Set(ids); return { ...work, comps: work.comps.filter(c => mine.has(c.moduleId)), modules: work.modules.filter(m => mine.has(m.id)).map(m => m.mount && !mine.has(m.mount.to?.module) ? { ...m, mount: null } : m) }; };

/** 夾爪能夾的範圍。回傳 { min, max, plateId, at(d) }：at(d)＝夾住直徑 d 的球時，球心在底座板座標（板的局部座標）的位置，夾不住回 null。算不出來回 null。 */
export function gripOf(source, ids) {
  const work = alone(source, ids), plate = basePlate(work.comps, work.modules), ranges = [...motorRanges(work.comps)]; if (!plate || !ranges.length) return null;
  const N = 9, shots = Array.from({ length: N }, (_, i) => solidsAt(work, Object.fromEntries(ranges.map(([m, [lo, hi]]) => [m, lo + (hi - lo) * i / (N - 1)])))); if (shots.some(s => !s)) return null;
  const same = (a, b) => a.every((v, i) => Math.abs(v - b[i]) < 1e-3), ends = [shots[0], shots[N - 1]], stay = new Set(ends[0].solids.filter(p => same(p.pose.matrix, ends[1].solids.find(q => q.partId === p.partId)?.pose.matrix || [])).map(p => p.partId));
  const base = ends[0].model.materialParts.find(p => p.partId === plate.id), fingers = ends[0].model.materialParts.filter(p => !stay.has(p.partId) && !/gear|rack/i.test(work.comps.find(c => c.id === p.partId)?.type || '')); if (!base) return null;
  const list = fingers.length > 1 ? fingers : ends[0].model.materialParts.filter(p => !stay.has(p.partId)); if (list.length < 2) return null;
  const all = shots.map(s => new Map(s.solids.map(p => [p.partId, prism(p)]))), corners = (k, id) => { const s = all[k].get(id), p = shots[k].solids.find(q => q.partId === id), m = p.pose.matrix; return s.loops.flat().map(q => [0, 1, 2].map(i => m[i] * q.x + m[4 + i] * q.y + m[8 + i] * s.h / 2 + m[12 + i])); };
  const normal = all[0].get(list[0].partId).ax[2], bx = prism(base).ax, inPlane = bx.filter(a => Math.abs(dot(a, normal)) < 0.5); let best = null;
  for (const e of inPlane.flatMap(a => [a, a.map(v => -v)])) {
    const side = [normal[1] * e[2] - normal[2] * e[1], normal[2] * e[0] - normal[0] * e[2], normal[0] * e[1] - normal[1] * e[0]], tip = id => Math.max(...corners(0, id).map(q => dot(q, e)), ...corners(N - 1, id).map(q => dot(q, e)));
    const [f1, f2] = [...list].sort((a, b) => tip(b.partId) - tip(a.partId)).map(p => p.partId), c1 = corners(0, f1), c2 = corners(0, f2), mean = (c, a) => c.reduce((s, q) => s + dot(q, a), 0) / c.length, h = (mean(c1, normal) + mean(c2, normal)) / 2, t0 = (mean(c1, side) + mean(c2, side)) / 2, end = Math.min(tip(f1), tip(f2));
    for (const open of [0, N - 1]) {
      const order = Array.from({ length: N }, (_, i) => open ? N - 1 - i : i), cells = [];
      for (let t = t0 - 48; t <= t0 + 48; t += STEP) {
        let entry = Infinity; for (let s = end + 60; s > end - 140; s -= STEP) {   // 由外往裡走：張開時一路碰不到任何零件的半徑
          const w = [0, 1, 2].map(i => e[i] * s + side[i] * t + normal[i] * h); let d = entry; for (const p of all[open].values()) { const r = reach(p, w, d)[0]; if (r < d) d = r; } entry = d; if (entry < 4) break; if (s > end) continue;
          cells.push({ w, r: entry - PLAY / 2, touch: order.map(k => [reach(all[k].get(f1), w), reach(all[k].get(f2), w)]) });
        }
      }
      const at = d => { let top = null; for (const c of cells) { if (c.r < d / 2) continue; const hit = c.touch.find(([a, b]) => a[0] <= d / 2 && b[0] <= d / 2); if (!hit || !holds(hit[0][1], hit[1][1], e, side)) continue; const last = c.touch[N - 1], room = Math.min(c.r - d / 2, d / 2 - Math.max(last[0][0], last[1][0]), 6) - Math.abs(dot(c.w, side) - t0) / 50; if (!top || room > top.room) top = { room, w: c.w }; } return top; };
      const fit = []; for (let d = 10; d <= 200; d += 2) if (at(d)) fit.push(d); if (!fit.length) continue;
      if (!best || fit.length > best.fit.length) best = { fit, at, e };
    }
  }
  if (!best) return null; const m = base.pose.matrix, o = [m[12], m[13], m[14]], [a, b, n] = prism(base).ax, inv = w => { const d = add(w, o, -1); return [dot(d, a), dot(d, b), dot(d, n)]; };
  return { min: best.fit[0], max: best.fit.at(-1), plateId: plate.id, at: d => { const c = best.at(d); return c && inv(c.w); } };
}

/** 夾爪往上找到底盤為止的承接設計（手臂、升降…）；它們的馬達決定夾爪能到哪裡。 */
function carriers(work, root, chassisIds) {
  const out = []; for (let m = work.modules.find(q => q.id === root), n = 0; m && n < 20; n++) { const to = m.mount?.to?.module; if (!to) return null; if (chassisIds.includes(to)) return out; m = work.modules.find(q => q.id === to); if (m) out.push(m.id); }
  return null;
}
/** 各夾爪能夾的最大球徑（mm），給卡片與替代建議用；test/prop-check.mjs 會用立體模型重算核對。 */
export const GRIP_MAX = Object.freeze({ 'rack-parallel-gripper': 66, 'compact-parallel-claw': 58, 'block-gear-gripper': 200, 'fused-gear-gripper': 104, 'compact-crab-claw': 132, 'vex-v5-dual-jaw-claw': 86, 'geared-dual-gripper': 86 });
/** 一片板超出 x＝edge 的那一段最低到哪裡；沒有超出回 Infinity。手臂根部留在車上，不能算進籃口的高度。 */
function lowBeyond(p, f, edge) {
  const m = p.pose.matrix; let low = Infinity;
  for (const h of [0, p.geometry.thicknessMm]) for (const loop of p.geometry.outlines) {
    const at = loop.map(q => { const d = [0, 1, 2].map(i => m[i] * q.x + m[4 + i] * q.y + m[8 + i] * h + m[12 + i] - f.o[i]); return [dot(d, f.x), dot(d, f.z)]; });
    at.forEach((a, i) => { const b = at[(i + 1) % at.length]; if (a[0] > edge) low = Math.min(low, a[1]); if (a[0] > edge !== b[0] > edge) low = Math.min(low, a[1] + (b[1] - a[1]) * (edge - a[0]) / (b[0] - a[0])); });
  }
  return low;
}
const wide = () => ({ lo: [Infinity, Infinity, Infinity], hi: [-Infinity, -Infinity, -Infinity] });
/** 整台車：車頭在哪、夾著球的時候球心離地多高、超出車頭多少。沒有夾爪、沒裝上車或算不出來時回 { why }；沒有車體時沒有 car。
 *  rows：每個姿態 { x 球心超出車頭, y, z 球心離地, low 會動的零件最低點離地, ahead 超出車頭的零件最低點離地 }。 */
export function reachOf(work, robot, ballMm) {
  const chassis = groupsOf(work.modules, robot, 'chassis')[0], claw = groupsOf(work.modules, robot, 'gripper')[0], ch = chassis && chassisSpace(work, chassis.ids); if (!ch) return { why: 'chassis' };
  const ranges = motorRanges(work.comps), rest = Object.fromEntries([...ranges].map(([m, [lo, hi]]) => [m, lo <= 0 && hi >= 0 ? 0 : lo])), deckComp = work.comps.find(c => c.id === ch.deck), partOf = (s, id) => s.model.materialParts.find(p => p.partId === id), frameOf = s => ch.decks ? deckFrame(partOf(s, ch.deck)) : seatFrame(partOf(s, ch.deck), deckComp, work.params);
  const first = solidsAt(work, rest); if (!first) return { why: 'unknown' };
  const f = frameOf(first), body = growBox(wide(), first.solids.filter(p => chassis.ids.includes(p.moduleId)), f), car = { ...f, ground: body.lo[2], front: body.hi[0], tip: Math.max(0, growBox(wide(), first.solids, f).hi[0] - body.hi[0]) };   // tip：靜止時機構超出車頭多少
  if (!claw) return { why: 'gripper', car }; const up = carriers(work, claw.root, chassis.ids); if (!up) return { why: 'loose', car };
  const grip = gripOf(work, claw.ids); if (!grip) return { why: 'unknown', car };
  const at = grip.at(ballMm), out = { car, grip: { min: grip.min, max: grip.max }, at, plateId: grip.plateId, rows: [] }; if (!at) return out;
  const moving = new Set([...up, ...claw.ids]);
  for (const c of work.comps) if (moving.has(c.moduleId)) for (const h of [c.p1, c.p2, c.p3, ...(c.holes || []), ...(c.standardBlank?.mountHoles || [])]) if (h?.id) moving.add(`motor:${h.id}`);   // 舵機本體也會先碰到地
  const mine = motorRanges(work.comps.filter(c => up.includes(c.moduleId))), names = [...mine.keys()].filter(m => mine.get(m)[1] > mine.get(m)[0]), N = names.length > 1 ? 7 : 17;
  const shots = names.slice(0, 2).reduce((l, m) => l.flatMap(a => Array.from({ length: N }, (_, i) => ({ ...a, [m]: mine.get(m)[0] + (mine.get(m)[1] - mine.get(m)[0]) * i / (N - 1) }))), [rest]), rows = [];
  for (const angles of shots) {
    const s = solidsAt(work, angles); if (!s) { rows.push(null); continue; }
    const m = partOf(s, grip.plateId).pose.matrix, w = [0, 1, 2].map(i => m[i] * at[0] + m[4 + i] * at[1] + m[8 + i] * at[2] + m[12 + i]), d = add(w, f.o, -1), boxes = s.solids.filter(p => moving.has(p.moduleId)).map(p => growBox(wide(), [p], f)), low = l => l.length ? Math.min(...l.map(b => b.lo[2])) - car.ground : Infinity;
    rows.push({ x: dot(d, f.x) - car.front, y: dot(d, f.y), z: dot(d, f.z) - car.ground, low: low(boxes), ahead: Math.min(...s.solids.filter(p => moving.has(p.moduleId)).map(p => lowBeyond(p, f, car.front + NEAR))) - car.ground });
  }
  // 相鄰兩個姿態之間補 5 點，高度才不會跳一大格。
  rows.forEach((a, i) => { const b = rows[i + 1]; if (!a) return; out.rows.push(a); if (b && (i + 1) % N) for (let k = 1; k < 6; k++) out.rows.push(Object.fromEntries(Object.keys(a).map(q => [q, Number.isFinite(a[q]) && Number.isFinite(b[q]) ? a[q] + (b[q] - a[q]) * k / 6 : Math.min(a[q], b[q])]))); });
  return out;
}
const NEAR = 8, SPARE = 5, up1 = v => Math.ceil(v - 1e-6);   // 籃子靠近車頭的那一面離車頭 8 mm；高過籃口至少 5 mm 才算放得進
/** 把量到的結果說成幾句話。props：{ ballMm, rimMm 籃口離地, openMm 籃口寬 }，沒填的不檢查。回傳 [{ ok, kind, text }]。 */
export function judge(props, reach, { gripper = '', intake = [], names = {} } = {}) {
  const { ballMm: d, rimMm: rim, openMm: open } = props || {}, out = [], say = (ok, kind, text) => out.push({ ok, kind, text }); if (!(d > 0)) return rim > 0 || open > 0 ? [{ ok: null, kind: 'ball', text: '填了球的直徑才能檢查。' }] : out;
  if (open > 0 && open < d + 10) say(false, 'open', `籃口太小：球 ${d} mm，籃口至少要 ${d + 10} mm。`);
  if (reach?.why === 'gripper' && intake.includes('dual-roller-intake')) say(Math.abs(d - 42) <= 1, 'intake', Math.abs(d - 42) <= 1 ? '雙滾輪進料是照直徑 42 mm 的球做的，大小相符。' : `雙滾輪進料是照直徑 42 mm 的球做的，${d} mm 的球要重做滾輪。`);
  else if (reach?.why) say(null, reach.why, { chassis: '選好車體和夾爪後，會自動檢查拿不拿得到。', gripper: '加上夾爪後，會自動檢查拿不拿得到。', loose: '夾爪還沒裝上車，裝好後會自動檢查。', unknown: '這個夾爪算不出能夾多大，請實際試。' }[reach.why]);
  if (!reach?.grip) return out;
  if (!reach.at) { const other = Object.entries(GRIP_MAX).filter(([id, max]) => id !== gripper && max >= d).sort((a, b) => a[1] - b[1]).slice(0, 2).map(([id, max]) => `「${names[id] || id}」（${max} mm）`); say(false, 'grip', d > reach.grip.max ? `夾不住：球 ${d} mm，這支夾爪最大只能夾 ${reach.grip.max} mm。${other.length ? `可以換成${other.join('或')}。` : '現有的夾爪都夾不下。'}` : `夾不住：球 ${d} mm 太小，這支夾爪至少要 ${reach.grip.min} mm。`); return out; }
  say(true, 'grip', `夾得住：這支夾爪最大可夾 ${reach.grip.max} mm 的球。`);
  const r = d / 2, down = reach.rows.filter(q => q.low >= -0.5), lowest = Math.min(...down.map(q => q.z)), gap = up1(lowest - r);
  say(lowest <= r * 1.3, 'pick', lowest <= r * 1.3 ? '拿得到地上的球。' : `拿不到地上的球：夾爪降到最低還高 ${gap} mm。可以把球墊高 ${gap} mm，或換矮一點的車體。`);
  if (!(rim > 0)) return out;
  const height = q => Math.min(q.z - r, q.ahead), over = reach.rows.filter(q => q.x - r >= NEAR), top = Math.max(...over.map(height)), high = Math.max(...reach.rows.map(height));
  if (top >= rim + SPARE) say(true, 'drop', `放得進籃子：最高可放到 ${Math.floor(top)} mm，籃口 ${rim} mm。`);
  else if (high >= rim + SPARE) { const far = Math.max(...reach.rows.filter(q => height(q) >= rim + SPARE).map(q => q.x - r)); say(false, 'drop', `舉得到籃口的高度，但球還在車子上方，要再往前 ${up1(NEAR - far)} mm。把手臂或夾爪往車頭移。`); }
  else say(false, 'drop', `放不進籃子：最高只能放到 ${Math.floor(high)} mm，籃口 ${rim} mm，差 ${up1(rim + SPARE - high)} mm。`);
  return out;
}
/** 最低能夾球的姿態：3D 用它畫地上的球放在哪裡。 */
export const lowestOf = (reach, r = 0) => reach?.rows?.filter(q => q.low >= -0.5).sort((a, b) => Math.abs(a.z - r) - Math.abs(b.z - r))[0] || null;   // r：球半徑，球放在地上時球心的高度

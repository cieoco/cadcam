/** 我的機器人的空間資料：把作品裡的各組機構、電控選擇與底盤換成 space.js 的方塊。純資料，無 DOM。
 *  存檔：robot.space = { place:{ 根設計 id 或 board-<板子>：{zone,x,y,turn,auto} }, lock:{cols,rows,wall}, layerMm, tight }。 */
import { solidsAt, poses, motorRanges } from './seat-rule.js';
import { hostPlates } from './my-robot-join.js';
import { FUNCTIONS, functionById, groupsOf, sourceEntry } from './my-robot.js';
import { cardOf, defaultZone, seatFrame, growBox } from './module-card.js';
import { MODULE_CARDS } from './module-card-data.js';
import { boardInfo, boardsFor } from './electronics.js';
import { boxChassis, placeItem, planSpace, wristBoxes, CHASSIS_RANGE, FITTED } from './space.js';

const cache = new Map();   // 同一組零件只算一次；零件、尺寸或孔改了就重算
export function liveCard(work, ids, opts) {
  const mine = new Set(ids), comps = work.comps.filter(c => mine.has(c.moduleId)), key = JSON.stringify([opts, comps, work.modules.filter(m => mine.has(m.id)), Object.fromEntries(Object.entries(work.params).filter(([k]) => comps.some(c => Object.values(c).includes(k))))]);
  if (!cache.has(key)) { if (cache.size > 40) cache.clear(); cache.set(key, cardOf(work, ids, opts)); }
  return cache.get(key);
}
/** 外包側板底盤的孔數，由零件讀回；不是這種底盤回 null。 */
export function boxSpec(work, ids) {
  const comps = work.comps.filter(c => ids.includes(c.moduleId)), holes = (c, k) => Math.round(work.params[c[k]] / 8) + 1, flat = comps.filter(c => /^雙層車架水平板/.test(c.name || '')), side = comps.filter(c => /^外包 TT 輪架側板/.test(c.name || ''));
  if (ids.length !== 4 || flat.length !== 2 || side.length !== 2) return null;
  const spec = { cols: holes(flat[0], 'gParam'), rows: holes(flat[0], 'r1Param'), wall: holes(side[0], 'r1Param') };
  return Object.entries(CHASSIS_RANGE).every(([k, [lo, hi]]) => spec[k] >= lo && spec[k] <= hi) && holes(side[0], 'gParam') === spec.cols ? spec : null;
}
/** 任意底盤的空間，由立體模型量出；頂板是最高的水平標準板。沒有頂板回 null。 */
export function chassisSpace(work, ids) {
  const deck = hostPlates(work, ids, 'chassis')[0]; if (!deck) return null;
  const own = { ...work, comps: work.comps.filter(c => ids.includes(c.moduleId)), modules: work.modules.filter(m => ids.includes(m.id)) }, s = solidsAt(own, poses(motorRanges(own.comps))[0]); if (!s) return null;
  const f = seatFrame(s.model.materialParts.find(p => p.partId === deck.id), deck, work.params), box = p => growBox({ lo: [Infinity, Infinity, Infinity], hi: [-Infinity, -Infinity, -Infinity] }, [p], f), all = s.solids.map(p => [p, box(p)]);
  const whole = growBox(box(s.solids[0]), s.solids, f), ground = whole.lo[2], A = work.params[deck.gParam] + 13, B = work.params[deck.r1Param] + 13, lift = b => ({ lo: [b.lo[0], b.lo[1], b.lo[2] - ground], hi: [b.hi[0], b.hi[1], b.hi[2] - ground] });
  const floor = all.map(([, b]) => b).filter(b => b.hi[2] < -10 && b.hi[2] - b.lo[2] < 6 && b.hi[0] - b.lo[0] > A * 0.7 && b.hi[1] - b.lo[1] > B * 0.7).sort((a, b) => b.hi[2] - a.hi[2])[0];
  const inner = floor ? Math.min(B / 2, ...all.map(([, b]) => b).filter(b => b.lo[2] < -4 && b.hi[2] > floor.hi[2] + 4 && b.hi[0] - b.lo[0] > 15).map(b => Math.min(Math.abs(b.lo[1]), Math.abs(b.hi[1])))) : 0;
  const cabin = floor ? { width: Math.round(inner * 20) / 10, z0: Math.round((floor.hi[2] - ground) * 10) / 10, height: Math.round(-floor.hi[2] * 10) / 10 } : { width: 0, z0: 0, height: 0 };
  return { spec: boxSpec(work, ids), resizable: !!boxSpec(work, ids), A, B, deckZ: Math.round((3 - ground) * 10) / 10, wallMm: boxSpec(work, ids) ? 3 : 0, cabin, box: lift(whole), deck: deck.id };
}
/** 讀出整台的空間項目。 */
export function readSpace(work, robot) {
  const fns = Object.keys(robot.slots), saved = robot.space?.place || {}, items = [], at = (key, zone) => { const p = saved[key] || {}; return { zone: p.zone || zone, ...(Number.isFinite(p.x) && Number.isFinite(p.y) ? { x: p.x, y: p.y } : {}), ...(Number.isFinite(p.turn) ? { turn: p.turn } : {}), ...(p.auto ? { auto: true } : {}) }; };
  const chassis = groupsOf(work.modules, robot, 'chassis')[0] || null, need = { chassis: 0, motors: 0, servos: 0 }, skipped = [];
  const ch = chassis && chassisSpace(work, chassis.ids), base = chassis && liveCard(work, chassis.ids, { zone: 'chassis' });
  if (base) { need.chassis = base.motors; need.servos += base.servos; }
  for (const f of FUNCTIONS) if (f.id !== 'chassis') for (const g of groupsOf(work.modules, robot, f.id)) {
    const entry = g.ids.map(id => sourceEntry(work.modules.find(m => m.id === id))).find(Boolean), spot = at(g.root, defaultZone(f.id, fns) || 'deck'), moduleId = entry?.id || '';
    const card = liveCard(work, g.ids, { moduleId, zone: spot.zone }); if (!card) { skipped.push(g.name); continue; }
    need.motors += card.motors; need.servos += card.servos;
    items.push({ key: g.root, ids: g.ids, fn: f.id, label: g.name, moduleId, card, ...spot, ...(isFitted(work, g, moduleId) ? { fitted: true } : {}) });
  }
  const arm = items.find(i => i.fn === 'arm');
  for (const i of items) if (i.zone === 'wrist') { const b = arm && wristBoxes(arm.card, i.card); if (b) Object.assign(i, { on: arm.key, card: { ...i.card, ...b, cg: null } }); else i.zone = 'front'; }
  const e = robot.electronics, unplaced = [];
  if (e && 'electronics' in robot.slots) for (const id of boardsFor(e, need)) { const board = boardInfo(id, e); if (board.unknown) { unplaced.push(board); continue; } items.push({ key: `board-${id}`, fn: 'electronics', label: board.name, board, ...at(`board-${id}`, 'cabin') }); }
  return { items, chassis, ch, chassisCard: base, need, unplaced, skipped };
}
// 目錄裡的雙滾輪進料：車頭用可調座板的版本。已改過尺寸或零件的，照一般機構處理。
const isFitted = (work, g, moduleId) => moduleId === FITTED && g.ids.length === 1;
/** 整台的配置。現在的底盤與位置放得下就維持不動；放不下才重排自動排的項目，再不行才改底盤尺寸。 */
export function planRobot(work, robot, read = readSpace(work, robot)) {
  const { ch, items } = read; if (!ch) return { ...read, plan: null };
  const s = robot.space || {}, limit = work.sizeLimit || null, loose = items.map(({ auto, x, y, turn, ...i }) => auto ? i : { ...i, x, y, turn }), lock = ch.resizable ? s.lock || null : null, base = { limit, layerMm: s.layerMm || 0 };
  const good = p => p.ok && !p.issues.length, here = v => planSpace(v, { limit, ...(ch.resizable ? { lock: lock || ch.spec } : { fixed: ch }) });
  let plan = here(items); const again = good(plan) ? plan : here(loose); if (!good(plan) && (good(again) || again.ok >= plan.ok && again.issues.length < plan.issues.length)) plan = again;
  if (ch.resizable && !lock && (!good(plan) || s.tight || ch.cabin.height < base.layerMm)) {
    const next = planSpace(loose, base); if (s.tight || ch.cabin.height < base.layerMm || good(next) || !plan.ok || next.ok && next.issues.length < plan.issues.length) plan = next;
  }
  const same = ch.spec && plan.spec && ['cols', 'rows', 'wall'].every(k => ch.spec[k] === plan.spec[k]);
  return { ...read, plan, resize: ch.resizable && !same ? { from: ch.spec, to: plan.spec } : null };
}
/** 把算好的位置寫回存檔格式：自動排的標 auto，下次有需要才會移動。 */
export function placeOf(plan, saved = {}) {
  return Object.fromEntries(plan.items.map(i => { const old = saved[i.key], own = old && !old.auto && Number.isFinite(old.x); return [i.key, { zone: i.zone, ...(i.fitted || i.on ? {} : { x: i.x, y: i.y, ...(Number.isFinite(i.turn) ? { turn: i.turn } : {}), ...(own ? {} : { auto: true }) }) }]; }));
}
export { boxChassis, placeItem, MODULE_CARDS, functionById };

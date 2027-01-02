/** 我的機器人的空間資料：把作品裡的各組機構、電控選擇與底盤換成 space.js 的方塊。純資料，無 DOM。
 *  存檔：robot.space = { place:{ 根設計 id 或 board-<板子>：{zone,x,y,turn,auto,hold,wait} }（機構的 turn：0 朝車頭、1 左、2 車尾、3 右；wait＝還沒確認位置）, lock:{cols,rows,wall}, layerMm, built, grow:{cols,rows,key}, drilled:[{part,holes}], boards:[{id,part,x,y,w,h}] }。grow＝組立接不上時加大過的下限。 */
import { solidsAt, poses, motorRanges, RULE } from './seat-rule.js';
import { hostPlates } from './my-robot-join.js';
import { deckCentre, deckFrame, decksOf, wallSeat, DECK_GRID } from '../blocks3d/mecanum-solids.js';
import { FUNCTIONS, functionById, groupsOf, sourceEntry } from './my-robot.js';
import { cardOf, defaultZone, seatFrame, growBox, cannotMount, OWN_UPRIGHT, OWN_FLAT, tooLow, hangsFrom, turnBox, turnCard } from './module-card.js';
import { MODULE_CARDS } from './module-card-data.js';
import { boardInfo, boardsFor, layoutBoard, turned } from './electronics.js';
import { boardById } from './board-specs.js';
import { ON, carry, carryPlace } from './board-carry.js';
import { keepHolds } from './align.js';
import { boxChassis, placeItem, planSpace, wristBoxes, CHASSIS_RANGE, FITTED, doubleProblem } from './space.js';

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
// 不靠名稱或原始 id 辨識，加入機器人時共用設計與馬達均會重新編號。
export function doubleSpec(work, ids) {
  if (ids.length !== 4) return null;
  const parts = work.comps.filter(c => ids.includes(c.moduleId)), plates = parts.filter(c => c.standardBlank?.kind === 'plate' && c.standardBlank.drill === 'all');
  const wheels = parts.filter(c => c.motorType === 'tt' && c.wheelWidthMm === 15 && c.diameterMm === 65);
  if (parts.length !== 8 || plates.length !== 4 || wheels.length !== 4) return null;
  const sides = plates.filter(c => wheels.some(w => w.moduleId === c.moduleId)), flats = plates.filter(c => !sides.includes(c));
  if (sides.length !== 2) return null;
  const p = work.params, length = p[flats[0].gParam], width = p[flats[0].r1Param];
  const spec = { kind: 'double', cols: length / 8 + 1, rows: width / 8 + 1, wall: 5 };
  if (doubleProblem(spec) || plates.some(c => p[c.gParam] !== length || p[c.r1Param] !== (sides.includes(c) ? 32 : width))) return null;
  for (const c of sides) {
    const sel = work.modules.find(m => m.id === c.moduleId)?.mount?.face?.selection;
    if (sel?.fastener?.setCount !== 3 || sel.faceRelations?.[0]?.offsetMm !== -10) return null;
    for (const u of [16, length - 16]) {
      const hole = [...c.holes, ...(c.standardBlank.mountHoles || [])].find(h => h.u === u && h.v === 16);   // 畫面會把馬達佔用的孔移到 mountHoles
      if (!hole || !wheels.some(w => w.motorMount?.frameBody === c.id && w.motorMount.center === hole.id)) return null;
    }
  }
  return spec;
}
/** 任意底盤的空間，由立體模型量出；頂板是最高的水平標準板。沒有頂板回 null。 */
export function chassisSpace(work, ids) {
  const deck = hostPlates(work, ids, 'chassis')[0]; if (!deck) return null;
  const own = { ...work, comps: work.comps.filter(c => ids.includes(c.moduleId)), modules: work.modules.filter(m => ids.includes(m.id)) }, s = solidsAt(own, poses(motorRanges(own.comps))[0]); if (!s) return null;
  const decks = decksOf(own.comps), f = decks.length ? deckFrame(s.model.materialParts.find(p => p.partId === deck.id)) : seatFrame(s.model.materialParts.find(p => p.partId === deck.id), deck, work.params), box = p => growBox({ lo: [Infinity, Infinity, Infinity], hi: [-Infinity, -Infinity, -Infinity] }, [p], f), all = s.solids.map(p => [p, box(p)]);
  const whole = growBox(box(s.solids[0]), s.solids, f), ground = whole.lo[2];
  // 麥輪底盤：前、後兩片橫板，中間是原本放電控板的開口（兩支橫管之間 76 × 132 mm）。
  if (decks.length) return { spec: null, resizable: false, A: 278, B: 208.2, deckZ: Math.round((2 - ground) * 10) / 10, wallMm: 0, cabin: { width: 132, length: 76, z0: Math.round((-26 - ground) * 10) / 10, height: 28 }, box: { lo: [whole.lo[0], whole.lo[1], 0], hi: [whole.hi[0], whole.hi[1], whole.hi[2] - ground] }, deck: deck.id, floor: null, decks: decks.map(c => ({ id: c.id, ...deckCentre(c) })) };
  const A = work.params[deck.gParam] + 13, B = work.params[deck.r1Param] + 13, lift = b => ({ lo: [b.lo[0], b.lo[1], b.lo[2] - ground], hi: [b.hi[0], b.hi[1], b.hi[2] - ground] });
  const floor = all.filter(([p]) => work.comps.some(c => c.id === p.partId && c.standardBlank?.kind === 'plate')).map(([p, b]) => ({ ...b, id: p.partId })).filter(b => b.hi[2] < -10 && b.hi[2] - b.lo[2] < 6 && b.hi[0] - b.lo[0] > A * 0.7 && b.hi[1] - b.lo[1] > B * 0.7).sort((a, b) => b.hi[2] - a.hi[2])[0];
  const inner = floor ? Math.min(B / 2, ...all.map(([, b]) => b).filter(b => b.lo[2] < -4 && b.hi[2] > floor.hi[2] + 4 && b.hi[0] - b.lo[0] > 15).map(b => Math.min(Math.abs(b.lo[1]), Math.abs(b.hi[1])))) : 0;
  const cabin = floor ? { width: Math.round(inner * 20) / 10, z0: Math.round((floor.hi[2] - ground) * 10) / 10, height: Math.round(-floor.hi[2] * 10) / 10 } : { width: 0, z0: 0, height: 0 };
  const spec = boxSpec(work, ids) || doubleSpec(work, ids);
  return { spec, resizable: !!spec, A, B, deckZ: Math.round((3 - ground) * 10) / 10, wallMm: spec && !spec.kind ? 3 : 0, cabin, box: lift(whole), deck: deck.id, floor: floor?.id || null };
}
/** 接合處在座板中心的位置；沒接上回 null。 */
export function seatedAt(work, id) {
  const mount = work.modules.find(m => m.id === id)?.mount, s = mount?.face?.selection; if (!s) return null;
  const part = work.modules.find(m => m.id === mount.to?.module)?.outputs?.find(o => o.id === mount.to.output)?.body?.id, deck = decksOf(work.comps).find(c => c.id === part);
  if (deck) return { x: s.offsetU + 96 * deck.boxPanel.chassisDeck, y: s.offsetV - 0.4 * deck.boxPanel.chassisDeck };
  if (!s.faceRelations) return { x: s.offsetU, y: s.offsetV };
  const c = s.faceRelations.filter(r => r.kind === 'center'), of = (a, b) => { const r = c.find(q => q.hostFaces.includes(a)); return r ? (r.hostFaces[0] === a ? 1 : -1) * r.offsetMm : 0; }; return { x: of('right'), y: of('front') };
}
/** 讀出整台的空間項目。 */
export function readSpace(work, robot) {
  const fns = Object.keys(robot.slots), saved = robot.space?.place || {}, items = [], at = (key, zone) => { const p = saved[key] || {}; return { zone: p.zone || zone, ...(Number.isFinite(p.x) && Number.isFinite(p.y) ? { x: p.x, y: p.y } : {}), ...(Number.isFinite(p.z) ? { z: p.z } : {}), ...(Number.isFinite(p.turn) ? { turn: p.turn } : {}), ...(p.stand > 0 ? { stand: p.stand } : {}), ...(p.hold ? { hold: p.hold } : {}), ...(p.auto ? { auto: true } : {}) }; };
  const chassis = groupsOf(work.modules, robot, 'chassis')[0] || null, need = { chassis: 0, motors: 0, servos: 0 }, skipped = [], waiting = [];
  const ch = chassis && chassisSpace(work, chassis.ids), base = chassis && liveCard(work, chassis.ids, { zone: 'chassis' });
  if (base) { need.chassis = base.motors; need.servos += base.servos; }
  for (const f of FUNCTIONS) if (f.id !== 'chassis') for (const g of groupsOf(work.modules, robot, f.id)) {
    if (/^tray-/.test(work.modules.find(m => m.id === g.root)?.source || '')) continue;   // 轉接托板跟著它的板子，不另外排
    if (saved[g.root]?.wait) { waiting.push(g.root); continue; }   // 還在等使用者確認位置：先不排
    const host = work.modules.find(m => m.id === g.root)?.mount?.to?.module, now = chassis?.ids.includes(host) ? seatedAt(work, g.root) : null, entry = g.ids.map(id => sourceEntry(work.modules.find(m => m.id === id))).find(Boolean), spot = { ...at(g.root, defaultZone(f.id, fns, entry?.id) || 'deck'), ...(now && !saved[g.root] ? { ...now, auto: true } : {}) }, own = work.modules.find(m => m.id === g.root)?.source === SEAT_SOURCE, made = g.ids.map(id => work.modules.find(m => m.id === id)?.source).find(q => q === OWN_UPRIGHT || q === OWN_FLAT), moduleId = entry?.id || (made ? made === OWN_UPRIGHT && spot.zone !== 'wrist' ? made : '' : !own && spot.zone !== 'wrist' && tooLow(liveCard(work, g.ids, { moduleId: '', zone: spot.zone })) ? OWN_UPRIGHT : '');
    if (spot.zone === 'wrist') delete spot.turn; const card = turnCard(liveCard(work, g.ids, { moduleId: own ? '' : moduleId, zone: spot.zone }), spot.turn); if (!card) { skipped.push(g.name); continue; }
    // 懸伸座板往車頭讓出立板位置。直立長軸的另一片座板在負 y，將小底座往正 y 移。
    if (ch?.decks && !Number.isFinite(spot.x) && !spot.turn && spot.zone !== 'wrist') {
      const front = Math.max(...ch.decks.map(d => d.x)), rear = Math.min(...ch.decks.map(d => d.x));
      const pitch = RULE.pitchMm, limit = (DECK_GRID.rows - 3) * pitch / 2;
      if (card.shelf && f.id === 'intake') Object.assign(spot, { x: front + (DECK_GRID.cols - 1) * pitch / 2, y: 0 });
      if (own && f.id === 'shooter' && Number.isFinite(card.axleY))
        Object.assign(spot, { x: rear, y: Math.max(-limit, Math.min(limit, Math.round(-card.axleY / pitch) * pitch)) });
    }
    need.motors += card.motors; need.servos += card.servos;
    items.push({ key: g.root, ids: g.ids, fn: f.id, label: g.name, moduleId, card, ...(own ? { seated: true } : {}), ...spot, ...(ch?.resizable && !ch.spec.kind && isFitted(work, g, moduleId) ? { fitted: true } : {}), ...((ch?.decks || ch?.spec?.kind === 'double') && moduleId === FITTED ? { alone: '要夾在「外包側板底盤」的兩片側板之間；這台底盤請改用「收放滾輪進料」' } : cannotMount(moduleId, spot.zone) ? { alone: cannotMount(moduleId, spot.zone) } : {}) });
  }
  const arm = items.find(i => i.fn === 'arm');
  if (!arm && waiting.some(k => groupsOf(work.modules, robot, 'arm').some(g => g.root === k))) for (const i of items.filter(k => k.zone === 'wrist')) { items.splice(items.indexOf(i), 1); waiting.push(i.key); }   // 手臂還沒確認：夾爪也先等
  for (const i of items) if (i.zone === 'wrist') { const b = arm && wristBoxes(arm.card, i.card, hangsFrom(arm.moduleId, i.moduleId)); if (b) Object.assign(i, { on: arm.key, card: { ...i.card, ...b, cg: null } }); else i.zone = 'front'; }
  const e = robot.electronics, unplaced = [], carried = [], lost = [];
  if (e && 'electronics' in robot.slots) for (const id of boardsFor(e, need)) {
    let board = boardInfo(id, e); if (board.unknown && ch?.decks && id.startsWith('host')) board = { ...board, w: 60, h: 40, estimated: true, unknown: false };   // 立板上先留 60 × 40 的位置
    if (board.unknown) { unplaced.push(board); continue; }
    const onto = saved[`board-${id}`];
    if (onto?.zone === ON) {   // 裝在機構上：占的空間算進那個機構，不再另外排
      const host = items.find(i => i.fn === onto.host && canCarry(i)), done = host && carried.filter(c => c.hostKey === host.key).map(c => c.box), got = host && carry(work, host, board, onto, done), spot = got?.spot;
      if (spot) { host.card = { ...host.card, extra: [...host.card.extra || [], turnBox(spot.box, host.turn)] }; carried.push({ key: `board-${id}`, fn: 'electronics', label: board.name, board: { ...board, standMm: got.stand }, zone: ON, host: onto.host, hostKey: host.key, hostName: host.label, ...spot, custom: onto.stand > 0, auto: !Number.isFinite(onto.a) || !!onto.auto, spots: got.spots, taken: done }); continue; }
      lost.push({ key: `board-${id}`, label: board.name, host: onto.host, hostName: host?.label || '' });
    }
    // 整疊要 59 mm 淨高；車頭進料要貼地，車艙不能加高，所以疊馬達盾板的板子改放頂板。
    if (board.clearMm && robot.space?.layerMm > 0) board = { ...board, clearMm: robot.space.layerMm };
    const tall = !ch?.decks && (ch?.spec?.kind === 'double' || items.some(i => i.fitted)) && (board.heightMm > 0 ? board.heightMm + board.standMm : board.clearMm) > (ch?.spec?.kind === 'double' ? 45 : 39);
    let spot = at(onto?.zone === ON ? '' : `board-${id}`, ch?.decks ? deckZone(ch, e, id, board) : tall ? 'deck' : 'cabin'); if (tall && spot.auto && spot.zone === 'cabin') spot = { zone: 'deck' };
    if (spot.stand) board = { ...board, standMm: spot.stand, clearMm: board.clearMm && board.clearMm + Math.max(0, spot.stand - board.standMm) };   // 自訂銅柱：墊高多少，艙內就多要多少
    items.push({ key: `board-${id}`, fn: 'electronics', label: board.name, board: ch?.decks && ['cabin', 'sideL', 'sideR'].includes(spot.zone) ? board : layoutBoard(board, !!ch?.decks), ...spot });
  }
  return { items, chassis, built: robot.space?.built ?? items.some(i => chassis?.ids.includes(work.modules.find(m => m.id === i.key)?.mount?.to?.module)), ch, chassisCard: base, need, unplaced, skipped, carried, lost, waiting };
}
/** 可以帶著 Blockly 板的機構：直接裝在底盤上的；手臂末端的夾爪改裝在手臂上。 */
export const canCarry = i => !i.board && !i.on && !i.fitted && !i.alone && !!i.card;
/** 直立機構裝在固定橫板上時，自動配的小底座（robot-assemble.js 產生）。 */
export const SEAT_SOURCE = 'deck-seat';
/** 固定麥輪底盤的預設（使用者 2026-12-28 指定）：主控 R2 在左立板、電源在右立板、底盤控制板在中間，其餘（Blockly 等）在橫板。二板的主控兼管四輪，放中間。 */
const deckZone = (ch, e, id, b) => boardById(id)?.kind === 'battery' ? [0, 1].some(k => wallSeat(turned(b, k))) ? 'sideR' : 'deck' : id === 'r2' || id === 'host-nodemcu' ? 'sideL' : (id === 'drive' || id === 'host-direct') ? 'cabin' : 'deck';
const fitsCabin = (ch, b) => Math.min(b.w, b.h) <= ch.cabin.length && Math.max(b.w, b.h) <= ch.cabin.width;
// 目錄裡的雙滾輪進料：車頭用可調座板的版本。已改過尺寸或零件的，照一般機構處理。
const isFitted = (work, g, moduleId) => moduleId === FITTED && g.ids.length === 1;
/** 加大過的下限只對同一組項目有效；換了機構就重新算。 */
export const growKey = items => items.map(i => i.moduleId || i.key).sort().join('+').slice(0, 40);
/** 整台的配置。底盤是動態的：由機構與電控算出至少需要多大，預設照最小尺寸做（使用者 2026-12-28 指示）。
 *  已經組立過的車（space.built）還放得下就維持不動，另外回報最小尺寸 least，讓使用者決定要不要縮小。 */
export function planRobot(work, robot, read = readSpace(work, robot)) {
  const { ch, items } = read; if (!ch) return { ...read, plan: null };
  const double = ch.spec?.kind === 'double', s = robot.space || {}, limit = work.sizeLimit || null;
  const base = { limit, kind: ch.spec?.kind, layerMm: double ? 0 : s.layerMm || 0 };
  const loose = items.map(({ auto, x, y, z, turn, ...i }) => auto ? i : { ...i, x, y, z, turn });
  let lock = ch.resizable && s.lock || null;
  if (lock && double) lock = { ...lock, kind: 'double', wall: 5 };
  else if (lock?.kind === 'double') lock = null;
  const problem = double && lock && doubleProblem(lock);
  if (problem) {
    const plan = planSpace(items, { fixed: ch, limit });
    plan.ok = false;
    plan.issues.push({ kind: 'size', keys: [], level: 'error', text: problem });
    return { ...read, plan, problem };
  }
  const good = p => p.ok && !p.issues.length, here = v => planSpace(v, { limit, ...(ch.resizable ? { lock: lock || ch.spec } : { fixed: ch }) });
  const least = ch.resizable ? planSpace(loose, { ...base, ...(s.grow?.key === growKey(items) ? { atLeast: s.grow } : {}) }) : null;
  let plan;
  if (ch.resizable && !lock && !read.built && (!double || s.built === false)) plan = least;
  else {
    plan = here(items); const again = good(plan) ? plan : here(loose); if (!good(plan) && (good(again) || again.ok >= plan.ok && again.issues.length < plan.issues.length)) plan = again;
    if (least && !lock && (!good(plan) || ch.cabin.height < base.layerMm) && (ch.cabin.height < base.layerMm || good(least) || !plan.ok || least.ok && least.issues.length < plan.issues.length)) {
      plan = double ? planSpace(loose, { ...base, atLeast: ch.spec }) : least;
    }
  }
  const same = ch.spec && plan.spec && ['cols', 'rows', 'wall'].every(k => ch.spec[k] === plan.spec[k]);
  if (plan) { plan = keepHolds(plan, limit); plan.carried = read.carried || []; }   // 記住的對齊：車體變大或對象搬走後跟著走
  return { ...read, plan, least, resize: ch.resizable && !same ? { from: ch.spec, to: plan.spec } : null };
}
/** 把算好的位置寫回存檔格式：自動排的標 auto，下次有需要才會移動。 */
export function placeOf(plan, saved = {}) {
  return Object.fromEntries([...Object.entries(saved).filter(([, p]) => p?.wait), ...(plan.carried || []).map(i => [i.key, carryPlace(i)]), ...plan.items.map(i => { const old = saved[i.key], own = old && !old.auto && Number.isFinite(old.x); return [i.key, { zone: i.zone, ...(i.fitted || i.on ? {} : { x: i.x, y: i.y, ...(Number.isFinite(i.z) ? { z: i.z } : {}), ...(Number.isFinite(i.turn) ? { turn: i.turn } : {}), ...(i.stand ? { stand: i.stand } : {}), ...(i.hold ? { hold: i.hold } : {}), ...(own ? {} : { auto: true }) }) }]; })]);
}
export { boxChassis, placeItem, MODULE_CARDS, functionById };

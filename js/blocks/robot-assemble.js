/** 依空間配置組立整台（docs/SDD-ROBOT-MODULE-SPACE.md 第 4、5 節）：需要時重建底盤、鑽電控板的固定孔、把每個機構裝在選定的位置。
 *  不改輸入；位置沒變、還接得好好的機構原封不動。純資料，無 DOM，用到才載入。 */
import { buildRecipe, saveWork, closeWork } from './work-builder.js';
import { chassisRecipe, intakeRecipe, plateMm } from './machines/ball-car.js';
import { signature } from './machines/car-plan.js';
import { compositeToTemplate, instantiateComposite, instantiateTemplate } from './module-operations.js';
import { normalizeSnapshot } from './schema.js';
import { prepareMotorParts, readStoredProject } from './project-envelope.js';
import { buildFaceCandidate } from './face-candidate.js';
import { joinBySeat, quartersFor, seatable, motorRanges, motionIssue, jointsHold, solidsAt, poses, takeOff, twins, templateWork } from './seat-rule.js';
import { hostPlates, joinGroup, release, riders, wayText } from './my-robot-join.js';
import { placeAside } from './my-robot-place.js';
import { renameHolds } from './align.js';
import { groupsOf, assign, functionById } from './my-robot.js';
import { postureFor, forwardOf, seatFrame } from './module-card.js';
import { seatBoard, trayRecipe, turned } from './electronics.js';
import { boardById } from './board-specs.js';
import { ON, carry, carryHeading, carryHits, carryPlace } from './board-carry.js';
import { CHASSIS_RANGE, FITTED, wristBoxes } from './space.js';
import { boxSpec, chassisSpace, growKey, planRobot, placeOf, readSpace, seatedAt, SEAT_SOURCE } from './robot-space.js';

export const FRONT_MARK = '，長邊右端為車頭';
const P = 8, clone = v => structuredClone(v), built = new Map(), NEAR = 8.01;
export async function template(key, recipe) {
  if (!built.has(key)) {
    const r = await buildRecipe({ recipe: { thicknessMm: 3, ...recipe }, check: false }); if (!r.ok) throw Error(r.message || '無法產生零件。');
    const raw = saveWork({ workId: r.workId }).payload; closeWork(r.workId); await prepareMotorParts(raw);
    const w = normalizeSnapshot(readStoredProject(raw)); built.set(key, { t: compositeToTemplate(w.comps, w.modules, w.params, w.modules.find(m => !m.mount).id), fabrication: w.fabrication });
  }
  return clone(built.get(key));
}
export const chassisTemplate = async spec => { const { names, ...r } = chassisRecipe(spec); return (await template(`box-${spec.cols}-${spec.rows}-${spec.wall}`, { ...r, name: '外包側板底盤', source: 'four-wheel-box-chassis' })).t; };
const reach = c => Math.ceil((c * P / 2 + 4 + 3 + 6.5) / P);
const intakeTemplate = async cells => (await template(`intake-${cells}`, { ...intakeRecipe({ cells, margin: 1, rear: reach(cells) + 3, front: 3 }), name: '雙滾輪進料', source: FITTED, assembly: [{ place: '雙滾輪進料', as: '前置進料', plane: 'xy' }] })).t;

/** 把範本加進作品。回傳 { work, ids }。 */
export function insert({ topo, ...work }, t, place = { x: 0, y: 0 }) {   // topo：前一次接合留下的舊尺寸表，不能帶著走
  const tokens = new Set(work.modules.map(m => m.id)); JSON.stringify(work.comps, (k, v) => { if (k === 'id' && typeof v === 'string') tokens.add(v); return v; }); Object.keys(work.params).forEach(k => tokens.add(k));
  const ctx = { counter: Number(work.counter) || 0, existingTokens: tokens, usedMotorIds: [...motorRanges(work.comps).keys()], place }, one = t.kind !== 'blocks-composite', r = one ? instantiateTemplate(t, ctx) : instantiateComposite(t, ctx), mods = one ? [r.module] : r.modules, ids = mods.map(m => m.id);
  return { ids, work: { ...work, comps: [...work.comps, ...r.comps], modules: [...work.modules, ...mods], params: { ...work.params, ...r.params }, counter: r.counter, assemblyMembers: [...(work.assemblyMembers || []), ...ids] } };
}
export const swapSlot = (robot, fn, old, ids) => { const next = assign(assign(robot, null, old), fn, ids), place = structuredClone(next.space?.place || {}); if (place[old[0]]) { place[ids[0]] = place[old[0]]; delete place[old[0]]; renameHolds(place, old[0], ids[0]); } return { ...next, space: { ...next.space, place } }; };
export const setDrill = (work, rows, on) => { let comps = work.comps; for (const { part, holes } of rows) { const plate = comps.find(c => c.id === part); if (!plate) continue; const all = twins({ ...work, comps }, plate); comps = comps.map(c => all.has(c.id) ? { ...c, holes: c.holes.map(h => { if (!holes.some(([u, v]) => Math.abs(h.u - u) < 1e-6 && Math.abs(h.v - v) < 1e-6)) return h; const { manufactured, ...rest } = h; return on ? { ...h, manufactured: true } : rest; }) } : c); } return comps === work.comps ? work : { ...work, comps }; };
/** 只帶已接在底盤上的設計與這一組去接合：還沒裝的機構可能暫時疊在同一處，不能算互撞。run 回傳 { ok, work }，結果併回整件作品。 */
async function among(work, base, ids, run) {
  const stay = new Set([...familyOf(work.modules, base), ...ids]), out = work.modules.filter(m => !stay.has(m.id)), pick = f => ({ ...work, comps: work.comps.filter(c => f(c.moduleId)), modules: work.modules.filter(m => f(m.id)), assemblyMembers: [...stay] });
  const r = await run(out.length ? pick(id => stay.has(id)) : work); if (!r.work || !out.length) return r;
  const comps = new Map(r.work.comps.map(c => [c.id, c])), modules = new Map(r.work.modules.map(m => [m.id, m]));
  return { ...r, work: { ...r.work, comps: work.comps.map(c => comps.get(c.id) || c), modules: work.modules.map(m => modules.get(m.id) || m), assemblyMembers: work.assemblyMembers } };
}
const familyOf = (modules, ids) => { const out = new Set(ids); for (let n = -1; n !== out.size;) { n = out.size; for (const m of modules) if (out.has(m.mount?.to?.module)) out.add(m.id); } return [...out]; };

/** 換底盤尺寸：先放下上面的機構，換成新尺寸，再由呼叫端裝回去。已逐片改過的底盤不重算。 */
async function resizeChassis(work, robot, chassis, spec) {
  let next = setDrill(work, robot.space?.drilled || [], false);
  for (const id of riders(next.modules, chassis.ids)) { next = release(next, id); if (!next) return { ok: false, reason: '有機構無法從底盤拆下。' }; }
  const now = boxSpec(next, chassis.ids), own = compositeToTemplate(next.comps, next.modules, next.params, chassis.root);
  if (!now || signature(own) !== signature(await chassisTemplate(now))) return { ok: false, reason: '底盤已逐片改過，不自動改尺寸，以免蓋掉您的修改。' };
  const stock = next.fabrication?.cnc?.stockThicknessMm; if (stock && stock !== 3) return { ok: false, reason: `作品板厚是 ${stock} mm，底盤只會用 3 mm 重算。` };
  const root = next.comps.find(c => c.moduleId === chassis.root), place = { x: root.p1.x, y: root.p1.y }, added = insert(takeOff(next, chassis.ids), await chassisTemplate(spec), place);
  return { ok: true, work: added.work, robot: { ...swapSlot(robot, 'chassis', chassis.ids, added.ids), space: { ...robot.space, drilled: undefined } } };
}
/** 板子轉 turn 個直角後，它的右（u）與上（v）在那片板座標裡的方向；側面、翻面時由 map 換算。只供 3D 畫板面。 */
const heading = (turn, map = p => p) => { const d = [[1, 0], [0, 1], [-1, 0], [0, -1]], k = ((turn || 0) % 4 + 4) % 4; return { u: map(d[k]), v: map(d[(k + 1) % 4]) }; };
/** 頂板中心座標 → 某片水平板的格孔座標（第一孔為原點）；板子可能轉過或翻面。 */
function toPlate(work, ids, deckId, floor) {
  const own = { ...work, comps: work.comps.filter(c => ids.includes(c.moduleId)), modules: work.modules.filter(m => ids.includes(m.id)) }, s = solidsAt(own, poses(motorRanges(own.comps))[0]), part = id => s.model.materialParts.find(p => p.partId === id), f = seatFrame(part(deckId), work.comps.find(c => c.id === deckId), work.params), m = part(floor).pose.matrix;
  return Object.assign(([x, y]) => { const d = [0, 1, 2].map(i => f.o[i] + f.x[i] * x + f.y[i] * y - m[12 + i]); return [0, 1].map(k => Math.round((d[0] * m[4 * k] + d[1] * m[4 * k + 1] + d[2] * m[4 * k + 2]) * 1e3) / 1e3); }, { up: m[8] * f.z[0] + m[9] * f.z[1] + m[10] * f.z[2] > 0 });
}
/** 鑽電控板的固定孔；孔距不合的板子加一片轉接托板。 */
async function mountBoards(work, robot, read, plan, said) {
  const old = robot.space?.drilled || [], shown = [], rows = [], keepTrays = new Set(); let next = setDrill(work, old, false), slots = robot;
  const ch = chassisSpace(next, read.chassis.ids);
  for (const i of plan.items.filter(k => k.board)) {
    if (ch.decks && ['cabin', 'sideL', 'sideR'].includes(i.zone)) {   // 原車體的板不列入切割：算出位置與要新鑽的孔，寫進製作包
      const t = turned(i.board, i.turn), side = i.zone === 'sideL' ? 1 : i.zone === 'sideR' ? -1 : 0, where = side ? `${side > 0 ? '左' : '右'}立板外側` : '車體中間的控制板位置', f = v => Math.round(v * 10) / 10;
      if (i.noWall) { said.push(`「${i.label}」在立板上找不到能鑽孔的位置，先不放。`); continue; }
      const spot = ([a, b]) => side ? `前後 ${f(a)}、高 ${f(b + 11)}` : `前後 ${f(a)}、左右 ${f(b)}`, list = q => q.map(spot).join('；'), from = side ? '前後離車體中心、高離立板最下緣' : '前後離車體中心、左右離中線';
      const keep = side ? i.wall.keep : [], drill = side ? i.wall.holes : i.uno ? [] : (t.holes || []).map(p => [i.x - t.w / 2 + p.x, i.y - t.h / 2 + p.y]), spare = side && i.wall.spare;
      const how = !i.board.holes && !i.uno ? '固定孔待量，先留位置' : i.uno ? '用 D1 R32 的固定孔鎖在中間板原有的 4 孔，不用新鑽；' + (i.board.id === 'drive' ? '銅柱至少 15 mm，才會高過旁邊的橫管與多孔梁，整疊高度待量' : `銅柱 ${i.stand || 15} mm`) : [keep.length ? `用原有的 ${keep.length} 個孔（Ø5，M3 加墊圈；mm，${from}）：${list(keep)}` : '', drill.length ? `${spare ? '另一側懸空，建議加鑽' : '要新鑽'} ${drill.length} 個 Ø3.2 孔（mm，${from}）：${list(drill)}` : '', `銅柱 ${i.board.standMm || 8} mm`].filter(Boolean).join('。');
      said.push(`「${i.label}」放在${where}${!i.board.holes && !i.uno ? '，固定孔待量' : i.uno ? '，用原有的 4 孔' : keep.length ? `，用原有的 ${keep.length} 孔` : `，要新鑽 ${drill.length} 孔`}。`);
      shown.push({ id: i.board.id, part: ch.deck, x: i.x - 53 - t.w / 2, w: t.w, h: t.h, ...heading(i.turn, side > 0 ? ([a, b]) => [-a, b] : undefined), note: `${where}，${how}`, ...(i.board.holes || i.uno ? {} : { guess: true }), ...(side ? { side, y: 0, z: i.z - 26 } : { y: i.y + 0.4 - t.h / 2, z: i.uno ? i.board.id === 'drive' ? -6 : (i.stand || 15) - 34 : (i.board.standMm || 8) - 34 }) }); continue;
    }
    const near = ch.decks && [...ch.decks].sort((p, q) => Math.abs(p.x - i.x) - Math.abs(q.x - i.x))[0], plateId = near ? near.id : i.zone === 'cabin' ? ch.floor : ch.deck, plate = next.comps.find(c => c.id === plateId), name = `「${i.label}」`; if (!plate) { said.push(`${name}沒有可以鎖的底板。`); continue; }
    if (i.zone !== 'cabin' && plan.issues.some(q => (q.kind === 'overlap' || q.kind === 'seat') && q.keys.includes(i.key))) { said.push(`${name}在板面上沒有空位，先不鎖；請在「排空間」移開機構。`); continue; }
    if (!i.board.holes) { said.push(`${name}固定孔待量，先只留位置。`); continue; }
    const grid = { cols: Math.round(next.params[plate.gParam] / P) + 1, rows: Math.round(next.params[plate.r1Param] / P) + 1 }, at = near ? null : toPlate(next, read.chassis.ids, ch.deck, plateId), tray = trayRecipe(i.board.id, !!ch.decks);
    const show = root => { const own = next.comps.find(c => c.moduleId === root && c.standardBlank?.kind === 'plate'), info = boardById(i.board.id); shown.push({ id: i.board.id, part: own.id, x: tray.ox, y: tray.oy, w: info.w, h: info.h, ...heading(0) }); };
    if (tray) {
      const source = tray.source, group = groupsOf(next.modules, slots, 'electronics').find(g => next.modules.find(m => m.id === g.root).source === source);
      if (group) { keepTrays.add(group.root); const spot = seatedAt(next, group.root); if (spot && Math.max(Math.abs(spot.x - i.x), Math.abs(spot.y - i.y)) <= NEAR) { show(group.root); continue; } }
      const { feet, cols, rows: n, ox, oy, ...recipe } = tray, t = (await template(source, recipe)).t;
      if (group) next = takeOff(group.root && next.modules.find(m => m.id === group.root).mount ? release(next, group.root) : next, group.ids);
      const added = insert(next, t), odd = (i.turn || 0) % 2;
      const r = await among(added.work, read.chassis.ids, added.ids, w => joinBySeat(w, { hostPart: plateId, group: added.ids, posture: 'flat', aim: { at: near ? { x: i.x - near.x, y: i.y - near.y } : { x: i.x, y: i.y }, forward: { a: odd ? 0 : 1, b: odd ? 1 : 0 } } }));
      if (!r.ok) { said.push(`${name}的轉接托板沒裝上：${r.reason}`); continue; }
      next = r.work; keepTrays.add(r.moduleId); slots = assign(group ? assign(slots, null, group.ids) : slots, 'electronics', r.moduleIds); said.push(`${name}用轉接托板固定。`); show(r.moduleId); continue;
    }
    const seat = seatBoard(i.board, { cols: 999, rows: 999 }, { x: 400 * P + ch.A / 2 - 6.5 + i.x, y: 400 * P + ch.B / 2 - 6.5 + i.y }, i.turn), sites = seat.sites.map(([u, v]) => at([u - 400 * P - (ch.A / 2 - 6.5), v - 400 * P - (ch.B / 2 - 6.5)]));
    const has = ([u, v]) => plate.holes.some(h => Math.abs(h.u - u) < 1e-6 && Math.abs(h.v - v) < 1e-6 && u >= 0 && v >= 0 && u <= (grid.cols - 1) * P && v <= (grid.rows - 1) * P);
    if (!sites.every(has)) { said.push(`${name}的固定孔對不到底板的孔格。`); continue; }
    rows.push({ part: plateId, holes: sites }); const [p, q] = [[i.x - seat.w / 2, i.y - seat.h / 2], [i.x + seat.w / 2, i.y + seat.h / 2]].map(at); shown.push({ id: i.board.id, part: plateId, x: Math.min(p[0], q[0]), y: Math.min(p[1], q[1]), w: Math.abs(q[0] - p[0]), h: Math.abs(q[1] - p[1]), ...heading(i.turn, d => { const [o, e] = [at([0, 0]), at(d)]; return [Math.round(e[0] - o[0]), Math.round(e[1] - o[1])]; }), ...(at.up ? {} : { under: true }) }); next = setDrill(next, [rows.at(-1)], true);
  }
  // 換掉電源板後，不再需要的托板拿掉。
  for (const g of groupsOf(next.modules, slots, 'electronics')) if (/^tray-/.test(next.modules.find(m => m.id === g.root).source || '') && !keepTrays.has(g.root)) { next = takeOff(next.modules.find(m => m.id === g.root).mount ? release(next, g.root) : next, g.ids); slots = assign(slots, null, g.ids); }
  if (rows.length) said.push(`${rows.length} 塊板子直接鎖在底盤上，各四顆 M3。`);
  return { work: next, robot: { ...slots, space: { ...slots.space, drilled: rows.length ? rows : undefined, boards: shown.length ? shown.map(b => { const i = plan.items.find(q => q.key === `board-${b.id}`); return i?.stand && !(i.uno && b.id === 'drive') ? { ...b, stand: i.stand } : b; }) : undefined } } };
}
/** 裝在機構上的 Blockly 板：機構都裝好之後，在它自己的板上鑽四個孔。夾爪這時已經在手臂上，會一起避開。放不下的回傳鍵值。 */
function mountCarried(work, robot, plan, said) {
  const rows = [], shown = [], lost = [], place = { ...robot.space.place }, taken = new Map(); let next = work;
  for (const c of plan.carried || []) {
    const now = readSpace(next, { ...robot, electronics: undefined }).items.find(i => i.key === c.hostKey), done = taken.get(c.hostKey) || [], got = now && carry(next, now, { ...boardById(c.key.slice(6)), standMm: c.board.standMm }, { ...c, stand: c.stand }, done), list = got ? [got.spot, ...got.spots.filter(s => done.every(b => [0, 1, 2].some(k => b.lo[k] >= s.box.hi[k] || s.box.lo[k] >= b.hi[k])))].filter(Boolean) : [], spot = list.slice(0, 40).find(s => !carryHits(next, now.ids, s).length && jointsHold(setDrill(next, [{ part: s.part, holes: s.sites }], true)));
    if (!spot) { lost.push(c); continue; }
    taken.set(c.hostKey, [...done, spot.box]); rows.push({ part: spot.part, holes: spot.sites }); next = setDrill(next, [rows.at(-1)], true); place[c.key] = carryPlace({ ...c, ...spot });
    shown.push({ id: c.key.slice(6), part: spot.part, x: spot.x, y: spot.y, w: spot.w, h: spot.h, ...carryHeading(spot), ...(spot.under ? { under: true } : {}), stand: spot.stand, note: `鎖在「${c.hostName}」的${spot.name}（${spot.face}），4 顆 M3，銅柱 ${spot.stand} mm；跟著這個機構一起拆裝` });
    said.push(`「${c.label}」鎖在${functionById(c.host)?.label || '機構'}的${spot.name}上，會跟著一起移動。`);
  }
  if (!rows.length) return { work, robot, lost };
  return { work: next, lost, robot: { ...robot, space: { ...robot.space, place, drilled: [...robot.space.drilled || [], ...rows], boards: [...robot.space.boards || [], ...shown] } } };
}
/** 車頭的雙滾輪進料：座板寬度依底盤推算，翻面鎖在頂板前緣，滾輪垂在車頭前方。 */
async function joinIntake(work, robot, item, cells, deckId, tick, base) {
  const comps = work.comps.filter(c => c.moduleId === item.key), seat = comps.find(c => c.standardBlank?.kind === 'plate'), gear = comps.find(c => c.type === 'gear'), fits = gear?.teeth === 2 * cells && Math.round(work.params[seat?.gParam] / P) + 1 === cells + 3;
  const mounted = work.modules.find(m => m.id === item.key).mount; if (fits && mounted?.to?.module === work.comps.find(c => c.id === deckId).moduleId) return { ok: true, same: true, work, robot };
  let next = mounted ? release(work, item.key) : work, id = item.key;
  if (!fits) {
    const own = compositeToTemplate(next.comps, next.modules, next.params, item.key), stock = [templateWork(await catalogIntake()), templateWork(await intakeTemplate((gear?.teeth || 0) / 2 >= 11 ? gear.teeth / 2 : 12))];
    if (!stock.some(w => signature(own) === signature(compositeToTemplate(w.comps, w.modules, w.params, w.modules[0].id)))) return { ok: false, reason: '這組進料已逐片改過，不自動改座板寬度。' };
    const added = insert(takeOff(next, item.ids), await intakeTemplate(cells)); next = added.work; id = added.ids[0]; robot = swapSlot(robot, 'intake', item.ids, added.ids);
  }
  const plate = next.comps.find(c => c.moduleId === id && c.standardBlank?.kind === 'plate'), deck = next.comps.find(c => c.id === deckId), cols = Math.round(next.params[deck.gParam] / P) + 1, rows = Math.round(next.params[deck.r1Param] / P) + 1, lateral = (rows - (cells + 3)) / 2, rear = reach(cells) + 3;
  const pairs = [0, 24].flatMap(v => [3, cells - 1].map(u => [[(cols - 1) * P - 24 + v, (u + lateral) * P], [u * P, v]]));
  next = { ...next, ...setDrill(next, [{ part: deckId, holes: pairs.map(p => p[0]) }, { part: plate.id, holes: pairs.map(p => p[1]) }], true) };
  const rel = (kind, h, c, offsetMm = 0) => ({ kind, hostFaces: h, childFaces: c, offsetMm });
  const r = await among(next, base, [id], async w => { const c = buildFaceCandidate(w, { childId: id, hostEndpoint: { moduleId: deck.moduleId, partId: deckId }, childEndpoint: { partId: plate.id }, selection: { hostFace: 'top', childFace: 'top', alignU: 0, alignV: 0, offsetU: 0, offsetV: 0, gap: 0, quarterTurns: 0, faceRelations: [rel('mate', ['top'], ['top']), rel('flush', ['right'], ['front'], plateMm(rear + 4) - 24 - 13), rel('center', ['front', 'back'], ['left', 'right'])], axles: pairs.map(([a, b]) => ({ a: [deckId, ...a], b: [plate.id, ...b], locked: true, gap: 0 })) } }); if (!c.ok) return { ok: false, reason: c.reason }; const issue = await motionIssue(c.work, new Set([id]), tick); return issue ? { ok: false, reason: issue } : { ok: true, work: clone(c.work) }; });
  return !r.ok ? { ok: false, reason: r.reason, work: next, robot } : { ok: true, work: clone(r.work), robot, way: 'face', seat: { gapMm: 0 } };
}
const catalogIntake = async () => { const t = (await import('./builtin-templates.js')).builtinTemplate(FITTED); await prepareMotorParts(t); return t; };
const plain = w => ({ comps: w.comps, modules: w.modules, params: w.params, counter: w.counter, fabrication: w.fabrication, assemblyMembers: w.assemblyMembers, sizeLimit: w.sizeLimit });

/** 拿掉電控：移除轉接托板、板子的固定孔與選擇。 */
export function removeBoards(source, sourceRobot) {
  let work = setDrill(plain(clone(source)), sourceRobot.space?.drilled || [], false), robot = clone(sourceRobot);
  for (const g of groupsOf(work.modules, robot, 'electronics')) if (/^tray-/.test(work.modules.find(m => m.id === g.root).source || '')) { work = takeOff(work.modules.find(m => m.id === g.root).mount ? release(work, g.root) : work, g.ids); robot = assign(robot, null, g.ids); }
  const { electronics, ...rest } = robot, slots = { ...rest.slots }; delete slots.electronics;
  const space = rest.space && { ...rest.space, place: Object.fromEntries(Object.entries(rest.space.place || {}).filter(([k]) => !k.startsWith('board-'))) }; if (space) { delete space.drilled; delete space.boards; }
  return { work, robot: { ...rest, slots, ...(space ? { space } : {}) } };
}
/** 整台組立。回傳 { work, robot, said:[…], failed:[根設計 id…], plan }；said 是給使用者看的說明。 */
export async function assembleRobot(source, sourceRobot, { tick = () => {} } = {}) {
  let work = plain(clone(source)), robot = clone(sourceRobot), grown = null; robot.space ||= {}; const back = [];
  const from = groupsOf(work.modules, robot, 'chassis')[0], first = from && boxSpec(work, from.ids); let last = '';
  for (let round = 0; ; round++) {
    const r = await once(plain(clone(source)), clone(robot), grown, tick); if (!r) return null;
    if (r.lost.length) {   // 機構上放不下：改回車體，重排一次
      for (const c of r.lost) { back.push(`「${c.label}」在${functionById(c.host)?.label || '機構'}上沒有放得下的板面，改放車體。`); delete robot.space.place[c.key]; }
      round--; continue;
    }
    if (back.length) r.said.unshift(...back.splice(0));
    // 只差孔位或互撞時，把底盤加大一階再試；鎖定尺寸或超出最大外形就停。
    const why = r.said.filter(t => /先放在旁邊/.test(t)).join('').replace(/\d+/g, ''), stuck = why === last; last = why;   // 加大後原因一樣，再大也沒用
    if (!r.canGrow || r.fixed || stuck || round >= 4) { const now = boxSpec(r.work, groupsOf(r.work.modules, r.robot, 'chassis')[0].ids); if (first && now && Object.keys(now).some(k => now[k] !== first[k])) r.said.unshift(`底盤改成 ${plateMm(now.cols)} × ${plateMm(now.rows)} mm，艙內淨高 ${now.wall * 8 - 17} mm。`); return r; }
    const s = r.plan.spec, next = { cols: Math.min(CHASSIS_RANGE.cols[1], s.cols + (round % 2 ? 0 : 1)), rows: Math.min(CHASSIS_RANGE.rows[1], s.rows + (round % 2 ? 1 : 0)), key: r.key }, trial = planRobot(plain(clone(source)), { ...clone(robot), space: { ...robot.space, grow: next } });
    if (!trial.plan?.ok || trial.plan.spec.cols * trial.plan.spec.rows <= s.cols * s.rows) return r;
    grown = next;
  }
}
/** 直立的機構沒有孔可鎖，座板孔位湊不上 16 mm 孔距的也不行：先裝在一片小底座上，之後整組照平放機構處理。改放手臂末端時拿掉底座。 */
async function fitSeats(work, robot, read, said, tick, failures) {
  for (const i of read.items) {
    if (i.board || i.alone || i.card.shelf) continue;
    if (i.zone === 'wrist') {
      if (!i.seated) continue; const rider = riders(work.modules, [i.key])[0]; let next = rider && release(work, rider); if (!next) continue; if (next.modules.find(m => m.id === i.key).mount) next = release(next, i.key);
      const keep = i.ids.filter(id => id !== i.key); robot = swapSlot(robot, i.fn, i.ids, keep); work = takeOff(next, [i.key]); continue;
    }
    if (!read.ch.decks || i.seated) continue; const up = postureFor(i.moduleId, i.zone) === 'upright'; await tick(); if (!up && seatable(work, read.ch.deck, i.ids)) continue;
    const across = !up && forwardOf(i.moduleId).b ? [1, 0] : [0, 1], holes = k => Math.round((i.card.seatMm[k] - 13) / P) + 1, cols = Math.max(11, holes(across[0]) + (up ? 2 : 0)), rows = up ? 9 : Math.max(9, holes(across[1])), t = (await template(`${SEAT_SOURCE}-${cols}-${rows}-${i.label}`, { name: '小底座', source: SEAT_SOURCE, designs: { 小底座: { parts: [{ id: '底座', kind: 'plate', cols, rows, ground: true, color: '#94a3b8', name: `${i.label}底座（${plateMm(cols)}×${plateMm(rows)}）` }] } }, assembly: [{ place: '小底座', as: '小底座', plane: 'xy' }] })).t;
    let base = work.modules.find(m => m.id === i.key).mount ? release(work, i.key) : work; const added = insert(base, t), seat = added.ids[0];
    added.work.modules.find(m => m.id === seat).source = SEAT_SOURCE;
    const r = await among(added.work, [seat], i.ids, w => joinBySeat(w, { hostPart: w.comps.find(c => c.moduleId === seat).id, group: i.ids, posture: up ? 'upright' : 'flat', tick, aim: { forward: forwardOf(i.moduleId), to: { a: 1, b: 0 }, at: { x: 0, y: 0 } } }));
    if (!r.ok) {
      // 直立件必須先接小底座，不能再拿薄橫板試榫槽而覆蓋原本的失敗原因。
      if (up) failures.set(i.key, r.reason);
      said.push(`${functionById(i.fn).label}的小底座沒裝上：${r.reason}`);
      continue;
    }
    work = r.work; robot = swapSlot(robot, i.fn, i.ids, [seat, ...i.ids]);
  }
  return { work, robot };
}
async function once(work, robot, grown, tick) {
  const said = [], failed = [], failures = new Map(); let canGrow = false; if (grown) { robot.space = { ...robot.space, grow: grown, built: false }; }
  let read = readSpace(work, robot); if (!read.ch) return null;
  if (read.ch.decks || read.items.some(i => i.seated && i.zone === 'wrist')) { const r = await fitSeats(work, robot, read, said, tick, failures); failed.push(...failures.keys()); if (r.work !== work) { work = r.work; robot = r.robot; read = readSpace(work, robot); } }
  let state = planRobot(work, robot, read); if (!state.plan) return null; await tick();
  let fixed = !read.ch.resizable || !!robot.space.lock;
  if (state.resize) {
    const r = await resizeChassis(work, robot, read.chassis, state.plan.spec); await tick();
    if (r.ok) { const place = placeOf(state.plan, robot.space.place); work = r.work; robot = { ...r.robot, space: { ...r.robot.space, place } }; }
    else { said.push(r.reason); fixed = true; robot.space.lock = read.ch.spec; state = planRobot(work, robot, read); robot.space.lock = undefined; }
  }
  const plan = state.plan, chassis = groupsOf(work.modules, robot, 'chassis')[0], b = await mountBoards(work, robot, { ...read, chassis }, plan, said); work = b.work; robot = b.robot; await tick();
  const chassisIds = () => groupsOf(work.modules, robot, 'chassis')[0].ids, deck = () => hostPlates(work, chassisIds(), 'chassis')[0].id, root = id => work.modules.find(m => m.id === id), mods = plan.items.filter(i => !i.board && !i.alone), keys = new Map();
  const seatOk = i => { const m = root(i.key)?.mount; if (!m) return false; if (i.on) return familyOf(work.modules, mods.find(k => k.key === i.on).ids).includes(m.to.module) && !chassisIds().includes(m.to.module); if (m.to.module !== work.comps.find(c => c.id === deck()).moduleId) return false; const gap = m.face?.selection?.gap || 0; if (read.ch.decks && (i.lift ? gap !== i.lift : gap > 10)) return false; const q = m.face?.selection; if ((q?.quarterTurns || 0) !== (i.card.shelf ? ((i.turn || 0) + i.card.shelf.turn) % 4 : q?.faceRelations ? i.turn || 0 : quartersFor(i.seated ? { a: 1, b: 0 } : forwardOf(i.moduleId), i.turn || 0))) return false;   // 換了朝向
    const p = seatedAt(work, i.key); return Math.max(Math.abs(p.x - i.x), Math.abs(p.y - i.y)) <= NEAR; };
  const move = mods.filter(i => !i.fitted && !seatOk(i)); for (const i of move) if (root(i.key).mount) work = release(work, i.key);
  for (const i of [...mods].sort((p, q) => !!p.on - !!q.on || !!q.fitted - !!p.fitted)) {
    const label = functionById(i.fn).label; let r;
    if (failed.includes(i.key)) continue;
    if (i.fitted) { r = await joinIntake(work, robot, i, plan.at.get(i.key).cells, deck(), tick, chassisIds()); if (r.work) { work = r.work; robot = r.robot; } if (r.same) continue; keys.set(i.key, groupsOf(work.modules, robot, 'intake').at(-1).root); }
    else if (!move.includes(i)) continue;
    else { const ids = familyOf(work.modules, i.ids); r = await among(work, chassisIds(), i.on ? familyOf(work.modules, [...mods.find(k => k.key === i.on).ids, ...ids]) : ids, w => joinGroup(w, robot, { root: i.key, ids }, i.fn, { tick, at: i.on ? null : { x: i.x, y: i.y }, posture: i.seated || i.card.shelf ? 'flat' : postureFor(i.moduleId, i.zone), ...(i.seated ? { forward: { a: 1, b: 0 } } : {}), hostFn: i.on ? 'arm' : 'chassis', turn: i.on ? 0 : i.turn || 0, lift: i.on ? 0 : i.lift || 0 })); if (r.ok) work = r.work; if (r.moved) Object.assign(i, seatedAt(work, i.key)); }
    if (r.ok) said.push(`${label}已裝在${i.on ? '手臂末端' : '底盤'}（${i.seated ? '先鎖在小底座，' : ''}${wayText(r)}）。`); else { failed.push(i.key); failures.set(i.key, r.reason); canGrow ||= !i.on && /空孔|互撞/.test(r.reason); said.push(`${label}先放在旁邊：${r.reason}`); }
  }
  for (const i of plan.items) if (i.alone) { failures.set(i.key, i.alone); failed.push(i.key); said.push(`「${i.label}」${i.alone}。`); if (root(i.key).mount) work = release(work, i.key); }
  for (const id of failed) { const key = keys.get(id) || id; if (!root(key).mount) work = placeAside(work, familyOf(work.modules, [key])); }
  // 車頭標示：寫在頂板名稱，畫面、零件清單與輸出檔都看得到。
  const marked = work.comps.find(c => c.id === deck()), all = twins(work, marked); if (!marked.boxPanel && !marked.name?.includes('車頭')) work = { ...work, comps: work.comps.map(c => all.has(c.id) ? { ...c, name: `${c.name || '頂板'}${FRONT_MARK}` } : c) };
  const place = placeOf(plan, robot.space.place); for (const [a, z] of keys) { place[z] = place[a]; if (a !== z) { delete place[a]; renameHolds(place, a, z); } }
  robot = { ...robot, space: JSON.parse(JSON.stringify({ ...robot.space, place, built: !failed.length })) }; await tick();
  const c = mountCarried(work, robot, plan, said); work = c.work; robot = c.robot;
  return { work, robot, said, failed, failures, plan, lost: [...read.lost, ...c.lost], fixed, canGrow, key: growKey(read.items) };
}

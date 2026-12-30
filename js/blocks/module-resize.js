/** 引用的機構整組改尺寸（docs/SDD-MODULE-RESIZE.md）：每種機構只開放幾個有意義的數字，照配方重產整組，原理（例如平行連桿等長）由配方守住。
 *  不改輸入；逐件改過的機構不重產，以免蓋掉使用者的修改。純資料，無 DOM，用到才載入。 */
import { signature } from './machines/car-plan.js';
import { PARALLEL_ARM, parallelArmRecipe } from './machines/parallel-arm.js';
import { compositeToTemplate } from './module-operations.js';
import { release, riders } from './my-robot-join.js';
import { assembleRobot, insert, setDrill, swapSlot, template } from './robot-assemble.js';
import { SEAT_SOURCE, liveCard } from './robot-space.js';
import { solidsAt, takeOff, templateWork } from './seat-rule.js';
import { sourceEntry } from './my-robot.js';

const P = 8, holes = (work, c, k) => Math.round(work.params[c[k]] / P) + 1, named = (work, ids, name) => { const list = work.comps.filter(c => ids.includes(c.moduleId) && c.name === name); return list.length === 1 ? list[0] : null; };
/** 可以整組改的機構。fields 以 mm 給使用者看；of／to 換算成配方的格數。base＝範例的原尺寸。 */
export const KNOBS = Object.freeze({
  'parallel-arm': {
    base: PARALLEL_ARM, recipe: parallelArmRecipe, name: '標準積木：平行連桿舉臂', keeps: '上、下連桿一起改，末端一直保持水平。',
    fields: [
      { id: 'link', label: '臂長', hint: '越長伸得越遠、舉得越高，但舉得越輕', min: 88, max: 184, step: 8, of: v => (v - 1) * P, to: mm => mm / P + 1 },
      { id: 'up', label: '轉軸高度', hint: '越高舉得越高，但比較搆不到地面', min: 104, max: 152, step: 8, of: v => (v - 1) * P, to: mm => mm / P + 1 }
    ],
    read(work, ids) { const low = named(work, ids, '下連桿（平行）'), wheel = named(work, ids, '24 齒從動齒輪'), seat = named(work, ids, '舉臂座板'); return low && wheel && seat ? { link: holes(work, low, 'lenParam'), up: Math.round((wheel.p1.y - seat.p1.y) / P) + 1 } : null; },
    /** 舵機力矩不變，能舉的重量和臂長成反比（連桿自重另計）。 */
    lift: (now, base) => (base.link - 1) / (now.link - 1),
    /** 逐件改過之後，原理還成不成立。 */
    broken(work, ids) {
      const low = named(work, ids, '下連桿（平行）'), up = named(work, ids, '上連桿（主動）'), wrist = named(work, ids, '水平腕架'), wheel = named(work, ids, '24 齒從動齒輪'), seat = named(work, ids, '舉臂座板'); if (!low || !up || !wrist || !wheel || !seat) return '';
      const spot = (c, id) => { const h = [...(c.holes || []), ...(c.standardBlank?.mountHoles || [])].find(q => q.id === id); if (h) return [h.u, h.v || 0]; return id === c.p1.id ? [0, 0] : id === c.p2.id ? [work.params[c.gParam || c.lenParam], 0] : c.p3 && id === c.p3.id ? [0, work.params[c.r1Param]] : null; }, ends = c => [c.p1, c.p2, c.p3, ...(c.holes || [])].filter(Boolean).map(h => h.id), shared = (a, b) => ends(a).find(id => ends(b).includes(id));
      const gap = (c, a, b) => { const [p, q] = [spot(c, a), spot(c, b)]; return p && q ? Math.hypot(p[0] - q[0], p[1] - q[1]) : NaN; }, top = shared(up, wrist), bottom = shared(low, wrist), foot = shared(low, seat), bolts = ends(up).filter(id => ends(wheel).includes(id) || (wheel.holes || []).some(h => h.id === id));
      if (!top || !bottom || !foot || bolts.length < 2) return ''; const flat = gap(low, foot, bottom), a = spot(up, top), wheelAt = bolts.map(id => (wheel.holes || []).find(h => h.id === id)), arm = Math.abs(a[0] - spot(up, bolts[0])[0]) + Math.hypot(wheelAt[0].u, wheelAt[0].v), base = gap(seat, wheel.p1.id, foot), tip = gap(wrist, top, bottom);
      return Math.abs(arm - flat) > 0.1 ? `上連桿 ${Math.round(arm)} mm、下連桿 ${Math.round(flat)} mm 不等長，舉起來末端會歪。` : Math.abs(base - tip) > 0.1 ? `座板兩個轉軸相距 ${Math.round(base)} mm，腕架是 ${Math.round(tip)} mm，舉起來末端會歪。` : '';
    }
  }
});
/** 比對有沒有逐件改過；裝到車上時鑽的固定孔、讓開馬達而停用的孔、孔的先後順序都不算修改。 */
const shape = t => signature({ ...t, comps: t.comps.map(c => {
  if (!c.holes) return c; const { mountHoles = [], ...blank } = c.standardBlank || {}, all = [...c.holes, ...mountHoles].map(({ manufactured, ...h }) => h).sort((p, q) => (p.v || 0) - (q.v || 0) || p.u - q.u); return { ...c, holes: all, ...(c.standardBlank ? { standardBlank: blank } : {}) };
}) });
const own = (work, ids) => ids.filter(id => work.modules.find(m => m.id === id)?.source !== SEAT_SOURCE);   // 小底座不是範例的一部分
const sourceOf = (work, ids) => { for (const id of ids) { const e = sourceEntry(work.modules.find(m => m.id === id)); if (e && KNOBS[e.id]) return e.id; } return ''; };
const make = async (id, values) => { const k = KNOBS[id]; return (await template(`${id}-${Object.values(values).join('-')}`, { ...k.recipe(values), name: k.name, source: id })).t; };

/** 這一組能不能整組改。回傳 null（這種機構還沒開放）或 { id, values, base, fields:[{…, value, was}], changed, edited 逐件改過, broken }。 */
export async function knobsOf(work, robot, group) {
  const ids = own(work, group.ids), id = sourceOf(work, ids), k = KNOBS[id]; if (!k) return null;
  const values = k.read(work, ids), clean = setDrill(work, robot.space?.drilled || [], false); let edited = !values || k.fields.some(f => f.of(values[f.id]) < f.min || f.of(values[f.id]) > f.max);
  if (!edited) edited = shape(compositeToTemplate(clean.comps.filter(c => ids.includes(c.moduleId)), clean.modules.filter(m => ids.includes(m.id)), clean.params, ids[0])) !== shape(await make(id, values));
  const fields = values ? k.fields.map(f => ({ id: f.id, label: f.label, hint: f.hint, min: f.min, max: f.max, step: f.step, value: f.of(values[f.id]), was: f.of(k.base[f.id]) })) : [];
  return { id, values, base: k.base, keeps: k.keeps, fields, changed: fields.filter(f => f.value !== f.was), edited, broken: k.broken(work, ids) };
}
/** mm → 配方格數；超出範圍或不是整格回 null。 */
export const valuesOf = (id, mm) => { const out = {}; for (const f of KNOBS[id].fields) { const v = Number(mm[f.id]); if (!(v >= f.min && v <= f.max) || (v - f.min) % f.step) return null; out[f.id] = f.to(v); } return out; };
/** 某個尺寸的樣子：自己的零件與能到的範圍（相對安裝面）。angle＝馬達角度。 */
export async function preview(id, values, angle = 0) {
  const k = KNOBS[id], t = await make(id, values), work = templateWork(t), ids = work.modules.map(m => m.id), card = liveCard(work, ids, { moduleId: id, zone: 'front' }), motors = [...new Set(work.comps.map(c => c.motorMount?.motor).filter(v => v !== undefined))];
  const s = solidsAt(work, Object.fromEntries(motors.map(m => [m, angle]))), root = work.comps.find(c => c.moduleId === work.modules.find(m => !m.mount).id);
  return { solids: s?.solids || [], from: s?.model.materialParts.find(p => p.partId === root.id)?.pose.matrix || null, high: Math.round(card.active.hi[2]), low: Math.round(card.active.lo[2]), far: Math.round(card.active.hi[0]), lift: k.lift(values, k.base) };
}
/** 換成新尺寸再整台重裝、檢查互撞。裝不下就不改：{ ok:false, reason }；成功 { ok:true, work, robot, said, root }。 */
export async function resizeModule(source, sourceRobot, group, id, values, opts = {}) {
  let work = structuredClone(source), robot = structuredClone(sourceRobot); const now = await knobsOf(work, robot, group); if (!now || now.id !== id || now.edited) return { ok: false, reason: '這個機構已逐件改過，不整組重算，以免蓋掉您的修改。' };
  const fn = Object.keys(robot.slots).find(f => robot.slots[f].includes(group.root)), placed = !!work.modules.find(m => m.id === group.root).mount; robot.space ||= {};
  work = setDrill(work, robot.space.drilled || [], false); robot.space.drilled = undefined;
  for (const r of riders(work.modules, group.ids)) { work = release(work, r); if (!work) return { ok: false, reason: '裝在上面的機構拆不下來。' }; }
  if (placed) { work = release(work, group.root); if (!work) return { ok: false, reason: '這個機構從車上拆不下來。' }; }
  const at = work.comps.find(c => c.moduleId === group.root).p1, added = insert(takeOff(work, group.ids), await make(id, values), { x: at.x, y: at.y }); robot = swapSlot(robot, fn, group.ids, added.ids); const root = added.ids[0];
  if (!placed) return { ok: true, work: added.work, robot, said: [], root };
  const r = await assembleRobot(added.work, robot, opts); if (!r) return { ok: false, reason: '這個車體沒有能裝的頂板。' };
  const had = new Set(sourceOfFailed(source, sourceRobot)), key = f => Object.keys(r.robot.slots).find(q => r.robot.slots[q].includes(f)), bad = r.failed.filter(f => !had.has(key(f)));
  if (bad.length) return { ok: false, reason: r.said.filter(t => /先放在旁邊|。$/.test(t) && /先放|放不下/.test(t)).join('') || '裝回車上時放不下。' };
  return { ok: true, work: r.work, robot: r.robot, said: r.said, root };
}
/** 改之前就沒裝上的功能，不算這次造成的。 */
const sourceOfFailed = (work, robot) => Object.entries(robot.slots).filter(([f, ids]) => f !== 'chassis' && f !== 'electronics' && ids.length && !ids.some(id => work.modules.find(m => m.id === id)?.mount && robot.slots[f][0] === id)).map(([f]) => f);

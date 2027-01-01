/** 引用的機構整組改尺寸（docs/SDD-MODULE-RESIZE.md）：每種機構只開放幾個有意義的數字，照配方重產整組，原理（例如平行連桿等長）由配方守住。
 *  不改輸入；逐件改過的機構不重產，以免蓋掉使用者的修改。純資料，無 DOM，用到才載入。 */
import { signature } from './machines/car-plan.js';
import { PARALLEL_ARM, parallelArmRecipe } from './machines/parallel-arm.js';
import { CRAB_CLAW, crabClawClose, crabClawGap, crabClawRecipe } from './machines/compact-crab-claw.js';
import { DUAL_JAW, dualJawGap, dualJawRecipe } from './machines/dual-jaw-claw.js';
import { GEARED_DUAL, gearedDualGap, gearedDualReach, gearedDualRecipe } from './machines/geared-dual-gripper.js';
import { PARALLEL_CLAW, parallelClawClose, parallelClawGap, parallelClawRecipe } from './machines/compact-parallel-claw.js';
import { RACK_GRIPPER, rackGripperGap, rackGripperRecipe } from './machines/rack-parallel-gripper.js';
import { SCISSOR, scissorHeights, scissorRecipe } from './machines/scissor-lift.js';
import { compositeToTemplate } from './module-operations.js';
import { release, riders } from './my-robot-join.js';
import { assembleRobot, insert, setDrill, swapSlot, template } from './robot-assemble.js';
import { SEAT_SOURCE, liveCard } from './robot-space.js';
import { motorRanges, solidsAt, takeOff, templateWork } from './seat-rule.js';
import { sourceEntry } from './my-robot.js';

const P = 8, holes = (work, c, k) => Math.round(work.params[c[k]] / P) + 1, named = (work, ids, name) => { const list = work.comps.filter(c => ids.includes(c.moduleId) && c.name === name); return list.length === 1 ? list[0] : null; };
const starts = (work, ids, name) => { const list = work.comps.filter(c => ids.includes(c.moduleId) && c.name?.startsWith(name)); return list.length === 1 ? list[0] : null; }, all = list => list.every(Boolean) ? list : null;
const rangeOf = (work, ids) => [...motorRanges(work.comps.filter(c => ids.includes(c.moduleId))).values()][0], armOf = (c, i) => c.standardBlank?.arms?.[i]?.holes, longOf = (work, c) => Math.round(Math.max(work.params[c.gParam], work.params[c.r1Param]) / P) + 1;
const jaws = gap => [{ label: '張開寬度', value: Math.round(gap[1]) }, { label: '夾到最小', value: Math.max(0, Math.round(gap[0])) }], GRIP = '指尖夾得住的力';
const angleFor = mm => { let d = 60; while (d > 0 && Math.round(rackGripperGap(d)) > mm) d--; return d; };
/** 舵機每轉一度，剪刀頂端最多升高多少；升得越快越吃力。 */
const climb = v => { let most = 0; const h = a => { const L = (v.arm - 1) * P, y = 24 * Math.cos(a * Math.PI / 180), x = 24 * Math.sin(a * Math.PI / 180), d = 176 + (v.arm - 13) * P - (40 + x + Math.sqrt(72 * 72 - y * y)); return v.layers * Math.sqrt(L * L - d * d); }; for (let a = -65; a < 65; a++) most = Math.max(most, Math.abs(h(a + 1) - h(a))); return most; };
/** 可以整組改的機構。fields 給使用者看（預設單位 mm）；of／to 換算成配方的數字。base＝範例的原尺寸；facts＝改了之後會變成怎樣；lift＝同一顆馬達的出力剩幾成。 */
export const KNOBS = Object.freeze({
  'parallel-arm': {
    base: PARALLEL_ARM, recipe: parallelArmRecipe, name: '標準積木：平行連桿舉臂', keeps: '上、下連桿一起改，末端一直保持水平。', floor: true, power: '末端舉得起的重量',
    facts: (v, p) => [{ label: '往前伸', value: p.far }, { label: '最高', value: p.high }],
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
  },
  'compact-parallel-claw': {
    base: PARALLEL_CLAW, recipe: parallelClawRecipe, keeps: '左右兩側的連桿一起改，夾指一直保持平行。', power: GRIP,
    fields: [
      { id: 'link', label: '連桿長', hint: '越長張得越開，但夾得越輕', min: 40, max: 72, step: 8, of: v => v * P, to: mm => mm / P },
      { id: 'tip', label: '指尖長', hint: '越長夾得越深，但張開會變窄；太短夾不住小東西', min: 40, max: 72, step: 8, of: v => v * P, to: mm => mm / P }
    ],
    read(work, ids) { const c = all([starts(work, ids, '左側平行從動桿'), starts(work, ids, '左側單體平行內折爪')]); return c && armOf(c[1], 1) ? { link: holes(work, c[0], 'lenParam') - 1, tip: armOf(c[1], 1) } : null; },
    facts: v => jaws([parallelClawGap(v, parallelClawClose(v)), parallelClawGap(v, -32)]), lift: (now, base) => base.link / now.link,
    broken(work, ids) { const c = all(['左側平行主動臂', '左側平行從動桿', '右側平行主動臂', '右側平行從動桿'].map(n => starts(work, ids, n))); if (!c) return ''; const [a, b, d, e] = c.map(q => holes(work, q, 'lenParam')); return a - b !== 2 || d - e !== 2 ? '同一側的兩支連桿不等長，開合時夾指會歪。' : a !== d ? '左右連桿不一樣長，兩邊開合會不對稱。' : ''; }
  },
  'compact-crab-claw': {
    base: CRAB_CLAW, recipe: crabClawRecipe, keeps: '左右兩爪一起改，開合一直對稱。', power: GRIP,
    fields: [
      { id: 'arm', label: '爪臂長', hint: '越長伸得越遠、張得越開，但夾得越輕', min: 48, max: 104, step: 8, of: v => (v - 2) * P, to: mm => mm / P + 2 },
      { id: 'open', label: '張開角度', unit: '°', hint: '每支爪往外張幾度；太大會撞到旁邊', min: 10, max: 60, step: 5, of: v => v, to: v => v }
    ],
    read(work, ids) { const c = starts(work, ids, '左側 138° 內勾蟹爪'), m = rangeOf(work, ids); return c && armOf(c, 0) && m ? { arm: armOf(c, 0), open: -m[0] } : null; },
    facts: v => jaws([crabClawGap(v, crabClawClose(v)), crabClawGap(v, -v.open)]), lift: (now, base) => { const r = v => Math.hypot((v.arm - 2) * P + 32 * Math.cos(42 * Math.PI / 180), 32 * Math.sin(42 * Math.PI / 180)); return r(base) / r(now); },
    broken(work, ids) { const c = all(['左側 138° 內勾蟹爪', '右側 138° 內勾蟹爪'].map(n => starts(work, ids, n))); return c && armOf(c[0], 0) !== armOf(c[1], 0) ? '左右兩爪不一樣長，夾起來會不對稱。' : ''; }
  },
  'vex-v5-dual-jaw-claw': {
    base: DUAL_JAW, recipe: dualJawRecipe, keeps: '左右連桿和夾指成對改尺寸。共用曲柄會左右擺，兩爪轉角略有差異。', power: GRIP,
    fields: [
      { id: 'link', label: '傳動連桿長', hint: '兩端插銷的距離。越長張得越開，也越難夾住小東西', min: 48, max: 56, step: 8, of: v => v * P, to: mm => mm / P },
      { id: 'finger', label: '指長', hint: '從固定轉軸量到指尖中心。越長夾得越深，但夾得越輕', min: 32, max: 72, step: 8, of: v => v * P, to: mm => mm / P }
    ],
    read(work, ids) {
      const rod = named(work, ids, '左側傳動連桿'), finger = named(work, ids, '左側彎臂夾指');
      return rod && finger && armOf(finger, 1) ? { link: holes(work, rod, 'lenParam') - 1, finger: armOf(finger, 1) } : null;
    },
    facts: v => jaws([dualJawGap(v, -30), dualJawGap(v, 30)]),
    lift: (now, base) => base.finger / now.finger,
    broken(work, ids) {
      const [l, r] = ['左', '右'].map(side => named(work, ids, side + '側傳動連桿'));
      if (l && r && work.params[l.lenParam] !== work.params[r.lenParam]) return '左右傳動連桿不一樣長，兩爪開合會偏。';
      const [a, b] = ['左', '右'].map(side => named(work, ids, side + '側彎臂夾指'));
      if (!a || !b) return '';
      return [0, 1].some(i => armOf(a, i) !== armOf(b, i)) || ['gParam', 'r1Param'].some(k => work.params[a[k]] !== work.params[b[k]]) ? '左右夾指不一樣長，夾口會偏。' : '';
    }
  },
  'geared-dual-gripper': {
    base: GEARED_DUAL, recipe: gearedDualRecipe, keeps: '兩個齒輪帶著左右爪一起開合。爪子越長，合起來時爪尖靠得越近。', power: GRIP,
    fields: [
      { id: 'arm', label: '爪長', hint: '從上方固定孔量到爪尖中心。越長伸得越遠，但夾得越輕', min: 48, max: 80, step: 8, of: v => v * P, to: mm => mm / P },
      { id: 'open', label: '張開角度', unit: '°', hint: '每支爪從原位往外轉幾度。張得越開，兩旁要留越多空間', min: 10, max: 60, step: 5, of: v => v, to: v => v }
    ],
    read(work, ids) {
      const c = starts(work, ids, '左側同步夾指'), m = rangeOf(work, ids);
      return c && armOf(c, 1) && m?.[0] === -14 ? { arm: armOf(c, 1), open: m[1] } : null;
    },
    facts: v => jaws([gearedDualGap(v, -14), gearedDualGap(v, v.open)]),
    lift: (now, base) => gearedDualReach(base) / gearedDualReach(now),
    broken(work, ids) {
      const c = all(['左側同步夾指', '右側同步夾指'].map(n => starts(work, ids, n)));
      return c && [0, 1].some(i => armOf(c[0], i) !== armOf(c[1], i)) ? '左右兩爪不一樣長，夾起來會偏向一邊。' : '';
    }
  },
  'rack-parallel-gripper': {
    base: RACK_GRIPPER, recipe: rackGripperRecipe, keeps: '左右夾指一起改，保持一樣高、直線開合。',
    fields: [
      { id: 'open', label: '張開寬度', hint: '最多張多開；開口小，兩邊比較不佔位置', min: 60, max: 101, step: 1, of: v => Math.round(rackGripperGap(v)), to: angleFor },
      { id: 'finger', label: '指長', hint: '從齒輪中心往前量；越長夾得越深，但比較容易彎', min: 64, max: 128, step: 8, of: v => v * P, to: mm => mm / P }
    ],
    read(work, ids) { const c = starts(work, ids, '右夾指'), m = rangeOf(work, ids); return c && m ? { finger: longOf(work, c) - 6, open: m[1] } : null; },
    facts: v => jaws([rackGripperGap(-60), rackGripperGap(v.open)]), lift: () => 1,
    broken(work, ids) { const c = all(['右夾指', '左夾指'].map(n => starts(work, ids, n))); return c && longOf(work, c[0]) - longOf(work, c[1]) !== 10 ? '左右夾指不一樣長，夾口會對不齊。' : ''; }
  },
  'scissor-lift': {
    base: SCISSOR, recipe: scissorRecipe, keeps: '每一支剪刀臂都一樣長，頂端一直直上直下。', power: '最吃力時舉得起的重量',
    fields: [
      { id: 'layers', label: '層數', unit: '層', hint: '越多層升得越高，但舉得越輕、越會晃', min: 1, max: 3, step: 1, of: v => v, to: v => v },
      { id: 'arm', label: '桿長', hint: '越長升得越高，底板也跟著變長', min: 80, max: 144, step: 16, of: v => (v - 1) * P, to: mm => mm / P + 1 }
    ],
    read(work, ids) { const list = work.comps.filter(c => ids.includes(c.moduleId) && /層剪刀臂 [AB]/.test(c.name || '')); return list.length && !(list.length % 2) ? { layers: list.length / 2, arm: holes(work, list[0], 'lenParam') } : null; },
    facts(v) { const h = scissorHeights(v); return [{ label: '頂端最低', value: Math.round(h.low) }, { label: '最高', value: Math.round(h.high) }, { label: '底板長', value: (v.arm + 13) * P - 3 }]; }, lift: (now, base) => climb(base) / climb(now),
    broken(work, ids) { const n = new Set(work.comps.filter(c => ids.includes(c.moduleId) && /層剪刀臂 [AB]/.test(c.name || '')).map(c => holes(work, c, 'lenParam'))); return n.size > 1 ? '剪刀臂不一樣長，升起來頂端會歪。' : ''; }
  }
});
/** 比對有沒有逐件改過；裝到車上時鑽的固定孔、讓開馬達而停用的孔、孔的先後順序都不算修改。 */
const shape = t => signature({ ...t, comps: t.comps.map(c => {
  if (!c.holes) return c; const { mountHoles = [], ...blank } = c.standardBlank || {}, all = [...c.holes, ...mountHoles].map(({ manufactured, ...h }) => h).sort((p, q) => (p.v || 0) - (q.v || 0) || p.u - q.u); return { ...c, holes: all, ...(c.standardBlank ? { standardBlank: blank } : {}) };
}) });
const own = (work, ids) => ids.filter(id => work.modules.find(m => m.id === id)?.source !== SEAT_SOURCE);   // 小底座不是範例的一部分
const sourceOf = (work, ids) => { for (const id of ids) { const e = sourceEntry(work.modules.find(m => m.id === id)); if (e && KNOBS[e.id]) return e.id; } return ''; };
/** 只有一個設計的配方（夾爪、剪刀）沒有組立步驟，補一步讓它成為一組；名稱照目錄，換一個時認得出來。 */
const make = async (id, values) => { const k = KNOBS[id], r = k.recipe(values), one = !r.assembly, { t } = await template(`${id}-${k.fields.map(f => values[f.id]).join('-')}`, { ...r, name: k.name || r.name, source: id, ...(one ? { assembly: [{ place: Object.keys(r.designs)[0], as: sourceEntry({ source: id }).name, plane: 'xy' }] } : {}) }); if (one) for (const m of t.modules) delete m.placementPlane; return t; };

/** 這一組能不能整組改。回傳 null（這種機構還沒開放）或 { id, values, base, fields:[{…, value, was}], changed, edited 逐件改過, broken }。 */
export async function knobsOf(work, robot, group) {
  const ids = own(work, group.ids), id = sourceOf(work, ids), k = KNOBS[id]; if (!k) return null;
  const values = k.read(work, ids), clean = setDrill(work, robot.space?.drilled || [], false); let edited = !values || !valuesOf(id, Object.fromEntries(k.fields.map(f => [f.id, f.of(values[f.id])])));
  if (!edited) edited = shape(compositeToTemplate(clean.comps.filter(c => ids.includes(c.moduleId)), clean.modules.filter(m => ids.includes(m.id)), clean.params, ids[0])) !== shape(await make(id, values));
  const fields = values ? k.fields.map(f => ({ id: f.id, label: f.label, hint: f.hint, unit: f.unit || 'mm', min: f.min, max: f.max, step: f.step, value: f.of(values[f.id]), was: f.of(k.base[f.id]) })) : [];
  return { id, values, base: k.base, keeps: k.keeps, power: k.power, fields, changed: fields.filter(f => f.value !== f.was), edited, broken: k.broken(work, ids) };
}
/** mm → 配方格數；超出範圍或不是整格回 null。 */
export const valuesOf = (id, mm) => { const out = {}; for (const f of KNOBS[id].fields) { const v = Number(mm[f.id]); if (!(v >= f.min && v <= f.max) || (v - f.min) % f.step) return null; out[f.id] = f.to(v); } return out; };
/** 某個尺寸的樣子：自己的零件與能到的範圍（相對安裝面）。angle＝馬達角度。 */
export async function preview(id, values, angle = 0) {
  const k = KNOBS[id], t = await make(id, values), work = templateWork(t), ids = work.modules.map(m => m.id), card = k.floor && liveCard(work, ids, { moduleId: id, zone: 'front' }), motors = [...new Set(work.comps.map(c => c.motorMount?.motor).filter(v => v !== undefined))];
  const s = solidsAt(work, Object.fromEntries(motors.map(m => [m, angle]))), root = work.comps.find(c => c.moduleId === work.modules.find(m => !m.mount).id);
  const p = card ? { high: Math.round(card.active.hi[2]), low: Math.round(card.active.lo[2]), far: Math.round(card.active.hi[0]) } : {};
  return { solids: s?.solids || [], from: s?.model.materialParts.find(p => p.partId === root.id)?.pose.matrix || null, ...p, facts: k.facts(values, p), lift: k.lift(values, k.base) };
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

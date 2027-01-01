/** 四輪雙層底盤沿用作品中的板、輪、接面與五金，僅重排 8 mm 格孔。 */
import { makeStandardBlank } from './standard-blank.js';
import { synchronizeDesignInstances } from './design-instances.js';
import { refreshFaceMounts } from './face-mount-refresh.js';
import { tabNutPlans } from './tab-nut-plan.js';
import { motionIssue } from './seat-rule.js';
import { release, riders } from './my-robot-join.js';
import { groupsOf } from './my-robot.js';
import { doubleSpec, placeOf, planRobot } from './robot-space.js';
import { doubleProblem } from './space.js';
import { assembleRobot, setDrill } from './robot-assemble.js';

const fail = reason => ({ ok: false, reason });

export async function resizeFourWheel(source, ids, spec, tick) {
  const problem = doubleProblem(spec);
  if (problem) return fail(problem);
  const old = doubleSpec(source, ids);
  if (!old) return fail('底盤的板件或輪軸已修改，無法按標準孔距改尺寸。');
  if (old.cols === spec.cols && old.rows === spec.rows) return { ok: true, work: source };
  if (riders(source.modules, ids).length) return fail('請透過整車組立一起調整車上機構。');
  const stockMm = source.fabrication?.cnc?.stockThicknessMm || 3;
  if (stockMm !== 3) return fail('這組榫槽只適用 3 mm 板材。');
  const own = structuredClone({ comps: source.comps.filter(c => ids.includes(c.moduleId)),
    modules: source.modules.filter(m => ids.includes(m.id)), params: source.params,
    assemblyMembers: ids, counter: source.counter, fabrication: source.fabrication });
  const length = (spec.cols - 1) * 8, shift = (spec.cols - old.cols) * 8;
  for (const c of own.comps.filter(c => c.standardBlank)) {
    // 畫面重畫時會把馬達佔用的格孔移到 mountHoles；先放回孔陣再重排，重畫時會重新分開。
    if (c.standardBlank.mountHoles) { c.holes = [...c.holes, ...c.standardBlank.mountHoles]; delete c.standardBlank.mountHoles; }
    if (own.modules.find(m => m.id === c.moduleId).designInstance) continue;
    const wheels = own.comps.filter(w => w.motorMount?.frameBody === c.id);
    const rows = wheels.length ? 5 : spec.rows, height = (rows - 1) * 8;
    const grid = makeStandardBlank({ kind: 'plate', columns: spec.cols, rows });
    if (!grid.ok) return fail(grid.message);
    const prior = new Map(c.holes.map(h => [[h.u, h.v].join(), h]));
    if (prior.size !== old.cols * (wheels.length ? 5 : old.rows) - 3 ||
        c.holes.some(h => h.manufactured || h.diameter !== 3.2 || h.u % 8 || h.v % 8)) return fail('板上有自訂孔位，改尺寸會影響加工孔。');
    c.holes = grid.comp.holes.map(h => prior.get([h.u, h.v].join()) || { ...h, id: c.id + '_H' + h.u + '_' + h.v + '_grid' });
    const angle = Math.atan2(c.p2.y - c.p1.y, c.p2.x - c.p1.x), x = Math.cos(angle), y = Math.sin(angle);
    Object.assign(c.p2, { x: c.p1.x + length * x, y: c.p1.y + length * y });
    Object.assign(c.p3, { x: c.p1.x - height * y, y: c.p1.y + height * x });
    Object.assign(own.params, { [c.gParam]: length, [c.r1Param]: height, [c.r2Param]: Math.hypot(length, height) });
    if (wheels.length && shift) {
      const from = prior.get([length - shift - 16, 16].join()).id;
      const wheel = wheels.find(w => w.motorMount.center === from);
      const to = c.holes.find(h => h.u === length - 16 && h.v === 16).id;
      if (c.motorMountPoint === from) c.motorMountPoint = to;
      wheel.p1.id = wheel.motorMount.center = to;
      for (const p of [wheel.p1, wheel.p2]) { p.x += shift * x; p.y += shift * y; }
    }
  }
  const next = synchronizeDesignInstances(own);
  if (!next.ok) return fail(next.reason);
  const options = { stockMm, exportSettings: source.fabrication?.export };
  const refreshed = refreshFaceMounts(next.comps, next.modules, next.params, options);
  if (refreshed.warnings.length) return fail(refreshed.warnings.join(''));
  next.modules = refreshed.modules;
  const joints = tabNutPlans(next.comps, next.modules, next.params, options);
  const invalid = joints.find(p => !p.ok || p.sets.length !== 3);
  if (invalid || joints.length !== 4) return fail(invalid?.reason || '四處接面都需要三組可加工的榫槽。');
  const issue = await motionIssue(next, new Set(ids), tick);
  if (issue) return fail(issue);
  const merge = (all, changed) => all.map(a => changed.find(c => c.id === a.id) || a);
  return { ok: true, work: { ...source, comps: merge(source.comps, next.comps), modules: merge(source.modules, next.modules),
    params: next.params, counter: next.counter } };
}

// 在副本上拆裝，所有原有機構和控制板都能裝回才交給 UI 一次提交。
export async function assembleSizedRobot(source, robot, opts = {}) {
  const chassis = groupsOf(source.modules, robot, 'chassis')[0];
  if (!chassis || !doubleSpec(source, chassis.ids)) return assembleRobot(source, robot, opts);
  const state = planRobot(source, robot), { plan } = state;
  if (!plan) return null;
  if (state.problem || !plan.ok) return fail(state.problem || plan.issues.filter(i => i.level === 'error').map(i => i.text).join(''));
  if (!state.resize) return assembleRobot(source, robot, opts);
  if (state.skipped.length || state.lost.length || state.unplaced.length) return fail('有機構或電控的尺寸或位置無法核對，請先確認配置。');
  let work = setDrill(structuredClone(source), robot.space?.drilled || [], false);
  const mounted = riders(work.modules, chassis.ids);
  for (const id of mounted) {
    work = release(work, id);
    if (!work) return fail('無法重新定位車上機構。');
  }
  const resized = await resizeFourWheel(work, chassis.ids, plan.spec, opts.tick);
  if (!resized.ok) return resized;
  const space = { ...robot.space, place: placeOf(plan, robot.space?.place), lock: plan.spec, drilled: undefined };
  const r = await assembleRobot(resized.work, { ...robot, space }, opts);
  if (!r || !r.plan.ok || r.failed.length || mounted.some(id => !r.work.modules.find(m => m.id === id)?.mount && !work.modules.find(m => m.id === id)?.source?.startsWith('tray-')))
    return fail(r?.said.join('') || '機構無法裝回，請加大底盤或調整位置。');
  // 電控螺絲和機構固定孔是實體用途，最後再核對一次，不能當作可省略的格孔。
  const conflict = tabNutPlans(r.work.comps, r.work.modules, r.work.params, {
    stockMm: 3, exportSettings: r.work.fabrication?.export
  }).find(p => chassis.ids.includes(p.moduleId) && !p.ok);
  if (conflict) return fail(conflict.reason || '固定孔與榫槽衝突，請移動機構或控制板。');
  const boards = r.robot.space.boards || [];
  const required = [...robot.space?.boards || [], ...plan.items.filter(i => i.board?.holes).map(i => i.board)];
  const missing = required.find(b => !boards.some(q => q.id === b.id));
  if (missing) return fail('電控板固定孔無法對齊，請加大底盤或調整位置。');
  if (!robot.space?.lock) delete r.robot.space.lock;
  r.ok = true;
  r.said.unshift('底盤改成 ' + plan.ch.A + ' × ' + plan.ch.B + ' mm。');
  return r;
}

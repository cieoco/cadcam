import { parse } from './text.js';
import { build } from './build.js';
import { cardOf, OWN_UPRIGHT } from '../module-card.js';
import { assign, groupsOf } from '../my-robot.js';
import { insert, assembleRobot } from '../robot-assemble.js';
import { motionIssue } from '../seat-rule.js';
import { P, PLATE, settle } from '../own-ops.js';
import { prepareMotorParts } from '../project-envelope.js';

const fail = reason => ({ ok: false, reason: reason.replace(/(?:Blank|Mod)\d+(?:_\d+)*/g, '零件') });

// 列出固定板上的孔。從下緣補排時，只有這些孔的排號跟著增加。
function frameHoles(model, id) {
  const holes = model.motors.filter(m => m.on?.part === id).map(m => m.on.at);
  for (const r of model.relations) {
    for (const [i, end] of ['a', 'b'].entries()) {
      if (r[end] !== id) continue;
      holes.push(r.at?.[end]);
      for (const pair of r.pairs || []) holes.push(pair[i]);
      if (end === 'b' && r.anchors) holes.push(...r.anchors);
    }
  }
  return holes.filter(Array.isArray);
}

function template(built) {
  const { comps, params, modules } = built;
  return { ...modules[0], kind: 'blocks-module', v: 1, source: OWN_UPRIGHT, comps, params };
}

async function mount(work, robot, fn, built) {
  const added = insert(work, template(built));
  const [id] = added.ids;
  const placed = await assembleRobot(added.work, assign(robot, fn, added.ids));
  if (!placed) return fail('找不到可承接立板的底盤。');
  const group = groupsOf(placed.work.modules, placed.robot, fn).find(g => g.ids.includes(id));
  if (!group || !placed.work.modules.find(m => m.id === group.root)?.mount)
    return fail(placed.said.join('') || '立板或小底座沒有可固定的位置。');
  const result = await settle(placed.work, placed.robot, fn, id);
  if (result.hit) return fail(result.hit);
  // 重排可能換掉小底座。分別取樣立板和目前的承接模組。
  const current = groupsOf(result.work.modules, result.robot, fn).find(g => g.ids.includes(id));
  if (!current || !result.work.modules.find(m => m.id === current.root)?.mount)
    return fail('重新避讓後，機構未固定在車上。');
  for (const key of new Set([id, current.root])) {
    const issue = await motionIssue(result.work, new Set([key]));
    if (issue) return fail(issue);
  }
  return { ok: true, work: result.work, robot: result.robot, id, said: [...placed.said, ...(result.said || [])] };
}

/** 從文字建立單一機構的裝車候選。保留原行程與零件間的相對孔距。 */
export async function putLibrary(work, robot, fn, text, { preview = false } = {}) {
  const parsed = parse(text);
  if (!parsed.ok) return fail(`第 ${parsed.line} 行：${parsed.reason}`);
  if (!robot?.slots?.chassis?.length) return fail('請先放入底盤。');
  const { model } = parsed;
  const base = model.parts.find(p => p.cols && model.motors.some(m => m.on?.part === p.id))
    || model.parts.find(p => p.cols);
  if (!base) return fail('機構需要一片固定底板。');
  const holes = frameHoles(model, base.id);
  const extent = i => Math.max(1, ...holes.map(h => typeof h[i] === 'number' ? h[i] : 1 + Math.ceil(parseFloat(h[i]) / P)));
  const cols = extent(0), rows = extent(1);
  if (cols > base.cols || rows > base.rows)
    return fail(`${base.name}的安裝孔超出板面，至少需要 ${cols}×${rows} 孔。`);
  const original = build(model);
  if (!original.ok) return fail(original.reason);
  if (original.work.modules.length !== 1) return fail('一次只能裝一組共用固定底板的機構。');
  await prepareMotorParts(original.work);
  const card = cardOf(original.work, undefined, { moduleId: OWN_UPRIGHT });
  if (!card) return fail('無法算出立板與活動零件的行程範圍。');
  const first = await mount(work, robot, fn, original.work);
  // 選單只取試裝通過的未接合模板，讓既有放置流程決定最後位置。
  if (first.ok) return preview ? { ok: true, template: template(original.work) } : first;

  // 行程低於板底時補足落差，另試留兩排避開接合五金。
  const extra = Math.ceil(Math.max(0, -card.active.lo[2]) / P) + 2;
  const size = { cols: base.cols, rows: base.rows + extra };
  const need = `${base.name}下緣預留兩排避讓，需 ${size.cols}×${size.rows} 孔`;
  if (size.rows > PLATE.most) return fail(`${first.reason}。${need}，超過 ${PLATE.most} 排上限。`);
  base.rows = size.rows;
  for (const h of holes) h[1] = typeof h[1] === 'number' ? h[1] + extra : `${parseFloat(h[1]) + extra * P}mm`;
  const raised = build(model);
  if (!raised.ok) return fail(`${need}，但${raised.reason}`);
  const next = await mount(work, robot, fn, raised.work);
  if (!next.ok) return fail(`${first.reason}。${need}，試裝後仍無法固定：${next.reason}`);
  const notice = `${base.name}從下緣加高 ${extra * P} mm，改為 ${size.cols}×${size.rows} 孔。`;
  if (preview) return { ok: true, template: template(raised.work), notice };
  return { ...next, size, said: [notice, ...next.said] };
}

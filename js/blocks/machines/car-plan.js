/** 撿球車：把推算好的尺寸建成作品、讀回作品裡的車、替換成新尺寸。純資料，無 DOM；確認前不動原作品。 */
import { buildRecipe, saveWork, closeWork } from '../work-builder.js';
import { CAR_SOURCE, carRecipe, carSize, planCar, cellsProblem, INTAKE_ALIAS } from './ball-car.js';
import { compositeToTemplate, instantiateComposite, insertOffset, referencedParamKeys } from '../module-operations.js';
import { pointKeysFor } from '../part-types.js';
import { assemblyFamily } from '../assembly-membership.js';
import { slotProblem } from '../module-slots.js';
import { normalizeSnapshot } from '../schema.js';
import { prepareMotorParts, readStoredProject } from '../project-envelope.js';
import { faceCandidateModel } from '../face-candidate.js';
import { checkMaterialInterference } from '../material-interference.js';
import { motorCollisionParts } from '../../blocks3d/motor-collision.js';
import { withPivotHardware } from '../../blocks3d/pivot-hardware.js';

const fail = reason => ({ ok: false, reason }), clone = v => structuredClone(v);
const built = new Map();   // 同一尺寸只建一次；每次取用都給複本

/** 孔數 → 整車組合範本（根為下底板，標上來源以便日後認得）。 */
export async function carTemplate(spec) {
  const key = [spec.cols, spec.rows, spec.cells, spec.ballMm].join();
  if (!built.has(key)) {
    const r = await buildRecipe({ recipe: carRecipe(spec), check: false });
    if (!r.ok) return fail(r.message || '無法產生這組尺寸。');
    const raw = saveWork({ workId: r.workId }).payload; closeWork(r.workId);
    await prepareMotorParts(raw);
    const w = normalizeSnapshot(readStoredProject(raw)), root = w?.modules.find(m => !m.mount);
    if (!root || w.modules.length !== 5) return fail('整車接合不完整，未產生作品。');
    const issue = carIssue(w);
    if (issue) return fail(issue);
    built.set(key, { template: compositeToTemplate(w.comps, w.modules, w.params, root.id), fabrication: w.fabrication });
  }
  return { ok: true, ...clone(built.get(key)) };
}

const sceneOf = w => faceCandidateModel({ work: { comps: w.comps, modules: w.modules, topo: { params: w.params }, params: w.params, fabrication: w.fabrication } }, { theta: 0, motorAngles: {} });
/** 逐件比對（含同一片板上的馬達、螺絲與隔柱）；一般組立檢查只看不同模組之間。 */
export function carIssue(w) {
  const scene = sceneOf(w);
  if (!scene.model || scene.solveValidity?.valid === false) return '整車姿態無法求解。';
  const lost = (scene.model.geometryDiagnostics || []).find(d => d.kind !== 'pins');
  if (lost) return `整車有接合不完整：${lost.reason || lost.code}。`;
  const model = withPivotHardware(scene.model), own = p => ({ ...p, moduleId: /^(connection|pivot|joint|motor|servo)/.test(p.partId) ? p.moduleId : p.partId });
  const report = checkMaterialInterference({ ...model, materialParts: model.materialParts.map(own), collisionParts: motorCollisionParts(model, w.fabrication).map(own) });
  const bad = report.findings[0];
  return bad ? `零件互撞：${bad.partIds.map(id => w.comps.find(c => c.id === id)?.name || id).join('、')}。` : '';
}

/** 作品裡的撿球車；尺寸直接由零件讀回，不另存一份。edited：零件或接合已和標準車不同。 */
export async function carsInWork(source) {
  const cars = [];
  for (const root of source.modules || []) {
    if (root.source !== CAR_SOURCE || under(source.modules, root)) continue;
    const ids = assemblyFamily(source.modules, root.id), comps = source.comps.filter(c => ids.includes(c.moduleId)), params = source.params || source.topo?.params || {}, spec = readSpec(root, comps, params);
    if (!spec) { cars.push({ id: root.id, ids, spec: null, edited: true }); continue; }
    const made = ids.length === 5 ? await carTemplate(spec) : { ok: false };
    const edited = !made.ok || signature(made.template) !== signature(compositeToTemplate(source.comps, source.modules, params, root.id));
    cars.push({ id: root.id, ids, spec, size: carSize(spec), edited });
  }
  return cars;
}
// 上下水平板共用設計時，標記會同步到頂板；只認同一組裡最底層的那片。
function under(modules, m) {
  for (let n = 0, p = m; n < modules.length && p?.mount; n++) { p = modules.find(x => x.id === p.mount.to.module); if (p?.source === CAR_SOURCE) return true; }
  return false;
}
function readSpec(root, comps, params) {
  const base = comps.find(c => c.moduleId === root.id && c.standardBlank?.kind === 'plate'), gear = comps.find(c => c.type === 'gear'), disk = comps.find(c => c.shape === 'disk' && c.wheelWidthMm === undefined);
  if (!base || !gear || !disk) return null;
  const holes = key => Math.round(Number(params[key]) / 8 * 1e4) / 1e4 + 1, cols = holes(base.gParam), rows = holes(base.r1Param), cells = gear.teeth / 2, ballMm = cells * 8 - 1 - disk.diameterMm;
  return [cols, rows, cells].every(Number.isInteger) && Number.isFinite(ballMm) ? { cols, rows, cells, ballMm } : null;
}
// 只比尺寸、孔與接合方式：編號依出現順序代換，位置、顏色、名稱、馬達編號不算修改。
const SKIP = new Set(['x', 'y', 'color', 'name', 'physicalMotor', 'motor', 'motorAngles', 'translation', 'ref', 'home', 'outputs', 'output', 'designInstance', 'faceParts', 'source', 'ports', 'phaseOffset', 'isInput', 'type', 'mates', 'base', 'servoStart', 'servoEnd', 'rigidGroups']);
export function signature({ comps, modules, params }) {
  const ids = new Set(), seen = new Map();
  const note = v => { if (v) ids.add(v); };
  comps.forEach(c => { note(c.id); pointKeysFor(c).forEach(k => note(c[k]?.id)); (c.holes || []).forEach(h => note(h.id)); (c.standardBlank?.mountHoles || []).forEach(h => note(h.id)); });
  modules.forEach(m => note(m.id)); const used = [...referencedParamKeys(comps)].filter(k => k in params); used.forEach(note);
  const word = v => { if (!ids.has(v)) return v; if (!seen.has(v)) seen.set(v, '#' + seen.size); return seen.get(v); };
  const walk = v => typeof v === 'string' ? word(v) : typeof v === 'number' ? Math.round(v * 1e3) / 1e3 : Array.isArray(v) ? v.map(walk) : v && typeof v === 'object'
    ? Object.keys(v).filter(k => !SKIP.has(k) && v[k] !== undefined).sort().map(k => [k, walk(v[k])]) : v;
  const c = comps.map(p => [p.type, walk(p)]), m = modules.map(walk);
  return JSON.stringify([c, m, used.map(k => [word(k), walk(params[k])]).sort((a, b) => a[0] < b[0] ? -1 : 1)]);
}

/** 產生候選：replace 為要換掉的車（根模組 id），空白則另加一台。 */
export async function planCarWork(source, brief, { replace = '' } = {}) {
  const plan = planCar(brief);
  if (!plan.ok) return plan;
  const params = source.params || source.topo?.params || {}, stock = source.fabrication?.cnc?.stockThicknessMm;
  let rest = { ...source, comps: source.comps || [], modules: source.modules || [], params }, place = { x: 0, y: 0 }, old = null;
  if (replace) {
    old = (await carsInWork(source)).find(c => c.id === replace);
    if (!old) return fail('找不到要修改的車，請重新開啟。');
    if (rest.modules.find(m => m.id === replace).mount) return fail('車子已裝在其他零件上；請先拆下再修改。');
    if (old.ids.length !== 5) return fail(old.ids.length > 5 ? '車上還接有其他零件；請先拆下，再修改。' : '車子的模組已拆開；請先重新接合，或另加一台。');
    if (old.edited) return fail('這台車已逐片改過，不自動重算，以免蓋掉您的修改。可以另加一台。');
    const gone = new Set(old.ids), root = rest.comps.find(c => c.moduleId === replace), baseId = rest.modules.find(m => m.id === replace).base;
    place = pointAt(rest.comps, baseId) || { x: root.p1.x, y: root.p1.y };
    rest = { ...rest, comps: rest.comps.filter(c => !gone.has(c.moduleId)), modules: rest.modules.filter(m => !gone.has(m.id)) };
    const keep = new Set(referencedParamKeys(rest.comps)), drop = new Set(referencedParamKeys(source.comps.filter(c => gone.has(c.moduleId))));
    rest.params = Object.fromEntries(Object.entries(params).filter(([k]) => keep.has(k) || !drop.has(k)));
  }
  if (rest.comps.length && stock && stock !== 3) return fail(`作品的板厚是 ${stock} mm；撿球車目前只支援 3 mm。`);
  const full = slotProblem(rest, 5);
  if (full) return fail(full);
  const made = await carTemplate(plan.spec);
  if (!made.ok) return made;
  const tokens = new Set(rest.modules.map(m => m.id)), motors = new Set();
  JSON.stringify(rest.comps, (k, v) => { if (k === 'physicalMotor') motors.add(String(v)); else if (k === 'id' && typeof v === 'string') tokens.add(v); return v; });
  Object.keys(rest.params).forEach(k => tokens.add(k));
  const r = instantiateComposite(made.template, { counter: Number(source.counter) || 0, existingTokens: tokens, usedMotorIds: [...motors], place });
  if (!old && rest.comps.length) {
    const off = insertOffset(rest.comps, r.comps, 80, { ...rest.params, ...r.params }, { sideBySide: true });
    const again = instantiateComposite(made.template, { counter: Number(source.counter) || 0, existingTokens: tokens, usedMotorIds: [...motors], place: { x: place.x + off.dx, y: place.y + off.dy } });
    Object.assign(r, again);
  }
  const root = r.modules.find(m => !m.mount), ids = r.modules.map(m => m.id), gone = new Set(old?.ids || []);
  const members = source.assemblyMembers || source.topo?.assemblyMembers;
  const drive = r.comps.find(c => c.type === 'gear' && c.isInput) || r.comps.find(c => c.type === 'gear');
  const work = { ...rest, comps: [...rest.comps, ...r.comps], modules: [...rest.modules, ...r.modules], params: { ...rest.params, ...r.params }, counter: r.counter,
    fabrication: rest.comps.length ? source.fabrication || made.fabrication : made.fabrication,
    ...(members || !rest.comps.length ? { assemblyMembers: [...(members || []).filter(id => !gone.has(id)), ...ids] } : {}) };
  // 新車帶入填寫的最大外形；作品已有設定或只是改尺寸時不動。
  if (!old && !source.sizeLimit && !source.comps?.length) work.sizeLimit = { lengthMm: brief.lengthMm, widthMm: brief.widthMm, heightMm: brief.heightMm };
  delete work.topo;
  if (drive?.physicalMotor || drive?.p1?.physicalMotor) work.activeMotor = String(drive.physicalMotor || drive.p1.physicalMotor);
  const only = { ...work, comps: r.comps, modules: r.modules, assemblyMembers: ids };
  return { ...plan, work, rootModule: root.id, preview: sceneOf(only), car: { ids }, changes: old ? changed(old.size, plan.size) : [] };
}
function pointAt(comps, id) {
  for (const c of comps) for (const k of pointKeysFor(c)) if (c[k]?.id === id) return { x: c[k].x, y: c[k].y };
  return null;
}
function changed(a, b) {
  const f = v => Number(v.toFixed(1));
  return [['lengthMm', '車長'], ['widthMm', '車寬'], ['intakeMm', '進料寬'], ['rollerMm', '滾輪外徑'], ['gapMm', '滾輪間隙']].filter(([k]) => Math.abs(a[k] - b[k]) > 0.05).map(([k, t]) => `${t} ${f(a[k])} → ${f(b[k])} mm`);
}
export { planCar, carSize, cellsProblem, INTAKE_ALIAS };

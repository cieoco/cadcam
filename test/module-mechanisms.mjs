// 升降臂與其他機構 → 移動底盤（SDD-BLOCK-MODULE-CATALOG 第 3 輪）：逐項核對來源、獨立副本、運動、輸出與重開。
import { readFileSync } from 'node:fs';
import { check as record, report } from './_harness.mjs';
const check = (name, value) => { record(name, value); return !!value; };

class FE { constructor() { this.children = []; this.style = {}; this.dataset = {}; } get firstChild() { return this.children[0] || null; } appendChild(c) { this.children.push(c); return c; } removeChild(c) { this.children = this.children.filter(x => x !== c); } addEventListener() {} setAttribute() {} getAttribute() { return null; } querySelector() { return null; } }
const els = new Map();
globalThis.document = { getElementById: id => { if (!els.has(id)) els.set(id, new FE()); return els.get(id); }, createElement: () => new FE() };
globalThis.location = { origin: 'http://localhost', pathname: '/blocks.html' };

const { S } = await import('../js/blocks/state.js');
const { createModuleEditor } = await import('../js/blocks/module-editor.js');
const { BLOCK_EXAMPLES, getExample, loadUnitStarts } = await import('../js/blocks/examples.js');
const { registerJsonEntry } = await import('../js/blocks/json-examples.js');
const { MODULE_SOURCES, isAcceptedModule } = await import('../js/blocks/module-sources.js');
const { BUILTIN_MODULES, builtinTemplate, compositeToTemplate, instantiateComposite, instantiateTemplate, normalizeTemplate, unmountModule } = await import('../js/blocks/module-ops.js');
const { normalizeSnapshot, toSnapshot } = await import('../js/blocks/schema.js');
const { compileAssembly, solveAssembly } = await import('../js/blocks/assembly.js');
const { buildFaceCandidate, validateFaceCandidate, faceCandidateModel } = await import('../js/blocks/face-candidate.js');
const { checkMaterialInterference } = await import('../js/blocks/material-interference.js');
const { buildLivePlacementCandidate, livePlacementCandidateModel } = await import('../js/blocks/live-placement-candidate.js');
const { prepareScopedExport } = await import('../js/blocks/export-scope.js');
const { prepareMotorParts } = await import('../js/blocks/project-envelope.js');
const { loadAssemblyPinScene } = await import('../js/blocks3d/assembly-pin-runtime.js');
const { contactFaceSelection, sameFacePlacement } = await import('../js/blocks/face-wizard-ui.js');
const { withPivotHardware } = await import('../js/blocks3d/pivot-hardware.js');
const { motorCollisionParts } = await import('../js/blocks3d/motor-collision.js');
const { buildShareUrl } = await import('../js/blocks/storage.js');
const { decodeShareString } = await import('../js/share-codec.js');
await loadUnitStarts(); await loadAssemblyPinScene();
await (await import('../js/blocks/design-instance-runtime.js')).loadDesignInstances();

const clone = v => JSON.parse(JSON.stringify(v));
for (const e of JSON.parse(readFileSync(new URL('../examples/index.json', import.meta.url), 'utf8')).examples) if (MODULE_SOURCES[e.id]?.module || MODULE_SOURCES[e.id]?.parts) {
  const raw = JSON.parse(readFileSync(new URL('../' + e.file, import.meta.url), 'utf8')); await prepareMotorParts(raw); registerJsonEntry(e, raw, BLOCK_EXAMPLES, {});
}
const toasts = [];
const editor = createModuleEditor({ pushUndo: () => S.undoStack.push('u' + S.undoStack.length), rebuild() {}, draw() {}, transient: m => toasts.push(m), downloadJson() {}, viewCenter: () => ({ x: 0, y: 0 }), loadLibraryText: () => null, saveLibraryText() {} });
const load = snapshot => { const s = normalizeSnapshot(clone(snapshot)); S.comps = s.comps; S.modules = s.modules; S.topo = { params: s.params }; S.counter = s.counter; S.fabrication = s.fabrication; S.undoStack = []; S.theta = 0; S.activeMotor = '1'; S.motorAngles = {}; S.mode = 'design'; S.selectedTriangleId = null; };
const work = () => ({ comps: S.comps, modules: S.modules, params: S.topo.params, counter: S.counter, fabrication: S.fabrication });
const snap = (w = work()) => toSnapshot(w.comps, w, w.counter, { modules: w.modules, fabrication: w.fabrication });
const strings = v => { const out = new Set(); (function visit(x) { if (typeof x === 'string') out.add(x); else if (x && typeof x === 'object') Object.entries(x).forEach(([k, y]) => { if (!Array.isArray(x)) out.add(k); visit(y); }); })(v); return out; };
const idsOf = comps => new Set(comps.flatMap(c => [c.id, ...['p1', 'p2', 'p3'].map(k => c[k]?.id), ...(c.holes || []).map(h => h.id)]).filter(Boolean));
// 每顆馬達的編號與行程；連續轉的馬達取一圈。
const motors = comps => { const m = new Map(); for (const c of comps) { const id = c.motorMount?.motor || (c.type === 'motor' ? c.motor : null) || c.physicalMotor || c.p1?.physicalMotor; if (id && !m.has(id) && (c.isInput || c.type === 'motor' || c.motorMount || c.type === 'gear')) m.set(String(id), [c.servoStart ?? 0, c.servoEnd ?? 330]); } return [...m]; };
const solve = (comps, modules, params, angles) => solveAssembly(compileAssembly(comps, modules, { params }), { thetaDeg: angles['1'] || 0, motorAngles: { ...Object.fromEntries(motors(comps).map(m => [m[0], 0])), ...angles } });
// 同一設計內接點兩兩距離；與放在哪裡、轉向無關。
const shape = (comps, sol, bare) => { const by = {}; for (const c of comps) for (const k of ['p1', 'p2', 'p3']) if (c[k]?.id && sol.points[c[k].id]) (by[c.moduleId || ''] ||= new Map()).set(bare(c[k].id), sol.points[c[k].id]); return Object.values(by).map(m => { const p = [...m].sort((a, b) => a[0] < b[0] ? -1 : 1); return p.flatMap(([a, u], i) => p.slice(i + 1).map(([b, v]) => [a + '|' + b, Math.hypot(u.x - v.x, u.y - v.y)])); }).flat(); };
const deviation = (a, b) => { const B = new Map(b); return a.length === b.length ? Math.max(0, ...a.map(([k, d]) => B.has(k) ? Math.abs(d - B.get(k)) : Infinity)) : Infinity; };
// 加工檔：只看圖元與座標，扣掉圖面原點平移。
const drawing = text => { const L = text.split(/\r?\n/).map(s => s.trim()), ents = []; for (let i = 0; i + 1 < L.length; i += 2) { if (L[i] === '0') ents.push([L[i + 1], []]); else if (ents.length && ['10', '20', '11', '21', '40', '8'].includes(L[i])) ents.at(-1)[1].push([L[i], L[i + 1]]); } const g = ents.filter(e => e[1].some(x => x[0] === '10')), min = c => Math.min(...g.flatMap(e => e[1].filter(x => x[0][0] === c && x[0] !== '40' && +x[0] % 10 < 2 && (x[0].startsWith(c))).map(x => +x[1]))); const ox = min('1'), oy = min('2'); return g.map(e => [e[0], e[1].map(([c, v]) => c === '8' ? v : c[0] === '1' ? +v - ox : c[0] === '2' ? +v - oy : +v)]); };
const sameDrawing = (a, b) => a.length === b.length && a.every((e, i) => e[0] === b[i][0] && e[1].length === b[i][1].length && e[1].every((v, k) => typeof v === 'number' ? Math.abs(v - b[i][1][k]) < .003 : v === b[i][1][k]));
const exported = (x, scope, extra = {}) => prepareScopedExport({ ...x, topo: { params: x.params }, exportSettings: x.fabrication.export }, { scope, ...extra }, 'dxf').files;

// 板件、樞軸五金與馬達本體一起檢查；回傳干涉的零件對。
const withHardware = (x, motorAngles) => { const s = faceCandidateModel({ ok: true, work: x, validation: { checks: [] } }, { theta: motorAngles['1'] || 0, motorAngles }); if (!s.solveValidity.valid) return ['無解']; const d = withPivotHardware(s.model), have = new Set((d.collisionParts || []).map(p => p.partId)); return checkMaterialInterference({ ...d, collisionParts: [...(d.collisionParts || []), ...motorCollisionParts(d, x.fabrication).filter(p => !have.has(p.partId))] }).findings.map(f => f.pairId); };
const chassis = getExample('four-wheel-chassis').snapshot;
// 隔板盒、疊盒與板材作品的跨作品加入與副本由 module-catalog 等板材測試驗收。
const entries = BUILTIN_MODULES.filter(m => isAcceptedModule(m) && !['block-gear-gripper', 'four-wheel-chassis', 'roller-frame', 'cross-divider-box', 'stackable-organizer', 'stackable-workshop', 'panel-drawer-cabinet', 'panel-modular-tool-rack','napkin-holder','two-ear-tote','slope-front-bin'].includes(m.id));
const only = process.env.ONLY?.split(',');
// Split the growing catalogue and the assembly scenarios across processes under the same runner timeout.
const suite = new URL(import.meta.url).search.slice(1);
const assembly = suite === 'assembly';
for (const entry of entries.filter((e,i) => only ? only.includes(e.id) : !assembly && i%2 === Number(suite === 'second'))) {
  const label = entry.name, example = normalizeSnapshot(clone(getExample(entry.source).snapshot));
  load(chassis);
  const n = S.comps.length, before = JSON.stringify([S.comps, S.modules, Object.entries(S.topo.params)]), keys = Object.keys(S.topo.params);
  const okA = await editor.insertBuiltin(entry.id), A = S.comps.slice(n), MA = S.modules.slice(4);
  const okB = await editor.insertBuiltin(entry.id), B = S.comps.slice(n + A.length), MB = S.modules.slice(4 + MA.length);
  if (!check(`${label}：可加入底盤兩次，各一次復原`, okA === true && okB === true && S.undoStack.length === 2)) { console.log(toasts.slice(-2)); continue; }
  check(`${label}：底盤不變`, JSON.stringify([S.comps.slice(0, n), S.modules.slice(0, 4), keys.map(k => [k, S.topo.params[k]])]) === before);
  const srcComps = entry.part ? example.comps.filter(c => c.moduleId === entry.part) : example.comps;
  check(`${label}：零件數與來源相同`, A.length === srcComps.length && B.length === srcComps.length);
  const [ia, ib] = [A, B].map(idsOf), [ra, rb] = [strings([A, MA]), strings([B, MB])];
  check(`${label}：兩組的零件、孔、參數互不引用，也不指向底盤`, ![...ia].some(id => rb.has(id)) && ![...ib].some(id => ra.has(id)) && ![...idsOf(S.comps.slice(0, n))].some(id => ra.has(id)));
  const [ma, mb] = [A, B].map(motors), ms = motors(srcComps);
  check(`${label}：馬達數相同且編號不重複`, (['mecanum-chassis', 'finger-organizer', 'drawer-cabinet', 'modular-tool-rack'].includes(entry.id) || ma.length > 0) && ma.length === ms.length && new Set([...motors(S.comps.slice(0, n)), ...ma, ...mb].map(m => m[0])).size === motors(S.comps.slice(0, n)).length + ma.length + mb.length);
  // 運動：同一角度下與來源逐點比較，另一組不動。
  const suffix = /_\d+$/, bare = id => id.replace(suffix, ''); let worst = 0, still = 0, valid = true; const rest = shape(B, solve(S.comps, S.modules, S.topo.params, {}), bare);
  ma.forEach(([id, [lo, hi]], i) => { for (let k = 0; k <= 6; k++) {
    const deg = lo + (hi - lo) * k / 6, a = solve(S.comps, S.modules, S.topo.params, { [id]: deg }), s = solve(example.comps, example.modules, example.params, { [ms[i][0]]: deg });
    valid &&= a.isValid && s.isValid; worst = Math.max(worst, deviation(shape(A, a, bare), shape(srcComps, s, x => x))); still = Math.max(still, deviation(shape(B, a, bare), rest));
  } });
  if (!check(`${label}：全行程與來源相同，另一組不動`, valid && worst < 1e-3 && still < 1e-9)) console.log({ valid, worst, still, ma, ms });
  const again = normalizeSnapshot(clone(snap()));
  check(`${label}：存檔重開不變`, again.comps.length === S.comps.length && JSON.stringify(again.modules) === JSON.stringify(normalizeSnapshot(clone(snap(again))).modules) && again.modules.length === S.modules.length);
  // 加工檔：整組機構與來源逐片比較（子組件在整車裡多了接合孔槽，改比範本單獨開啟時的輸出）。
  const t = builtinTemplate(entry.id), ref = entry.part || !entry.root ? { ...instantiateTemplate(normalizeTemplate(t).template, { counter: 0, place: { x: 0, y: 0 } }), fabrication: t.fabrication } : example;
  const refMods = ref.module ? [ref.module] : ref.modules, one = { comps: S.comps.slice(0, n + A.length), modules: S.modules.slice(0, 4 + MA.length), params: S.topo.params, fabrication: S.fabrication };
  try {
    const got = exported({ ...one, comps: A, modules: MA }, 'assembly'), want = exported({ comps: ref.comps, modules: refMods, params: ref.params, fabrication: ref.fabrication }, 'assembly');
    const cmp = got.length && got.length === want.length && got.every((f, i) => sameDrawing(drawing(f.text), drawing(want[i].text)));
    if (!check(`${label}：DXF ${want.length} 片與來源相同`, cmp)) console.log(got.map((f, i) => [f.name || f.filename, want[i]?.name || want[i]?.filename, want[i] && sameDrawing(drawing(f.text), drawing(want[i].text))]));
  } catch (e) { check(`${label}：DXF 與來源相同（${e.message}）`, false); }
  try { const shared = normalizeSnapshot(decodeShareString(buildShareUrl(snap(one)).split('#m=')[1])); check(`${label}：底盤加一組可分享並還原`, JSON.stringify(shared) === JSON.stringify(normalizeSnapshot(clone(snap(one))))); }
  catch (e) { check(`${label}：底盤加一組可分享（${e.message}）`, false); }
  // 單獨一組連同樞軸螺絲、螺帽與馬達本體都要有空間；只查板件會漏掉壓在軸頭上的零件。
  const solo = { comps: A, modules: MA, params: S.topo.params, fabrication: S.fabrication }, poses = (ma.some(([, [lo, hi]]) => hi - lo > 300) ? [0, .15, .3, .45, .6, .75, .9] : [0, .5, 1]).map(f => Object.fromEntries(ma.map(([id, [lo, hi]]) => [id, lo + (hi - lo) * f])));
  const clash = [...new Set(poses.flatMap(angles => withHardware(solo, angles)))];
  if (!check(`${label}：含軸端五金與馬達本體，行程取樣沒有干涉`, clash.length === 0)) console.log(clash.slice(0, 6));
  // 放進組立台時不落在底盤裡。
  const root = MA.find(m => !m.mount);
  if (entry.id === 'scissor-lift' || entry.id === 'crank-slider-pusher') {
    const rail = A.find(c => c.type === 'slider'), plate = A.find(c => c.type === 'triangle');
    const fastener = { ...chassis.modules.find(m => m.id === 'Mod1').mount.face.selection.fastener, peers: [], setCount: 1 };
    const mount = { childId: root.id, hostEndpoint: { moduleId: 'Mod141', partId: 'Blank137_141' }, childEndpoint: { partId: plate.id },
      selection: { hostFace: 'top', childFace: 'back', alignU: 0, alignV: 0, gap: 0, offsetU: 0, offsetV: 0, quarterTurns: 0, fastener } };
    const candidate = buildFaceCandidate(one, mount);
    const ready = candidate.ok && await validateFaceCandidate(candidate);
    check(label + '：缺少軌道安裝點不可接合', !buildFaceCandidate({ ...one, comps: one.comps.map(c => c === rail ? { ...c, m2: null } : c) }, mount).ok);
    if (check(label + '：固定座板可接上底盤，保留滑軌未檢查提示', ready.saveable && ready.validation.coverage.notSupported.some(x => x.kind === 'rails'))) {
      const [motor, [lo, hi]] = ma[0];
      const poses = [lo, (lo + hi) / 2, hi].map(deg => {
        const scene = faceCandidateModel(candidate, { motorAngles: { [motor]: deg } });
        const model = scene.model.orthogonal.find(x => x.id === root.id).model;
        const body = model.carriages.find(x => x.id === rail.id);
        return { fixed: model.rails.find(x => x.id === rail.id), body, valid: scene.solveValidity.valid };
      });
      check(label + '：軌道不動，滑塊隨馬達移動且導螺絲間距正確', poses.every(({fixed, body, valid}) => valid && fixed && JSON.stringify(fixed) === JSON.stringify(poses[0].fixed) && Math.abs(Math.hypot(body.bodyA.x-body.bodyB.x,body.bodyA.y-body.bodyB.y) - rail.carriageLen) < .001) && new Set(poses.map(p => JSON.stringify(p.body.bodyA))).size > 1);
      const saved = normalizeSnapshot(clone(snap(ready.work)));
      const off = unmountModule(saved.comps, saved.modules, root.id, saved.params, {});
      check(label + '：重開、拆下再接合', saved.modules.find(m => m.id === root.id).mount && off.ok !== false && !off.modules.find(m => m.id === root.id).mount && buildFaceCandidate({ ...one, ...off }, mount).ok);
    }
  }
  // 帶底座的平放，立板的直立；每項只跑實際會用的平面，避免單支測試逼近時限。
  for (const plane of [entry.root ? 'xy' : 'xz']) {
    const c = buildLivePlacementCandidate({ comps: one.comps, modules: one.modules, topo: { params: one.params, assemblyMembers: one.modules.slice(0, 4).map(m => m.id) }, counter: S.counter, fabrication: one.fabrication }, { id: root.id, plane, targetModuleId: 'Mod2', pose: { theta: 0 } });
    const hits = c.ok ? checkMaterialInterference(livePlacementCandidateModel(c, { theta: 0 }).model).findings : null;
    check(`${label}：以 ${plane} 放進組立不與底盤重疊`, hits?.length === 0);
  }
}
// 滑軌機構以固定座板接合，保留滑塊行程。
const JOINABLE = ['anchor', 'bar', 'triangle', 'gear', 'rack', 'slider', 'syringe'];
if (!suite) check('列入的模組都能接合；包含兩組滑軌來源', entries.every(e => builtinTemplate(e.id).comps.every(c => JOINABLE.includes(c.type))) && ['scissor-lift', 'crank-slider-pusher'].every(id => MODULE_SOURCES[id].status === '通過' && BUILTIN_MODULES.some(m => m.source === id)));

// ---------- 子組件的邊界 ----------
// 以下以整車上的舊升降臂為對象（第二支點與子組件邊界）；上面的逐項稽核用目錄現行範本。
if (!only && assembly) await import('./fixtures/legacy-geared-lift-arm.mjs');
const full = normalizeSnapshot(clone(getExample('lifting-claw-car').snapshot));
if (!only && assembly) {
  const arm = builtinTemplate('geared-lift-arm');
  check('升降臂只取自己的五件與輸出端，不帶走整車的接合', arm.comps.length === full.comps.filter(c => c.moduleId === 'ClawLift').length && arm.outputs.map(o => o.id).join() === 'tool' && !('mount' in arm) && arm.fabrication.mg995Mount.cableNotchWidthMm === 6);
  check('整車與超出上限的整機沒有加入資格', ['lifting-claw-car', 'vex-iq-armbot-desktop-3d', 'vex-iq-flex-chassis-lift'].every(id => MODULE_SOURCES[id].kind === 'open' && MODULE_SOURCES[id].note && !isAcceptedModule({ id, source: id })) && !isAcceptedModule({ id: 'geared-lift-arm', source: 'four-wheel-chassis' }));
  let dropped = 0; const side = compositeToTemplate(full.comps, full.modules, full.params, 'Bearing', n => { dropped = n; });
  const axles = t => t.modules.flatMap(m => m.mount?.face?.selection.axles || []);
  check('收藏右軸座：接到升降臂的軸解除並回報，組內兩支鎖固軸保留', dropped === 1 && axles(side).length === 2 && axles(side).every(x => x.locked) && full.modules.find(m => m.id === 'Sleeve').mount.face.selection.axles.length === 3);
  const old = clone(side); old.modules[1].mount.face.selection.axles.push({ a: ['ClawLiftArm', 0, 0], b: ['Blank202', 16, 8], locked: false, gap: 9 });
  const read = normalizeTemplate(old);
  check('先前收藏、仍指向組外的模組讀回時同樣解除', read.ok && axles(read.template).length === 2 && read.warnings.some(w => /組外/.test(w)));
  const r = instantiateComposite(side, { counter: 300 });
  load({ ...clone(chassis), comps: [...clone(chassis).comps, ...r.comps], modules: [...clone(chassis).modules, ...r.modules], params: { ...chassis.params, ...r.params } });
  check('右軸座單獨放進底盤作品沒有遺失的軸', !faceCandidateModel({ ok: true, work: work(), validation: { checks: [] } }, { theta: 0 }).model.geometryDiagnostics.some(d => d.code === 'axle_invalid'));
}

// ---------- 升降臂接上板，臂端接夾爪 ----------
if (!only && assembly) {
  load(chassis);
  for (const id of ['geared-lift-arm', 'fused-gear-gripper', 'geared-lift-arm', 'block-gear-gripper']) await editor.insertBuiltin(id);
  const [arm1, claw1, arm2, claw2] = S.modules.slice(4), find = (m, type) => S.comps.find(c => c.moduleId === m.id && c.type === type).id;
  const fastener = { ...chassis.modules.find(m => m.id === 'Mod1').mount.face.selection.fastener, peers: [], setCount: 1 };
  let w = work(); const join = (childId, hostEndpoint, partId, selection) => { const r = buildFaceCandidate(w, { childId, hostEndpoint, childEndpoint: { partId }, selection: { alignU: 0, alignV: 0, gap: 0, quarterTurns: 0, ...selection } }); if (r.ok) w = { ...w, comps: r.work.comps, modules: r.work.modules, params: r.work.params }; else console.log(r.reason); return r.ok; };
  const deck = { moduleId: 'Mod141', partId: 'Blank137_141' };
  const mountArm = (arm, offsetV) => join(arm.id, { ...deck }, find(arm, 'triangle'), { hostFace: 'top', childFace: 'back', offsetU: -32, offsetV, fastener });
  const mountClaw = (claw, arm) => { const plate = find(claw, 'triangle'); return join(claw.id, { moduleId: arm.id, outputId: 'tool', partId: find(arm, 'bar') }, plate, { brackets: { enabled: true, offsets: { L1: 0, R1: 0, L2: 0 }, childPart: plate }, hostFace: 'front', childFace: 'bottom', offsetU: -88, offsetV: -3, quarterTurns: 1 }); };
  check('升降臂以榫槽鎖到上板', mountArm(arm1, -16));
  const beforeClaw = JSON.stringify(w.modules.find(m => m.id === arm1.id));
  check('一體夾爪以角碼接到臂端', mountClaw(claw1, arm1) && JSON.stringify(w.modules.find(m => m.id === arm1.id)) === beforeClaw);
  const armMotor = motors(w.comps.filter(c => c.moduleId === arm1.id))[0][0], clawMotor = motors(w.comps.filter(c => c.moduleId === claw1.id))[0][0];
  const sweep = (x, a, c, angles, grips) => angles.flatMap(deg => grips.map(g => { const s = faceCandidateModel({ ok: true, work: x, validation: { checks: [] } }, { theta: 0, motorAngles: { [a]: deg, [c]: g } }); if (!s.solveValidity.valid) return ['無解']; const d = withPivotHardware(s.model), have = new Set((d.collisionParts || []).map(p => p.partId)); return checkMaterialInterference({ ...d, collisionParts: [...(d.collisionParts || []), ...motorCollisionParts(d, x.fabrication).filter(p => !have.has(p.partId))] }).findings.map(f => f.pairId); })).flat();
  const used = (x, ids) => ({ ...x, modules: x.modules.filter(m => ids.includes(m.id)), comps: x.comps.filter(c => ids.includes(c.moduleId)) });
  const car = ['Mod2', 'Mod1', 'Mod139', 'Mod141'];
  check('升降 −60°～59°、夾爪 0°～50° 沒有干涉（含馬達本體）', sweep(used(w, [...car, arm1.id, claw1.id]), armMotor, clawMotor, [59, 0, -60], [0, 50]).length === 0);

  {
    const { addSupport, crossPins, releasePin, supportPairs, addPin } = await import('../js/blocks/second-support.js');
    const src=used(w,[...car,arm1.id,claw1.id]),before=JSON.stringify(src);
    const result=await addSupport(src,arm1.id,full);
    check('第二支點與兩片右支架一次接上，原作不變 · '+(result.reason||''),result.ok&&JSON.stringify(src)===before);
    if(result.ok){
      const dual=result.work, pin=crossPins(dual,arm1.id)[0];
      check('雙側支撐升降臂與工具端六個姿態',pin&&sweep(dual,armMotor,clawMotor,[-60,0,59],[0,50]).length===0);
      const free=releasePin(dual,pin), scene=faceCandidateModel({ok:true,work:free,validation:{checks:[]}},{theta:0});
      const pairs=supportPairs(free,arm1.id,scene.model);
      check('保留兩支鎖固軸，僅一組同軸孔可接回',pairs.length===1&&pairs[0].row.gap===9&&free.modules.find(m=>m.id===pin.module).mount.face.selection.axles.length===2);
      const again=await addPin(free,pairs[0]);
      check('接回既有軸座、不重複開孔',again.ok&&again.work.modules.length===dual.modules.length&&crossPins(again.work,arm1.id).length===1);
      check('偏移轉軸拒絕',!(await addPin(free,{...pairs[0],row:{...pairs[0].row,gap:10}})).ok);
      const detached=unmountModule(dual.comps,dual.modules,arm1.id,dual.params,{});
      check('整臂拆下時解除跨接軸，右座兩顆螺絲仍保留',detached.ok&&detached.modules.find(m=>m.id===pin.module).mount.face.selection.axles.length===2);
    }
  }
  // 臂端抬升：夾爪跟著臂走，夾爪開合不影響臂。
  const at = (x, a) => faceCandidateModel({ ok: true, work: x, validation: { checks: [] } }, { theta: 0, motorAngles: { [armMotor]: a, [clawMotor]: 0 } }).model.materialParts, z = (list, id) => list.find(p => p.partId === id).pose.matrix;
  const low = at(w, 59), high = at(w, 0), plate1 = find(claw1, 'triangle');
  check('夾爪隨臂升降', Math.abs(z(high, plate1)[14] - z(low, plate1)[14]) > 40 && JSON.stringify(z(high, find(claw2, 'triangle'))) === JSON.stringify(z(low, find(claw2, 'triangle'))));
  const gap = solve(w.comps, w.modules, w.params, {}); check('整組求解成立', gap.isValid);
  check('第二支臂接積木夾爪，第一支不變', (first => mountClaw(claw2, arm2) && JSON.stringify(w.modules.filter(m => [arm1.id, claw1.id].includes(m.id))) === first)(JSON.stringify(w.modules.filter(m => [arm1.id, claw1.id].includes(m.id)))));
  const s = normalizeSnapshot(clone(snap(w)));
  check('兩支臂與兩組夾爪存檔重開，四處接合都在', s.modules.length === 8 && s.modules.filter(m => m.mount).length === 6 && JSON.stringify(s.modules) === JSON.stringify(normalizeSnapshot(clone(s)).modules));
  const copy = compositeToTemplate(w.comps, w.modules, w.params, arm1.id), r = instantiateComposite(normalizeTemplate(copy).template, { counter: 900 });
  check('臂加夾爪整組收藏再加入，接到自己的工具端', r.modules.length === 2 && r.modules[1].mount.to.module === r.modules[0].id && r.modules[1].mount.to.output === 'tool' && ![...strings(r.modules)].some(x => [arm1.id, claw1.id, plate1].includes(x)));
  S.comps = w.comps; S.modules = w.modules; S.topo = { params: w.params };
  const off = unmountModule(w.comps, w.modules, claw1.id, w.params, { thetaDeg: 0, motorAngles: {} });
  check('拆下夾爪只解除臂端接合，升降臂與上板不動', off.ok !== false && !off.modules.find(m => m.id === claw1.id).mount && JSON.stringify(off.modules.find(m => m.id === arm1.id)) === JSON.stringify(w.modules.find(m => m.id === arm1.id)));
  // 介面用面對面／貼齊／置中定位，主接合面欄位仍是預設值；角碼要能依實際相接的面配置，位置不變。
  const plate2 = find(claw1, 'triangle'), free = { ...w, modules: w.modules.map(m => m.id === claw1.id ? { ...m, mount: null } : m) };
  const ends = { childId: claw1.id, hostEndpoint: { moduleId: arm1.id, outputId: 'tool', partId: find(arm1, 'bar') }, childEndpoint: { partId: plate2 } };
  const placed = buildFaceCandidate(free, { ...ends, selection: { hostFace: 'top', childFace: 'bottom', alignU: 0, alignV: 0, offsetU: 0, offsetV: 0, gap: 0, quarterTurns: 0, faceRelations: [{ kind: 'mate', hostFaces: ['front'], childFaces: ['bottom'], offsetMm: 0 }, { kind: 'flush', hostFaces: ['right'], childFaces: ['front'], offsetMm: 36 }, { kind: 'center', hostFaces: ['bottom', 'top'], childFaces: ['left', 'right'], offsetMm: -3 }] } });
  const member = placed.work.modules.find(m => m.id === claw1.id), contact = contactFaceSelection(placed.work, member);
  const bracketed = buildFaceCandidate(placed.work, { ...ends, reselect: true, selection: { ...contact, brackets: { enabled: true, offsets: {}, childPart: plate2, fitToEdge: true } } });
  check('用面關係定位後可改用角碼固定，位置不變', contact.hostFace === 'front' && contact.childFace === 'bottom' && bracketed.ok && bracketed.bracket.brackets.length === 2 && sameFacePlacement(member.mount, bracketed.work.modules.find(m => m.id === claw1.id).mount));
  check('已有固定件或主接合面已對應時不改寫', contactFaceSelection(placed.work, { ...member, mount: { ...member.mount, face: { ...member.mount.face, selection: contact } } }) === contact && (f => contactFaceSelection(w, f) === f.mount.face.selection)(w.modules.find(m => m.id === arm1.id)));
  check('失去工具端時不能接夾爪', !buildFaceCandidate({ ...w, comps: w.comps.filter(c => c.id !== find(arm2, 'bar')), modules: w.modules.map(m => m.id === claw2.id ? { ...m, mount: null } : m) }, { childId: claw2.id, hostEndpoint: { moduleId: arm2.id, outputId: 'tool', partId: find(arm2, 'bar') }, childEndpoint: { partId: find(claw2, 'triangle') }, selection: { hostFace: 'front', childFace: 'bottom', alignU: 0, alignV: 0, offsetU: -88, offsetV: -3, gap: 0, quarterTurns: 1 } }).ok);
}
// ---------- 蟹爪車：兩支鎖固、馬達本體與軸端都有空間 ----------
if (!only && assembly) {
  const raw = JSON.parse(readFileSync(new URL('../examples/four-wheel-claw-rover.json', import.meta.url), 'utf8')); await prepareMotorParts(raw);
  const rover = normalizeSnapshot(raw), claw = rover.modules.find(m => m.name === '精巧雙齒輪蟹爪'), axles = claw.mount.face.selection.axles || [];
  check('蟹爪座以兩支相距 48 mm 的鎖固軸接上頂板', axles.length === 2 && axles.every(a => a.locked) && Math.abs(axles[0].b[2] - axles[1].b[2]) === 48 && !faceCandidateModel({ ok: true, work: rover, validation: { checks: [] } }, { theta: 0 }).model.geometryDiagnostics.some(d => d.code === 'axle_invalid'));
  const motor = motors(rover.comps.filter(c => c.moduleId === claw.id))[0];
  check('蟹爪車全行程沒有干涉', motor[1].concat(0).every(deg => withHardware(rover, { [motor[0]]: deg }).length === 0));
  check('零件名稱標的馬達編號與實際相同', ['four-wheel-claw-rover', 'vex-v5-clawbot-3d', 'compact-crab-claw', 'compact-parallel-claw'].every(id => { const p = JSON.parse(readFileSync(new URL(`../examples/${id}.json`, import.meta.url), 'utf8')), x = p.project || p; return x.comps.every(c => { const label = /M(\d)）$/.exec(c.name || ''); return !label || x.comps.some(m => m.type === 'motor' && m.motor === label[1] && m.drives.body === c.id); }); }));
}
report(assembly ? 'module-mechanisms-assembly' : suite ? 'module-mechanisms-2' : 'module-mechanisms');

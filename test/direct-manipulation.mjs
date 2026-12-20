// 直接操作（3D 落點 → 定位 → 固定 → 調整 → 拆下）端到端：定位不動、固定不挪位、輸出/分享/運動一致。
import { readFileSync } from 'node:fs';
import { check, report } from './_harness.mjs';
const W = '../js/blocks/';
class FE { constructor() { this.children = []; this.style = {}; this.dataset = {}; } appendChild(c) { this.children.push(c); return c; } addEventListener() {} setAttribute() {} getAttribute() { return null; } }
globalThis.document = { getElementById: () => new FE(), createElement: () => new FE() };
globalThis.location = { origin: 'http://localhost', pathname: '/blocks.html' };
const { S } = await import(W + 'state.js');
const { createModuleEditor } = await import(W + 'module-editor.js');
const { getExample, loadUnitStarts, BLOCK_EXAMPLES } = await import(W + 'examples.js');
const { normalizeSnapshot, toSnapshot } = await import(W + 'schema.js');
const { buildFaceCandidate, validateFaceCandidate, faceCandidateModel } = await import(W + 'face-candidate.js');
const { registerJsonEntry } = await import(W + 'json-examples.js');
const { MODULE_SOURCES } = await import(W + 'module-sources.js');
const { prepareMotorParts } = await import(W + 'project-envelope.js');
const { inferDropMount } = await import(W + 'drop-mount.js');
const { canAdjustMount, checkedMountAdjust } = await import(W + 'mount-adjust.js');
const { sameFacePlacement } = await import(W + 'face-wizard-ui.js');
const { faceFastenerSelection } = await import(W + 'fastener-choice.js');
const { TAB_NUT_DEFAULTS } = await import(W + 'tab-nut-geometry.js');
const { prepareScopedExport } = await import(W + 'export-scope.js');
const { buildShareUrl } = await import(W + 'storage.js');
const { decodeShareString } = await import('../js/share-codec.js');
const { unmountModule } = await import(W + 'module-ops.js');
await loadUnitStarts();
const clone = v => JSON.parse(JSON.stringify(v));
const root = new URL('../', import.meta.url);
for (const e of JSON.parse(readFileSync(new URL('examples/index.json', root), 'utf8')).examples)
  if (MODULE_SOURCES[e.id]?.module || MODULE_SOURCES[e.id]?.parts) {
    const raw = JSON.parse(readFileSync(new URL(e.file, root), 'utf8'));
    await prepareMotorParts(raw);
    registerJsonEntry(e, raw, BLOCK_EXAMPLES, {});
  }
await (await import('../js/blocks3d/assembly-pin-runtime.js')).loadAssemblyPinScene();
await (await import(W + 'design-instance-runtime.js')).loadDesignInstances();
const s = normalizeSnapshot(structuredClone(getExample('four-wheel-chassis').snapshot));
Object.assign(S, { comps: s.comps, modules: s.modules, topo: { params: s.params }, counter: s.counter, fabrication: s.fabrication, undoStack: [], theta: 0, motorAngles: {} });
const ed = createModuleEditor({ pushUndo() {}, rebuild() {}, draw() {}, transient() {}, downloadJson() {}, viewCenter: () => ({ x: 0, y: 0 }), loadLibraryText: () => null, saveLibraryText() {} });
await ed.insertBuiltin('scissor-lift');
const id = S.modules.at(-1).id;
const src = { comps: S.comps, modules: S.modules, topo: { ...S.topo, assemblyMembers: S.modules.slice(0, 4).map(m => m.id) }, counter: S.counter, fabrication: S.fabrication };
const HOST = 'Blank137_141', pose = { theta: 0 };
const top = { partId: HOST, worldNormal: { x: 0, y: 0, z: 1 } };
const t0 = Date.now();
const modOf = (w, mid = id) => w.modules.find(m => m.id === mid);

// 1 定位
const r0 = inferDropMount(src, { id, hit: top, pose });
const v0 = r0.ok ? await validateFaceCandidate(r0.candidate, pose) : null;
check('1 置中落點可存檔且未 fail', r0.ok && v0.saveable === true && v0.validation.status !== 'fail', JSON.stringify([r0.ok, r0.code, v0?.saveable, v0?.validation?.status]));
const positioned = clone(v0.work);
const pm = modOf(positioned);
check('1 定位後無固定件且可直接調整', pm?.mount?.face && !pm.mount.face.selection.fastener && canAdjustMount(pm));

// 2 固定（同 UI renderFixingPrompt）
const { to, face } = pm.mount;
const fsel = faceFastenerSelection(face.selection, 'tab-nut', { offsets: {}, childPart: face.childPart, tabNut: { ...TAB_NUT_DEFAULTS, contactMode: 'actual' } });
const fc = buildFaceCandidate(positioned, { childId: id, reselect: true, hostEndpoint: { ...to, moduleId: to.module }, childEndpoint: { partId: face.childPart }, selection: fsel });
const vf = fc.ok ? await validateFaceCandidate(fc, pose) : null;
check('2 雙榫＋M3 候選建立且可存檔', fc.ok && vf.saveable === true && vf.validation.status !== 'fail', JSON.stringify([fc.ok, fc.reason, vf?.saveable, vf?.validation?.status]));
const fixed = clone(vf.work), fm = modOf(fixed);
check('2 固定不改變位置', sameFacePlacement(pm.mount, fm.mount));
check('2 固定後有 fastener 且不可再直接調整', !!fm.mount.face.selection.fastener && !canAdjustMount(fm));

// 3 DXF
const exported = (w) => prepareScopedExport({ ...w, topo: { params: w.params || w.topo?.params }, exportSettings: w.fabrication.export }, { scope: 'assembly' }, 'dxf').files;
const fp = exported(positioned), ff = exported(fixed);
const nm = f => f.name || f.filename;
const changed = ff.filter(f => { const o = fp.find(x => nm(x) === nm(f)); return !o || o.text !== f.text; }).map(nm);
console.log('DXF 變動檔案:', JSON.stringify(changed));
check('3 DXF 檔數相同且有檔案變動', fp.length === ff.length && fp.length > 0 && changed.length > 0, JSON.stringify([fp.length, ff.length, changed]));
check('3 變動含承接板與固定板', changed.some(n => /Blank137/.test(n)) && changed.some(n => /Blank2_143/.test(n)), JSON.stringify(changed));
check('3 其他檔案完全相同', changed.length < ff.length && changed.length <= 4, JSON.stringify([changed.length, ff.length]));

// 4 分享與重開
const snapOf = w => toSnapshot(w.comps, { ...w, params: w.params || w.topo?.params }, w.counter, { modules: w.modules, fabrication: w.fabrication });
let reopened = null;
try {
  const snap = snapOf(fixed);
  const shared = normalizeSnapshot(decodeShareString(buildShareUrl(snap).split('#m=')[1]));
  reopened = shared;
  check('4 分享後還原與存檔一致', JSON.stringify(shared) === JSON.stringify(normalizeSnapshot(clone(snap))));
  check('4 重開後接合相同', JSON.stringify(modOf(shared).mount) === JSON.stringify(fm.mount));
} catch (e) { check('4 分享重開（' + e.message + '）', false); }

// 5 固定後運動
const motorComp = fixed.comps.find(c => c.moduleId === id && (c.motorMount || c.type === 'motor' || c.physicalMotor));
const motorId = String(motorComp?.motorMount?.motor || motorComp?.motor || motorComp?.physicalMotor || '5');
const lo = motorComp?.servoStart ?? 0, hi = motorComp?.servoEnd ?? 330;
const rail = fixed.comps.find(c => c.moduleId === id && c.type === 'slider');
const candFixed = { ok: true, work: fixed, validation: { checks: [] } };
const poses = [lo, (lo + hi) / 2, hi].map(deg => {
  const sc = faceCandidateModel(candFixed, { motorAngles: { [motorId]: deg } });
  const m = sc.model.orthogonal.find(x => x.id === id).model;
  return { valid: sc.solveValidity.valid, fixed: m.rails.find(x => x.id === rail.id), body: m.carriages.find(x => x.id === rail.id) };
});
console.log('motor', motorId, lo, hi);
check('5 三個角度都有解', poses.every(p => p.valid && p.fixed && p.body));
check('5 軌道不動', poses.every(p => JSON.stringify(p.fixed) === JSON.stringify(poses[0].fixed)));
check('5 滑塊位置隨馬達改變', new Set(poses.map(p => JSON.stringify(p.body.bodyA))).size > 1);

// 6 調整
const a1 = await checkedMountAdjust(positioned, id, { offsetU: -20 }, { theta: 0 });
check('6 offsetU -20 成功', a1.ok && modOf(a1.work).mount.face.selection.offsetU === -20, JSON.stringify([a1.ok, a1.reason]));
const a2 = a1.ok ? await checkedMountAdjust(a1.work, id, { offsetU: 0 }, { theta: 0 }) : null;
check('6 offsetU 回 0 不遺失', a2?.ok && modOf(a2.work).mount.face.selection.offsetU === 0, JSON.stringify([a2?.ok, a2?.reason]));
const q = pm.mount.face.selection.quarterTurns || 0;
const a3 = await checkedMountAdjust(positioned, id, { quarterTurns: q + 2 }, { theta: 0 });
check('6 quarterTurns +2 成功', a3.ok && modOf(a3.work).mount.face.selection.quarterTurns === (q + 2) % 4, JSON.stringify([a3.ok, a3.reason]));
const a4 = await checkedMountAdjust(positioned, id, { offsetU: 400 }, { theta: 0 });
check('6 離板偏移 400 被拒並附原因', a4.ok === false && !!a4.reason, JSON.stringify(a4.reason));
if (a1.ok) {
  const t1 = modOf(a1.work).mount.face, t0f = pm.mount.face;
  check('6 -20 後平移改變、旋轉不變', JSON.stringify(t1.translation) !== JSON.stringify(t0f.translation) && t1.rotation.every((r, i) => r.every((v, j) => Math.abs(v - t0f.rotation[i][j]) < 1e-6)));
}

// 7 拆下再接回原件
const off = unmountModule(fixed.comps, fixed.modules, id, fixed.topo?.params || fixed.params, {});
const om = off.modules?.find(m => m.id === id);
check('7 拆下後模組仍在且無 mount', off.ok !== false && !!om && !om.mount, JSON.stringify([off.ok, !!om, om?.mount]));
const detached = { ...fixed, comps: off.comps || fixed.comps, modules: off.modules, topo: { ...(fixed.topo || src.topo), assemblyMembers: [...src.topo.assemblyMembers, id] } };
const re = inferDropMount(detached, { id, hit: top, pose });
const vr = re.ok ? await validateFaceCandidate(re.candidate, pose) : null;
check('7 重新落下重用原件、不新增副本', re.ok && re.reused === true && re.moduleId === id && re.candidate.work.modules.length === detached.modules.length, JSON.stringify([re.ok, re.code, re.reused, re.moduleId, detached.modules.length, re.candidate?.work?.modules?.length]));
check('7 重接候選有效', !!vr && vr.saveable === true && vr.validation.status !== 'fail', JSON.stringify([vr?.saveable, vr?.validation?.status]));

// 8 無目標與自身、底面
const self = inferDropMount(src, { id, hit: { partId: 'Blank2_143', worldNormal: top.worldNormal }, pose });
check('8 點到自己的板 → self', !self.ok && self.code === 'self', self.code);
const bot = inferDropMount(src, { id, hit: { partId: HOST, worldNormal: { x: 0, y: 0, z: -1 } }, pose });
const vb = bot.ok ? await validateFaceCandidate(bot.candidate, pose) : null;
check('8 底面可建立但驗證 fail（UI 不得提交）', bot.ok && vb.validation.status === 'fail', `${bot.ok} ${bot.reason || ''} ${vb?.validation?.status}`);

console.log(`耗時 ${Date.now() - t0} ms`);
report('direct-manipulation');

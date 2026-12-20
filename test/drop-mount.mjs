// 3D 落點 → 面接合候選（drop-mount）：置中吸附、偏移、保留使用者值、錯誤碼與原件重用。
import { readFileSync } from 'node:fs';
import { check, report } from './_harness.mjs';
const W = '../js/blocks/';
class FE { constructor() { this.children = []; this.style = {}; this.dataset = {}; } appendChild(c) { this.children.push(c); return c; } addEventListener() {} setAttribute() {} getAttribute() { return null; } }
globalThis.document = { getElementById: () => new FE(), createElement: () => new FE() };
globalThis.location = { origin: 'http://localhost', pathname: '/blocks.html' };
const { S } = await import(W + 'state.js');
const { createModuleEditor } = await import(W + 'module-editor.js');
const { getExample, loadUnitStarts, BLOCK_EXAMPLES } = await import(W + 'examples.js');
const { normalizeSnapshot } = await import(W + 'schema.js');
const { validateFaceCandidate, faceCandidateModel } = await import(W + 'face-candidate.js');
const { candidateHostFace } = await import(W + 'face-candidate-view.js');
const { registerJsonEntry } = await import(W + 'json-examples.js');
const { MODULE_SOURCES } = await import(W + 'module-sources.js');
const { prepareMotorParts } = await import(W + 'project-envelope.js');
const { DROP_SNAP_MM, unmountedOccurrence, dropChildPlate, prepareDrop, inferDropMount } = await import(W + 'drop-mount.js');
await loadUnitStarts();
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
const before = JSON.stringify(src);

// 1 中心落點
const r0 = inferDropMount(src, { id, hit: top, pose });
check('中心落點成功且置中', r0.ok && r0.selection.hostFace === 'top' && r0.selection.childFace === 'back' && r0.selection.offsetU === 0 && r0.selection.offsetV === 0 && r0.centered.u && r0.centered.v && r0.childPart === 'Blank2_143' && r0.hostId === 'Mod141', JSON.stringify([r0.ok, r0.selection, r0.centered, r0.childPart, r0.hostId, r0.reason]));

// 2 驗證
const v0 = await validateFaceCandidate(r0.candidate);
check('候選可存檔且未 fail', v0.saveable === true && v0.validation.status !== 'fail', `${v0.saveable} ${v0.validation?.status}`);
check('滑軌未驗證仍標示 rails', (v0.validation.coverage?.notSupported || []).some(i => i.kind === 'rails'), JSON.stringify((v0.validation.coverage?.notSupported || []).map(i => i.kind)));

// 3 不改動來源
check('來源物件未被修改', JSON.stringify(src) === before);

// 4 偏移
const sc = faceCandidateModel(r0.candidate, pose);
const f = candidateHostFace({ ...r0.candidate, model: sc.model, hostReference: sc.hostReference }, 'top');
const at = (du, dv) => ({ x: f.center.x + f.u.x * du + f.v.x * dv, y: f.center.y + f.u.y * du + f.v.y * dv, z: f.center.z + f.u.z * du + f.v.z * dv });
const drop = (du, dv, extra = {}) => inferDropMount(src, { id, hit: { ...top, world: at(du, dv) }, pose, ...extra });
const a = drop(5, -4);
check('近中心吸附置中', a.ok && a.selection.offsetU === 0 && a.selection.offsetV === 0 && a.centered.u && a.centered.v, JSON.stringify([a.selection, a.centered]));
const b = drop(30, 0);
check('沿 u 偏移 30', b.ok && b.selection.offsetU === 30 && b.selection.offsetV === 0 && !b.centered.u && b.centered.v, JSON.stringify([b.selection, b.centered]));
const c = drop(-25, 18);
check('偏移 (-25,18)', c.ok && c.selection.offsetU === -25 && c.selection.offsetV === 18, JSON.stringify(c.selection));
const d = drop(DROP_SNAP_MM + 1, 0);
check('超出吸附距離 1 mm 不吸附', d.ok && d.selection.offsetU === DROP_SNAP_MM + 1 && !d.centered.u, JSON.stringify([d.selection, d.centered]));

// 5 keep
const k1 = drop(40, 0, { keep: { offsetU: 0 } });
check('keep.offsetU=0 不被落點覆蓋', k1.ok && k1.selection.offsetU === 0 && !k1.centered.u, JSON.stringify([k1.selection, k1.centered]));
const k2 = inferDropMount(src, { id, hit: top, pose, keep: { quarterTurns: 0 } });
check('keep.quarterTurns=0 且 flip=(q+2)%4', k2.ok && k2.selection.quarterTurns === 0 && k2.flip === 2 && r0.flip === (r0.selection.quarterTurns + 2) % 4, JSON.stringify([k2.selection, k2.flip, r0.flip]));

// 6 底面
const bot = inferDropMount(src, { id, hit: { partId: HOST, worldNormal: { x: 0, y: 0, z: -1 } }, pose });
const vb = bot.ok ? await validateFaceCandidate(bot.candidate) : null;
check('底面可建立但驗證 fail（UI 不得提交）', bot.ok && vb.validation.status === 'fail', `${bot.ok} ${vb?.validation?.status} ${bot.reason || ''}`);

// 7 錯誤碼
const e1 = inferDropMount(src, { id, hit: { partId: 'nope' }, pose });
check('不存在零件 → no_host', !e1.ok && e1.code === 'no_host', e1.code);
const e2 = inferDropMount(src, { id, hit: {}, pose });
check('無 partId → no_target', !e2.ok && e2.code === 'no_target', e2.code);
const prep = prepareDrop(src, { id, pose });
const e3 = inferDropMount(src, { id, hit: { partId: 'Blank2_143', worldNormal: top.worldNormal }, pose, prepared: prep });
check('點到自己的板 → self', !e3.ok && e3.code === 'self', e3.code);

// 8 重用未安裝原件
const mid = r0.moduleId;
const w2 = { ...r0.candidate.work, modules: r0.candidate.work.modules.map(m => m.id === mid ? { ...m, mount: null } : m) };
check('unmountedOccurrence 找到原件（真實資料）', unmountedOccurrence(w2, id) === mid, String(unmountedOccurrence(w2, id)));
const re = inferDropMount(w2, { id, hit: top, pose });
check('重用原件不新增副本（真實資料）', re.ok && re.reused === true && re.moduleId === mid && re.candidate.work.modules.length === w2.modules.length, JSON.stringify([re.ok, re.reused, re.moduleId, w2.modules.length, re.candidate?.work?.modules?.length]));

// 9 prepared 重用
let t = performance.now();
const p1 = inferDropMount(src, { id, hit: { ...top, world: at(30, 0) }, pose, prepared: prep });
const m1 = performance.now() - t; t = performance.now();
const p2 = inferDropMount(src, { id, hit: { ...top, world: at(30, 0) }, pose, prepared: prep });
const m2 = performance.now() - t;
console.log(`prepared 第一次 ${m1.toFixed(1)} ms，第二次 ${m2.toFixed(1)} ms`);
check('prepared 重用結果一致', p1.ok && p2.ok && JSON.stringify(p1.selection) === JSON.stringify(p2.selection), JSON.stringify([p1.selection, p2.selection]));

// 10 固定板歧義
const ok = dropChildPlate(prep.work, prep.moduleId);
check('一般情況 dropChildPlate ok', ok.ok && ok.surface.compId === 'Blank2_143', JSON.stringify(ok.code || ok.surface?.compId));
const plate = prep.work.comps.find(x => x.id === 'Blank2_143');
const dupWork = { ...prep.work, comps: [...prep.work.comps, { ...structuredClone(plate), id: 'Blank2_143dup' }] };
const amb = dropChildPlate(dupWork, prep.moduleId);
console.log('ambiguous 結果:', JSON.stringify({ ok: amb.ok, code: amb.code, choices: amb.choices }));
check('兩片固定板 → ambiguous_child', !amb.ok && amb.code === 'ambiguous_child' && amb.choices.length >= 2, JSON.stringify(amb.code || amb.surface?.compId));

console.log(`耗時 ${Date.now() - t0} ms`);
report('drop-mount');

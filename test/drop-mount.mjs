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
const { DROP_SNAP_MM, DROP_TIE_MM, unmountedOccurrence, dropChildPlate, prepareDrop, inferDropMount, resolveDropHits, contactFace } = await import(W + 'drop-mount.js');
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


// 11 resolveDropHits
const mk = (partId, moduleId, distance) => ({ key: `${partId}@${distance}`, partId, moduleId, distance, world: { x: 0, y: 0, z: 0 }, worldNormal: { x: 0, y: 0, z: 1 } });
const hA = mk(HOST, 'Mod141', 100), hB = mk('Blank137', 'Mod2', 100 + DROP_TIE_MM / 2);
const rs1 = resolveDropHits(src, { id, hits: [hA], prepared: prep, pose });
check('單一有效命中 → ok 且回傳該命中', rs1.ok === true && rs1.hit === hA, JSON.stringify([rs1.ok, rs1.code]));
const hB3 = mk('Blank137', 'Mod2', 100.3);
check('DROP_TIE_MM 大於 0.3', DROP_TIE_MM > 0.3, String(DROP_TIE_MM));
const rs2 = resolveDropHits(src, { id, hits: [hA, hB3], prepared: prep, pose });
check('兩片相差 0.3 → ambiguous_host 兩個選項依距離', !rs2.ok && rs2.code === 'ambiguous_host' && rs2.choices.length === 2 && rs2.choices[0].hit === hA && rs2.choices[1].hit === hB3 && rs2.choices[0].hostId === 'Mod141' && rs2.choices[1].hostId === 'Mod2' && rs2.choices[0].partId === HOST && rs2.choices[1].partId === 'Blank137' && rs2.choices.every(x => x.face === 'top'), JSON.stringify([rs2.code, rs2.choices?.map(x => [x.hostId, x.partId, x.face, x.hit.distance])]));
const hB5 = mk('Blank137', 'Mod2', 105);
const rs3 = resolveDropHits(src, { id, hits: [hA, hB5], prepared: prep, pose });
check('第二片相差 5 → 取第一個，不歧義', rs3.ok === true && rs3.hit === hA, JSON.stringify([rs3.ok, rs3.code]));
const hSelf = mk('Blank2_143', 'Mod143', 90), hP2 = mk('Blank137', 'Mod2', 91);
const rs4 = resolveDropHits(src, { id, hits: [hSelf, hP2], prepared: prep, pose });
check('自己的板被略過，選板 2', rs4.ok === true && rs4.hit === hP2, JSON.stringify([rs4.ok, rs4.code, rs4.hit?.partId]));
const rs5 = resolveDropHits(src, { id, hits: [mk('nope', 'ModX', 1), mk('nope2', null, 2)], prepared: prep, pose });
check('只有無效命中 → no_host', !rs5.ok && rs5.code === 'no_host', rs5.code);

// 12 flip
const P2 = { partId: 'Blank137', moduleId: 'Mod2', worldNormal: { x: 0, y: 0, z: 1 } };
const n0 = inferDropMount(src, { id, hit: P2, pose });
const fl = inferDropMount(src, { id, hit: P2, pose, keep: { flip: true } });
check('翻面 quarterTurns=(原+2)%4 且 flipped', n0.ok && fl.ok && fl.selection.quarterTurns === (n0.selection.quarterTurns + 2) % 4 && fl.flipped === true && n0.flipped === false, JSON.stringify([n0.selection, fl.selection, fl.flipped, n0.ok, fl.reason]));
// 板 2 (Mod2/Blank137) 與 Blank137_141 重疊，不論是否翻面驗證皆 material_interference fail；候選驗證改用 Blank137_141 的置中翻面。
const flH = inferDropMount(src, { id, hit: top, pose, keep: { flip: true } });
check('翻面（Blank137_141）quarterTurns=(原+2)%4', flH.ok && flH.flipped === true && flH.selection.quarterTurns === (r0.selection.quarterTurns + 2) % 4, JSON.stringify([flH.ok, flH.selection, r0.selection]));
const vf = await validateFaceCandidate(flH.candidate);
check('翻面候選可存檔且未 fail', vf.saveable === true && vf.validation.status !== 'fail', `${vf.saveable} ${vf.validation?.status}`);
const fm = inferDropMount(src, { id, hit: P2, pose, keep: { flip: true, quarterTurns: 1 } });
check('手動 quarterTurns=1 + flip → 3', fm.ok && fm.selection.quarterTurns === 3 && fm.flipped === true, JSON.stringify([fm.ok, fm.selection, fm.reason]));

// 13 guideSegments
const { guideSegments } = await import(W + 'drop-guides.js');
const { boxFaces } = await import(W + 'face-mate.js');
const D3 = { sub: (p, q) => ({ x: p.x - q.x, y: p.y - q.y, z: p.z - q.z }), dot: (p, q) => p.x * q.x + p.y * q.y + p.z * q.z, len: p => Math.hypot(p.x, p.y, p.z), mid: (p, q) => ({ x: (p.x + q.x) / 2, y: (p.y + q.y) / 2, z: (p.z + q.z) / 2 }) };
const near = (p, q, e = 1e-6) => Math.abs(p.x - q.x) < e && Math.abs(p.y - q.y) < e && Math.abs(p.z - q.z) < e;
const gs = (res) => { const sc = faceCandidateModel(res.candidate, pose); return { sc, g: guideSegments(res.candidate, sc, res.selection) }; };
const { g: g0, sc: sc0 } = gs(r0);
const hf = boxFaces(r0.candidate.hostSurface.box).find(x => x.id === r0.selection.hostFace);
const hframe = candidateHostFace({ ...r0.candidate, model: sc0.model, hostReference: sc0.hostReference }, r0.selection.hostFace);
const um = D3.mid(...g0.u), vm = D3.mid(...g0.v);
check('guide u/v 各 2 點', g0.u.length === 2 && g0.v.length === 2);
check('guide u、v 中點相同（面中心）', near(um, vm) && near(um, hframe.center), JSON.stringify([um, vm, hframe.center]));
check('guide u 長=面寬、v 長=面高', Math.abs(D3.len(D3.sub(g0.u[1], g0.u[0])) - hf.width) < 1e-6 && Math.abs(D3.len(D3.sub(g0.v[1], g0.v[0])) - hf.height) < 1e-6, JSON.stringify([D3.len(D3.sub(g0.u[1], g0.u[0])), hf.width, D3.len(D3.sub(g0.v[1], g0.v[0])), hf.height]));
const hn = hframe.n, hnl = D3.len(hn);
const planeOk = g0.contact?.every(p => Math.abs(D3.dot(D3.sub(p, hframe.center), hn) / hnl) < 1e-6);
check('contact 4 點且都在承接面平面上', g0.contact?.length === 4 && planeOk, JSON.stringify(g0.contact?.map(p => D3.dot(D3.sub(p, hframe.center), hn) / hnl)));
const cen = pts => ({ x: pts.reduce((s, p) => s + p.x, 0) / pts.length, y: pts.reduce((s, p) => s + p.y, 0) / pts.length, z: pts.reduce((s, p) => s + p.z, 0) / pts.length });
check('置中時 contact 形心 = 面中心', near(cen(g0.contact), hframe.center), JSON.stringify([cen(g0.contact), hframe.center]));
const o30 = inferDropMount(src, { id, hit: top, pose, keep: { offsetU: 30 } });
const { g: g30 } = gs(o30);
const un = (() => { const d = D3.sub(g30.u[1], g30.u[0]), l = D3.len(d); return { x: d.x / l, y: d.y / l, z: d.z / l }; })();
const exp = { x: hframe.center.x + un.x * 30, y: hframe.center.y + un.y * 30, z: hframe.center.z + un.z * 30 };
check('offsetU=30 時 contact 形心沿 u 偏 30', o30.ok && o30.selection.offsetU === 30 && near(cen(g30.contact), exp), JSON.stringify([o30.ok, cen(g30.contact), exp]));
check('offsetU=30 時中心線仍在面中心', near(D3.mid(...g30.u), hframe.center) && near(D3.mid(...g30.v), hframe.center));


// 側板（兩顆 TT 馬達左右對稱）丟到上板：長邊著地、橫躺，不以短邊直立插在板中央
{
  const sideDesign = S.modules.find(m => m.id === 'Mod1');
  const rs = inferDropMount(src, { id: sideDesign.id, hit: top, pose });
  const box = rs.ok && rs.candidate.model;
  const sc2 = rs.ok && faceCandidateModel(rs.candidate, pose);
  const parts = sc2?.model?.materialParts?.filter(p => p.moduleId === rs.moduleId && /^Blank/.test(p.partId)) || [];
  const h = parts.map(p => p.box || p.bounds).filter(Boolean).map(b => (b.max.z - b.min.z));
  check('側板丟到上板：長邊（back／front）著地，不以短邊直立', rs.ok && ['back', 'front'].includes(rs.selection.childFace), JSON.stringify([rs.ok, rs.selection, rs.reason]));
  check('側板丟到上板：來源不變', JSON.stringify(src) === before);
  const loose = S.modules.at(-1).id, sm = faceCandidateModel(rs.candidate, pose);
  check('尚未放入組立的設計（剪刀台）不在放入候選的干涉場景裡；作品仍保留它', !src.topo.assemblyMembers.includes(loose) && !sm.model.materialParts.some(p => p.moduleId === loose) && sm.work.modules.some(m => m.id === loose) && !sm.scope.modules.some(m => m.id === loose), JSON.stringify([loose, [...new Set(sm.model.materialParts.map(p => p.moduleId))]]));
  // 靠長邊落點（距吸附位置 12 mm 內）吸到齊邊；接觸面外緣與上板邊緣齊平，輪子在板外、沒有干涉
  const sc3 = faceCandidateModel(rs.candidate, pose), fr = candidateHostFace({ ...rs.candidate, model: sc3.model, hostReference: sc3.hostReference }, 'top');
  const pt = (du, dv) => ({ x: fr.center.x + fr.u.x * du + fr.v.x * dv, y: fr.center.y + fr.u.y * du + fr.v.y * dv, z: fr.center.z + fr.u.z * du + fr.v.z * dv });
  const edgeDrop = dv => inferDropMount(src, { id: sideDesign.id, hit: { ...top, world: pt(3, dv) }, pose });
  const e1 = edgeDrop(-48), e2 = edgeDrop(-62), e0 = edgeDrop(-30);
  const flush = 133 / 2 - 1.5 - 10;   // 上板外形 165 × 133（孔距 152 × 120 加邊距），側板厚 3，外緣內縮 10
  check('靠邊落點吸到外緣內縮 10 mm（偏移 ±55，u 仍置中吸附）', e1.ok && Math.abs(Math.abs(e1.selection.offsetV) - flush) < 1e-9 && e1.selection.offsetU === 0 && e2.ok && e2.selection.offsetV === e1.selection.offsetV, JSON.stringify([e1.selection, e2.selection]));
  check('離邊較遠照舊保留落點偏移', e0.ok && Math.abs(e0.selection.offsetV) === 30, JSON.stringify(e0.selection));
}

// 上板（比承接面寬）蓋在側板 3 mm 上緣：往另一片側板伸出，側板離上板外緣 10 mm
{
  const side = S.comps.find(c => c.moduleId === 'Mod139' && c.type === 'triangle');
  const edgeHit = { partId: side.id, worldNormal: { x: 0, y: 0, z: 1 } }, r0e = inferDropMount(src, { id: 'Mod2', hit: edgeHit, pose });
  const se = faceCandidateModel(r0e.candidate, pose), fe = candidateHostFace({ ...r0e.candidate, model: se.model, hostReference: se.hostReference }, r0e.selection.hostFace);
  const rt = inferDropMount(src, { id: 'Mod2', hit: { ...edgeHit, world: fe.center }, pose });
  check('上板蓋在側板上緣：板面朝下著地、往內伸出 ±55', rt.ok && rt.selection.childFace === 'bottom' && rt.selection.offsetU === 0 && Math.abs(Math.abs(rt.selection.offsetV) - 55) < 1e-9, JSON.stringify([rt.ok, rt.selection, rt.reason]));
}

// 剪刀台固定板只固定一個角：只剩固定孔生成的機架板可接，結果附上「回設計固定第二角」的提示；兩角固定時不附
{
  const one = structuredClone(src), plate = one.comps.find(c => c.moduleId === id && c.type === 'triangle' && c.standardBlank);
  plate.p2.type = 'floating';
  const rn = inferDropMount(one, { id, hit: top, pose }), r2 = inferDropMount(src, { id, hit: top, pose });
  check('板只固定一個角：放入結果提示回設計固定第二角', rn.ok && rn.childPart === 'frame' && /只固定了一個角/.test(rn.note || '') && !r2.note, JSON.stringify([rn.ok, rn.childPart, rn.note, r2.note, rn.reason]));
}

{
  // A、B 兩角固定的板以 A–B 邊著地；板畫在任何高度（含負 y）都一樣，A–B 邊在上方時改用另一緣。
  const plate = (ya, yc) => ({ comps: [{ id: 'P', type: 'triangle', p1: { id: 'P.A', type: 'fixed', x: 0, y: ya }, p2: { id: 'P.B', type: 'fixed', x: 64, y: ya }, p3: { id: 'P.C', type: 'floating', x: 0, y: yc } }] });
  const box = (lo, hi) => ({ compId: 'P', kind: 'part', box: { min: { x: -6.5, y: lo, z: 0 }, max: { x: 70.5, y: hi, z: 3 } } });
  check('A–B 邊著地：板畫在 y=-80、y=6、A–B 在上方', contactFace(plate(-80, 16), 'M', box(-86.5, 22.5), 'top') === 'back' && contactFace(plate(6.3, 102.3), 'M', box(-0.2, 108.8), 'top') === 'back' && contactFace(plate(96, 0), 'M', box(-6.5, 102.5), 'top') === 'front');
}
console.log(`耗時 ${Date.now() - t0} ms`);
report('drop-mount');

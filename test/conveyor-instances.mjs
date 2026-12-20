// 四軸輸送架 → 移動底盤（SDD-BLOCK-MODULE-CATALOG 第 2 輪）：軸組、傳動與送球狀態跟著各自的背板。
import { readFileSync } from 'node:fs';
import { check, report } from './_harness.mjs';

class FE { constructor(tag = 'div') { this.tagName = tag; this.children = []; this.style = {}; this.dataset = {}; this.listeners = {}; this.attrs = {}; this.textContent = ''; } get firstChild() { return this.children[0] || null; } appendChild(c) { this.children.push(c); return c; } append(...c) { c.forEach(x => { if (x && typeof x === 'object') x.parent = this; }); this.children.push(...c); } remove() { if (this.parent) this.parent.children = this.parent.children.filter(c => c !== this); } removeChild(c) { this.children = this.children.filter(x => x !== c); return c; } addEventListener() {} setAttribute(k, v) { this.attrs[k] = String(v); } getAttribute(k) { return this.attrs[k] ?? null; } querySelector(q) { return q === '[data-stack]' ? this.children.find(c => c.dataset?.stack !== undefined) || null : null; } }
const els = new Map();
globalThis.document = { getElementById: id => { if (!els.has(id)) els.set(id, new FE()); return els.get(id); }, createElement: tag => new FE(tag) };
globalThis.location = { origin: 'http://localhost', pathname: '/blocks.html' };

const { S } = await import('../js/blocks/state.js');
const { createModuleEditor } = await import('../js/blocks/module-editor.js');
const { BLOCK_EXAMPLES, getExample, loadUnitStarts } = await import('../js/blocks/examples.js');
const { registerJsonEntry } = await import('../js/blocks/json-examples.js');
const { normalizeSnapshot, toSnapshot } = await import('../js/blocks/schema.js');
const { buildFaceCandidate, faceCandidateModel } = await import('../js/blocks/face-candidate.js');
const { checkMaterialInterference } = await import('../js/blocks/material-interference.js');
const { TAB_NUT_DEFAULTS } = await import('../js/blocks/tab-nut-geometry.js');
const { liftState, liftGuides, setLiftState, dropLiftState } = await import('../js/blocks/lift-state.js');
const { loadAssemblyPinScene } = await import('../js/blocks3d/assembly-pin-runtime.js');
const { shaftStacks, stackControls } = await import('../js/blocks3d/shaft-stack.js');
const { rollerPlacement } = await import('../js/blocks3d/roller-preview.js');
const { rollerMotion } = await import('../examples/roller-motion.js');
const { layout } = await import('../examples/roller-layout.js');
const { exampleFrame, frame, plates } = await import('../examples/roller-frame.js');
const { prepareScopedExport } = await import('../js/blocks/export-scope.js');
const { compositeToTemplate, instantiateComposite, parseLibrary, serializeLibrary } = await import('../js/blocks/module-ops.js');
const { planDeleteParts } = await import('../js/blocks/delete-part.js');
const { buildShareUrl } = await import('../js/blocks/storage.js');
const { decodeShareString } = await import('../js/share-codec.js');
const { Group, Vector3, Matrix4 } = await import('../js/vendor/three.module.js');
await loadUnitStarts(); await loadAssemblyPinScene();

const clone = v => JSON.parse(JSON.stringify(v));
const toasts = []; let libraryText = null;
const editor = createModuleEditor({ pushUndo: () => S.undoStack.push('u' + S.undoStack.length), rebuild() {}, draw() {}, transient: m => toasts.push(m), downloadJson() {}, viewCenter: () => ({ x: 0, y: 0 }), loadLibraryText: () => libraryText, saveLibraryText: t => { libraryText = t; } });
const load = snapshot => { const s = normalizeSnapshot(clone(snapshot)); S.comps = s.comps; S.modules = s.modules; S.topo = { params: s.params }; S.counter = s.counter; S.fabrication = s.fabrication; S.undoStack = []; S.theta = 0; S.activeMotor = '1'; S.motorAngles = {}; S.mode = 'design'; S.selectedTriangleId = null; };
const work = () => ({ comps: S.comps, modules: S.modules, params: S.topo.params, counter: S.counter, fabrication: S.fabrication });
const scene = (w = work()) => faceCandidateModel({ ok: true, work: w, validation: { checks: [] } }, { theta: 0 });
const snap = (w = work()) => toSnapshot(w.comps, w, w.counter, { modules: w.modules, fabrication: w.fabrication });
const throws = fn => { try { fn(); return false; } catch { return true; } };
const hardware = placement => { const root = new Group(), tick = rollerMotion(root, placement.g, ...placement.fixture), list = []; root.traverse(o => list.push(o)); const n = name => list.filter(o => o.name === name).length; return { tick, bearings: n('608ZZ'), shafts: n('Ø8'), gears: n('11T'), motor: n('JGA25-370'), chains: list.filter(o => o.isInstancedMesh && o.userData.step).map(o => o.count).join(), ball: list.find(o => o.geometry?.type === 'SphereGeometry').visible }; };
const full = h => h.bearings === 8 && h.shafts === 4 && h.gears === 8 && h.motor === 1 && h.chains === '32,32,32,42' && h.ball;

// ---------- 來源 ----------
const file = JSON.parse(readFileSync(new URL('../examples/roller-frame.json', import.meta.url), 'utf8'));
// 延遲載入失敗時範例不在清單：不留下半套。
load(getExample('four-wheel-chassis').snapshot);
{
  const before = JSON.stringify(snap());
  check('來源範例沒載到時不加入並說明', await editor.insertBuiltin('roller-frame') === false && JSON.stringify(snap()) === before && S.undoStack.length === 0 && /找不到/.test(toasts.at(-1)));
}
check('範例檔由產生器建立', JSON.stringify(normalizeSnapshot(clone(file))) === JSON.stringify(normalizeSnapshot(clone(exampleFrame()))));
check('補上層間插銷後五片加工檔與原本相同', plates(file) === plates(frame(layout())));
registerJsonEntry({ id: 'roller-frame', title: '四軸垂直輸送架' }, clone(file), BLOCK_EXAMPLES, {});

// ---------- 加入底盤 ----------
const base = S.comps.length, chassis = JSON.stringify([S.comps, S.modules]);
check('輸送架整組加入底盤，一次復原', await editor.insertBuiltin('roller-frame') === true && S.modules.length === 9 && S.undoStack.length === 1);
check('第二組也能加入，共 14 個設計', await editor.insertBuiltin('roller-frame') === true && S.modules.length === 14);
check('底盤不變', JSON.stringify([S.comps.slice(0, base), S.modules.slice(0, 4)]) === chassis);
const [g1, g2] = S.comps.filter(c => c.name === '導引背板').map(c => c.id);
const roots = [g1, g2].map(id => S.comps.find(c => c.id === id).moduleId);
const groups = [S.modules.slice(4, 9), S.modules.slice(9, 14)];
check('雙榫、層間插銷各自保留，不指向另一組', groups.every(ms => { const ids = new Set(ms.map(m => m.id)), own = new Set(S.comps.filter(c => ids.has(c.moduleId)).flatMap(c => [c.id, ...c.holes.map(h => h.id)])); return ms.filter(m => m.mount?.face.selection.fastener?.setCount === 2).length === 2 && ms.filter(m => m.mount?.face.selection.pin?.locked).length === 2 && ms.every(m => !m.mount || ids.has(m.mount.to.module) && own.has(m.mount.face.childPart) && (!m.mount.face.selection.pin || own.has(m.mount.face.selection.pin.hostHole) && own.has(m.mount.face.selection.pin.childHole))); }));
check('兩組各有自己的軸組與傳動狀態', JSON.stringify(liftGuides(S.comps, S.topo.params)) === JSON.stringify([g1, g2]) && [g1, g2].every(g => { const s = liftState(S.comps, S.topo.params, g); return s.liftAxes === 15 && s.liftDrive === 3; }));

// ---------- 立到底盤上（整組轉向） ----------
let w = work();
for (const [i, q, offsetV] of [[0, 0, -66], [1, 2, 66]]) {
  const r = buildFaceCandidate(w, { childId: roots[i], hostEndpoint: { moduleId: 'Mod141', partId: 'Blank137_141' }, childEndpoint: { partId: [g1, g2][i] }, selection: { hostFace: 'top', childFace: 'left', alignU: 0, alignV: 0, offsetU: 0, offsetV, gap: 0, quarterTurns: q } });
  check(`第 ${i + 1} 組可接到上板`, r.ok); w = { comps: r.work.comps, modules: r.work.modules, params: r.work.params || r.work.topo.params, counter: w.counter, fabrication: w.fabrication };
}
const stood = scene(w);
check('求解成立、沒有板件干涉', stood.solveValidity.valid && checkMaterialInterference(stood.model).findings.length === 0);
for (const g of [g1, g2]) {
  const placement = rollerPlacement(stood.model, g), up = new Vector3(0, 1, 0).transformDirection(placement.matrix);
  check(`${g} 轉成直立後八顆軸承、四軸、三段 32 節與 42 節鏈、馬達及球都在`, up.z > .999 && full(hardware(placement)));
  // 每軸中心線在四片側板的 Ø22 孔心上。
  const own = placement.ids.map(id => stood.model.materialParts.find(p => p.partId === id));
  check(`${g} 四軸與自己四片側板的孔同軸`, own.length === 4 && [0, 1, 2, 3].every(i => { const a = new Vector3(0, placement.g.first + i * placement.g.step, 0).applyMatrix4(placement.matrix), n = new Vector3(0, 0, 1).transformDirection(placement.matrix); return own.every(p => p.geometry.holes.some(h => { if (Math.abs(h.r - 11) > .001) return false; const d = new Vector3(h.x, h.y, 0).applyMatrix4(new Matrix4().fromArray(p.pose.matrix)).sub(a); return d.sub(n.clone().multiplyScalar(d.dot(n))).length() < .01; })); }));
  const { tick } = hardware(placement);
  check(`${g} 送球升 250 mm、後送 119 mm`, Math.abs(tick(placement.g.time).height - 250) < .001 && Math.abs(tick(placement.g.cycle).rear - 119) < .001);
}

// ---------- 放進組立時避開既有機構 ----------
{
  const { buildLivePlacementCandidate, livePlacementCandidateModel } = await import('../js/blocks/live-placement-candidate.js');
  const { builtinTemplate, translateComposite } = await import('../js/blocks/module-ops.js');
  await (await import('../js/blocks/design-instance-runtime.js')).loadDesignInstances();
  for (const plane of ['xy', 'xz', 'yz']) {
    const c = buildLivePlacementCandidate({ comps: S.comps, modules: S.modules, topo: { params: S.topo.params, assemblyMembers: S.modules.slice(0, 4).map(m => m.id) }, counter: S.counter, fabrication: S.fabrication }, { id: roots[0], plane, targetModuleId: 'Mod2', pose: { theta: 0 } });
    const m = livePlacementCandidateModel(c, { theta: 0 }).model;
    check(`輸送架整組以 ${plane} 放入：不落在底盤裡、軸組仍對齊`, c.ok && checkMaterialInterference(m).findings.length === 0 && full(hardware(rollerPlacement(m, g1))));
  }
  for (const id of ['four-wheel-chassis', 'roller-frame']) for (const plane of ['xy', 'xz', 'yz']) {
    const r = instantiateComposite(builtinTemplate(id), { counter: 900 }), mods = r.modules.map(m => m.mount ? m : { ...m, placementPlane: plane }), moved = translateComposite(r.comps, mods, 130, -45);
    const parts = (comps, modules) => scene({ comps, modules, params: r.params, fabrication: S.fabrication }).model.materialParts, A = parts(r.comps, mods), B = parts(moved.comps, moved.modules);
    const shift = A.map(a => { const b = B.find(x => x.pickKey === a.pickKey && x.partId === a.partId); return b.pose.matrix.map((v, i) => v - a.pose.matrix[i]); });
    check(`${id} 在 ${plane} 平面整組平移不散開`, Math.abs(Math.hypot(...shift[0].slice(12, 15)) - Math.hypot(130, 45)) < 1e-6 && shift.every(d => d.every((v, i) => Math.abs(v - shift[0][i]) < 1e-6)));
  }
}

// ---------- 各自拆裝 ----------
{
  const params = clone(w.params); setLiftState(w.comps, params, g1, 7, 0);
  const m = scene({ ...w, params }).model;
  check('拆第一組一支軸不影響第二組', (h => h.shafts === 3 && h.bearings === 6 && h.gears === 0 && !h.ball)(hardware(rollerPlacement(m, g1))) && full(hardware(rollerPlacement(m, g2))));
  const s = clone(params); setLiftState(w.comps, s, g1, 0, 0);
  check('第一組全部拆下後只剩第二組的狀態', JSON.stringify(liftGuides(w.comps, s)) === JSON.stringify([g2]) && shaftStacks(scene({ ...w, params: s }).model).length === 2);
  const gone = clone(w.params); dropLiftState(w.comps, gone, g1);
  check('刪除背板只清自己的狀態', !Object.keys(gone).some(k => k.endsWith('.' + g1) && k.startsWith('lift')) && liftState(w.comps, gone, g2).liftAxes === 15);
  const root = new FE(), log = [], names = id => (id === roots[0] ? '導引背板 1' : '導引背板 2');
  stackControls(root, stood.model, { nameOf: names }, (...a) => log.push(a));
  const blocks = root.children[0].children;
  check('沒選到輸送架時兩組分開列出、有名稱', blocks.length === 2 && blocks[0].children[0].textContent.startsWith('導引背板 1') && blocks[1].children[0].textContent.startsWith('導引背板 2'));
  blocks[1].children.filter(c => c.tagName === 'button').at(-1).onclick();
  check('按第二組的按鈕只改第二組', JSON.stringify(log) === JSON.stringify([[g2, 15, 2]]));
  stackControls(root, stood.model, { selected: groups[0][3].id, nameOf: names }, () => {});
  check('選到其中一片側板時只顯示那一組', root.children.length === 1 && root.children[0].children.length === 1 && root.children[0].children[0].dataset.stackGuide === g1);
}

// ---------- 反例 ----------
{
  const bad = edit => { const m = { ...stood.model, materialParts: stood.model.materialParts.map(p => ({ ...p, pose: { ...p.pose, matrix: [...p.pose.matrix] }, geometry: { ...p.geometry, holes: p.geometry.holes.map(h => ({ ...h })) } })) }; edit(m); return m; };
  const side = rollerPlacement(stood.model, g1).ids[0];
  const find = (m, id) => m.materialParts.find(p => p.partId === id);
  const shifted = bad(m => { find(m, side).pose.matrix[14] += 1; });
  check('第一組側板錯移 1 mm：只停第一組', throws(() => rollerPlacement(shifted, g1)) && full(hardware(rollerPlacement(shifted, g2))));
  const hole = bad(m => { find(m, side).geometry.holes.find(h => Math.abs(h.r - 11) < .001).x += 1; });
  check('一個軸孔錯位 1 mm：只停第一組', throws(() => rollerPlacement(hole, g1)) && full(hardware(rollerPlacement(hole, g2))));
  const extra = bad(m => { const p = find(m, side); const matrix = [...p.pose.matrix]; matrix[12] += 400; m.materialParts.push({ ...p, partId: 'Extra', pose: { ...p.pose, matrix } }); });
  check('旁邊多一片 Ø22 孔板不影響辨識', shaftStacks(extra).length === 2 && full(hardware(rollerPlacement(extra, g1))));
  const params = clone(w.params); setLiftState(w.comps, params, g1, 7, 2);
  check('缺一支軸卻保留傳動：拒絕試動', throws(() => rollerPlacement(scene({ ...w, params }).model, g1)));
  const root = new FE(); stackControls(root, shifted, { selected: roots[0] });
  check('對不上時提示並可拆下', root.children[0].children[0].children.some(c => typeof c === 'string' && /核對/.test(c)) && root.children[0].children[0].children.some(c => c.textContent === '拆下傳動與軸組'));
}

// ---------- 保存、分享、輸出、收藏 ----------
{
  const s = normalizeSnapshot(clone(snap(w)));
  check('兩組存檔重開：接合、五板與狀態不變', JSON.stringify(s.modules) === JSON.stringify(normalizeSnapshot(clone(s)).modules) && s.modules.filter(m => m.mount).length === 13 && full(hardware(rollerPlacement(scene({ ...w, ...s }).model, g2))));
  const names = new Set(groups[0].map(m => m.id)), one = { ...w, comps: w.comps.filter(c => !c.moduleId || !groups[1].some(m => m.id === c.moduleId)), modules: w.modules.filter(m => !groups[1].some(x => x.id === m.id)), params: Object.fromEntries(Object.entries(w.params).filter(([k]) => !k.endsWith('.' + g2))) };
  const shared = normalizeSnapshot(decodeShareString(buildShareUrl(snap(one)).split('#m=')[1]));
  check('底盤加一組輸送架可分享並完全還原', JSON.stringify(shared) === JSON.stringify(normalizeSnapshot(clone(snap(one)))));
  check('兩組超過分享長度時說明，不截斷', (() => { try { buildShareUrl(snap(w)); return false; } catch (e) { return /太大/.test(e.message); } })());
  const exported = (x, f) => prepareScopedExport({ ...x, topo: { params: x.params }, fabrication: w.fabrication, exportSettings: w.fabrication.export }, { scope: 'assembly' }, f).files;
  const source = normalizeSnapshot(clone(file)), strip = list => list.map(x => x.text.replace(/(Blank\d+(?:_[a-z]+\d+|_H\d+_\d+)?)_143\b/g, '$1').replace(/connection:Mod\d+/g, 'connection')).sort();
  const mine = new Set(one.comps.filter(c => names.has(c.moduleId)).map(c => c.id));
  for (const f of ['svg', 'dxf']) check(`五板 ${f.toUpperCase()} 與來源相同`, JSON.stringify(strip(exported(one, f).filter(x => mine.has((x.name || x.filename).replace(/\.\w+$/, ''))))) === JSON.stringify(strip(exported(source, f))));
  const t = parseLibrary(serializeLibrary([compositeToTemplate(w.comps, w.modules, w.params, roots[0])]))[0], r = instantiateComposite(t, { counter: 700 });
  check('單獨收藏輸送架：只帶自己的狀態', t.modules.length === 5 && Object.keys(t.params).filter(k => /^lift/.test(k)).length === 2 && full(hardware(rollerPlacement(scene({ comps: r.comps, modules: r.modules, params: r.params, fabrication: w.fabrication }).model))));
}

// ---------- 舊檔 ----------
{
  const old = normalizeSnapshot(clone(file)); old.params = Object.fromEntries(Object.entries(old.params).filter(([k]) => !/^lift/.test(k))); Object.assign(old.params, { liftAxes: 15, liftDrive: 3 });
  check('舊寫法（整份作品共用）仍可播放', full(hardware(rollerPlacement(scene({ ...old, fabrication: old.fabrication }).model))));
  load(toSnapshot(old.comps, old, old.counter, { modules: old.modules })); await editor.insertBuiltin('roller-frame');
  const [a, b] = S.comps.filter(c => c.name === '導引背板').map(c => c.id);
  check('舊檔加入第二組：舊狀態仍屬原來那組', liftState(S.comps, S.topo.params, a).liftDrive === 3 && liftState(S.comps, S.topo.params, b).liftDrive === 3 && shaftStacks(scene().model).length === 2);
  setLiftState(S.comps, S.topo.params, a, 1, 0);
  check('改原來那組後換成新寫法，不影響第二組', !('liftAxes' in S.topo.params) && liftState(S.comps, S.topo.params, a).liftAxes === 1 && liftState(S.comps, S.topo.params, b).liftAxes === 15);
  const gen = normalizeSnapshot(clone(frame(layout(42, 250, 300, 5, 50, 12, 32))));
  const t = compositeToTemplate(gen.comps, gen.modules, gen.params, 'Mod1'), r = instantiateComposite(t, { counter: 40 }), copy = { comps: r.comps, modules: r.modules, params: r.params, fabrication: gen.fabrication };
  check('舊版輸送架（含自訂尺寸）收藏後仍保留傳動', rollerPlacement(scene(copy).model).g.count === 5 && rollerPlacement(scene(copy).model).ids.every(id => id.endsWith('_41')));
  const both = { comps: [...gen.comps, ...r.comps], modules: [...gen.modules, ...r.modules], params: { ...gen.params, ...r.params }, fabrication: gen.fabrication };
  check('舊版與副本並存時各自辨識', liftGuides(both.comps, both.params).length === 2 && liftGuides(both.comps, both.params).every(g => rollerPlacement(scene(both).model, g).g.count === 5));
  const del = planDeleteParts({ comps: S.comps, modules: S.modules.map(m => ({ ...m, mount: null })), params: S.topo.params, fabrication: S.fabrication }, { part: { id: b } });
  check('刪除背板零件時清掉它的狀態', del.ok && !(`liftAxes.${b}` in del.params) && del.params[`liftAxes.${a}`] === 1);
}
report('conveyor-instances');

// 積木範例與「加入模組」共用目錄（SDD-BLOCK-MODULE-CATALOG）：資格登記、分組、跨作品加入與獨立副本。
import { moduleSpecMeta } from '../js/blocks/module-spec-meta.js';
import { readFileSync } from 'node:fs';
import { check, report } from './_harness.mjs';

class FakeElement {
  constructor(tag = 'div') { this.tagName = tag; this.children = []; this.style = {}; this.dataset = {}; this.textContent = ''; this.value = ''; this.listeners = {}; this.attrs = {}; }
  get firstChild() { return this.children[0] || null; }
  appendChild(c) { this.children.push(c); return c; }
  removeChild(c) { this.children = this.children.filter(x => x !== c); return c; }
  addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return this.attrs[k] ?? null; }
  querySelector() { return null; }
}
const els = new Map();
globalThis.document = { getElementById: id => { if (!els.has(id)) els.set(id, new FakeElement()); return els.get(id); }, createElement: tag => new FakeElement(tag) };

const { S } = await import('../js/blocks/state.js');
const { createModuleEditor } = await import('../js/blocks/module-editor.js');
const { BLOCK_EXAMPLES, getExample, loadUnitStarts } = await import('../js/blocks/examples.js');
const { BUILTIN_MODULES, builtinTemplate, loadModuleTemplates, compositeToTemplate, instantiateComposite, parseLibrary, serializeLibrary } = await import('../js/blocks/module-ops.js');
const { MODULE_SOURCES, isAcceptedModule } = await import('../js/blocks/module-sources.js');
const { normalizeSnapshot, toSnapshot } = await import('../js/blocks/schema.js');
const { compileAssembly, solveAssembly } = await import('../js/blocks/assembly.js');
const { loadDesignInstances } = await import('../js/blocks/design-instance-runtime.js');
const { planActuatorPlateHoles } = await import('../js/blocks/actuator-plate-holes.js');
const { readStoredProject, storedProject } = await import('../js/blocks/project-envelope.js');
const { slotCount } = await import('../js/blocks/module-slots.js');
const { FABRICATION_DEFAULTS } = await import('../js/blocks/fabrication-profile.js');
await loadUnitStarts();
const { synchronizeDesignInstances } = await loadDesignInstances();
// 瀏覽器由 json-examples.js 以 fetch 登記；Node 直接讀檔登記有加入資格的 JSON 範例。
const { registerJsonEntry } = await import('../js/blocks/json-examples.js');
for (const e of JSON.parse(readFileSync(new URL('../examples/index.json', import.meta.url), 'utf8')).examples) if (MODULE_SOURCES[e.id]?.module || MODULE_SOURCES[e.id]?.parts) registerJsonEntry(e, JSON.parse(readFileSync(new URL('../' + e.file, import.meta.url), 'utf8')), BLOCK_EXAMPLES, {});

const clone = v => JSON.parse(JSON.stringify(v));
const toasts = []; let undo = 0, libraryText = null;
const editor = createModuleEditor({
  pushUndo: () => { undo++; S.undoStack.push(String(undo)); }, rebuild() {}, draw() {}, transient: m => toasts.push(m), downloadJson() {}, viewCenter: () => ({ x: 0, y: 0 }),
  loadLibraryText: () => libraryText, saveLibraryText: t => { libraryText = t; }
});
const work = () => JSON.stringify([S.comps, S.modules, S.topo.params, S.fabrication, S.counter]);
const load = id => {
  const s = id ? normalizeSnapshot(clone(getExample(id).snapshot)) : { comps: [], modules: [], params: {}, counter: 0 };
  S.comps = s.comps; S.modules = s.modules; S.topo = { params: s.params }; S.counter = s.counter; S.fabrication = s.fabrication || clone(FABRICATION_DEFAULTS);
  S.undoStack = []; S.theta = 0; S.activeMotor = '1'; S.motorAngles = {}; S.mode = 'design';
  S.selectedLinkId = S.selectedTriangleId = S.selectedGearId = S.selectedSliderId = S.selectedNodeId = null;
};
// 作品裡出現的所有字串（鍵與值）；用來確認副本沒有指回別組。
const strings = v => { const out = new Set(); (function visit(x) { if (typeof x === 'string') out.add(x); else if (x && typeof x === 'object') Object.entries(x).forEach(([k, y]) => { if (!Array.isArray(x)) out.add(k); visit(y); }); })(v); return out; };
const idsOf = comps => new Set(comps.flatMap(c => [c.id, ...['p1', 'p2', 'p3'].map(k => c[k]?.id), ...(c.holes || []).map(h => h.id), ...(c.standardBlank?.mountHoles || []).map(h => h.id)]).filter(Boolean));
const solve = () => solveAssembly(compileAssembly(S.comps, S.modules, { params: S.topo.params }), { thetaDeg: 0, motorAngles: {} });
const reopen = () => normalizeSnapshot(clone(toSnapshot(S.comps, S.topo, S.counter, { modules: S.modules, fabrication: S.fabrication })));

// ---------- 0. 清單盤點 ----------
{
  const json = JSON.parse(readFileSync(new URL('../examples/index.json', import.meta.url), 'utf8')).examples.filter(e => (e.catalog || 'blocks') === 'blocks').map(e => e.id);
  const sources = [...new Set([...BLOCK_EXAMPLES.filter(e => e.catalog === 'blocks').map(e => e.id), ...json])].sort();
  check('每個積木範例都登記模組資格，沒有多餘登記', JSON.stringify(Object.keys(MODULE_SOURCES).sort()) === JSON.stringify(sources));
  check('資格只用既定分類與狀態；受阻與不適用都寫原因', Object.values(MODULE_SOURCES).every(m => ['single', 'composite', 'open', 'pending'].includes(m.kind) && ['未測', '受阻', '部分', '通過', '不適用'].includes(m.status) && (!['受阻', '不適用'].includes(m.status) || m.note)));
  check('僅供開啟與待核對的範例沒有加入按鈕', Object.entries(MODULE_SOURCES).every(([id, m]) => ['single', 'composite'].includes(m.kind) ? BUILTIN_MODULES.some(b => b.id === m.module && b.source === id) : !m.module && BUILTIN_MODULES.filter(b => b.source === id).every(b => b.part && m.parts?.[b.id])));
  check('整機的子組件各有對應入口，且不以整機名義提供', Object.entries(MODULE_SOURCES).every(([id, m]) => Object.keys(m.parts || {}).every(k => BUILTIN_MODULES.some(b => b.id === k && b.source === id && b.part))));
  check('模組 ID 不重複', new Set(BUILTIN_MODULES.map(m => m.id)).size === BUILTIN_MODULES.length);
  await loadModuleTemplates();
  check('所有內建 ID（含舊 ID）都能解析出範本', BUILTIN_MODULES.every(m => builtinTemplate(m.id)?.comps?.length));
  check('未驗收的來源不列入積木模組', !isAcceptedModule({ id: 'gear-gripper', source: 'gear-gripper' }) && !isAcceptedModule({ id: 'x', source: 'lifting-claw-car' }) && !isAcceptedModule(undefined));
}

// ---------- 分組 ----------
{
  load(); editor.sync();
  const groups = document.getElementById('moduleLibrary').children;
  const names = g => g.children.filter(c => c.attrs.role === 'button').map(c => c.children[1].textContent);
  check('由上而下：積木模組、我的模組、舊模組、外掛；後兩組預設收合', groups.map(g => g.dataset.moduleGroup).join() === 'blocks,local,legacy,plugin' && groups.map(g => g.open).join() === 'true,true,false,false');
  check('積木模組只列已驗收項目，其餘內建留在舊模組，各列一次', names(groups[3]).length === 11 && names(groups[3]).join() === BUILTIN_MODULES.filter(m => isAcceptedModule(m) && moduleSpecMeta(m.id)?.primaryUse === '收納').map(m => m.name).join() && names(groups[0]).join() === BUILTIN_MODULES.filter(m => isAcceptedModule(m) && moduleSpecMeta(m.id)?.primaryUse !== '收納').map(m => m.name).join() && names(groups[2]).join() === BUILTIN_MODULES.filter(m => !isAcceptedModule(m)).map(m => m.name).join());
  check('空的我的模組有說明並保留匯入', groups[1].children.some(c => c.attrs.class === 'module-group-empty') && groups[1].children.at(-1).children[1].textContent === '匯入模組');
  groups[2].open = true; groups[2].listeners.toggle[0](); editor.sync();
  check('展開舊模組後重畫仍保持展開', document.getElementById('moduleLibrary').children[2].open === true);
}

// ---------- 1. 夾爪 → 移動底盤 ----------
{
  load('four-wheel-chassis');
  const before = clone([S.comps, S.modules, S.topo.params]), n = S.comps.length;
  check('夾爪加入底盤', await editor.insertBuiltin('block-gear-gripper') === true);
  check('第二組夾爪也能加入', await editor.insertBuiltin('block-gear-gripper') === true);
  check('原底盤零件、接合與參數不變，各加入一次復原', JSON.stringify(S.comps.slice(0, n)) === JSON.stringify(before[0]) && JSON.stringify(S.modules.slice(0, 4)) === JSON.stringify(before[1]) && Object.entries(before[2]).every(([k, v]) => S.topo.params[k] === v) && S.undoStack.length === 2);
  const [a, b] = S.modules.slice(-2), A = S.comps.filter(c => c.moduleId === a.id), B = S.comps.filter(c => c.moduleId === b.id);
  const idA = idsOf(A), refB = strings(B);
  check('兩組同名夾爪的零件、孔、參數與馬達互不共用', a.name === b.name && ![...idA].some(id => refB.has(id)) && A[1].motorMount.motor !== B[1].motorMount.motor && A[1].radiusParam !== B[1].radiusParam);
  const other = JSON.stringify(B.map(c => [c, S.topo.params[c.gParam], S.topo.params[c.radiusParam]]));
  A[1].servoEnd = 45; S.topo.params[A[3].gParam] = 120;
  check('改第一組的行程與孔距不影響第二組', JSON.stringify(S.comps.filter(c => c.moduleId === b.id).map(c => [c, S.topo.params[c.gParam], S.topo.params[c.radiusParam]])) === other);
  const s = reopen();
  check('存檔重開保留六個設計與全部零件', s?.modules.length === 6 && s.comps.length === n + 10);
}

// ---------- 反例：先放夾爪，再加入底盤 ----------
{
  load(); await editor.insertBuiltin('block-gear-gripper');
  const grip = JSON.stringify(S.comps);
  check('底盤整組加入已有夾爪的作品', await editor.insertBuiltin('four-wheel-chassis') === true);
  check('夾爪不變；底盤四個設計、八件、四顆馬達，只記一筆復原', JSON.stringify(S.comps.slice(0, 5)) === grip && S.modules.length === 5 && S.comps.length === 13 && S.undoStack.length === 2);
  await editor.insertBuiltin('four-wheel-chassis');
  const sets = [S.modules.slice(1, 5), S.modules.slice(5, 9)], parts = sets.map(ms => S.comps.filter(c => ms.some(m => m.id === c.moduleId)));
  const own = sets.map((ms, i) => new Set([...ms.map(m => m.id), ...idsOf(parts[i])]));
  check('兩台底盤的榫槽、插銷、輸出端與共用設計不指向另一台', [0, 1].every(i => { const refs = strings([sets[i], parts[i]]); return ![...own[1 - i]].some(id => refs.has(id)); }));
  const source = normalizeSnapshot(clone(getExample('four-wheel-chassis').snapshot));
  check('保留放置平面、共用來源與榫槽對接板', sets.every((ms, i) => ms.every((m, k) => {
    // 樹狀順序與來源順序不同，用名稱＋是否共用＋平面比對
    return source.modules.some(o => o.name === m.name && o.placementPlane === m.placementPlane && !!o.designInstance === !!m.designInstance && (o.mount?.face?.selection?.fastener?.peers?.length || 0) === (m.mount?.face?.selection?.fastener?.peers?.length || 0));
  }) && ms.flatMap(m => m.mount?.face?.selection?.fastener?.peers || []).every(p => own[i].has(p.moduleId) && own[i].has(p.partId)) && ms.filter(m => m.designInstance).every(m => ms.some(x => x.id === m.designInstance.sourceId))));
  const synced = synchronizeDesignInstances({ comps: S.comps, modules: S.modules, params: S.topo.params, counter: S.counter });
  check('共用設計可繼續同步，接合端點都還在', synced.ok && synced.modules.every(m => !m.mount || synced.modules.find(h => h.id === m.mount.to.module).outputs.some(o => o.id === m.mount.to.output)));
  const s = reopen();
  check('兩台底盤存檔重開，接合與共用設計不遺失', s && JSON.stringify(s.modules) === JSON.stringify(normalizeSnapshot(clone(s)).modules) && s.modules.filter(m => m.mount).length === 6 && s.modules.filter(m => m.designInstance).length === 4 && solve().isValid);
}

// ---------- 我的模組 ----------
{
  libraryText = null; load(); await editor.insertBuiltin('block-gear-gripper');
  S.selectedTriangleId = S.comps[0].id; editor.saveToLibrary();
  check('收藏積木夾爪後清單真的看得到', editor.library().filter(i => i.kind === 'local').map(i => i.name).join() === '積木夾爪' && /已存入/.test(toasts.at(-1)));
  load('four-wheel-chassis');
  const before = JSON.stringify([S.comps, S.modules]);
  check('收藏的夾爪可加入底盤，帶自己的舵機線槽、不動原作品的孔', editor.insertLocal(0) === true && JSON.stringify([S.comps.slice(0, 8), S.modules.slice(0, 4)]) === before && S.fabrication.mg995Mount.cableNotchWidthMm === 6);
  load('four-wheel-chassis');
  check('整台底盤可存成組合積木', !!editor.saveCompositeToLibrary('Mod2'));
  check('只存共用設計的一側也能重新開啟（獨立成自己的設計）', !!editor.saveCompositeToLibrary('Mod139') && parseLibrary(libraryText).length === 3);
  check('組合積木加入同一作品成為第二台', await editor.insertLocal(1) === true && S.modules.length === 8 && S.comps.length === 16);
  const full = editor.library().length; const keep = libraryText;
  const failing = createModuleEditor({ pushUndo() {}, rebuild() {}, draw() {}, transient: m => toasts.push(m), downloadJson() {}, viewCenter: () => ({ x: 0, y: 0 }), loadLibraryText: () => keep, saveLibraryText() {} });
  S.selectedTriangleId = S.comps[0].id; failing.saveToLibrary();
  check('瀏覽器存不進去時不謊稱已存入', /尚未存入/.test(toasts.at(-1)) && editor.library().length === full);
  check('接合選項的孔、轉軸與角碼立板跟著改號', (() => {
    const p = (id, x) => ({ id, x, y: 0, type: 'fixed' }), bar = (id, m) => ({ type: 'bar', id, moduleId: m, p1: p(id + 'a', 0), p2: p(id + 'b', 40) });
    const selection = { pin: { hostHole: 'Ha', childHole: 'Cb', locked: true, diameterMm: 3 }, axles: [{ a: ['H', 1, 2], b: ['C', 3, 4], locked: false, gap: 0 }], brackets: { enabled: true, childPart: 'C' }, hostFace: 'top' };
    const r = instantiateComposite({ comps: [bar('H', 'M1'), bar('C', 'M2')], params: {}, modules: [{ id: 'M1', outputs: [{ id: 'face-part-H', name: 'H', at: 'Ha', body: { kind: 'bar', id: 'H' } }], mount: null }, { id: 'M2', outputs: [], mount: { to: { module: 'M1', output: 'face-part-H' }, ref: { x: 0, y: 0, a: 0 }, home: {}, face: { translation: { x: 0, y: 0, z: 0 }, selection } } }] }, { counter: 4 });
    const f = r.modules[1].mount.face.selection;
    return f.pin.hostHole === 'Ha_5' && f.pin.childHole === 'Cb_5' && f.axles[0].a[0] === 'H_5' && f.axles[0].b[0] === 'C_5' && f.brackets.childPart === 'C_5' && f.hostFace === 'top' && r.modules[1].mount.to.output === r.modules[0].outputs[0].id && r.modules[0].outputs[0].id === 'face-part-H_5';
  })());
}

// ---------- 上限、取消與失敗 ----------
{
  load('four-wheel-chassis');
  for (let i = 0; i < 11; i++) await editor.insertBuiltin('block-gear-gripper');
  check('可加到 15 個設計；再加四個設計的底盤會超限並說明', S.modules.length === 15 && await (async () => { const w = work(), u = S.undoStack.length; const r = await editor.insertBuiltin('four-wheel-chassis'); return r === false && work() === w && S.undoStack.length === u && /最多 16 件/.test(toasts.at(-1)); })());
  check('剛好 16 個可加入，重開一個不少', await editor.insertBuiltin('block-gear-gripper') === true && reopen().modules.length === 16);
  const w = work(), u = S.undoStack.length, sel = S.selectedTriangleId;
  check('第 17 個被擋下，作品、選取與復原不變', await editor.insertBuiltin('block-gear-gripper') === false && work() === w && S.undoStack.length === u && S.selectedTriangleId === sel);
  load('four-wheel-chassis');
  const pending = editor.insertBuiltin('block-gear-gripper');
  load(); const blank = work();
  check('載入期間切換作品：不加入新作品並說明', await pending === false && work() === blank && /作品已變更/.test(toasts.at(-1)));
  // 原作品的 TT 座板裝不下目前螺絲孔距（加工待修），仍可加入不相干的設計。
  load('four-wheel-chassis'); S.fabrication.ttMount.screwSpacingMm = 60;
  check('反例成立：原底盤確實有加工待修', planActuatorPlateHoles({ comps: S.comps, params: S.topo.params, modules: S.modules, fabrication: S.fabrication }).ok === false);
  check('原作品有待修項目不擋加入', await editor.insertBuiltin('block-gear-gripper') === true);
}
// 七片分隔盒可跨作品加入，獨立副本並遵守設計上限。
{
  load('block-gear-gripper');
  const n = S.comps.length, before = JSON.stringify(S.comps);
  check('十字隔板盒跨作品加入', await editor.insertBuiltin('cross-divider-box') === true);
  check('第二個十字隔板盒加入', await editor.insertBuiltin('cross-divider-box') === true);
  const A = S.comps.slice(n,n+7), B = S.comps.slice(n+7);
  check('七片副本各自引用底板，板厚保留，宿主不變',
    A.length === 7 && B.length === 7 && [A,B].every(G => G.every(c => c.boxPanel.rootPart === G[0].id && c.boxPanel.settings.thicknessMm === 3 && c.boxPanel.settings.divider.thicknessMm === 3.2)) &&
    JSON.stringify(S.comps.slice(0,n)) === before && ![...idsOf(A)].some(id => strings(B).has(id)));
  check('兩盒各一次復原且保存重開仍有七片各自引用', S.undoStack.length === 2 && reopen().comps.filter(c => c.boxPanel).length === 14);
  // 一盒算一件：夾爪 1 件＋盒 2 件，可再加到 9 盒（9 盒 63 片），第 10 盒會超過 64 片。
  let more = 0; while (more < 20 && await editor.insertBuiltin('cross-divider-box')) more++;
  check('一盒算一件，加到 64 片為止', more === 7 && S.modules.length === 63 && reopen().modules.length === 63);
  const w2 = work(), u2 = S.undoStack.length;
  check('超過 64 片時拒絕且不改作品', await editor.insertBuiltin('cross-divider-box') === false && work() === w2 && S.undoStack.length === u2 && /最多 64 片/.test(toasts.at(-1)));
}
// 抽屜櫃與工具架加進底盤：各自獨立副本，加入後抽屜仍可拉、托板仍可換。
{
  const C = await import('../js/plugins/box-maker/cabinet-generator.js'), G = await import('../js/plugins/box-maker/rack-generator.js');
  load('four-wheel-chassis');
  const n = S.comps.length, before = JSON.stringify(S.comps);
  check('抽屜櫃與工具架可加進底盤', await editor.insertBuiltin('drawer-cabinet') === true && await editor.insertBuiltin('modular-tool-rack') === true && await editor.insertBuiltin('drawer-cabinet') === true);
  const now = () => ({ comps: S.comps, modules: S.modules, params: S.topo.params, fabrication: S.fabrication });
  const drawers = S.modules.map(m => C.drawerState(now(), m.id)).filter(Boolean);
  check('兩座櫃共四個抽屜、一座工具架，底盤不變', drawers.length === 4 && C.cabinetsInWork(now()).length === 2 && G.racksInWork(now()).length === 1 && JSON.stringify(S.comps.slice(0, n)) === before && S.undoStack.length === 3);
  const pull = await C.planDrawer(now(), drawers[3].box.id, drawers[3].host.id, 40);
  check('加入後可拉其中一個抽屜，其他不動', pull.ok && S.modules.map(m => C.drawerState(pull.work, m.id)).filter(Boolean).map(d => d.open).join() === '0,0,0,40', pull.reason);
  const tray = S.comps.find(c => G.isRack(c) && c.boxPanel.role === 'tray'), swap = await G.planPlate(now(), tray.moduleId, 0);
  check('加入後托板可互換', swap.ok && G.plateState(swap.work, tray.moduleId).index === 0, swap.reason);
  check('重開後片數與關係不變', reopen().modules.length === S.modules.length && C.cabinetsInWork(reopen()).length === 2);
}
// 兩款疊盒各十二片，定位板是否與盒身共用設計名額依作品實際分組。
for (const [id, slots, guides, thickness] of [
  ['stackable-organizer', 4, 'sheet', 3.2],
  ['stackable-workshop', 2, 'guide', 6],
]) {
  load(id);
  check(`${id} 獨立開啟可解，有十二片與 ${slots} 件設計`,
    S.modules.length === 12 && S.comps.length === 12 && slotCount(S.comps, S.modules) === slots && solve().isValid);
  load();
  check(`${id} 整組加入空作品`,
    await editor.insertBuiltin(id) === true && S.modules.length === 12 && S.comps.length === 12 && solve().isValid);
  load('four-wheel-chassis');
  const plateCount = S.comps.length, memberCount = S.modules.length;
  const hostSlots = slotCount(S.comps, S.modules);
  const before = JSON.stringify([S.comps, S.modules]);
  check(`${id} 跨作品加入保留宿主並維持設計分組`,
    await editor.insertBuiltin(id) === true && S.modules.length === memberCount + 12 && S.undoStack.length === 1 &&
    slotCount(S.comps, S.modules) === hostSlots + slots &&
    JSON.stringify([S.comps.slice(0, plateCount), S.modules.slice(0, memberCount)]) === before && solve().isValid);
  const snapshot = toSnapshot(S.comps, S.topo, S.counter, { modules: S.modules, fabrication: S.fabrication });
  const envelope = clone(storedProject(snapshot));
  const saved = normalizeSnapshot(readStoredProject(envelope));
  const members = saved?.modules.slice(memberCount) || [], plates = saved?.comps.slice(plateCount) || [];
  const boxPlates = plates.filter(c => c.boxPanel?.role !== guides && c.boxPanel?.rootPart);
  const roots = new Set(boxPlates.map(c => c.boxPanel.rootPart));
  check(`${id} 儲存重開保留兩組各五片盒板、兩片定位板、板厚與內部接合`,
    members.length === 12 && plates.length === 12 && roots.size === 2 && plates.filter(c => c.boxPanel?.role === guides).length === 2 &&
    boxPlates.every(c => c.stock?.thicknessMm === thickness) &&
    [...roots].every(r => plates.some(c => c.id === r) && boxPlates.filter(c => c.boxPanel.rootPart === r).length === 5) &&
    members.every(m => !m.mount || members.some(h => h.id === m.mount.to.module && h.outputs.some(o => o.id === m.mount.to.output))));
  if (id === 'stackable-workshop') {
    check('6 mm 疊盒存檔標記新版格式並保存前板掛槽', envelope.requires?.includes('box-stack-v1') &&
      plates.filter(c => c.boxPanel?.role === 'front' && c.boxPanel.settings.hangFaces?.includes('front')).length === 1);
  }
}
report('module-catalog');

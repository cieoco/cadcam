// Stage M4: 43 筆可加入模組逐一實測稽核、12 筆舊模組與「我的模組」/舊作品保留、及模組庫 UI 說明呈現（SDD-MODULE-TO-MACHINE §3–§7）。
import { readFileSync } from 'node:fs';
import { check, report } from './_harness.mjs';

class FakeElement {
  constructor(tag = 'div') {
    this.tagName = tag;
    this.children = [];
    this.style = {};
    this.dataset = {};
    this.textContent = '';
    this.value = '';
    this.listeners = {};
    this.attrs = {};
  }
  get firstChild() { return this.children[0] || null; }
  appendChild(c) { this.children.push(c); return c; }
  removeChild(c) { this.children = this.children.filter(x => x !== c); return c; }
  addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return this.attrs[k] ?? null; }
  querySelector() { return null; }
}
const els = new Map();
globalThis.document = {
  getElementById: id => {
    if (!els.has(id)) els.set(id, new FakeElement());
    return els.get(id);
  },
  createElement: tag => new FakeElement(tag)
};
globalThis.location = { origin: 'http://localhost', pathname: '/blocks.html' };

const W = '../js/blocks/';
const { S } = await import(W + 'state.js');
const { createModuleEditor } = await import(W + 'module-editor.js');
const { BLOCK_EXAMPLES, loadUnitStarts } = await import(W + 'examples.js');
const { registerJsonEntry } = await import(W + 'json-examples.js');
const { BUILTIN_MODULES } = await import(W + 'builtin-module-list.js');
const { MODULE_SOURCES, isAcceptedModule } = await import(W + 'module-sources.js');
const { moduleSpecMeta } = await import(W + 'module-spec-meta.js');
const { prepareMotorParts } = await import(W + 'project-envelope.js');
const { normalizeSnapshot } = await import(W + 'schema.js');
const { loadModuleTemplates, builtinTemplate } = await import(W + 'builtin-templates.js');
const { instantiateComposite, instantiateTemplate, parseLibrary } = await import(W + 'module-operations.js');
const { motorRecords } = await import(W + 'motor-roles.js');
const { buildFaceCandidate, validateFaceCandidate } = await import(W + 'face-candidate.js');
const {
  listStandardModules,
  inspectCatalogModule,
  inspectModuleInstance
} = await import(W + 'module-standard.js');
const {
  VERDICT,
  checkModuleJoin,
  checkModuleDrive,
  checkModuleFabrication
} = await import(W + 'module-compatibility.js');

await loadUnitStarts();
const rootDir = new URL('../', import.meta.url);
for (const e of JSON.parse(readFileSync(new URL('examples/index.json', rootDir), 'utf8')).examples) {
  if (MODULE_SOURCES[e.id]?.module || MODULE_SOURCES[e.id]?.parts) {
    const raw = JSON.parse(readFileSync(new URL(e.file, rootDir), 'utf8'));
    await prepareMotorParts(raw);
    registerJsonEntry(e, raw, BLOCK_EXAMPLES, {});
  }
}
await loadModuleTemplates();
await (await import('../js/blocks3d/assembly-pin-runtime.js')).loadAssemblyPinScene();
await (await import(W + 'design-instance-runtime.js')).loadDesignInstances();

const clone = v => JSON.parse(JSON.stringify(v));
const snapshotS = () => JSON.stringify([S.comps, S.modules, S.topo, S.counter, S.theta, S.activeMotor, S.motorAngles, S.fabrication]);

const instantiateFromTemplate = template => {
  let rawWork;
  let rootId;
  if (template.kind === 'blocks-composite') {
    const inst = instantiateComposite(template, { counter: 0 });
    const rootMod = inst.modules.find(m => !m.mount) || inst.modules[0];
    rootId = rootMod?.id;
    rawWork = {
      kind: 'blocks',
      v: 1,
      comps: inst.comps,
      modules: inst.modules,
      params: inst.params,
      counter: inst.counter,
      ...(template.fabrication ? { fabrication: template.fabrication } : {})
    };
  } else {
    const inst = instantiateTemplate(template, { counter: 0 });
    rootId = inst.module?.id;
    rawWork = {
      kind: 'blocks',
      v: 1,
      comps: inst.comps,
      modules: [inst.module],
      params: inst.params,
      counter: inst.counter,
      ...(template.fabrication ? { fabrication: template.fabrication } : {})
    };
  }
  const normalized = normalizeSnapshot(rawWork);
  return {
    work: { ...normalized, topo: { params: normalized.params } },
    rootId
  };
};

// ---------- 1. 全數 43 筆可加入模組直接對照來源範本稽核 ----------
const sBeforeReadOnly = snapshotS();
const VALID_USES = new Set(['移動', '升降', '夾取', '輸送與推送', '轉向與開閉','收納']);
const VALID_GRIP_KINDS = new Set(['單側', '雙側', '平行']);

const catalog = listStandardModules();
check('M4.1 listStandardModules 列舉 43 筆可加入模組', catalog.acceptedCount === 43 && catalog.entries.length === 43);

const auditFailures = [];
for (const entry of catalog.entries) {
  const tpl = builtinTemplate(entry.id);
  if (!tpl) {
    auditFailures.push(`${entry.id}: builtinTemplate 回傳空值`);
    continue;
  }
  const expectedMemberCount = tpl.modules?.length || 1;
  const expectedDriveChannels = motorRecords(tpl.comps || []).length + (entry.id === 'roller-frame' ? 1 : 0);

  const ins = await inspectCatalogModule(entry.id, {
    includeGeometry: true,
    includeEnvelope: true,
    includeFabrication: true
  });

  const hasMountInterface =
    (ins.interfaces?.attachToHost?.length || 0) >= 1 ||
    (ins.interfaces?.hostForOthers?.length || 0) >= 1;
  const primaryUse = ins.function?.primaryUse;
  const gripKind = ins.function?.gripKind ?? null;
  const gripOk = primaryUse === '夾取'
    ? VALID_GRIP_KINDS.has(gripKind)
    : gripKind === null;

  const joinRes = checkModuleJoin({ modules: [], comps: [] }, entry.id);

  const { work: instWork, rootId } = instantiateFromTemplate(tpl);
  const driveRes = await checkModuleDrive(instWork, rootId);
  const fabRes = await checkModuleFabrication(instWork, rootId);

  const checks = [
    ['ins.ok === true', ins.ok === true],
    ['sourceId === entry.id', ins.identity?.sourceId === entry.id],
    [`memberCount (${ins.identity?.memberCount} === ${expectedMemberCount})`, ins.identity?.memberCount === expectedMemberCount],
    [`primaryUse (${primaryUse})`, VALID_USES.has(primaryUse)],
    [`gripKind (${gripKind})`, gripOk],
    [`driveChannels (${ins.drive?.channels?.length} === ${expectedDriveChannels})`, ins.drive?.channels?.length === expectedDriveChannels],
    ['hasMountInterface', hasMountInterface],
    ['static2dBounds > 0', (ins.envelope?.static2dBounds?.widthMm || 0) > 0 && (ins.envelope?.static2dBounds?.heightMm || 0) > 0],
    ['motionSampled.validAll === true', ins.envelope?.motionSampled?.validAll === true],
    ['motionSampled.worldBox !== null', ins.envelope?.motionSampled?.worldBox !== null],
    ['dxf === 已檢查 & >= 1', ins.fabrication?.exportSupport?.dxf === '已檢查' && (ins.fabrication?.exportSupport?.dxfFileCount || 0) >= 1],
    ['physicalTested === false & unverified >= 1', ins.evidence?.physicalTested === false && (ins.evidence?.unverified?.length || 0) >= 1],
    [`checkModuleJoin (${joinRes.status})`, joinRes.status === VERDICT.PASS],
    [`checkModuleDrive (${driveRes.status}: ${driveRes.reason})`, driveRes.status === (['mecanum-chassis','finger-organizer','cross-divider-box','stackable-organizer','stackable-workshop','panel-drawer-cabinet','panel-modular-tool-rack','drawer-cabinet','modular-tool-rack','napkin-holder','two-ear-tote','slope-front-bin'].includes(entry.id)?VERDICT.NOT_APPLICABLE:VERDICT.PASS)],
    [`checkModuleFabrication platesExport (${fabRes.details?.platesExport?.status})`, fabRes.details?.platesExport?.status === VERDICT.PASS],
    [`checkModuleFabrication physicalTest (${fabRes.details?.physicalTest?.status})`, fabRes.details?.physicalTest?.status === VERDICT.NEEDS_CHECK]
  ];
  const failed = checks.filter(([, ok]) => !ok).map(([label]) => label);
  if (failed.length) {
    auditFailures.push(`${entry.id}: ${failed.join(', ')}`);
  }
}

check('M4.1 全數 43 筆可加入模組對照來源範本解析、包絡、驅動與 DXF 加工稽核全數通過',
  auditFailures.length === 0,
  auditFailures.join(' | '));

// ---------- 2. 12 筆舊內建模組保留且不受阻 ----------
{
  const legacyEntries = BUILTIN_MODULES.filter(m => !isAcceptedModule(m));
  check('M4.2 舊內建模組共 12 筆', legacyEntries.length === 12);

  const legacyFailures = [];
  for (const entry of legacyEntries) {
    const tpl = builtinTemplate(entry.id);
    const joinRes = checkModuleJoin({ modules: [], comps: [] }, entry.id);
    const ins = await inspectCatalogModule(entry.id, { includeGeometry: false });
    if (!tpl || !tpl.comps?.length) legacyFailures.push(`${entry.id}: 找不到範本`);
    if (joinRes.status !== VERDICT.PASS || joinRes.details?.accepted !== false) {
      legacyFailures.push(`${entry.id}: checkModuleJoin=${joinRes.status}, accepted=${joinRes.details?.accepted}`);
    }
    if (!ins.ok || ins.function?.status !== '未知') {
      legacyFailures.push(`${entry.id}: inspect ok=${ins.ok}, fn=${ins.function?.status}`);
    }
  }
  check('M4.2 全數 12 筆舊內建模組皆保留、可安全加入（accepted: false）且唯讀解析安全回傳未知',
    legacyFailures.length === 0,
    legacyFailures.join(' | '));
}

// ---------- 3a. 舊作品（拔除 mod.source）仍可讀取與檢驗且不偽造認證 ----------
{
  const chInst = instantiateComposite(builtinTemplate('four-wheel-chassis'), { counter: 0 });
  const scInst = instantiateTemplate(builtinTemplate('scissor-lift'), { counter: chInst.counter });
  const combinedInst = normalizeSnapshot({
    kind: 'blocks',
    v: 1,
    comps: [...chInst.comps, ...scInst.comps],
    modules: [...chInst.modules, scInst.module],
    params: { ...chInst.params, ...scInst.params },
    counter: scInst.counter,
    fabrication: chInst.modules ? builtinTemplate('four-wheel-chassis').fabrication : undefined
  });
  const deckMod = combinedInst.modules.find(m => m.id !== chInst.modules.find(x => !x.mount).id && m.outputs?.some(o => o.body?.kind === 'triangle'));
  const deckPart = deckMod.outputs[0].body.id;
  const scBasePart = combinedInst.comps.find(c => c.moduleId === scInst.module.id && c.type === 'triangle')?.id;
  const mounted = buildFaceCandidate(
    { ...combinedInst, topo: { params: combinedInst.params } },
    {
      childId: scInst.module.id,
      hostEndpoint: { moduleId: deckMod.id, partId: deckPart },
      childEndpoint: { partId: scBasePart },
      selection: { hostFace: 'top', childFace: 'bottom', alignU: 0, alignV: 0, offsetU: 0, offsetV: 0, gap: 0, quarterTurns: 0 }
    }
  );
  const vf = await validateFaceCandidate(mounted, { theta: 0 });
  const strippedWork = clone(vf.work);
  for (const m of strippedWork.modules) delete m.source;
  const chRootId = chInst.modules.find(x => !x.mount).id;

  const chInsStripped = await inspectModuleInstance(strippedWork, chRootId, { includeGeometry: true, includeFabrication: true });
  const scInsStripped = await inspectModuleInstance(strippedWork, scInst.module.id, { includeGeometry: true, includeFabrication: true });
  const chFabStripped = await checkModuleFabrication(strippedWork, chRootId);
  const scFabStripped = await checkModuleFabrication(strippedWork, scInst.module.id);

  check('M4.3b 拔除 mod.source 的舊作品仍可唯讀檢驗、誠實標註 missing-source／未知、不偽造認證',
    chInsStripped.ok && scInsStripped.ok &&
    chInsStripped.identity.provenance === 'missing-source' &&
    scInsStripped.identity.provenance === 'missing-source' &&
    chInsStripped.function.status === '未知' &&
    scInsStripped.function.status === '未知' &&
    chInsStripped.evidence.physicalTested === false &&
    scInsStripped.evidence.physicalTested === false &&
    chFabStripped.details?.platesExport?.status === VERDICT.PASS &&
    scFabStripped.details?.platesExport?.status === VERDICT.PASS &&
    chFabStripped.details?.physicalTest?.status === VERDICT.NEEDS_CHECK &&
    scFabStripped.details?.physicalTest?.status === VERDICT.NEEDS_CHECK);
}

check('M4 只讀檢查與驗證全程未改動全域 S', snapshotS() === sBeforeReadOnly);

// ---------- 3b & 4. 「我的模組」收藏相容 + moduleLibrary UI 呈現驗證 ----------
{
  const savedS = clone({
    comps: S.comps,
    modules: S.modules,
    topo: S.topo,
    counter: S.counter,
    theta: S.theta,
    activeMotor: S.activeMotor,
    motorAngles: S.motorAngles,
    fabrication: S.fabrication,
    selectedTriangleId: S.selectedTriangleId,
    selectedLinkId: S.selectedLinkId,
    selectedGearId: S.selectedGearId,
    selectedSliderId: S.selectedSliderId,
    selectedNodeId: S.selectedNodeId,
    undoStack: S.undoStack
  });

  let libraryText = null;
  const editor = createModuleEditor({
    pushUndo: () => {},
    rebuild() {},
    draw() {},
    transient() {},
    downloadJson() {},
    viewCenter: () => ({ x: 0, y: 0 }),
    loadLibraryText: () => libraryText,
    saveLibraryText: t => { libraryText = t; }
  });

  // 建立使用者自訂模組並透過 saveAsModule() + saveToLibrary() 存入「我的模組」
  S.comps = [
    {
      type: 'bar',
      id: 'UserArm1',
      p1: { id: 'UA1_A', type: 'fixed', x: 0, y: 0 },
      p2: { id: 'UA1_B', type: 'floating', x: 48, y: 0 },
      lenParam: 'LUserArm1',
      isInput: true,
      physicalMotor: '1',
      motorType: 'tt'
    }
  ];
  S.modules = [];
  S.topo = { params: { LUserArm1: 48 } };
  S.counter = 1;
  S.selectedLinkId = 'UserArm1';
  S.selectedTriangleId = null;
  editor.saveAsModule();
  editor.saveToLibrary();

  const localLib = parseLibrary(libraryText);
  const localJoin = checkModuleJoin({ modules: [], comps: [] }, localLib[0]);
  check('M4.3a 「我的模組」saveToLibrary() 存入後 parseLibrary 與 checkModuleJoin 通過且不封鎖',
    localLib.length === 1 &&
    localJoin.status === VERDICT.PASS &&
    localJoin.details?.accepted === false &&
    localJoin.details?.sourceKind === 'local-single',
    JSON.stringify({ libLen: localLib.length, localJoin }));

  // 還原全域 S 並驗證 editor.sync() 呈現與 S 不可變性
  Object.assign(S, savedS);
  const sBeforeUi = snapshotS();
  editor.sync();
  const sAfterUi = snapshotS();

  const container = document.getElementById('moduleLibrary');
  const groups = container.children;
  const groupOrderOk = groups.map(g => g.dataset.moduleGroup).join(',') === 'blocks,local,legacy,plugin';
  const collapseOk = groups[0].open === true && groups[1].open === true && groups[2].open === false && groups[3].open === false;

  const pluginButtons = groups[3].children.filter(c => c.attrs.role === 'button');
  const blocksButtons = [...groups[0].children.filter(c => c.attrs.role === 'button'), ...pluginButtons];
  const localButtons = groups[1].children.filter(c => c.attrs.role === 'button');
  const legacyButtons = groups[2].children.filter(c => c.attrs.role === 'button');

  const uiFailures = [];
  if (blocksButtons.length !== 43) uiFailures.push(`blocks 按鈕數=${blocksButtons.length}`);
  if (localButtons.length !== 1) uiFailures.push(`local 按鈕數=${localButtons.length}`);
  if (legacyButtons.length !== 12) uiFailures.push(`legacy 按鈕數=${legacyButtons.length}`);

  const isBox = m => moduleSpecMeta(m.id)?.primaryUse === '收納';   // 盒櫃在外掛組，接在後面核對
  const acceptedEntries = [...BUILTIN_MODULES.filter(m => isAcceptedModule(m) && !isBox(m)), ...BUILTIN_MODULES.filter(m => isAcceptedModule(m) && isBox(m))];
  if (pluginButtons.length !== 11) uiFailures.push(`外掛按鈕數=${pluginButtons.length}`);
  blocksButtons.forEach((btn, idx) => {
    const entry = acceptedEntries[idx];
    const meta = moduleSpecMeta(entry.id);
    const roleText = btn.children[2]?.textContent || '';
    const hasUse = roleText.includes(meta.primaryUse);
    const hasGrip = !meta.gripKind || roleText.includes(meta.gripKind);
    const hasLimitHint = roleText.includes(meta.catalogHint);
    const hasDataset = btn.dataset?.primaryUse === meta.primaryUse;
    if (!hasUse || !hasGrip || !hasLimitHint || !hasDataset) {
      uiFailures.push(`${entry.id}: role="${roleText}", dataset.primaryUse="${btn.dataset?.primaryUse}"`);
    }
  });

  const localRoleOk = localButtons[0]?.children[2]?.textContent === '我的模組';
  const legacyRoleOk = legacyButtons.every(btn => btn.children[2]?.textContent === '內建模組' && !btn.dataset?.primaryUse);

  check('M4.4 moduleLibrary 維持 blocks,local,legacy,plugin 分組順序與預設收合、無新增步驟或必填欄位',
    groupOrderOk && collapseOk);
  check('M4.4 43 個積木模組按鈕皆於 .role 顯示主要用途（含夾爪類型）與誠實限制提示，並保留我的模組與舊模組',
    uiFailures.length === 0 && localRoleOk && legacyRoleOk,
    uiFailures.join(' | '));
  check('M4.4 editor.sync() 只讀渲染不改動全域狀態 S', sBeforeUi === sAfterUi);
}

report('module-standard-m4');

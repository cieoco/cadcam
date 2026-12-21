// Stage M2: 接口相容判定、邊界隔離、雙實例互不污染、同步與復原/分享驗收（SDD-MODULE-TO-MACHINE §6–§7）。
import { readFileSync } from 'node:fs';
import { check, report } from './_harness.mjs';

class FE {
  constructor() { this.children = []; this.style = {}; this.dataset = {}; }
  appendChild(c) { this.children.push(c); return c; }
  addEventListener() {}
  setAttribute() {}
  getAttribute() { return null; }
}
globalThis.document = { getElementById: () => new FE(), createElement: () => new FE() };
globalThis.location = { origin: 'http://localhost', pathname: '/blocks.html' };

const W = '../js/blocks/';
const { S } = await import(W + 'state.js');
const { createModuleEditor } = await import(W + 'module-editor.js');
const { BLOCK_EXAMPLES, getExample, loadUnitStarts } = await import(W + 'examples.js');
const { registerJsonEntry } = await import(W + 'json-examples.js');
const { MODULE_SOURCES } = await import(W + 'module-sources.js');
const { prepareMotorParts } = await import(W + 'project-envelope.js');
const { normalizeSnapshot, toSnapshot } = await import(W + 'schema.js');
const { buildShareUrl } = await import(W + 'storage.js');
const { decodeShareString } = await import('../js/share-codec.js');
const { builtinTemplate } = await import(W + 'builtin-templates.js');
const { instantiateComposite, unmountModule } = await import(W + 'module-operations.js');
const { inferDropMount } = await import(W + 'drop-mount.js');
const { buildFaceCandidate, validateFaceCandidate, faceCandidateModel } = await import(W + 'face-candidate.js');
const { faceFastenerSelection } = await import(W + 'fastener-choice.js');
const { TAB_NUT_DEFAULTS } = await import(W + 'tab-nut-geometry.js');
const { synchronizeDesignInstances } = await import(W + 'design-instances.js');
const { prepareScopedExport } = await import(W + 'export-scope.js');
const { resolveModuleBoundary, inspectModuleInstance } = await import(W + 'module-standard.js');
const {
  VERDICT,
  checkModuleJoin,
  checkModuleMount,
  checkModuleDrive,
  checkModuleTask,
  checkModuleFabrication,
  checkModuleCompatibility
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
await (await import('../js/blocks3d/assembly-pin-runtime.js')).loadAssemblyPinScene();
await (await import(W + 'design-instance-runtime.js')).loadDesignInstances();

const clone = v => JSON.parse(JSON.stringify(v));
const snapOf = w => toSnapshot(w.comps, { ...w, params: w.params || w.topo?.params }, w.counter, { modules: w.modules, fabrication: w.fabrication });
const snapshotS = () => JSON.stringify([S.comps, S.modules, S.topo, S.counter, S.theta, S.activeMotor, S.motorAngles, S.fabrication]);

// ---------- 1. 底盤上板 (Blank137_141) + 剪刀升降台 (scissor-lift) ----------
{
  const ch = normalizeSnapshot(structuredClone(getExample('four-wheel-chassis').snapshot));
  Object.assign(S, {
    comps: clone(ch.comps),
    modules: clone(ch.modules),
    topo: { params: clone(ch.params), assemblyMembers: ch.modules.map(m => m.id) },
    counter: ch.counter,
    fabrication: clone(ch.fabrication),
    undoStack: [],
    theta: 0,
    motorAngles: {}
  });
  const ed = createModuleEditor({
    pushUndo() {},
    rebuild() {},
    draw() {},
    transient() {},
    downloadJson() {},
    viewCenter: () => ({ x: 0, y: 0 }),
    loadLibraryText: () => null,
    saveLibraryText() {}
  });

  const baseWork = { comps: S.comps, modules: S.modules, topo: S.topo, params: S.topo.params, counter: S.counter, fabrication: S.fabrication };
  const joinScissor = checkModuleJoin(baseWork, 'scissor-lift');
  check('1a checkModuleJoin: 底盤(4) + scissor-lift(1) = 5 <= 16 通過',
    joinScissor.status === VERDICT.PASS &&
    joinScissor.details.currentSlots === 4 &&
    joinScissor.details.neededSlots === 1 &&
    joinScissor.details.maxSlots === 16 &&
    joinScissor.details.remainingSlots === 12 &&
    joinScissor.details.accepted === true,
    JSON.stringify(joinScissor));

  // 舊模組與自訂範本不被缺漏欄位封鎖；僅供開啟整機被拒
  const joinLegacy = checkModuleJoin(baseWork, 'fourbar-lift');
  const joinLocalMinimal = checkModuleJoin(baseWork, {
    kind: 'blocks-module',
    name: '舊自訂桿',
    comps: [{ type: 'bar', id: 'B1', p1: { id: 'P1', type: 'fixed', x: 0, y: 0 }, p2: { id: 'P2', type: 'floating', x: 48, y: 0 }, lenParam: 'LB1' }],
    params: { LB1: 48 }
  });
  const joinOpenOnly = checkModuleJoin(baseWork, 'four-wheel-gripper-car');
  check('1b checkModuleJoin 允許舊/本地範本並拒絕僅供開啟整機',
    joinLegacy.status === VERDICT.PASS && joinLegacy.details.accepted === false &&
    joinLocalMinimal.status === VERDICT.PASS && joinLocalMinimal.details.sourceKind === 'local-single' &&
    joinOpenOnly.status === VERDICT.INCOMPATIBLE && joinOpenOnly.details.sourceKind === 'open-only',
    JSON.stringify([joinLegacy.status, joinLocalMinimal.status, joinOpenOnly.status]));

  await ed.insertBuiltin('scissor-lift');
  const scissorId = S.modules.at(-1).id;
  const workBeforeDrop = {
    comps: clone(S.comps),
    modules: clone(S.modules),
    topo: { params: clone(S.topo.params), assemblyMembers: S.modules.slice(0, 4).map(m => m.id) },
    params: clone(S.topo.params),
    counter: S.counter,
    fabrication: clone(S.fabrication)
  };
  const sBefore = snapshotS();

  const HOST = 'Blank137_141';
  const pose = { theta: 0 };
  const topHit = { partId: HOST, worldNormal: { x: 0, y: 0, z: 1 } };

  // 候選落點檢查（不改原作品）
  const beforeDropStr = JSON.stringify(workBeforeDrop);
  const candDropCheck = await checkModuleMount(workBeforeDrop, scissorId, { hit: topHit, pose });
  check('1c 候選落點 checkModuleMount 回傳待核對 (positionedOk: true, locked: false) 且不改原作品',
    candDropCheck.status === VERDICT.NEEDS_CHECK &&
    candDropCheck.details.positionedOk === true &&
    candDropCheck.details.locked === false &&
    JSON.stringify(workBeforeDrop) === beforeDropStr,
    JSON.stringify(candDropCheck));

  // 實際落點定位（尚未固定）
  const drop = inferDropMount(workBeforeDrop, { id: scissorId, hit: topHit, pose });
  const vDrop = drop.ok ? await validateFaceCandidate(drop.candidate, pose) : null;
  check('1d 落點定位驗證可存檔', drop.ok && vDrop?.saveable === true, JSON.stringify([drop.ok, vDrop?.saveable, vDrop?.reason]));
  const positioned = clone(vDrop.work);
  const positionedStr = JSON.stringify(positioned);

  const posCheck = await checkModuleMount(positioned, scissorId, { pose });
  check('1e 已定位未固定模組 checkModuleMount 回傳待核對且 reason 為已定位，尚未固定',
    posCheck.status === VERDICT.NEEDS_CHECK &&
    posCheck.reason === '已定位，尚未固定' &&
    posCheck.details.positionedOk === true &&
    posCheck.details.locked === false &&
    JSON.stringify(positioned) === positionedStr,
    JSON.stringify(posCheck));

  // 測試固定方式候選：tab-nut 通過；bracket 孔位衝突不相容但保留定位且絕不修改原作品
  const tabCheck = await checkModuleMount(positioned, scissorId, { fastenerKind: 'tab-nut', pose });
  const bracketCheck = await checkModuleMount(positioned, scissorId, { fastenerKind: 'bracket', pose });
  check('1f 候選 tab-nut 通過；候選 bracket 孔位衝突回傳不相容且 positionedOk: true, fastenerConflict: true，不改動作品',
    tabCheck.status === VERDICT.PASS &&
    tabCheck.details.positionedOk === true &&
    tabCheck.details.fastenerConflict === false &&
    bracketCheck.status === VERDICT.INCOMPATIBLE &&
    bracketCheck.details.positionedOk === true &&
    bracketCheck.details.fastenerConflict === true &&
    !!bracketCheck.details.reason &&
    JSON.stringify(positioned) === positionedStr,
    JSON.stringify([tabCheck, bracketCheck]));

  // 提交 tab-nut 固定
  const pm = positioned.modules.find(m => m.id === scissorId);
  const fsel = faceFastenerSelection(pm.mount.face.selection, 'tab-nut', {
    offsets: {},
    childPart: pm.mount.face.childPart,
    tabNut: { ...TAB_NUT_DEFAULTS, contactMode: 'actual' }
  });
  const fc = buildFaceCandidate(positioned, {
    childId: scissorId,
    reselect: true,
    hostEndpoint: { ...pm.mount.to, moduleId: pm.mount.to.module },
    childEndpoint: { partId: pm.mount.face.childPart },
    selection: fsel
  });
  const vf = fc.ok ? await validateFaceCandidate(fc, pose) : null;
  check('1g 提交 tab-nut 候選成功', fc.ok && vf?.saveable === true, fc.reason || vf?.reason);
  const fixed = clone(vf.work);

  const fixedMountCheck = await checkModuleMount(fixed, scissorId, { pose });
  const fixedDriveCheck = await checkModuleDrive(fixed, scissorId, { pose });
  const fixedFabCheck = await checkModuleFabrication(fixed, scissorId, { pose });
  const chBoundary = resolveModuleBoundary(fixed, 'Mod2');
  const scBoundary = resolveModuleBoundary(fixed, scissorId);
  const compat = await checkModuleCompatibility(fixed, scissorId, { pose });

  check('1h 固定後 checkModuleMount 通過 (locked: true)、checkModuleDrive 通過 (MG995 可解且列舉未測負載)',
    fixedMountCheck.status === VERDICT.PASS &&
    fixedMountCheck.details.locked === true &&
    fixedDriveCheck.status === VERDICT.PASS &&
    fixedDriveCheck.details.channels.length === 1 &&
    fixedDriveCheck.details.channels[0].kind === 'mg995' &&
    fixedDriveCheck.details.unverified.length > 0 &&
    fixedFabCheck.details.physicalTest.status === VERDICT.NEEDS_CHECK,
    JSON.stringify([fixedMountCheck, fixedDriveCheck]));

  check('1i 底盤與剪刀升降台邊界維持分離 (4 vs 1) 且總體相容性不合併為單一通過章',
    chBoundary.ok && chBoundary.memberIds.length === 4 &&
    chBoundary.externalChildren.includes(scissorId) &&
    scBoundary.ok && scBoundary.memberIds.length === 1 &&
    compat.ok && compat.status === undefined &&
    compat.dimensions.mount.status === VERDICT.PASS &&
    compat.dimensions.drive.status === VERDICT.PASS &&
    compat.dimensions.task.status === VERDICT.NOT_APPLICABLE &&
    compat.dimensions.fabrication.details.physicalTest.status === VERDICT.NEEDS_CHECK,
    JSON.stringify([chBoundary, scBoundary, compat.dimensions]));

  check('1j 唯讀檢查期間 S 完全未變', snapshotS() === sBefore);
}

// ---------- 2. 底盤 + 四軸垂直輸送架 (roller-frame) 與名額上限 ----------
{
  const ch = normalizeSnapshot(structuredClone(getExample('four-wheel-chassis').snapshot));
  const chassisOnly = {
    kind: 'blocks', v: 1,
    comps: clone(ch.comps),
    modules: clone(ch.modules),
    params: clone(ch.params),
    topo: { params: clone(ch.params) },
    counter: ch.counter,
    fabrication: clone(ch.fabrication)
  };

  const joinRoller = checkModuleJoin(chassisOnly, 'roller-frame');
  check('2a checkModuleJoin: 底盤(4) + roller-frame(5) = 9 <= 16 通過',
    joinRoller.status === VERDICT.PASS &&
    joinRoller.details.currentSlots === 4 &&
    joinRoller.details.neededSlots === 5 &&
    joinRoller.details.maxSlots === 16 &&
    joinRoller.details.remainingSlots === 12,
    JSON.stringify(joinRoller));

  // 名額超過 16 個時拒絕加入
  const roTpl = builtinTemplate('roller-frame');
  const ro1 = instantiateComposite(roTpl, { counter: chassisOnly.counter });
  const ro2 = instantiateComposite(roTpl, { counter: ro1.counter });
  const work14 = {
    ...chassisOnly,
    comps: [...chassisOnly.comps, ...ro1.comps, ...ro2.comps],
    modules: [...chassisOnly.modules, ...ro1.modules, ...ro2.modules],
    params: { ...chassisOnly.params, ...ro1.params, ...ro2.params },
    counter: ro2.counter
  };
  const joinOver = checkModuleJoin(work14, 'roller-frame');
  check('2b 設計數 14 + 5 = 19 > 16 時 checkModuleJoin 回傳不相容並標示剩餘 2 名額',
    joinOver.status === VERDICT.INCOMPATIBLE &&
    joinOver.details.currentSlots === 14 &&
    joinOver.details.neededSlots === 5 &&
    joinOver.details.remainingSlots === 2 &&
    /16/.test(joinOver.reason) && /2/.test(joinOver.reason),
    JSON.stringify(joinOver));

  // 底盤上板接一組輸送架
  const combined = normalizeSnapshot({
    kind: 'blocks', v: 1,
    comps: [...chassisOnly.comps, ...ro1.comps],
    modules: [...chassisOnly.modules, ...ro1.modules],
    params: { ...chassisOnly.params, ...ro1.params },
    counter: ro1.counter,
    fabrication: chassisOnly.fabrication
  });
  const workCombined = { ...combined, topo: { params: combined.params, assemblyMembers: combined.modules.map(m => m.id) } };
  const roRoot = workCombined.modules.find(m => m.source === 'roller-frame');
  const roBack = workCombined.comps.find(c => c.moduleId === roRoot.id && c.name === '導引背板');

  // 反例：back 面貼 top 面會使輸送架側躺且與上板干涉 -> 不相容
  const badSideways = await checkModuleMount(workCombined, roRoot.id, {
    hostId: 'Mod141',
    hostPart: 'Blank137_141',
    hostFace: 'top',
    childPart: roBack.id,
    childFace: 'back',
    quarterTurns: 0
  });
  check('2c 反例：以背板背面 (back) 貼底盤上板導致干涉，checkModuleMount 回傳不相容',
    badSideways.status === VERDICT.INCOMPATIBLE,
    JSON.stringify(badSideways));

  // 正確接觸面（left 面立於上板 top 面，同 conveyor-instances.mjs）
  const goodCandCheck = await checkModuleMount(workCombined, roRoot.id, {
    hostId: 'Mod141',
    hostPart: 'Blank137_141',
    hostFace: 'top',
    childPart: roBack.id,
    childFace: 'left',
    quarterTurns: 0,
    offsetV: -66
  });
  check('2d 候選檢查：導引背板 left 面立於 Blank137_141 top 面定位有效（待核對未固定）',
    goodCandCheck.status === VERDICT.NEEDS_CHECK && goodCandCheck.details.positionedOk === true,
    JSON.stringify(goodCandCheck));

  const fc = buildFaceCandidate(workCombined, {
    childId: roRoot.id,
    hostEndpoint: { moduleId: 'Mod141', partId: 'Blank137_141' },
    childEndpoint: { partId: roBack.id },
    selection: { hostFace: 'top', childFace: 'left', alignU: 0, alignV: 0, offsetU: 0, offsetV: -66, gap: 0, quarterTurns: 0 }
  });
  const vf = fc.ok ? await validateFaceCandidate(fc, { theta: 0 }) : null;
  check('2e 輸送架接到底盤上板驗證可存檔', fc.ok && vf?.saveable === true, fc.reason || vf?.reason);

  const mountedWork = clone(vf.work);
  const beforeInspect = JSON.stringify(mountedWork);
  const chB = resolveModuleBoundary(mountedWork, 'Mod2');
  const roB = resolveModuleBoundary(mountedWork, roRoot.id);
  const chIns = await inspectModuleInstance(mountedWork, 'Mod2', { includeGeometry: true, includeFabrication: true });
  const roIns = await inspectModuleInstance(mountedWork, roRoot.id, { includeGeometry: true, includeFabrication: true });
  const roMountCheck = await checkModuleMount(mountedWork, roRoot.id);
  const roTaskUnknownHead = await checkModuleTask(mountedWork, roRoot.id, { kind: 'ball-transfer', ballDiameterMm: 42, liftHeightMm: 250, exitDirection: 'rear' }, { chassisId: 'Mod2' });
  const roTaskAligned = await checkModuleTask(mountedWork, roRoot.id, { kind: 'ball-transfer', ballDiameterMm: 42, liftHeightMm: 250, exitDirection: 'rear' }, { chassisId: 'Mod2', chassisForward: { x: 0, y: 1, z: 0 } });
  const roTaskReversed = await checkModuleTask(mountedWork, roRoot.id, { kind: 'ball-transfer', ballDiameterMm: 42, liftHeightMm: 250, exitDirection: 'rear' }, { chassisId: 'Mod2', chassisForward: { x: 0, y: -1, z: 0 } });

  check('2f 邊界分離 (底盤 4 vs 輸送架 5)、兩者獨立讀取不互相污染且完全唯讀',
    chB.memberIds.length === 4 && roB.memberIds.length === 5 &&
    chB.externalChildren.includes(roRoot.id) &&
    chIns.interfaces.externalMounts.mountedChildren.some(c => c.moduleId === roRoot.id) &&
    roIns.interfaces.externalMounts.selfMount?.to?.module === 'Mod141' &&
    roMountCheck.status === VERDICT.NEEDS_CHECK && roMountCheck.details.positionedOk === true &&
    JSON.stringify(mountedWork) === beforeInspect,
    JSON.stringify([chB.memberIds, roB.memberIds, roMountCheck]));

  check('2g checkModuleTask: 車頭未定→待核對；對齊後送→通過(實體運球仍待核對)；反向出口→不相容',
    roTaskUnknownHead.status === VERDICT.NEEDS_CHECK &&
    roTaskUnknownHead.details.liftCheck.status === VERDICT.PASS &&
    roTaskUnknownHead.details.exitDirectionCheck.status === VERDICT.NEEDS_CHECK &&
    roTaskAligned.status === VERDICT.PASS &&
    roTaskAligned.details.physicalHandling.status === VERDICT.NEEDS_CHECK &&
    roTaskReversed.status === VERDICT.INCOMPATIBLE &&
    roTaskReversed.details.exitDirectionCheck.status === VERDICT.INCOMPATIBLE,
    JSON.stringify([roTaskUnknownHead.status, roTaskAligned.status, roTaskReversed.status, roTaskReversed.reason]));
}

// ---------- 3. 雙實例隔離、改名、改尺寸、拆下、再接、復原/重做、JSON/分享重開、共用設計同步 ----------
{
  const ch = normalizeSnapshot(structuredClone(getExample('four-wheel-chassis').snapshot));
  S.undoStack = [];
  const redoStack = [];
  const pushUndo = () => { S.undoStack.push(clone(snapOf({ comps: S.comps, modules: S.modules, params: S.topo.params, counter: S.counter, fabrication: S.fabrication }))); redoStack.length = 0; };
  const restoreSnap = snap => {
    const n = normalizeSnapshot(clone(snap));
    S.comps = n.comps;
    S.modules = n.modules;
    S.topo = { params: n.params, assemblyMembers: n.modules.map(m => m.id) };
    S.counter = n.counter;
    S.fabrication = n.fabrication;
  };
  const undo = () => {
    if (!S.undoStack.length) return false;
    redoStack.push(clone(snapOf({ comps: S.comps, modules: S.modules, params: S.topo.params, counter: S.counter, fabrication: S.fabrication })));
    restoreSnap(S.undoStack.pop());
    return true;
  };
  const redo = () => {
    if (!redoStack.length) return false;
    S.undoStack.push(clone(snapOf({ comps: S.comps, modules: S.modules, params: S.topo.params, counter: S.counter, fabrication: S.fabrication })));
    restoreSnap(redoStack.pop());
    return true;
  };

  Object.assign(S, {
    comps: clone(ch.comps),
    modules: clone(ch.modules),
    topo: { params: clone(ch.params), assemblyMembers: ch.modules.map(m => m.id) },
    counter: ch.counter,
    fabrication: clone(ch.fabrication),
    theta: 0,
    motorAngles: {}
  });

  const ed = createModuleEditor({
    pushUndo,
    rebuild() {},
    draw() {},
    transient() {},
    downloadJson() {},
    viewCenter: () => ({ x: 0, y: 0 }),
    loadLibraryText: () => null,
    saveLibraryText() {}
  });

  // 加入兩份獨立 scissor-lift
  await ed.insertBuiltin('scissor-lift');
  const sc1Id = S.modules.at(-1).id;
  await ed.insertBuiltin('scissor-lift');
  const sc2Id = S.modules.at(-1).id;
  check('3a 加入兩份獨立 scissor-lift 實例，編號與來源獨立',
    sc1Id !== sc2Id &&
    S.modules.find(m => m.id === sc1Id)?.source === 'scissor-lift' &&
    S.modules.find(m => m.id === sc2Id)?.source === 'scissor-lift',
    JSON.stringify([sc1Id, sc2Id]));

  // 兩組都先裝到 Blank137_141 上（分開 offsetU 避免彼此碰撞）
  const mountScissor = async (work, cid, offsetU, offsetV, withTabNut = false) => {
    const w = { ...work, topo: { params: work.params, assemblyMembers: work.modules.map(m => m.id) } };
    const plate = w.comps.find(c => c.moduleId === cid && c.type === 'triangle');
    const r0 = inferDropMount(w, { id: cid, hit: { partId: 'Blank137_141', worldNormal: { x: 0, y: 0, z: 1 } }, keep: { offsetU, offsetV }, pose: { theta: 0 } });
    if (!r0.ok) throw new Error('drop failed: ' + r0.reason);
    const to = r0.candidate.work.modules.find(m => m.id === cid).mount.to;
    const face = r0.candidate.work.modules.find(m => m.id === cid).mount.face;
    const sel = withTabNut
      ? faceFastenerSelection(face.selection, 'tab-nut', { offsets: {}, childPart: plate.id, tabNut: { ...TAB_NUT_DEFAULTS, contactMode: 'actual' } })
      : face.selection;
    const fc = buildFaceCandidate(r0.candidate.work, {
      childId: cid,
      reselect: true,
      hostEndpoint: { ...to, moduleId: to.module },
      childEndpoint: { partId: plate.id },
      selection: sel
    });
    const vf = await validateFaceCandidate(fc, { theta: 0 });
    if (!vf.saveable) throw new Error('validate failed: ' + vf.reason);
    return clone(vf.work);
  };

  let curWork = { comps: S.comps, modules: S.modules, params: S.topo.params, counter: S.counter, fabrication: S.fabrication };
  curWork = await mountScissor(curWork, sc1Id, 0, -40, true);
  curWork = await mountScissor(curWork, sc2Id, 0, 40, false);
  restoreSnap(snapOf(curWork));

  const sc2Baseline = JSON.stringify({
    mod: S.modules.find(m => m.id === sc2Id),
    comps: S.comps.filter(c => c.moduleId === sc2Id),
    ins: await inspectModuleInstance({ comps: S.comps, modules: S.modules, params: S.topo.params, fabrication: S.fabrication }, sc2Id)
  });

  // 改名、改尺寸與舵機擺角範圍（僅針對第一組 sc1Id）
  pushUndo();
  const sc1Mod = S.modules.find(m => m.id === sc1Id);
  sc1Mod.name = '前升降台A';
  const sc1Plate = S.comps.find(c => c.moduleId === sc1Id && c.type === 'triangle');
  const sc1Bar = S.comps.find(c => c.moduleId === sc1Id && c.type === 'bar' && c.lenParam && S.topo.params[c.lenParam] === 96);
  const sc1Motor = S.comps.find(c => c.moduleId === sc1Id && c.motorType === 'mg995');
  S.topo.params[sc1Plate.gParam] += 16;
  S.topo.params[sc1Bar.lenParam] += 8;
  sc1Motor.servoStart = -45;
  sc1Motor.servoEnd = 45;

  const sc2AfterRenameResize = JSON.stringify({
    mod: S.modules.find(m => m.id === sc2Id),
    comps: S.comps.filter(c => c.moduleId === sc2Id),
    ins: await inspectModuleInstance({ comps: S.comps, modules: S.modules, params: S.topo.params, fabrication: S.fabrication }, sc2Id)
  });
  check('3b 第一組改名、改板長/桿長與伺服擺角後，第二組身分/參數/幾何完全未受污染',
    sc2AfterRenameResize === sc2Baseline &&
    S.modules.find(m => m.id === sc1Id).name === '前升降台A');

  // 檢查 unmountModule：保留零件與姿態、只釋放該組占用的孔（不影響第二組）
  const dxfBeforeUnmount = prepareScopedExport({ comps: S.comps, modules: S.modules, topo: S.topo, fabrication: S.fabrication, exportSettings: S.fabrication.export }, { scope: 'assembly' }, 'dxf').files;
  const hostDxfBefore = dxfBeforeUnmount.find(f => /Blank137_141/.test(f.name || f.filename))?.text || '';
  const sc1CompsCountBefore = S.comps.filter(c => c.moduleId === sc1Id).length;
  const sc1CoordsBefore = JSON.stringify(S.comps.filter(c => c.moduleId === sc1Id).map(c => ({ id: c.id, p1: c.p1, p2: c.p2, p3: c.p3 })));

  pushUndo();
  const off = unmountModule(S.comps, S.modules, sc1Id, S.topo.params, {});
  check('3c unmountModule 成功且保留第一組所有零件與座標，只清除 mount',
    off.ok === true &&
    off.comps.filter(c => c.moduleId === sc1Id).length === sc1CompsCountBefore &&
    JSON.stringify(off.comps.filter(c => c.moduleId === sc1Id).map(c => ({ id: c.id, p1: c.p1, p2: c.p2, p3: c.p3 }))) === sc1CoordsBefore &&
    off.modules.find(m => m.id === sc1Id)?.mount === null &&
    JSON.stringify(off.modules.find(m => m.id === sc2Id)?.mount) === JSON.stringify(S.modules.find(m => m.id === sc2Id)?.mount));

  S.comps = off.comps;
  S.modules = off.modules;
  const dxfAfterUnmount = prepareScopedExport({ comps: S.comps, modules: S.modules, topo: S.topo, fabrication: S.fabrication, exportSettings: S.fabrication.export }, { scope: 'assembly' }, 'dxf').files;
  const hostDxfAfter = dxfAfterUnmount.find(f => /Blank137_141/.test(f.name || f.filename))?.text || '';
  check('3d 拆下後上板釋放第一組榫槽與螺栓孔（DXF 變動且 TAB_NUT_SLOT 減少）',
    hostDxfBefore !== hostDxfAfter &&
    (hostDxfBefore.match(/TAB_NUT_SLOT/g) || []).length > (hostDxfAfter.match(/TAB_NUT_SLOT/g) || []).length);

  // 再接回第一組（重用原件 sc1Id）
  const detachedWork = { comps: S.comps, modules: S.modules, topo: S.topo, params: S.topo.params, counter: S.counter, fabrication: S.fabrication };
  const reDrop = inferDropMount(detachedWork, { id: sc1Id, hit: { partId: 'Blank137_141', worldNormal: { x: 0, y: 0, z: 1 } }, keep: { offsetU: 0, offsetV: -40 }, pose: { theta: 0 } });
  const vReDrop = reDrop.ok ? await validateFaceCandidate(reDrop.candidate, { theta: 0 }) : null;
  check('3e 拆下後再接重用原件 sc1Id 且候選有效，第二組仍未受污染',
    reDrop.ok && reDrop.reused === true && reDrop.moduleId === sc1Id &&
    vReDrop?.saveable === true &&
    JSON.stringify(vReDrop.work.modules.find(m => m.id === sc2Id)) === JSON.stringify(S.modules.find(m => m.id === sc2Id)));

  // 復原與重做（undo / redo）
  pushUndo();
  restoreSnap(snapOf(vReDrop.work));
  const afterReattachSnap = JSON.stringify(snapOf({ comps: S.comps, modules: S.modules, params: S.topo.params, counter: S.counter, fabrication: S.fabrication }));
  check('3f 復原 (undo) 與重做 (redo) 依序恢復拆下與再接狀態且保留第一組改名與尺寸、第二組不變',
    undo() && S.modules.find(m => m.id === sc1Id)?.mount === null &&
    undo() && S.modules.find(m => m.id === sc1Id)?.mount?.face?.selection?.fastener?.kind === 'tab-nut-m3' &&
    S.modules.find(m => m.id === sc1Id)?.name === '前升降台A' &&
    redo() && S.modules.find(m => m.id === sc1Id)?.mount === null &&
    redo() && S.modules.find(m => m.id === sc1Id)?.mount?.face !== undefined &&
    JSON.stringify(S.modules.find(m => m.id === sc2Id)) === JSON.stringify(JSON.parse(sc2Baseline).mod));

  restoreSnap(JSON.parse(afterReattachSnap));

  // JSON 保存與重開、分享連結往返
  const savedSnap = snapOf({ comps: S.comps, modules: S.modules, params: S.topo.params, counter: S.counter, fabrication: S.fabrication });
  const reopenedJson = normalizeSnapshot(JSON.parse(JSON.stringify(savedSnap)));
  const shareUrl = buildShareUrl(savedSnap);
  const reopenedShare = normalizeSnapshot(decodeShareString(shareUrl.split('#m=')[1]));

  const boundarySummary = w => ({
    chassis: resolveModuleBoundary(w, 'Mod2').memberIds,
    sc1: resolveModuleBoundary(w, sc1Id).memberIds,
    sc2: resolveModuleBoundary(w, sc2Id).memberIds,
    sc1Source: w.modules.find(m => m.id === sc1Id)?.source,
    sc2Source: w.modules.find(m => m.id === sc2Id)?.source,
    sc1Name: w.modules.find(m => m.id === sc1Id)?.name,
    sc1Mount: w.modules.find(m => m.id === sc1Id)?.mount,
    sc2Mount: w.modules.find(m => m.id === sc2Id)?.mount
  });
  check('3g JSON 存檔重開與分享連結往返保留所有模組邊界、mod.source、改名與接合',
    JSON.stringify(boundarySummary(reopenedJson)) === JSON.stringify(boundarySummary(savedSnap)) &&
    JSON.stringify(boundarySummary(reopenedShare)) === JSON.stringify(boundarySummary(savedSnap)) &&
    reopenedShare.modules.find(m => m.id === sc1Id)?.name === '前升降台A',
    JSON.stringify([boundarySummary(reopenedJson), boundarySummary(reopenedShare)]));

  // 共用設計實例同步（調整底盤根底板 Blank137.G，經 synchronizeDesignInstances 同步上板 Blank137_141 並逐一重驗各自安裝）
  const syncInput = clone(reopenedJson);
  syncInput.params['Blank137.G'] += 16;
  const synced = synchronizeDesignInstances(syncInput);
  const syncedMountMod141 = await checkModuleMount(synced, 'Mod141');
  const syncedMountSc1 = await checkModuleMount(synced, sc1Id);
  const syncedMountSc2 = await checkModuleMount(synced, sc2Id);
  check('3h 共用設計同步 (synchronizeDesignInstances) 更新上板尺寸並各自重驗每個安裝位置',
    synced.ok === true &&
    synced.params['Blank137.G_141'] === synced.params['Blank137.G'] &&
    syncedMountMod141.status === VERDICT.NEEDS_CHECK && syncedMountMod141.details.positionedOk === true &&
    syncedMountSc1.status === VERDICT.NEEDS_CHECK && syncedMountSc1.details.positionedOk === true &&
    syncedMountSc2.status === VERDICT.NEEDS_CHECK && syncedMountSc2.details.positionedOk === true,
    JSON.stringify([synced.ok, synced.params['Blank137.G'], synced.params['Blank137.G_141'], syncedMountMod141.status, syncedMountSc1.status, syncedMountSc2.status]));
}

report('module-standard-m2');

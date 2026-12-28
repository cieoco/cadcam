// Stage M3: 任務需求與證據核對、反例驗證（反向出口／車頭未定／錯孔／缺軸／未接動力／規格不符／缺實測）、
// 升降臂工具端夾爪與同軸第二支點安裝／拔除驗收（SDD-MODULE-TO-MACHINE §5–§7）。
import { readFileSync } from 'node:fs';
import { check, report } from './_harness.mjs';
import './fixtures/legacy-geared-lift-arm.mjs';   // 本檔以整車上的舊升降臂為對象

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
const { normalizeSnapshot } = await import(W + 'schema.js');
const { loadModuleTemplates, builtinTemplate } = await import(W + 'builtin-templates.js');
const { instantiateComposite, instantiateTemplate } = await import(W + 'module-operations.js');
const { buildFaceCandidate, validateFaceCandidate, faceCandidateModel } = await import(W + 'face-candidate.js');
const { addSupport, crossPins, releasePin, supportPairs, addPin } = await import(W + 'second-support.js');
const {
  resolveModuleBoundary,
  inspectModuleInstance,
  inspectCatalogModule
} = await import(W + 'module-standard.js');
const {
  VERDICT,
  checkModuleMount,
  checkModuleDrive,
  checkModuleTask,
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

// ---------- 1. 底盤 + 四軸垂直輸送架 (roller-frame)：球路任務、加工輸出與反例 A–F ----------
{
  const ch = normalizeSnapshot(clone(getExample('four-wheel-chassis').snapshot));
  const roTpl = builtinTemplate('roller-frame');
  const ro = instantiateComposite(roTpl, { counter: ch.counter });
  const combined = normalizeSnapshot({
    kind: 'blocks', v: 1,
    comps: [...ch.comps, ...ro.comps],
    modules: [...ch.modules, ...ro.modules],
    params: { ...ch.params, ...ro.params },
    counter: ro.counter,
    fabrication: ch.fabrication
  });
  const baseWork = { ...combined, topo: { params: combined.params, assemblyMembers: combined.modules.map(m => m.id) } };
  const roRoot = baseWork.modules.find(m => m.source === 'roller-frame');
  const roBack = baseWork.comps.find(c => c.moduleId === roRoot.id && c.name === '導引背板');

  const mountConveyor = async (quarterTurns, offsetV) => {
    const fc = buildFaceCandidate(baseWork, {
      childId: roRoot.id,
      hostEndpoint: { moduleId: 'Mod141', partId: 'Blank137_141' },
      childEndpoint: { partId: roBack.id },
      selection: { hostFace: 'top', childFace: 'left', alignU: 0, alignV: 0, offsetU: 0, offsetV, gap: 0, quarterTurns }
    });
    if (!fc.ok) throw new Error('buildFaceCandidate failed: ' + fc.reason);
    const vf = await validateFaceCandidate(fc, { theta: 0 });
    if (!vf.saveable) throw new Error('validateFaceCandidate failed: ' + vf.reason);
    return clone(vf.work);
  };

  const mountedWork = await mountConveyor(0, -66);
  const mountedBefore = JSON.stringify(mountedWork);
  const roIns = await inspectModuleInstance(mountedWork, roRoot.id, { includeGeometry: true });
  const exitDir = roIns.transfer?.exitDirection;
  const alignedForward = exitDir ? { x: -exitDir.x, y: -exitDir.y, z: -exitDir.z } : null;
  const reversedForward = exitDir ? { x: exitDir.x, y: exitDir.y, z: exitDir.z } : null;

  // 正向路徑
  const taskOk = await checkModuleTask(
    mountedWork,
    roRoot.id,
    { kind: 'ball-transfer', ballDiameterMm: 42, liftHeightMm: 250, exitDirection: 'rear' },
    { chassisId: 'Mod2', chassisForward: alignedForward }
  );
  const fabOk = await checkModuleFabrication(mountedWork, roRoot.id);
  check('1 正向路徑：ball-transfer 通過 (Ø42, 世界Z升程≈250非291, 驅動, 後送出口), 實體運球待核對',
    taskOk.status === VERDICT.PASS &&
    taskOk.details.diameterCheck.status === VERDICT.PASS &&
    taskOk.details.liftCheck.status === VERDICT.PASS &&
    Math.abs(taskOk.details.liftCheck.actualMm - 250) < 0.01 &&
    taskOk.details.liftCheck.actualMm !== 291 &&
    taskOk.details.driveCheck.status === VERDICT.PASS &&
    taskOk.details.exitDirectionCheck.status === VERDICT.PASS &&
    taskOk.details.physicalHandling.status === VERDICT.NEEDS_CHECK &&
    JSON.stringify(mountedWork) === mountedBefore,
    JSON.stringify(taskOk));

  check('1b 加工輸出：platesExport 通過 (5 件 DXF 板材), physicalTest 待核對',
    fabOk.details.platesExport.status === VERDICT.PASS &&
    fabOk.details.platesExport.fileCount === 5 &&
    fabOk.details.physicalTest.status === VERDICT.NEEDS_CHECK &&
    fabOk.details.physicalTest.physicalTested === false,
    JSON.stringify(fabOk.details));

  // 反例 A (反向出口): 翻轉車頭方向 + quarterTurns: 2 反向安裝
  const taskFlippedHead = await checkModuleTask(
    mountedWork,
    roRoot.id,
    { kind: 'ball-transfer', ballDiameterMm: 42, liftHeightMm: 250, exitDirection: 'rear' },
    { chassisId: 'Mod2', chassisForward: reversedForward }
  );
  const mountedQt2 = await mountConveyor(2, 66);
  const taskQt2 = await checkModuleTask(
    mountedQt2,
    roRoot.id,
    { kind: 'ball-transfer', ballDiameterMm: 42, liftHeightMm: 250, exitDirection: 'rear' },
    { chassisId: 'Mod2', chassisForward: alignedForward }
  );
  check('1A 反例 A（反向出口）：翻轉車頭或 quarterTurns=2 皆回傳不相容並指出反向出口',
    taskFlippedHead.status === VERDICT.INCOMPATIBLE &&
    taskFlippedHead.details.exitDirectionCheck.status === VERDICT.INCOMPATIBLE &&
    /反向出口/.test(taskFlippedHead.details.exitDirectionCheck.reason) &&
    taskQt2.status === VERDICT.INCOMPATIBLE &&
    taskQt2.details.exitDirectionCheck.status === VERDICT.INCOMPATIBLE &&
    /反向出口/.test(taskQt2.details.exitDirectionCheck.reason),
    JSON.stringify([taskFlippedHead.details.exitDirectionCheck, taskQt2.details.exitDirectionCheck]));

  // 反例 B (車頭未定)
  const taskNoHead = await checkModuleTask(
    mountedWork,
    roRoot.id,
    { kind: 'ball-transfer', ballDiameterMm: 42, liftHeightMm: 250, exitDirection: 'rear' },
    { chassisId: 'Mod2' }
  );
  check('1B 反例 B（車頭未定）：省略 chassisForward 回傳待核對且 exitDirectionCheck 為待核對',
    taskNoHead.status === VERDICT.NEEDS_CHECK &&
    taskNoHead.details.exitDirectionCheck.status === VERDICT.NEEDS_CHECK,
    JSON.stringify(taskNoHead));

  // 反例 C (錯孔 — 偏移內側板 Ø22 軸承孔，r === 11)
  const wrongHoleWork = clone(mountedWork);
  const roBoundary = resolveModuleBoundary(wrongHoleWork, roRoot.id);
  const roMemberSet = new Set(roBoundary.memberIds);
  const innerPlate = wrongHoleWork.comps.find(c => roMemberSet.has(c.moduleId) && c.name === '左內板');
  const bearingHole = innerPlate?.holes?.find(h => h.diameter === 22);
  if (bearingHole) bearingHole.u += 2;
  const wrongHoleDrive = await checkModuleDrive(wrongHoleWork, roRoot.id);
  const wrongHoleTask = await checkModuleTask(
    wrongHoleWork,
    roRoot.id,
    { kind: 'ball-transfer', ballDiameterMm: 42, liftHeightMm: 250, exitDirection: 'rear' },
    { chassisId: 'Mod2', chassisForward: alignedForward }
  );
  check('1C 反例 C（錯孔）：偏移內側板 Ø22 軸承孔後 checkModuleDrive 與 checkModuleTask 皆回不相容並指出軸孔問題',
    !!bearingHole &&
    wrongHoleDrive.status === VERDICT.INCOMPATIBLE &&
    /軸孔/.test(wrongHoleDrive.reason) &&
    wrongHoleTask.status === VERDICT.INCOMPATIBLE &&
    /軸孔/.test(wrongHoleTask.reason),
    JSON.stringify([wrongHoleDrive.reason, wrongHoleTask.reason]));

  // 反例 D (缺軸 — liftAxes.<guide> = 7)
  const missingShaftWork = clone(mountedWork);
  missingShaftWork.params[`liftAxes.${roBack.id}`] = 7;
  missingShaftWork.topo.params[`liftAxes.${roBack.id}`] = 7;
  const missingShaftDrive = await checkModuleDrive(missingShaftWork, roRoot.id);
  const missingShaftTask = await checkModuleTask(
    missingShaftWork,
    roRoot.id,
    { kind: 'ball-transfer', ballDiameterMm: 42, liftHeightMm: 250, exitDirection: 'rear' },
    { chassisId: 'Mod2', chassisForward: alignedForward }
  );
  check('1D 反例 D（缺軸）：liftAxes=7 時 checkModuleDrive 與 checkModuleTask 皆回不相容並指出缺軸與 liftAxes=7',
    missingShaftDrive.status === VERDICT.INCOMPATIBLE &&
    /liftAxes=7/.test(missingShaftDrive.reason) &&
    missingShaftTask.status === VERDICT.INCOMPATIBLE &&
    /liftAxes=7/.test(missingShaftTask.reason) &&
    missingShaftTask.details.driveCheck?.status === VERDICT.INCOMPATIBLE,
    JSON.stringify([missingShaftDrive.reason, missingShaftTask.reason]));

  // 反例 E(i) (未接動力 — roller-frame liftDrive.<guide> = 1)
  const noUpperMotorWork = clone(mountedWork);
  noUpperMotorWork.params[`liftDrive.${roBack.id}`] = 1;
  noUpperMotorWork.topo.params[`liftDrive.${roBack.id}`] = 1;
  const noUpperMotorDrive = await checkModuleDrive(noUpperMotorWork, roRoot.id);
  const noUpperMotorTask = await checkModuleTask(
    noUpperMotorWork,
    roRoot.id,
    { kind: 'ball-transfer', ballDiameterMm: 42, liftHeightMm: 250, exitDirection: 'rear' },
    { chassisId: 'Mod2', chassisForward: alignedForward }
  );
  check('1E(i) 反例 E（未接動力 - 輸送架）：liftDrive=1 時 checkModuleDrive 與 checkModuleTask 皆回不相容並指出 liftDrive=1',
    noUpperMotorDrive.status === VERDICT.INCOMPATIBLE &&
    /liftDrive=1/.test(noUpperMotorDrive.reason) &&
    noUpperMotorTask.status === VERDICT.INCOMPATIBLE &&
    /liftDrive=1/.test(noUpperMotorTask.reason),
    JSON.stringify([noUpperMotorDrive.reason, noUpperMotorTask.reason]));

  // 反例 E(ii) (未接動力 — 標準馬達模組斷開輸出連桿／獨立馬達未接連桿或齒輪)
  const scTpl = builtinTemplate('scissor-lift');
  const scInst = instantiateTemplate(scTpl, { counter: 0 });
  const scWork = normalizeSnapshot({
    kind: 'blocks', v: 1,
    comps: scInst.comps,
    modules: [scInst.module],
    params: scInst.params,
    counter: scInst.counter
  });
  const scModId = scWork.modules[0].id;
  // 方式一：在標準模組中斷開馬達輸出連桿（移除被驅動曲柄並保留未連接之獨立馬達）
  const scDisconnWork = clone(scWork);
  const crank = scDisconnWork.comps.find(c => c.motorMount);
  scDisconnWork.comps = scDisconnWork.comps.filter(c => c.id !== crank.id);
  scDisconnWork.comps.push({
    type: 'motor',
    id: 'Motor_Disconnected_1',
    motor: crank.motorMount.motor,
    motorType: crank.motorType || 'mg995',
    p1: clone(crank.p1),
    motorMount: { motor: crank.motorMount.motor, center: crank.p1.id, frameBody: crank.motorMount.frameBody },
    moduleId: scModId
  });
  const scDisconnDrive = await checkModuleDrive(scDisconnWork, scModId);

  // 方式二：獨立馬達零件的軸心未被任何桿件／齒輪共用
  const looseMotorWork = {
    kind: 'blocks', v: 1,
    comps: [
      {
        type: 'triangle', id: 'BasePlate1',
        p1: { id: 'BP_A', type: 'fixed', x: 0, y: 0 },
        p2: { id: 'BP_B', type: 'fixed', x: 64, y: 0 },
        p3: { id: 'BP_C', type: 'floating', x: 0, y: 48 },
        gParam: 'BP1.G', r1Param: 'BP1.H', r2Param: 'BP1.D', sign: 1,
        standardBlank: { kind: 'plate' }, moduleId: 'ModLoose'
      },
      {
        type: 'motor', id: 'Motor_Unwired_9', motor: '9', motorType: 'tt',
        p1: { id: 'M9_Center', type: 'fixed', x: 24, y: 24 },
        motorMount: { motor: '9', center: 'M9_Center', frameBody: 'BasePlate1' },
        moduleId: 'ModLoose'
      }
    ],
    modules: [{ id: 'ModLoose', name: '未接線馬達模組', base: 'BP_A', outputs: [], mount: null }],
    params: { 'BP1.G': 64, 'BP1.H': 48, 'BP1.D': 80 }
  };
  const looseMotorDrive = await checkModuleDrive(looseMotorWork, 'ModLoose');
  check('1E(ii) 反例 E（未接動力 - 馬達模組）：斷開輸出連桿與獨立馬達未接齒輪／連桿皆回不相容並點名該馬達通道',
    scDisconnDrive.status === VERDICT.INCOMPATIBLE &&
    scDisconnDrive.reason.includes(crank.motorMount.motor) &&
    scDisconnDrive.objects.some(o => o.includes('Motor_Disconnected_1') || o.includes(`motor:${crank.motorMount.motor}`)) &&
    looseMotorDrive.status === VERDICT.INCOMPATIBLE &&
    /9/.test(looseMotorDrive.reason) &&
    looseMotorDrive.details.channels.some(c => c.motorId === '9' && c.connected === false),
    JSON.stringify([scDisconnDrive.reason, looseMotorDrive.reason]));

  // 反例 F (球徑不符 & 升程不符 — 不可暗改模組參數)
  const badDiaTask = await checkModuleTask(
    mountedWork,
    roRoot.id,
    { kind: 'ball-transfer', ballDiameterMm: 50, liftHeightMm: 250, exitDirection: 'rear' },
    { chassisId: 'Mod2', chassisForward: alignedForward }
  );
  const badLiftTask = await checkModuleTask(
    mountedWork,
    roRoot.id,
    { kind: 'ball-transfer', ballDiameterMm: 42, liftHeightMm: 350, exitDirection: 'rear' },
    { chassisId: 'Mod2', chassisForward: alignedForward }
  );
  check('1F 反例 F（球徑／升程不符）：50 mm 球與 350 mm 升程各別判不相容，且絕不修改原模組',
    badDiaTask.status === VERDICT.INCOMPATIBLE &&
    badDiaTask.details.diameterCheck.status === VERDICT.INCOMPATIBLE &&
    badLiftTask.status === VERDICT.INCOMPATIBLE &&
    badLiftTask.details.liftCheck.status === VERDICT.INCOMPATIBLE &&
    JSON.stringify(mountedWork) === mountedBefore,
    JSON.stringify([badDiaTask.details.diameterCheck, badLiftTask.details.liftCheck]));
}

// ---------- 反例 G (缺少實測 — 多個模組一致誠實標示) ----------
{
  const ids = ['roller-frame', 'four-wheel-chassis', 'scissor-lift', 'geared-lift-arm', 'fused-gear-gripper'];
  const results = [];
  for (const id of ids) {
    const ins = await inspectCatalogModule(id, { includeGeometry: true, includeEnvelope: true, includeFabrication: true });
    const tpl = builtinTemplate(id);
    const inst = tpl.kind === 'blocks-composite'
      ? instantiateComposite(tpl, { counter: 0 })
      : instantiateTemplate(tpl, { counter: 0 });
    const w = normalizeSnapshot({
      kind: 'blocks', v: 1,
      comps: inst.comps,
      modules: inst.modules || [inst.module],
      params: inst.params,
      counter: inst.counter,
      ...(tpl.fabrication ? { fabrication: tpl.fabrication } : {})
    });
    const rootId = (w.modules.find(m => !m.mount) || w.modules[0]).id;
    const fab = await checkModuleFabrication(w, rootId);
    results.push({ id, ins, fab });
  }
  check('1G 反例 G（缺少實測）：五組模組 evidence.physicalTested === false 且 physicalTest 為待核對，絕不誤報通過',
    results.every(({ ins, fab }) =>
      ins.ok &&
      ins.evidence.physicalTested === false &&
      ins.evidence.interferenceChecked !== VERDICT.PASS &&
      fab.details.physicalTest.status === VERDICT.NEEDS_CHECK &&
      fab.details.physicalTest.physicalTested === false
    ),
    JSON.stringify(results.map(r => [r.id, r.ins.evidence.physicalTested, r.fab.details.physicalTest.status])));
}

// ---------- 2. 減速升降臂 + 一體齒輪小夾爪 + 同軸第二支點 ----------
{
  const ch = normalizeSnapshot(clone(getExample('four-wheel-chassis').snapshot));
  const full = normalizeSnapshot(clone(getExample('lifting-claw-car').snapshot));
  Object.assign(S, {
    comps: clone(ch.comps),
    modules: clone(ch.modules),
    topo: { params: clone(ch.params), assemblyMembers: ch.modules.map(m => m.id) },
    counter: ch.counter,
    fabrication: clone(ch.fabrication),
    undoStack: [],
    theta: 0,
    activeMotor: '1',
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

  await ed.insertBuiltin('geared-lift-arm');
  await ed.insertBuiltin('fused-gear-gripper');
  const [armMod, clawMod] = S.modules.slice(4);
  const armId = armMod.id;
  const clawId = clawMod.id;

  const initParams = clone(S.topo.params);
  const initialWork = {
    comps: clone(S.comps),
    modules: clone(S.modules),
    topo: { ...clone(S.topo), params: initParams },
    params: initParams,
    counter: S.counter,
    fabrication: clone(S.fabrication)
  };
  const sBaseline = snapshotS();

  const armIns = await inspectModuleInstance(initialWork, armId);
  const armSupportReqTrue = await checkModuleTask(initialWork, armId, { kind: 'support-check', requireDualSupport: true });
  const armSupportReqFalse = await checkModuleTask(initialWork, armId, { kind: 'support-check', requireDualSupport: false });
  check('2a geared-lift-arm 身分與邊界正確（sourceId=geared-lift-arm, memberCount=1），含工具端且不繼承整車雙側支撐',
    armIns.ok &&
    armIns.identity.sourceId === 'geared-lift-arm' &&
    armIns.identity.memberCount === 1 &&
    armIns.interfaces.motionOutputs.some(o => o.outputId === 'tool') &&
    armIns.interfaces.secondSupports.length === 0 &&
    armSupportReqTrue.status === VERDICT.INCOMPATIBLE &&
    armSupportReqFalse.status === VERDICT.NEEDS_CHECK,
    JSON.stringify([armIns.identity, armIns.interfaces.secondSupports, armSupportReqTrue.status, armSupportReqFalse.status]));

  const clawIns = await inspectModuleInstance(initialWork, clawId);
  check('2b fused-gear-gripper 身分與接口正確（sourceId=fused-gear-gripper, gripKind=雙側, attachToHost>=1）',
    clawIns.ok &&
    clawIns.identity.sourceId === 'fused-gear-gripper' &&
    clawIns.function.gripKind === '雙側' &&
    clawIns.interfaces.attachToHost.length >= 1,
    JSON.stringify([clawIns.identity, clawIns.function.gripKind, clawIns.interfaces.attachToHost.length]));

  // 安裝升降臂到底盤上板（tab-nut）並將夾爪以角碼接到升降臂工具端（比照 module-mechanisms.mjs）
  const findComp = (w, mId, type) => w.comps.find(c => c.moduleId === mId && c.type === type)?.id;
  const fastener = { ...ch.modules.find(m => m.id === 'Mod1').mount.face.selection.fastener, peers: [], setCount: 1 };

  let w = clone(initialWork);
  const rArm = buildFaceCandidate(w, {
    childId: armId,
    hostEndpoint: { moduleId: 'Mod141', partId: 'Blank137_141' },
    childEndpoint: { partId: findComp(w, armId, 'triangle') },
    selection: { hostFace: 'top', childFace: 'back', alignU: 0, alignV: 0, offsetU: -32, offsetV: -16, gap: 0, quarterTurns: 0, fastener }
  });
  check('2c-1 buildFaceCandidate 將 geared-lift-arm 以榫槽接到上板', rArm.ok === true, rArm.reason);
  const armParams = clone(rArm.work.params);
  w = { ...w, comps: clone(rArm.work.comps), modules: clone(rArm.work.modules), params: armParams, topo: { ...w.topo, params: armParams } };

  const clawPlate = findComp(w, clawId, 'triangle');
  const rClaw = buildFaceCandidate(w, {
    childId: clawId,
    hostEndpoint: { moduleId: armId, outputId: 'tool', partId: findComp(w, armId, 'bar') },
    childEndpoint: { partId: clawPlate },
    selection: {
      hostFace: 'front', childFace: 'bottom', alignU: 0, alignV: 0,
      offsetU: -88, offsetV: -3, gap: 0, quarterTurns: 1,
      brackets: { enabled: true, offsets: { L1: 0, R1: 0, L2: 0 }, childPart: clawPlate }
    }
  });
  check('2c-2 buildFaceCandidate 將 fused-gear-gripper 以角碼接到升降臂工具端', rClaw.ok === true, rClaw.reason);
  const clawParams = clone(rClaw.work.params);
  w = { ...w, comps: clone(rClaw.work.comps), modules: clone(rClaw.work.modules), params: clawParams, topo: { ...w.topo, params: clawParams } };

  const bChassis = resolveModuleBoundary(w, 'Mod2');
  const bArm = resolveModuleBoundary(w, armId);
  const bClaw = resolveModuleBoundary(w, clawId);
  check('2d resolveModuleBoundary 維持三者邊界分離（底盤=4, 升降臂=1, 夾爪=1）',
    bChassis.ok && bChassis.memberIds.length === 4 &&
    bArm.ok && bArm.memberIds.length === 1 &&
    bClaw.ok && bClaw.memberIds.length === 1,
    JSON.stringify([bChassis.memberIds, bArm.memberIds, bClaw.memberIds]));

  const armMount = await checkModuleMount(w, armId);
  const armDrive = await checkModuleDrive(w, armId);
  const clawMount = await checkModuleMount(w, clawId);
  const clawDrive = await checkModuleDrive(w, clawId);
  check('2e 升降臂與夾爪的 checkModuleMount 與 checkModuleDrive 皆獨立通過',
    armMount.status === VERDICT.PASS &&
    armDrive.status === VERDICT.PASS &&
    clawMount.status === VERDICT.PASS &&
    clawDrive.status === VERDICT.PASS,
    JSON.stringify([armMount.status, armDrive.status, clawMount.status, clawDrive.status]));

  // 接上同軸第二支點
  const supRes = await addSupport(w, armId, full);
  check('2f addSupport 成功接上同軸第二支點', supRes.ok === true, supRes.reason);
  if (supRes.ok) {
    const supportedWork = supRes.work;
    const insSup = await inspectModuleInstance(supportedWork, armId);
    const taskSup = await checkModuleTask(supportedWork, armId, { kind: 'support-check', requireDualSupport: true });
    check('2g 雙側支撐後 secondSupports.length === 1 且 support-check (requireDualSupport: true) 通過',
      insSup.interfaces.secondSupports.length === 1 &&
      taskSup.status === VERDICT.PASS,
      JSON.stringify([insSup.interfaces.secondSupports, taskSup]));

    // 拔除第二支點
    const pin = crossPins(supportedWork, armId)[0];
    const releasedWork = releasePin(supportedWork, pin);
    const insRel = await inspectModuleInstance(releasedWork, armId);
    const taskRel = await checkModuleTask(releasedWork, armId, { kind: 'support-check', requireDualSupport: true });
    const armMountAfterRelease = await checkModuleMount(releasedWork, armId);
    const clawMountAfterRelease = await checkModuleMount(releasedWork, clawId);
    check('2h releasePin 拔除第二支點後回復單側 (secondSupports=0, task=不相容)，但升降臂左側鎖固與臂端夾爪皆維持完整',
      insRel.interfaces.secondSupports.length === 0 &&
      taskRel.status === VERDICT.INCOMPATIBLE &&
      releasedWork.modules.find(m => m.id === armId)?.mount?.to?.module === 'Mod141' &&
      releasedWork.modules.find(m => m.id === clawId)?.mount?.to?.module === armId &&
      armMountAfterRelease.status === VERDICT.PASS &&
      clawMountAfterRelease.status === VERDICT.PASS,
      JSON.stringify([insRel.interfaces.secondSupports, taskRel.status, armMountAfterRelease.status, clawMountAfterRelease.status]));

    // 手作：補強板以介面的「平行插銷＋鎖固」接到右軸座（selection.pin，不是 axles），一樣可接第二支點。
    const sleeve = releasedWork.modules.find(m => m.id === pin.module), r0 = sleeve.mount.face.selection.axles[0];
    const holeId = ([part, x, y]) => releasedWork.comps.find(c => c.id === part)?.holes?.find(h => h.u === x && h.v === y)?.id;
    const pinSel = { ...clone(sleeve.mount.face.selection), pin: { hostHole: holeId(r0.a), childHole: holeId(r0.b), locked: true, diameterMm: 3 } };
    delete pinSel.axles; pinSel.offsetU = 0; pinSel.offsetV = 0;
    const rPin = buildFaceCandidate(releasedWork, { childId: sleeve.id, hostEndpoint: { moduleId: sleeve.mount.to.module, partId: r0.a[0] }, childEndpoint: { partId: sleeve.mount.face.childPart }, selection: pinSel, reselect: true });
    const tr = x => x.modules.find(m => m.id === sleeve.id).mount.face.translation, near = (a, b) => ['x', 'y', 'z'].every(k => Math.abs(a[k] - b[k]) < 1e-4);
    check('2j 插銷式補強板與原鎖固軸同一位置', rPin.ok && near(tr(rPin.work), tr(releasedWork)), rPin.reason);
    if (rPin.ok) {
      const pinWork = { ...releasedWork, comps: rPin.work.comps, modules: rPin.work.modules, params: rPin.work.params };
      const pairs = supportPairs(pinWork, armId, faceCandidateModel({ ok: true, work: pinWork, validation: { checks: [] } }, { theta: 0 }).model);
      check('2k 插銷視為鎖固軸，找到一組同軸孔', pairs.length === 1 && pairs[0].base?.locked === true, JSON.stringify(pairs));
      const wrongSel = { ...pinSel, pin: { ...pinSel.pin, hostHole: holeId([r0.a[0], r0.a[1], r0.a[2] - 8]) } };
      const rWrong = buildFaceCandidate(releasedWork, { childId: sleeve.id, hostEndpoint: { moduleId: sleeve.mount.to.module, partId: r0.a[0] }, childEndpoint: { partId: sleeve.mount.face.childPart }, selection: wrongSel, reselect: true });
      const wrongWork = rWrong.ok && { ...releasedWork, comps: rWrong.work.comps, modules: rWrong.work.modules, params: rWrong.work.params };
      const none = wrongWork && supportPairs(wrongWork, armId, faceCandidateModel({ ok: true, work: wrongWork, validation: { checks: [] } }, { theta: 0 }).model);
      check('2k-2 插錯孔時不給接，但指出是哪塊補強板', none && none.length === 0 && none.bearings.includes(sleeve.id), rWrong.reason);
      const back = pairs.length ? await addPin(pinWork, pairs[0]) : { ok: false };
      const sel = back.ok && back.work.modules.find(m => m.id === sleeve.id).mount.face.selection;
      check('2l 接上第二支點：插銷改記為鎖固軸＋可轉軸，補強板不移動', back.ok && !sel.pin && sel.axles.length === 2 && sel.axles.filter(a => a.locked).length === 1 && crossPins(back.work, armId).length === 1 && near(tr(back.work), tr(releasedWork)), back.reason);
    }
  }

  check('2i 唯讀檢查過程中全域狀態 S 未被修改', snapshotS() === sBaseline);
}

report('module-standard-m3');

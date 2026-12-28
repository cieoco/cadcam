// Stage M1: 現有模組盤點與唯讀標準化解析驗收（SDD-MODULE-TO-MACHINE §7）。
import { readFileSync } from 'node:fs';
import { check, report } from './_harness.mjs';

const { S } = await import('../js/blocks/state.js');
const { BLOCK_EXAMPLES, getExample, loadUnitStarts } = await import('../js/blocks/examples.js');
const { BUILTIN_MODULES } = await import('../js/blocks/builtin-module-list.js');
const { MODULE_SOURCES, isAcceptedModule } = await import('../js/blocks/module-sources.js');
const { registerJsonEntry } = await import('../js/blocks/json-examples.js');
const { normalizeSnapshot } = await import('../js/blocks/schema.js');
const { loadModuleTemplates, builtinTemplate } = await import('../js/blocks/builtin-templates.js');
const { instantiateComposite } = await import('../js/blocks/module-operations.js');
const { buildFaceCandidate } = await import('../js/blocks/face-candidate.js');
const {
  STANDARD_SCHEMA_VERSION,
  listStandardModules,
  resolveModuleBoundary,
  inspectModuleInstance,
  inspectCatalogModule
} = await import('../js/blocks/module-standard.js');

await loadUnitStarts();
for (const e of JSON.parse(readFileSync(new URL('../examples/index.json', import.meta.url), 'utf8')).examples) {
  if (MODULE_SOURCES[e.id]?.module || MODULE_SOURCES[e.id]?.parts) {
    registerJsonEntry(e, JSON.parse(readFileSync(new URL('../' + e.file, import.meta.url), 'utf8')), BLOCK_EXAMPLES, {});
  }
}
await loadModuleTemplates();

const clone = v => JSON.parse(JSON.stringify(v));
const snapshotS = () => JSON.stringify([S.comps, S.modules, S.topo, S.counter, S.theta, S.activeMotor, S.motorAngles, S.fabrication]);
const sBefore = snapshotS();

// ---------- 1. 目錄盤點 ----------
const catalog = listStandardModules();
check('listStandardModules 總數 53、已驗收 41（13 單 + 28 複合）、舊模組 12',
  catalog.totalBuiltin === 53 &&
  catalog.acceptedCount === 41 &&
  catalog.singleCount === 13 &&
  catalog.compositeCount === 28 &&
  catalog.legacyCount === 12);

check('可加入清單無重複 ID，且包含升降臂與整機子組件夾爪、排除 9 個僅供開啟整機（含固定麥輪底盤）',
  new Set(catalog.entries.map(e => e.id)).size === 41 &&
  catalog.entries.some(e => e.id === 'geared-lift-arm') &&
  catalog.entries.some(e => e.id === 'fused-gear-gripper') &&
  catalog.openOnlySources.length === 9 &&
  catalog.openOnlySources.some(o => o.sourceId === 'mecanum-chassis') &&
  catalog.openOnlySources.every(o => !catalog.entries.some(e => e.id === o.sourceId)));

const VALID_USES = new Set(['移動', '升降', '夾取', '輸送與推送', '轉向與開閉','收納']);
check('41 筆目錄項目皆具合法主要用途、運動說明與證據索引',
  catalog.entries.every(e =>
    VALID_USES.has(e.primaryUse) &&
    typeof e.motionKind === 'string' && e.motionKind.length > 0 &&
    e.mountRoles && e.evidenceIndex && e.evidenceIndex.physicalTested === false &&
    (e.primaryUse !== '夾取' || ['單側', '雙側', '平行'].includes(e.gripKind)) &&
    (e.primaryUse === '夾取' || e.gripKind === null)
  ));

// ---------- 2. 快速模式全覆蓋（不建 3D） ----------
const fastAll = [];
for (const entry of catalog.entries) {
  const res = await inspectCatalogModule(entry.id, { includeGeometry: false, includeEnvelope: false, includeFabrication: false });
  fastAll.push({ id: entry.id, res });
}
check('41 筆可加入模組在快速模式皆可解析且不建構 3D',
  fastAll.every(({ res }) =>
    res.ok === true &&
    res.schemaVersion === STANDARD_SCHEMA_VERSION &&
    res.envelope?.status === '僅靜態2D' &&
    res.evidence?.geometryVerified === '未檢查' &&
    res.evidence?.physicalTested === false
  ));

// ---------- 3. 四輪雙層底盤 (four-wheel-chassis) vs 外包側板底盤 ----------
{
  const chassis = await inspectCatalogModule('four-wheel-chassis', { includeFabrication: true });
  const boxChassis = await inspectCatalogModule('four-wheel-box-chassis');
  const rootHost = chassis.interfaces.hostForOthers.find(h => h.isRoot);
  const upperDeck = chassis.interfaces.hostForOthers.find(h => !h.isRoot && h.partName.includes('矩形') && h.mountStatus === 'positioned-only');
  const boxUpper = boxChassis.interfaces.hostForOthers.find(h => !h.isRoot && h.fastenerKind === 'tab-nut-m3');

  check('four-wheel-chassis 區分根底板與未鎖固上層承接板',
    chassis.ok && chassis.identity.isComposite === true && chassis.identity.memberCount === 4 &&
    !!rootHost && !!upperDeck && upperDeck.mountStatus === 'positioned-only' && upperDeck.fastenerKind === null &&
    !!boxUpper && boxUpper.mountStatus === 'locked');

  const ttChannels = chassis.drive.channels.filter(ch => ch.kind === 'tt');
  check('four-wheel-chassis 各自追蹤 4 顆 TT 馬達不合併',
    ttChannels.length === 4 &&
    new Set(ttChannels.map(ch => ch.compId)).size === 4 &&
    new Set(ttChannels.map(ch => ch.motorId)).size === 4);

  check('four-wheel-chassis 車頭方向待核對，承載未實測，DXF 輸出檢查可用',
    chassis.function.forwardAxis?.status === '待核對' &&
    chassis.function.forwardAxis?.axis === null &&
    chassis.evidence.unverified.some(u => /承載/.test(u)) &&
    chassis.evidence.physicalTested === false &&
    chassis.fabrication.exportSupport.dxf === '已檢查' &&
    chassis.fabrication.exportSupport.dxfFileCount >= 2);
}

// ---------- 4. 雙層剪刀升降台 (scissor-lift) ----------
{
  const scissor = await inspectCatalogModule('scissor-lift', { includeEnvelope: true });
  const hasFixedBase = scissor.interfaces.attachToHost.some(a => a.canBeFixedBase === true && a.movable === false);
  const sliderOut = scissor.interfaces.motionOutputs.find(o => o.body?.kind === 'slider-carriage');
  const sliderInFixedHost = scissor.interfaces.hostForOthers.some(h => h.partId?.startsWith('Slider'));
  const sliderInAttach = scissor.interfaces.attachToHost.some(a => a.partId?.startsWith('Slider'));
  const mg995 = scissor.drive.channels.find(c => c.kind === 'mg995');

  check('scissor-lift 分離固定座板、被動滑軌、活動滑塊與 MG995 舵機',
    scissor.ok && hasFixedBase &&
    scissor.drive.passiveInputs.some(p => p.kind === 'passive-rail') &&
    !!sliderOut && sliderOut.movable === true && sliderOut.canBeFixedBase === false &&
    !sliderInFixedHost && !sliderInAttach &&
    !!mg995 && mg995.rangeDeg[0] === -65 && mg995.rangeDeg[1] === 65);

  check('scissor-lift 多幀包絡取樣與未驗證項目誠實標示',
    scissor.envelope.motionSampled.status === '已取樣' &&
    scissor.envelope.motionSampled.poseCount === 3 &&
    scissor.envelope.motionSampled.validAll === true &&
    !!scissor.envelope.motionSampled.worldBox &&
    scissor.evidence.unverified.some(u => /滑軌/.test(u)) &&
    scissor.evidence.physicalTested === false);
}

// ---------- 5. 四軸垂直輸送架 (roller-frame) ----------
{
  const rollerFast = await inspectCatalogModule('roller-frame', { includeGeometry: false });
  const rollerGeo = await inspectCatalogModule('roller-frame', { includeGeometry: true, includeFabrication: true });
  const driveCh = rollerGeo.drive.channels.find(c => c.kind === 'jga25-370');
  const adjKeys = rollerGeo.parameters.adjustable.map(p => p.key);
  const adjVals = rollerGeo.parameters.adjustable.map(p => p.value);
  const fixedSpecsText = JSON.stringify(rollerGeo.parameters.fixedSpecs);

  check('roller-frame 保留 5 板、排除外側插銷補強板出現在可承接面、分離送球端口',
    rollerFast.ok &&
    rollerFast.identity.memberCount === 5 &&
    rollerFast.fabrication.plates.length === 5 &&
    rollerFast.interfaces.hostForOthers.length === 3 &&
    rollerFast.interfaces.transferPorts.length === 3 &&
    rollerFast.interfaces.transferPorts.every(p => p.isBoltHole === false && p.isMechanicalAxis === false) &&
    rollerFast.interfaces.motionOutputs.length === 0);

  check('roller-frame 驅動與外購件規格正確（JGA25-370 300 rpm、608ZZ、Ø8、#25 11T）',
    !!driveCh && driveCh.rpm === 300 && driveCh.sprocket === '#25 11T' &&
    driveCh.shaftMask === 15 && driveCh.driveStage === 3 && driveCh.connected === true &&
    /608ZZ/.test(fixedSpecsText) && /Ø8/.test(fixedSpecsText) && /#25 11T/.test(fixedSpecsText) && /300/.test(fixedSpecsText));

  check('roller-frame 42 mm 與 250 mm 在需求欄，不在可調參數欄',
    rollerGeo.parameters.requirements.some(r => r.targetDiameterMm === 42 && r.targetLiftMm === 250) &&
    !adjVals.includes(42) && !adjVals.includes(250) &&
    adjKeys.some(k => k.startsWith('liftAxes.')) && adjKeys.some(k => k.startsWith('liftDrive.')));

  check('roller-frame includeGeometry: true 於統一世界座標系量得 250 mm 升程（非 291 mm 側板）',
    rollerGeo.transfer.referenceFrame === 'world' &&
    rollerGeo.transfer.worldPoseStatus === '已計算' &&
    rollerGeo.transfer.diameterMm === 42 &&
    Math.abs(rollerGeo.transfer.liftHeightMm - 250) < 0.01 &&
    rollerGeo.transfer.liftHeightMm !== 291 &&
    Number.isFinite(rollerGeo.transfer.inlet?.x) &&
    Number.isFinite(rollerGeo.transfer.peak?.x) &&
    Number.isFinite(rollerGeo.transfer.exit?.x) &&
    Number.isFinite(rollerGeo.transfer.exitDirection?.z));

  check('roller-frame 誠實列舉實體運球與鏈張力未測，DXF 輸出 5 板',
    rollerGeo.evidence.unverified.some(u => /運球|球體/.test(u)) &&
    rollerGeo.evidence.unverified.some(u => /鏈條張力/.test(u)) &&
    rollerGeo.evidence.physicalTested === false &&
    rollerGeo.fabrication.exportSupport.dxfFileCount === 5);
}

// ---------- 6. 邊界切割（底盤上板裝輸送架不吞併）與絕對唯讀 ----------
{
  const chT = builtinTemplate('four-wheel-chassis');
  const roT = builtinTemplate('roller-frame');
  const ch = instantiateComposite(chT, { counter: 0 });
  const ro = instantiateComposite(roT, { counter: ch.counter });
  const combinedWork = normalizeSnapshot({
    kind: 'blocks', v: 1,
    comps: [...ch.comps, ...ro.comps],
    modules: [...ch.modules, ...ro.modules],
    params: { ...ch.params, ...ro.params },
    counter: ro.counter
  });
  const chRoot = combinedWork.modules.find(m => m.source === 'four-wheel-chassis');
  const chDeck = combinedWork.modules.find(m => m.id !== chRoot.id && m.outputs?.some(o => o.body?.kind === 'triangle') && m.mount?.to?.module !== chRoot.id);
  const roRoot = combinedWork.modules.find(m => m.source === 'roller-frame');
  const deckPart = chDeck.outputs[0].body.id;
  const roBackPart = roRoot.outputs[0].body.id;
  const mounted = buildFaceCandidate(
    { ...combinedWork, topo: { params: combinedWork.params } },
    {
      childId: roRoot.id,
      hostEndpoint: { moduleId: chDeck.id, partId: deckPart },
      childEndpoint: { partId: roBackPart },
      selection: { hostFace: 'top', childFace: 'bottom', alignU: 0, alignV: 0, offsetU: 0, offsetV: 0, gap: 0, quarterTurns: 0 }
    }
  );
  check('底盤上板預先裝上輸送架建立邊界測試樣本', mounted.ok === true);

  const workCopy = clone(mounted.work);
  const beforeStr = JSON.stringify(workCopy);

  const chBoundary = resolveModuleBoundary(workCopy, chRoot.id);
  const roBoundary = resolveModuleBoundary(workCopy, roRoot.id);
  check('底盤邊界不吞併獨立來源的輸送架子樹，且 externalChildren 正確列出',
    chBoundary.ok && chBoundary.memberIds.length === 4 &&
    chBoundary.externalChildren.includes(roRoot.id) &&
    !chBoundary.memberIds.includes(roRoot.id) &&
    roBoundary.ok && roBoundary.memberIds.length === 5);

  const chInspect = await inspectModuleInstance(workCopy, chRoot.id, { includeGeometry: true, includeEnvelope: true, includeFabrication: true });
  const roInspect = await inspectModuleInstance(workCopy, roRoot.id, { includeGeometry: true, includeEnvelope: true, includeFabrication: true });
  check('組合作品實例檢查正確反映外部占用與自身安裝來源，且絕不修改原作品',
    chInspect.ok && roInspect.ok &&
    chInspect.interfaces.externalMounts.mountedChildren.some(c => c.moduleId === roRoot.id) &&
    roInspect.interfaces.externalMounts.selfMount?.to?.module === chDeck.id &&
    JSON.stringify(workCopy) === beforeStr);
}

// ---------- 7. 未知來源模組安全退回與全域 S 不變 ----------
{
  const customWork = {
    kind: 'blocks', v: 1,
    comps: [{ type: 'bar', id: 'L1', p1: { id: 'A', type: 'fixed', x: 0, y: 0 }, p2: { id: 'B', type: 'fixed', x: 40, y: 0 }, lenParam: 'LL1', moduleId: 'ModX' }],
    modules: [{ id: 'ModX', name: '自訂桿', base: 'A', outputs: [], mount: null }],
    params: { LL1: 40 }
  };
  const customBefore = JSON.stringify(customWork);
  const res = await inspectModuleInstance(customWork, 'ModX');
  check('無來源登記的舊/自訂模組安全回傳未知說明，不套用錯誤認證',
    res.ok === true && res.identity.sourceId === null && res.function.status === '未知' && JSON.stringify(customWork) === customBefore);
}

check('全部檢查過程中全域狀態 S 完全未受改動', snapshotS() === sBefore);

report('module-standard-m1');

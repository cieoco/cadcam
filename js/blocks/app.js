import {freezePowerWork} from './power-check-snapshot.js';
import {hiddenGridHoles} from './grid-hole-display.js';
import {axleHoles} from './used-holes.js';
import {planActuatorPlateHoles} from './actuator-plate-holes.js';
import {pointDisplayName} from './display-labels.js';
import {fusionRoot} from '../core/bar-fusion.js';
import {slotProblem} from './module-slots.js';
import {commitMountingEdit,confirmMountingChange,mountingCandidate} from './mounting-review-ui.js';
import {integrityGate,loadIntegrity} from './integrity-gate.js';
import {frameGroundAxis,planFrameGroundChange} from './frame-ground.js';
import {tabNutPartGeometry} from './tab-nut-plan.js';
import {syringeShapes} from './syringe-shape.js';
import {planSyringeAttachmentResize} from '../core/syringe.js';
import {assemblySyringeShapes} from '../blocks3d/syringe-scene.js';
let hydraulic=null,hydraulicLoading=null;   // 針筒介面：作品有針筒或要加針筒時才載入
let dimUI = null;   // 量尺介面（懶載入）
import {assemblyWork,designIds,assemblyFamily,changeAssemblyMembership,normalizeAssemblyMembers} from './assembly-membership.js';
import {faceCandidateModel} from './face-candidate.js';
import {validateAssemblyTask} from './assembly-task-validation.js';
import {closedAssemblies, closedAssemblyIds} from './assembly-view.js';
import {createSimulationScope} from './simulation-scope.js';
import {normalizeProjectName} from './project-name.js';
import {createMateCandidate} from './mate-candidate.js';
import {createCreationPalette} from './creation-palette.js';
import {createDesignGuide,guideFrameCandidate} from './design-guide.js';
import {validateSupports} from './support-validation.js';
import {prepareConnectionWork} from './connection-work.js';
import {createCanvasRulers} from './canvas-rulers.js';
import {usesFaceExport,faceFileExportData,createFaceExportCoordinator} from './face-export-core.js';
import {materialSolveValidity} from './material-pose-status.js';
import {createPlaybackProbe} from './playback-probe.js';
import {createAsyncResource} from '../blocks3d/scene-reuse.js';
import {LOAD_GRAPH_TOKEN} from '../load-graph.js';
const gripperPilotSession=new URLSearchParams(location.search).get('gripperPilot')==='1';
const benchmarkSession=new URLSearchParams(location.search).get('benchmark')==='1';
const playbackProbe=benchmarkSession?createPlaybackProbe():null;
let frameCpu=null,frame3dCpu={poseMs:0,submit3dMs:0};
let benchmarkCoverage=null,benchmarkShapeKey=null;
/**
 * blocks / app
 *
 * 「機構積木」頁的控制器（ui 層）：持有狀態與 DOM，負責繪製、指標互動、編輯面板、
 * 播放迴圈與 3D 預覽切換。純邏輯都委派給同目錄的純模組：
 *   - view.js   視圖投影 + 冰棒棍外形
 *   - model.js  S.comps / S.topo 資料操作
 *   - motion.js 播放運動分析
 *
 * 下方「綁定層」把這些純函式綁到本檔狀態（S.comps / S.topo / S.theta…），讓繪製與互動
 * 的大函式本體維持原樣、呼叫端不變。
 */

// 重用既有引擎：角色→步驟編譯 + 求解。針筒僅擴充距離約束編譯與結果驗證，沿用求解數學。
import { compileTopology } from '../core/topology.js';
import { initClassroomBridge } from './classroom-bridge.js';
import { initCommandUi, commandActions, setCommandState, showAddTab } from './command-ui.js';
import { ARMS } from './standard-blank.js';
import { APP_VERSION } from '../version.js?v=20261008_bracketalign';
import { solveTopology } from '../multilink/solver.js';
import { camFollowerState, camRadius } from '../utils/cam-profile.js';
// 3D 唯讀預覽（懶載入 THREE，平面路徑完全不受影響）
// computeBodyLayers：2D 疊放順序與 3D z 分層共用同一套，兩邊才一致。
import { computeBodyLayers } from '../blocks3d/scene-model.js';
import { planeInputs } from '../blocks3d/orthogonal-3d.js?v=20261008_bracketalign';   // O6：直角安裝子模組的 3D 位姿
// 純邏輯模組
import * as View from './view.js';
import { createFusionEditor, drawFusion } from './fusion-editor.js';
import { createPartGeometrySource } from './part-geometry.js';
import {buildMaterialScene} from '../blocks3d/material-scene.js';
import {boardBoxes} from '../blocks3d/board-boxes.js';
const partGeometrySource=createPartGeometrySource();
const assemblyViewGeometrySource=createPartGeometrySource();
import * as Render from './render.js';   // SVG 繪製基元（純呈現）
import * as Panels from './panels.js';   // 編輯面板呈現（讀 S + 寫 DOM）
import * as Tools from './tools.js';     // 工具模式互動（畫桿 / 畫滑軌 / 畫三點桿 / 連桿升級滑軌）
import * as Input from './input.js?v=20261007_m2b';     // 指標 / 手勢互動（拖曳改姿態 + pinch 縮放）
import * as Model from './model.js';
import { invalidPoseStatus, isMechanismEdit } from './status-text.js';
import { ownedParamKeys } from './part-types.js';   // 零件型別表：擁有的參數 key
import { dropLiftState } from './lift-state.js';   // 輸送架軸組狀態跟著背板刪除
import { unsolvedMovingPoints, motionPoseIssue, inspectMotionRange } from './solve-health.js';   // S3 漏解警示：找出 solver 沒解出的活動接點
import * as Motion from './motion.js';
import { memberSweepSegments } from './member-sweep.js';
let sweepMemberId = null; // 顯示偏好，不寫入作品格式。
import { compileAssembly, solveAssembly, sweepAssembly, rebakeModules, worldFrameComps, machineFrameComps, machineMounts, splitFrameMounts, moduleFrameExports, moduleFrameNodes, mountedBaseIds as moduleMountedBaseIds, canMergePoints, homeAdjustment, moduleOfPoint, selectionModule, planeOf, compsInPlane, pointIdsInPlane, orthogonalFrame, orthogonalBand, orthogonalHostEdge, hostPlateThickness } from './assembly.js?v=20261007_solverguard';
import { machineComps, machineModules } from './assembly-roles.js';   // M5a：製作／匯出只看機器（底座＋裝在它身上的）
import { normalizeModules } from './module-schema.js?v=20261007_singleface';
import { refreshFaceMounts } from './face-mount-refresh.js';
import { designTabs, resolveFocus, compsInFocus, assignNewComps, pointIdsOf, focusInputs, ROOT_TAB } from './design-focus.js';   // H1：設計模式一次只看一個設計（分頁）
import { createDesignTabs } from './design-tabs-ui.js?v=20261005_tabclose';
import { createMateTool } from './mate-tool.js?v=20261007_facecolor';   // M2：設計分頁的「接合面」工具
import { createRockStepper } from './rock-motion.js';
import { createMemberEditor, resizeRefusal } from './member-editor.js';
import { SHEET_QUERY, messagePlacement, setSheet, sheetMode, settleInside, visibleUserRect } from './mobile-workspace.js';   // 手機工作區：抽屜狀態、訊息位置、看得到的區域
import { drawMemberDimensions } from './member-dimension-render.js';
import { memberStock, memberHoleDiameter, memberStockWarnings } from './member-stock.js';
import { createJawTipHandle } from './jaw-tip-handle.js';
import { analyzeDof } from './dof.js';
import * as Store from './storage.js?v=20261007_singleface';
import * as Exporters from './exporters.js?v=20261007_9';
import { localToWorld, plateVertices, plateShapeMode, createPlateGeometry } from './plate-geometry.js';
import { S, activateMotor, motorAnglesNow, frozenMotorAngles, usedMotorIds, nextMotorId } from './state.js';  // 跨模組共享的可變狀態與多馬達 helper
import { createExampleController } from './example-controller.js?v=20261005_parallel';
import { planTippingBucket } from './tipping-bucket-workflow.js';
import { taskSnapshotKey } from './task-operation-support.js';
import { createTippingBucketOperationSession } from './tipping-bucket-operations.js';

import { createParallelLiftController } from './parallel-lift-controller.js';
import { createGripperController } from './gripper-controller.js?v=20260925_r1b2';
import { createGripperObject } from './gripper-object.js?v=20260925_r1b2';
import { createGearEditor, rackPhaseShift } from './gear-editor.js?v=20261004_fourbar_r1';
import { createSliderEditor } from './slider-editor.js?v=20261005_sliderui';
import { createMotorTools, gearDriver } from './motor-tools.js';
import { createPlateEditor } from './plate-editor.js';
import { createNodeEditor } from './node-editor.js';
import { createModuleEditor } from './module-editor-runtime.js';
import { prepareRootDesign } from './module-operations.js';
import {loadDesignInstances,designInstances} from './design-instance-runtime.js';
let instanceCheckpoint=null;
let faceWizardActive=false,faceWizardModel=null;
import { createModuleDrag } from './module-drag.js';
import { createBench } from './bench-ui.js?v=20261008_brackets';   // B3～B5：組立台畫面（模式切換、3D 接口、預覽、調整）
import { workRangeFromTrace, clampRangeFromTraces, currentPointDistance } from './measurement.js';
import { circleRectCompression } from './intake-contact.js';
import { drawGear as renderGear, drawPulley, drawBelt, drawRack, drawGearManualHandles as renderGearManualHandles } from './transmission-render.js';
import { drawCam as renderCam, drawWorkpiece as renderWorkpiece } from './special-part-render.js';
import { drawPlate as renderPlate } from './plate-render.js';
import { buildMotorMounts as planMotorMounts, computeMotorRotDeg as planMotorRotDeg, motorAssemblyLayerForBody,buildMotorExportMounts,motorMountPatternRotDegForCenter as planMotorPatternRotDeg } from './motor-mounts.js';
import { drawFrameGeometry as renderFrameGeometry, drawMotorMountHoles as renderMotorMountHoles, drawModulePlates as renderModulePlates } from './motor-frame-render.js';
import { createModulePlateSource } from './module-plates.js?v=20261007_m5a';   // G1：已安裝模組的固定板（<id>-frame）3D／2D
import { collectSceneIds, prepareRenderScene, markAllPlaneZlift } from './render-scene.js';
import { buildPreviewModelInputs } from './preview-model-inputs.js';
import { renderLinks, renderNodes } from './mechanism-layer-render.js';
import * as Settings from './settings.js';   // 作品級加工設定 + 舊 localStorage 偏好遷移 + 表單同步
import { normalizeFabricationProfile, FABRICATION_DEFAULTS } from './fabrication-profile.js';
import { cncWarnings } from './cnc-check.js';   // L4：依刀徑檢查匯出特徵
import { orthogonalExportExtras, withAdapterNodes, withWorldAdapterNodes } from './orthogonal-joint.js';   // O4a：直角安裝轉接座孔位
import { buildPlan, deriveMotorMounts } from './build-plan-core.js?v=20261007_7';   // L5b：製作包（板件＋五金＋組裝步驟）
import { PLUGINS } from '../plugins/registry.js';
import { frameStockOf } from './frame-stock.js';
import { pointKeysFor } from './part-types.js';
import { resolveSpacers, suggestRackStops } from './interference.js';   // L5c／L6：干涉檢查、自動隔圈、齒條長槽限位建議

const SVG_NS = 'http://www.w3.org/2000/svg';
const svg = document.getElementById('stageSvg');
const { W, H, HULL_R_WORLD, TX, TY } = View;
// 樂高 Technic 孔距 = 8mm；連桿/三點桿孔位長度對齊 8mm，滑軌外形尺寸不套用。
const LEGO_STEP = Model.LEGO_FRAME_STEP;
const LINK_DEFAULT_LEN = 88;   // 連桿預設長度（12 孔，對齊 8mm）
// GEAR_MODULE（齒輪模數）已隨齒輪 / 齒條域移到 ./gear-editor.js
const snapLego = v => Math.max(LEGO_STEP, Math.round((Number(v) || 0) / LEGO_STEP) * LEGO_STEP);
const roundMm = v => Math.round(Number(v) || 0);
// 匯出 / TT / MG995 安裝設定的常數與函式已抽到 ./settings.js（以 Settings.* 呼叫）

// ---- 狀態 ----
// 跨模組共享的編輯 / 機構 / 選取 / 拖曳 / 工具 / undo 狀態收在 state.js 的 S 物件，
// 以 S.xxx 存取（見該檔說明：ES module 具名匯出唯讀，故用單一物件共享可寫狀態）。
// 以下為 render / 播放迴圈 / 3D 的內部狀態，待各自模組抽出時再搬，暫留本檔。
let raf = null;
let playbackActive=false;
let onPlaybackChange=()=>{};
// 接合預覽由 mateCandidate 持有獨立作品，不交換 S。
let lastSolveValidity={valid:false,reason:'not_solved'};
let lastSolved = {};           // 上一幀求解成功的點位：給求解器挑「連續」分支 + 死點暫態回退
let prevSolved = {};           // 再上一幀：和 lastSolved 一起外插出「帶動量」的預測種子
let trajectoryCache = null;    // 沿用 multilink sweepTopology 的軌跡資料格式
let geomVersion = 0;           // 結構版本號：任何會改動軌跡的事（rebuild / 切換軌跡點）就 +1，
                               // 當 trajectoryCache 的快取鍵——比每幀 JSON.stringify 整份快照便宜。
let manualTrace = {};          // 手動拖曳軌跡：{ pointId: [{x,y}, ...] }，給無馬達範例使用。
let liveClampPointIds = null;  // 雙點量測時的兩個夾持端；播放每幀更新它們的目前開口。
// unlockedGroundPointId（固定點位置鎖）已隨節點角色域移到 ./node-editor.js

// ---- 3D 唯讀預覽狀態 ----
let viewer3D = null;           // createViewer() 的實體（首次開啟才懶載入）
let view3DActive = false;      // 3D 覆蓋層是否開著
let lastFullPts = null;         // 最近一幀的全域求解點（含所有平面；給側影帶與 fitView 用）
let lastModelInputsAll = null;  // O6：所有平面（全域解）的 3D 輸入；只在有直角安裝時才有
let lastModelInputs = null;    // 最近一次 draw() 算好的 { links, pts, groundIds }，給 3D 鏡像用

// 多馬達：存檔一併保留「哪顆在控制、其他凍在幾度」，載回來才不會全部歸零疊在一起。
const motorSnapshotState = () => ({
  activeMotor: S.activeMotor,
  motorAngles: frozenMotorAngles(),
  fabrication: S.fabrication,
  modules: S.modules
});
let gripperController = null;
let parallelLiftController = null;
let tippingBucketOperations = null;
let bucketOperationPending = false, bucketOperationFocus = null, bucketValidationKey = null, bucketValidationResult = null;
let assemblyTaskKey=null,assemblyTaskResult=null;
function scopedAssemblyTask(){
  const scope=simulationScope();
  if(inDesign()||scope.wholeWork)return null;
  const snapshot=Store.toSnapshot(scope.comps,S.topo,S.counter,{...motorSnapshotState(),modules:scope.modules});
  const key=taskSnapshotKey({...snapshot,params:{...snapshot.params,theta:0},motorAngles:{}});
  if(key!==assemblyTaskKey){assemblyTaskKey=key;assemblyTaskResult=validateAssemblyTask(snapshot);}
  return assemblyTaskResult;
}
function bucketPlaybackIssue(){
  const task=scopedAssemblyTask();if(task&&!task.ok)return task.issues?.[0]?.message || '目前組立的教學任務尚未通過驗證。';
  if(bucketOperationPending && (simulationScope().wholeWork || S.designFocus===bucketOperationFocus))return '請先確認或取消候選再播放。';
  const scope=simulationScope();
  if(inDesign()&&!scope.wholeWork || Number(S.topo?.params?.bucketAssembly)!==1)return null;
  // 被移出的翻斗不再限制其他設計；保留下來的翻斗仍須走原任務驗證。
  if(!scope.modules.some(m=>m.id==='Driver')&&!scope.comps.some(c=>c.id==='LeftSide'))return null;
  const snapshot=Store.toSnapshot(scope.comps,S.topo,S.counter,{...motorSnapshotState(),modules:scope.modules});
  const key=taskSnapshotKey({...snapshot,params:{...snapshot.params,theta:0},motorAngles:{}});
  if(key!==bucketValidationKey){bucketValidationKey=key;bucketValidationResult=planTippingBucket(snapshot);}
  return bucketValidationResult.ok?null:bucketValidationResult.issues[0]?.message;
}
// 共用伺服顯示有號模型角；TT 持續旋轉仍顯示0–360讀值。
const inputIsLinear = () => S.comps.some(c=>c.type==='slider'&&c.isInput&&String(c.physicalMotor||'1')===String(S.activeMotor||'1'));
function angleLabel(theta){
  if(inputIsLinear())return Number(theta.toFixed(1)); // 直線輸入是 mm，不取 360° 餘數。
  const servo=S.comps.some(c=>c.motorType==='mg995'&&String(c.physicalMotor||c.p1?.physicalMotor||'1')===String(S.activeMotor||'1'));
  return Math.round(servo?theta:norm360(theta));
}

const undoLessons = new Map();
function snapshotStr() {
  return JSON.stringify(Store.toSnapshot(S.comps, S.topo, S.counter, motorSnapshotState()));
}
initCommandUi();
initClassroomBridge(() => Store.toSnapshot(S.comps, S.topo, S.counter, motorSnapshotState()), APP_VERSION);
// 練習檔剛打開、還沒動手改時，解不出是「待補」而不是錯誤；第一次可復原的修改或新設計後才算改過。
const practice = { id: '', base: null };   // base：載入當時的 snapshot；只有機構本身與它不同才算改過（量尺等不算）
let practiceBeforeUndo = null;   // 復原時先記下，restoreLesson 回報同一份練習檔時沿用：復原回到載入當時才算沒改過
function setPractice(example) {
  const before = practiceBeforeUndo; practiceBeforeUndo = null;
  practice.id = example && exampleController.isPractice(example.id) ? example.id : '';
  practice.base = before && practice.id && practice.id === before.id ? before.base : (practice.id ? Store.toSnapshot(S.comps, S.topo, S.counter, motorSnapshotState()) : null);
  if (example) draw();   // 載入或復原後狀態字才知道這是不是練習檔
}
// 重做：復原時記下「復原前」作品；之後作品若不是復原後的樣子（有新修改），就不能重做。
const redo = { list: [], at: '' };
function pushUndo() {
  redo.list = [];
  const s = snapshotStr();
  if (S.undoStack[S.undoStack.length - 1] === s) return; // 沒變就不堆
  S.undoStack.push(s);
  if (S.undoStack.length > 60) S.undoStack.shift();
  updateUndoBtn(true);
}
function updateUndoBtn(recordLesson = false) {
  // 相同作品可能分別來自自動還原與課程；每次加入紀錄都保存身分，不能只用 snapshot 當唯一 key。
  const latest = S.undoStack[S.undoStack.length - 1];
  if (recordLesson && latest) {
    if (!undoLessons.has(latest)) undoLessons.set(latest, []);
    undoLessons.get(latest).push(exampleController.activeExampleId);
  }
  for (const [key, lessons] of undoLessons) {
    const count = S.undoStack.filter(s => s === key).length;
    if (!count) undoLessons.delete(key);
    else if (lessons.length > count) lessons.splice(0, lessons.length - count);
  }
  document.querySelectorAll('[data-command="undo"]').forEach(btn => { btn.disabled = S.undoStack.length === 0; });
  document.querySelectorAll('[data-command="redo"]').forEach(btn => { btn.disabled = !redo.list.length; });
}
function undo() {
  if (!S.undoStack.length) return;
  const saved = S.undoStack.pop();
  const lessonId = undoLessons.get(saved)?.pop() || '';
  const norm = Store.normalizeSnapshot(JSON.parse(saved));
  if (norm) applySnapshot(norm, { recordUndo: false, fit: false, source: 'undo' });
  exampleController.restoreLesson(lessonId);
  updateUndoBtn();
}
function undoStep() {
  if (!S.undoStack.length) return;
  const now = snapshotStr();
  undo(); redo.list.push(now); redo.at = snapshotStr(); updateUndoBtn();
}
function redoStep() {
  if (!redo.list.length || snapshotStr() !== redo.at) { redo.list = []; updateUndoBtn(); transient('已有新的修改，沒有可重做的步驟。'); return; }
  const next = Store.normalizeSnapshot(JSON.parse(redo.list.pop())), rest = redo.list;
  S.undoStack.push(snapshotStr());
  if (next) applySnapshot(next, { recordUndo: false, fit: false, source: 'undo' });
  redo.list = rest; redo.at = snapshotStr();
  updateUndoBtn();
}
function scheduleAutosave() {
  if(benchmarkSession || gripperPilotSession)return;
  clearTimeout(S.autosaveTimer);
  S.autosaveTimer = setTimeout(() => {
    const snapshot=bench.autosaveSnapshot() || (S.preDragSnap?JSON.parse(S.preDragSnap):Store.toSnapshot(S.comps,S.topo,S.counter,motorSnapshotState()));
    if(S.dragShape?.original)snapshot.comps=snapshot.comps.map(c=>c.id===S.dragShape.compId?structuredClone(S.dragShape.original):c);
    Store.saveLocal(snapshot);
  },500);
}

// 套用一份 snapshot 到目前狀態。recordUndo 預設 true（外部開檔/分享要能 undo）。
function applySnapshot(norm, { recordUndo = true, fit = true, source = 'external' } = {}) {
  if(norm.modules?.some(m=>m.designInstance)){
    const check=designInstances().synchronizeDesignInstances({comps:norm.comps,modules:norm.modules,params:norm.params,counter:norm.counter});
    if(!check.ok){transient(`作品未載入：${check.reason}`);return;}
  }
  instanceCheckpoint=null;
  if (recordUndo) pushUndo();
  if (source === 'undo') practiceBeforeUndo = { ...practice };
  bench.workReplaced?.(source === 'undo');
  if (source !== 'undo') { sweepMemberId = null; mateTool.reset(); }
  if (fit && source !== 'undo') setSheet('collapsed');   // 載入新作品：先收合抽屜，置中才用得到最大的看得到的區域
  pause();
  cancelMotorMode();
  Settings.syncFabricationInputs(); // 放棄尚未 change/blur 提交的表單草稿。
  Store.alignSavedInputPhase(norm);   // 開啟即為存檔姿勢（θ 回到 0°）
  setTimeout(()=>{integrityHints('check');loadIntegrity();loadDrive();},0);   // 套用後再檢查（lazy），不拖慢開檔
  S.comps = norm.comps;
  // 彎桿外形在 arm-blank.js；已載入（例如範例對話框先預載）就不必再整個重建一次。
  if(S.comps.some(c=>c.standardBlank?.kind==='arms')&&!ARMS.ring)import('./arm-blank.js').then(()=>{rebuild({save:false});draw();});
  S.modules = Array.isArray(norm.modules) ? norm.modules : [];
  knownCompIds = null;   // 載入／復原的零件不是「新畫的」，不要歸給焦點模組
  gq=1;
  if(source!=='undo'){closedDesignTabs.clear();closedAssemblies.clear();}
  if (source !== 'undo') S.designFocus = source === 'local-autosave' ? savedFocus() : null;   // 開檔／範例／分享 → 第一頁；自動還原 → 回到上次那頁
  S.topo = { lessonSequence: norm.lessonSequence || null, hydraulicSequence: norm.hydraulicSequence || null, assemblyMembers: norm.assemblyMembers ?? designIds(S.comps,S.modules), projectName: norm.projectName || '', rootDesignName: norm.rootDesignName || (!S.modules.length ? norm.projectName : '') || '', params: norm.params || {}, tracePoint: norm.tracePoint || '', tracePoints: norm.tracePoints || [], referencePoint: norm.referencePoint || '', dimensions: norm.dimensions || [], loads: norm.loads, gravity: norm.gravity, sizeLimit: norm.sizeLimit, robot: norm.robot };
  if (source !== 'undo') dimUI?.reset();
  manualTrace = {};
  S.counter = Math.max(norm.counter || 0, Store.highestIdNum(S.comps));
  S.theta = 0;
  // 多馬達：還原「哪顆在控制、其他凍在幾度」；舊檔沒有這兩欄就回到單馬達預設。
  S.activeMotor = String(norm.activeMotor || '1');
  S.motorAngles = { ...(norm.motorAngles || {}) };
  delete S.motorAngles[String(S.activeMotor)];
  const missingFabrication = !norm.fabrication;
  const fabrication = missingFabrication && source === 'local-autosave'
    ? Settings.legacyLocalFabrication()
    : (norm.fabrication || Settings.defaultFabrication());
  const fabricationSource = norm.fabrication
    ? '目前作品隨附的加工設定'
    : source === 'local-autosave'
      ? '舊本機自存：已帶入此瀏覽器的舊加工偏好'
      : '舊作品未附加工設定：已套用 v1 固定預設，請核對孔徑';
  Settings.applyFabricationProfile(fabrication, { source: fabricationSource });
  playDir = Number(S.topo.params.motorDirection) === -1 ? -1 : 1;
  S.selectedLinkId = null;
  S.selectedTriangleId = null;
  S.selectedSliderId = null;
  S.selectedNodeId = null;
  deselectGear();
  closeMobileEditPanel();
  document.getElementById('lenEditor').style.display = 'none';
  document.getElementById('roleEditor').style.display = 'none';
  document.getElementById('servoEditor').style.display = 'none';
  document.getElementById('strokeEditor').style.display = 'none';
  document.getElementById('sliderBaseBtn').style.display = 'none';
  document.getElementById('linkToRailBtn').style.display = 'none';
  setSliderDetailRows(false);
  document.getElementById('thetaVal').textContent = '0';
  updateMotorDirectionButton();
  exampleController.snapshotApplied(norm, source);
  if(source!=='undo')creationPalette.reset();
  bucketOperationPending=false; tippingBucketOperations?.cancel();
  gripperController?.sync();
  parallelLiftController?.sync();
  rebuild(); draw();
  if (taskApplies(gripperController) && gripperController.currentPlan().ok) gripperController.moveToOpen();
  if (taskApplies(parallelLiftController) && parallelLiftController.currentPlan().ok) parallelLiftController.moveToStart();
  if (fit) fitView();
  if (missingFabrication) transient(source === 'local-autosave'
    ? '舊本機自存已帶入本機加工偏好；下次保存會隨作品帶走'
    : '舊作品未附加工設定，已套用固定預設，請核對孔徑');
  else if (norm.warnings?.length) transient('⚠ ' + norm.warnings[0]);
  // 整台機器人的範例或檔案：直接看整台，不停在單一零件的圖。
  if (norm.robot && S.comps.length && S.mode === 'design' && !['undo', 'local-autosave'].includes(source)) setTimeout(() => bench.setMode('bench'), 0);
}

function normalizeIncomingSnapshot(raw) {
  const fabrication = normalizeFabricationProfile(raw?.fabrication);
  if (!fabrication.ok) return { norm: null, error: fabrication.message };
  let norm;
  try { norm = Store.normalizeSnapshot(raw); } catch (e) { return { norm: null, error: e.message || '作品資料格式不正確' }; }
  return norm ? { norm, error: '' } : { norm: null, error: '作品資料格式不正確' };
}

// 檔案／分享連結可能是馬達零件形狀：先按需載入轉換器再正規化（舊形狀不受影響）。
async function normalizeIncomingSnapshotAsync(raw) {
  try { await Store.prepareMotorParts(raw); } catch (e) { return { norm: null, error: e.message || '作品資料格式不正確' }; }
  return normalizeIncomingSnapshot(raw);
}

const exampleController = createExampleController({
  applySnapshot, insertModule: id => moduleEditor.insertBuiltin(id), notify: transient, closeExamples: () => document.getElementById('examplesDialog')?.close(),
  isMobile: () => mobilePrompt(), showBuildPanel: () => setMobilePanel('build', {expandTools:false}),
  onLesson: setPractice
});
const creationPalette=createCreationPalette({cancel:()=>{Tools.exitDrawLink();Tools.exitDrawTriangle();Tools.exitDrawPolygon();cancelMotorMode();draw();},frame:id=>setGuideFrame(id),play:()=>togglePlay()});
const designGuide=createDesignGuide({frame:setGuideFrame,next:stage=>{
  if(stage==='frame'){setGuideFrame();return;}
  if(stage==='try'){togglePlay();return;}
  setMobilePanel('build');document.getElementById('creationTools').open=true;
  showAddTab(stage==='draw'?'parts':'power');
}});
function setGuideFrame(part){
  const comps=viewComps(),nodeId=part?null:S.selectedNodeId;
  const result=guideFrameCandidate(comps,{nodeId,componentId:part||S.selectedLinkId||S.selectedTriangleId,positions:displayCoords()});
  if(!result.ok){transient(result.message);return;}
  pause();pushUndo();
  const replacements=new Map(result.comps.map(c=>[c.id,c]));
  S.comps=S.comps.map(c=>replacements.get(c.id)||c);
  rebuild();draw();scheduleAutosave();
  transient(nodeId?'已將所選孔設為固定點':'已將所選桿件設為機架；實體支架仍需設計');
}
const loadExample = id => exampleController.load(id);
const requestExample = (id, onLoaded) => exampleController.requestLoad(id, false, onLoaded);

// ---- 綁定層：把純模組綁到本檔狀態，維持原呼叫端不變 ----
const barHullPath = View.barHullPath;
const roundedTriangleHullPath = View.roundedTriangleHullPath;
const jawPlatePath = View.jawPlatePath;
const platePath = View.platePath;
const worldFromEvent = (e) => View.worldFromEvent(svg, e);
const extrapolateSeed = Motion.extrapolateSeed;
const norm360 = Motion.norm360;
const PLAY_STEP = Motion.PLAY_STEP;
const PLAY_SPEED_DEG_PER_SEC = Motion.PLAY_SPEED_DEG_PER_SEC;
const NOMINAL_FRAME_DT_MS = Motion.NOMINAL_FRAME_DT_MS;
const playStepDeg = Motion.playStepDeg;
const advanceByTime = Motion.advanceByTime;
const planMotion = () => Motion.planMotion(simulationScope().compiled, S.topo, S.theta, lastSolved,
  { active: String(S.activeMotor), frozen: frozenMotorAngles() },
  simulationScope().assembly ? p => solveAssembly(simulationScope().assembly, p) : undefined);
const mobilePrompt = () => window.matchMedia('(hover: none), (pointer: coarse), (max-width: 700px), (max-width: 1099px) and (max-height: 500px)').matches;
const promptText = (desktop, mobile) => mobilePrompt() ? mobile : desktop;
const snapWorld = () => View.snapWorld() * (mobilePrompt() ? 2.35 : 1);

const pointCoords = () => Model.pointCoords(S.comps);
// 接點「畫面上實際位置」：元件座標打底，再用最近一次求解結果覆蓋（與 draw() 的 pts 同源）。
// 吸附 / 命中都該用這個，才會對齊使用者看到的位置——solver 驅動的點（如曲柄動端）尤其重要，
// 它的元件座標會與被驅動後的畫面位置脫節。
const displayCoords = () => {
  const m = pointCoords();
  for (const id in lastSolved) {
    const p = lastSolved[id];
    if (p && Number.isFinite(p.x) && Number.isFinite(p.y)) m[id] = { x: p.x, y: p.y };
  }
  return filterToView(m);   // 吸附／命中只看目前平面的點（O3）
};
// ---- 視圖平面（O3、SDD-ORTHOGONAL-MOUNT §4.3）：一次只畫一個平面，solve 與播放仍是全域 ----
const ORTHO_STACK_MM = 15;            // 側影帶的疊層高度（先固定 15 mm）
const HOST_BAND_MM = 3;               // 子視圖裡宿主側影帶的厚度
const hasOrthogonalModules = () => S.modules.some(m => m.placementPlane || (m.mount && (m.mount.orient || m.mount.face)));
// ---- 設計模式的焦點分頁（H1）：設計模式一次只畫／只編一個設計，組立模式才全部顯示 ----
const inDesign = () => S.mode === 'design';
const focusOpts = () => ({ keepRoot: S.designFocus === ROOT_TAB, rootName: S.topo.rootDesignName });   // 剛按「新設計」時，空的「未命名設計」分頁要留著
const focusModule = () => inDesign() ? (S.modules.find(m => m.id === S.designFocus) || null) : null;
const FOCUS_KEY = 'cadcam.blocks.designFocus';   // 只記在這個瀏覽器：重新整理後回到同一頁（不進作品檔）
function saveFocus() { if(benchmarkSession || gripperPilotSession)return;try { localStorage.setItem(FOCUS_KEY, String(S.designFocus)); } catch (_) {} }
function savedFocus() { try { return localStorage.getItem(FOCUS_KEY); } catch (_) { return null; } }
// 上一次 rebuild 時的零件 id 集合：用來認出「這次新畫的零件」。載入／復原／清空時設 null，避免把還原的零件誤判成新零件。
const closedDesignTabs=new Set();
let knownCompIds = null;
// 焦點是模組時，新畫（沒有 moduleId）的零件歸到那個模組。就地改原零件物件，保留各處持有的參照。
function adoptNewComps() {
  const ids = new Set(S.comps.map(c => c.id));
  if (knownCompIds && inDesign() && S.designFocus !== ROOT_TAB && S.modules.some(m => m.id === S.designFocus)) {
    const next = assignNewComps(S.comps, knownCompIds, S.designFocus);
    if (next !== S.comps) next.forEach((c, i) => { if (c !== S.comps[i]) S.comps[i].moduleId = c.moduleId; });
  }
  knownCompIds = ids;
}
// 目前畫面要處理的零件：設計模式＝焦點分頁；組立模式＝目前平面（O3）。沒有模組／直角安裝時原樣回 S.comps（零行為改變）。
function viewComps() {
  if (inDesign() && S.modules.length) return compsInFocus(S.comps, S.modules, S.designFocus);
  const work=inDesign()?{comps:S.comps,modules:S.modules}:assemblyWork(S.comps,S.modules,S.topo);
  return hasOrthogonalModules() ? compsInPlane(work.comps,work.modules,S.viewPlane) : work.comps;
}
// 結構、模式或分頁改變才重編譯；不能沿用上一頁的連續姿態種子。
let simulationCache=null,simulationKey=null;
function simulationScope(){
  const key=`${geomVersion}|${S.mode}|${S.designFocus}`;
  if(key!==simulationKey){
    simulationKey=key;
    simulationCache=createSimulationScope(S);
    lastSolved={};prevSolved={};trajectoryCache=null;
  }
  return simulationCache;
}
function taskApplies(controller){return simulationScope().wholeWork&&controller?.isActive();}
// 目前畫面用到的點 id；沒有模組／直角安裝時回 null（代表全部）。
function viewPointIds() {
  if (inDesign() && S.modules.length) return pointIdsOf(viewComps());
  if(!inDesign())return pointIdsOf(viewComps());
  return hasOrthogonalModules() ? pointIdsInPlane(S.comps, S.modules, S.viewPlane) : null;
}
// 畫面用的機架固定銷：設計模式只算焦點分頁自己的（已安裝模組的底座由 drawModulePlates 畫）。
function viewFrameNodes() {
  return inDesign() && S.modules.length ? Model.frameConnectorNodes(worldFrameComps(viewComps(), S.modules)) : frameConnectorNodes();
}
// 馬達安裝孔位只留畫面上的馬達。
function viewMounts(list) {
  const ids = inDesign() && S.modules.length ? viewPointIds() : null;
  return ids ? list.filter(m => ids.has(m.pointId)) : list;
}
// 焦點分頁擁有的馬達編號（設計模式只列這些）；組立模式／沒有模組＝全部。
function designMotorIds() {
  const all = usedMotorIds();
  if (inDesign() && !S.modules.length) return all;
  const own = new Set();
  (inDesign()?viewComps():assemblyWork(S.comps,S.modules,S.topo).comps).forEach(c => [c, c.p1, c.p2, c.p3].forEach(o => {
    const v = o && (o.physicalMotor);
    if (v) own.add(String(v));
  }));
  return own;
}
function filterToView(map, ids = viewPointIds()) {
  if (!ids) return map;
  const out = {};
  for (const id in map) if (ids.has(id)) out[id] = map[id];
  return out;
}
// 設計模式：焦點要是現有的分頁，並把 S.viewPlane 對齊焦點模組所在的平面（直角子模組在自己的平面正視）。
// 組立模式：模組已不存在或不再是直角安裝 → 回主視圖。
function validateViewPlane() {
  if (inDesign()) {
    S.designFocus = resolveFocus(S.comps, S.modules, S.designFocus, focusOpts());
    const mod = focusModule();
    S.viewPlane = mod ? planeOf(S.comps, S.modules, mod.id) : null;
    return;
  }
  if (S.viewPlane && planeOf(S.comps, S.modules, S.viewPlane) !== S.viewPlane) S.viewPlane = null;
}
function clearSelectionAndEditors() {
  hydraulic?.closeEditor();
  S.frameEditorOpen=false;
  S.selectedLinkId = S.selectedTriangleId = S.selectedSliderId = S.selectedNodeId = null;
  deselectGear();
  closeMobileEditPanel();
  ['lenEditor', 'roleEditor', 'servoEditor', 'strokeEditor', 'frameEditor'].forEach(id2 => { const el = document.getElementById(id2); if (el) el.style.display = 'none'; });
  const baseBtn = document.getElementById('sliderBaseBtn'); if (baseBtn) baseBtn.style.display = 'none';
  const railBtn = document.getElementById('linkToRailBtn'); if (railBtn) railBtn.style.display = 'none';
  setSliderDetailRows(false);
}
// 切換設計分頁：收掉畫圖工具、取消選取、馬達改成這頁的、置中。keepSelection＝保留現有選取（插入模組後選到新零件）。
function setDesignFocus(id, { fit = true, keepSelection = false } = {}) {
  id=S.modules.find(m=>m.id===id)?.designInstance?.sourceId || id;
  closedDesignTabs.delete(id);
  S.designFocus = id;
  saveFocus();
  if (!inDesign()) return;
  pause();
  Tools.exitDrawLink(); Tools.exitDrawTriangle(); Tools.exitDrawPolygon();
  cancelMotorMode();
  validateViewPlane();
  if (!keepSelection) clearSelectionAndEditors();
  reconcileMotorState();
  const thetaEl = document.getElementById('thetaVal');
  if (thetaEl) thetaEl.textContent = angleLabel(S.theta);
  if (fit) fitView(); else draw();
}
// 預先指定焦點（插入模組時：資料還沒 rebuild，先不畫）；真正的繪製由呼叫端接著做。
function presetDesignFocus(id) {
  if (!inDesign()) return;
  closedDesignTabs.delete(id);
  S.designFocus = id;
  saveFocus();
}
// Preserve the whole drawing automatically; library saving is optional.
function newDesign() {
  if(bench.inCandidate()){transient('請先確認或取消接合預覽');return;}
  practice.id = '';
  const hasRootParts = compsInFocus(S.comps, S.modules, ROOT_TAB).length > 0;
  if(hasRootParts){
    {const full=slotProblem(S);if(full){transient(full);return;}}
    const r=prepareRootDesign(S.comps,S.modules,S.topo);if(!r.ok){transient(r.reason);return;}
    pause();pushUndo();S.comps=r.comps;S.modules=r.modules;S.topo=r.topo;S.designFocus=ROOT_TAB;
    clearSelectionAndEditors();rebuild();
  }
  if(!hasRootParts && S.modules.length && S.topo.rootDesignName){pushUndo();S.topo.rootDesignName='';scheduleAutosave();}
  setDesignFocus(ROOT_TAB);   // 先切換（會收掉畫圖工具與橫幅），再顯示提示
  if (mobilePrompt()) setMobilePanel('build');
}

function hasDesignInstances(id){return S.modules.some(m=>m.designInstance?.sourceId===id);}
function ensureRootDesign(){
  if(!compsInFocus(S.comps,S.modules,ROOT_TAB).length)return;
  const full=slotProblem(S);if(full){transient(full);return;}
  const r=prepareRootDesign(S.comps,S.modules,S.topo);if(!r.ok)return;
  pushUndo();S.comps=r.comps;S.modules=r.modules;S.topo=r.topo;
  if(S.designFocus===ROOT_TAB)S.designFocus=r.moduleId;
  clearSelectionAndEditors();rebuild();
}
let placementSession=null,placementRequest=0;
function cancelPlacement(reason){
  placementRequest++;
  if(placementSession && reason)transient(reason);
  placementSession?.cancel();
}
function addDesignOccurrence(id,point){
  return startPlacement(id,point,false);
}
const directOps=()=>({S,bench,viewer:viewer3D,draw,pause,pushUndo,rebuild,say:transient,revision:snapshotStr,prev:()=>lastFullPts});
async function startPlacement(id,point,fromFace){
  const full=fromFace?slotProblem(S):'';if(full){transient(full);return;}
  if(bench.inCandidate())return;
  pause();
  const request=++placementRequest,revision=snapshotStr();
  const factory=fromFace?import('./spawn-plate-ui.js').then(m=>m.createSpawnPlate)
    :import('./live-placement-ui.js').then(m=>m.createLivePlacement);
  let createPlacement;
  try{[createPlacement]=await Promise.all([factory,loadDesignInstances(),set3D(true)]);}
  catch(error){
    console.error('組立預覽載入失敗',error);
    if(request===placementRequest)transient('組立預覽載入失敗，請再試一次。');
    return;
  }
  if(request!==placementRequest || S.mode!=='bench' || bench.inCandidate())return;
  if(revision!==snapshotStr()){transient('作品已變更，請重新加入');return;}
  if(fromFace && bench.selectedMember()!==id)return;
  const sourceModel=bench.materialModel();
  if(fromFace && !sourceModel){transient('組立模型尚未就緒，請再選一次板件。');return;}
  const session=createPlacement({id,point,viewer:viewer3D,selected:bench.selectedMember(),sourceModel,hostName:bench.displayName(id),displayName:bench.displayName,
    source:{comps:S.comps,modules:S.modules,topo:S.topo,counter:S.counter,fabrication:S.fabrication,
      exportSettings:Settings.exportSettings(),stockMm:S.fabrication?.cnc?.stockThicknessMm,joint:S.fabrication?.joint},
    pose:{theta:S.theta,motorAngles:motorAnglesNow(),_prevPoints:lastFullPts},
    current:()=>placementSession===session && (!fromFace || bench.selectedMember()===id) && revision===snapshotStr(),notify:transient,
    close(candidate,join,camera){
      placementSession=null;
      if(candidate){
        const {comps,modules,topo,counter}=candidate.work;
        pushUndo();Object.assign(S,{comps,modules,topo,counter});
        rebuild();draw();bench.select(candidate.moduleId,{createdPlate:fromFace});
        if(join)document.getElementById('benchParallelPin')?.focus();
      }else{
        draw();bench.syncUI(true,false);bench.restorePlacementView(camera);
      }
      designShelf.render();
    }});
  placementSession=session;session.open();designShelf.render();
}
let designShelf=null;
async function ensureDesignShelf(){if(!designShelf){const {createDesignShelf}=await import('./design-shelf.js');designShelf=createDesignShelf({active:()=>!inDesign(),busy:()=>bench.inCandidate(),add:addDesignOccurrence,hover:directOps,
  items:()=>{const joined=assemblyWork(S.comps,S.modules,S.topo);return designTabs(S.comps,S.modules,focusOpts()).filter(t=>t.id!==ROOT_TAB&&t.count).map(t=>({...t,count:joined.modules.filter(m=>(m.designInstance?.sourceId || m.id)===t.id).length}))
    // 已在組立中的盒子、櫃體只列底板，其餘板片不必逐一加入。
    .filter(t=>!t.count||!S.comps.some(c=>c.moduleId===t.id&&c.boxPanel?.rootPart&&c.boxPanel.role!=='base'));}});}designShelf.render();}
// 有組立引用時可明確選擇僅關閉編輯頁；一般「關閉」會卸載工作區資料。
async function hideDesignEditor(id){
  const tabs=designTabs(S.comps,S.modules,focusOpts());
  closedDesignTabs.add(id);
  if(id===S.designFocus){
    const next=tabs.find(t=>!closedDesignTabs.has(t.id));
    if(next)setDesignFocus(next.id);
    else {pause();clearSelectionAndEditors();await bench.setMode('bench');closedDesignTabs.add(id);}
  }
  designTabsUi.render();
}
function closeDesignTab(id){
  if(hasDesignInstances(id)){hideDesignEditor(id);transient('已關閉編輯分頁，設計與組立用件仍保留');return;}
  if(bench.inCandidate?.()){transient('請先確認或取消接合預覽');return;}
  if(document.getElementById('closeDesignDialog'))return;
  const tabs=designTabs(S.comps,S.modules,focusOpts()),tab=tabs.find(t=>t.id===id);
  if(!tab)return;
  pause();
  const family=assemblyFamily(S.modules,id),joined=assemblyWork(S.comps,S.modules,S.topo);
  const referenced=family.length>1 || (id===ROOT_TAB?joined.comps.some(c=>!c.moduleId):joined.modules.some(m=>m.id===id));
  const before=snapshotStr();
  const dialog=document.createElement('dialog');dialog.id='closeDesignDialog';dialog.setAttribute('aria-label','關閉設計');
  dialog.style.cssText='width:min(440px,calc(100vw - 48px));max-height:80vh;overflow:auto;border:1px solid var(--l2);border-radius:var(--r);padding:20px;';
  const title=document.createElement('h3');title.textContent=`關閉「${tab.label}」`;
  const note=document.createElement('p');note.textContent='關閉後會退出目前工作區，之後存檔也不再包含它。尚未另存的內容請先存檔；不會刪除電腦上的檔案。';
  dialog.append(title,note);
  if(referenced){const info=document.createElement('p');info.textContent=family.length>1?'此設計有接合關係。為保留完整結構，退出工作區需連同下列設計一起關閉：':'此設計仍在目前組立中；關閉時也會從組立移除。';dialog.append(info);}
  const names=document.createElement('ul');family.forEach(key=>{const item=document.createElement('li');item.textContent=tabs.find(t=>t.id===key)?.label || key;names.append(item);});dialog.append(names);
  const valid=()=>{if(snapshotStr()===before)return true;dialog.close();transient('作品已變更，請重新選擇要關閉的設計');return false;};
  const button=(text,action)=>{const b=document.createElement('button');b.textContent=text;b.type='button';b.onclick=action;dialog.append(b);return b;};
  button('取消',()=>dialog.close());
  button('先存檔…',()=>{if(!valid())return;dialog.close();saveFile();});
  if(referenced)button('保留組立，只關閉編輯頁',()=>{if(!valid())return;dialog.close();hideDesignEditor(id);});
  const close=button(family.length>1?'關閉整組並退出工作區':'關閉並退出工作區',()=>{if(!valid())return;dialog.close();unloadDesigns(family);transient('已退出工作區，可按復原還原；要再次使用也可重新讀入檔案。');});close.dataset.action='unload';
  const undoNote=document.createElement('small');undoNote.textContent='退出工作區後，本次工作階段可按「復原」還原。先存檔只開啟存檔視窗，不會自動關閉設計。';undoNote.style.cssText='display:block;margin-top:12px;';dialog.append(undoNote);
  dialog.addEventListener('close',()=>dialog.remove(),{once:true});document.body.append(dialog);dialog.showModal();
}
function openDesignList(){
  const list=document.getElementById('designListItems');list.replaceChildren();
  const joined=assemblyWork(S.comps,S.modules,S.topo);
  const includedIds=new Set(joined.modules.map(m=>m.id));
  if(joined.comps.some(c=>!c.moduleId))includedIds.add(ROOT_TAB);
  const tabs=designTabs(S.comps,S.modules,focusOpts());
  const active=document.createElement('section');active.setAttribute('aria-label','目前組立中的設計');
  const heading=document.createElement('h3');heading.textContent=`目前組立（${tabs.filter(t=>includedIds.has(t.id)).length}）`;active.append(heading);
  const retained=document.createElement('details');retained.id='retainedDesigns';
  const summary=document.createElement('summary');summary.textContent=`未加入組立的設計（${tabs.filter(t=>!includedIds.has(t.id)).length}）`;summary.style.cssText='cursor:pointer;padding:12px 0;';retained.append(summary);
  const hint=document.createElement('p');hint.textContent='這些圖稿仍保存在作品中，不會出現在組立模型，也不參與組立模擬。';retained.append(hint);
  list.append(active,retained);
  retained.open=inDesign();
  if(!includedIds.size){const empty=document.createElement('p');empty.textContent='目前組立沒有設計。可展開下方清單加入。';active.append(empty);}
  for(const tab of tabs){
    const row=document.createElement('div');row.style.cssText='display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:8px 0;';
    row.dataset.designId=tab.id;
    row.style.borderBottom='1px solid #e2e8ef';row.style.paddingBottom='8px';
    const label=document.createElement('b');label.textContent=tab.label;label.style.cssText='flex-basis:100%;overflow-wrap:anywhere;';row.append(label);
    const status=document.createElement('small');status.textContent=closedDesignTabs.has(tab.id)?'編輯分頁已關閉':'編輯分頁開啟中';status.style.cssText='flex-basis:100%;color:var(--t2);';row.append(status);
    const open=document.createElement('button');open.textContent=closedDesignTabs.has(tab.id)?'重新開啟編輯':'編輯';open.style.cssText='min-height:44px;flex-shrink:0;';open.onclick=async()=>{document.getElementById('designListDialog').close();await bench.setMode('design');setDesignFocus(tab.id);};row.append(open);
    const included=includedIds.has(tab.id);
    const member=document.createElement('button');member.textContent=included?'從組立移除':'加入組立';member.style.cssText='min-height:44px;flex-shrink:0;';member.onclick=()=>{document.getElementById('designListDialog').close();requestAssemblyMembership(tab.id,!included);};row.append(member);
    const close=document.createElement('button');close.textContent='關閉設計…';close.style.minHeight='44px';close.onclick=()=>{document.getElementById('designListDialog').close();closeDesignTab(tab.id);};row.append(close);
    const remove=document.createElement('button');remove.textContent='刪除設計';remove.style.cssText='min-height:44px;flex-shrink:0;';remove.disabled=!!S.modules.find(m=>m.id===tab.id)?.mount || S.modules.some(m=>m.mount?.to?.module===tab.id);remove.title=remove.disabled?'已有組立連接，請先到組立台拆下':'刪除資料（可復原）';remove.onclick=()=>{deleteDesign(tab.id);openDesignList();};
    const more=document.createElement('details'),summary=document.createElement('summary');summary.textContent='更多';summary.style.cssText='min-height:44px;line-height:44px;cursor:pointer;';more.append(summary,remove);row.append(more);(included?active:retained).append(row);
  }
  retained.hidden=!tabs.some(t=>!includedIds.has(t.id));
  const dialog=document.getElementById('designListDialog');if(!dialog.open)dialog.showModal();
}
function requestAssemblyMembership(id,include){
  if(bench.inCandidate?.()){transient('請先確認或取消接合預覽');return;}
  if(!include&&S.modules.find(m=>m.id===id)?.designInstance){
    if(S.modules.find(m=>m.id===id).mount||S.modules.some(m=>m.mount?.to?.module===id)){transient('請先拆下此用件及它承接的零件，再移除');return;}
    unloadDesigns([id]);transient('已移除此用件，原設計保留；可按復原');return;
  }
  const result=changeAssemblyMembership(S.comps,S.modules,S.topo,id,include);if(!result.ok){transient(result.reason);return;}
  pause();
  const commit=()=>{pushUndo();S.topo.assemblyMembers=result.members;if(include)result.affected.forEach(key=>closedAssemblies.delete(key));bench.workReplaced();rebuild();draw();transient(include?'已加入組立':'已從組立移除，設計仍保留');};
  if(include){commit();return;}
  const before=snapshotStr();
  const dialog=document.createElement('dialog');dialog.id='assemblyMembershipDialog';dialog.style.cssText='width:min(420px,calc(100vw - 64px));border:1px solid var(--l2);border-radius:var(--r);padding:20px;';
  const title=document.createElement('h3');title.textContent='從目前組立移除';
  const note=document.createElement('p');const tabs=designTabs(S.comps,S.modules,focusOpts());note.textContent='移除：'+result.affected.map(key=>tabs.find(t=>t.id===key)?.label||key).join('、')+'。退出組立畫面、模擬與檢查；設計與內部接合保留，可重新加入或復原。';
  const cancel=document.createElement('button');cancel.textContent='取消';cancel.style.minHeight='44px';cancel.onclick=()=>dialog.close();
  const confirm=document.createElement('button');confirm.textContent='確認移除';confirm.style.minHeight='44px';confirm.onclick=()=>{if(snapshotStr()!==before){transient('作品已變更，請重新選取');dialog.close();return;}dialog.close();commit();};
  dialog.append(title,note,cancel,confirm);dialog.addEventListener('close',()=>dialog.remove(),{once:true});document.body.append(dialog);dialog.showModal();
}
function deleteDesign(id) {
  if(hasDesignInstances(id)){transient('組立仍使用這份設計，請先移除它的用件再刪除設計');return;}
  const tab = designTabs(S.comps, S.modules, focusOpts()).find(t => t.id === id);
  if (!tab) return;
  const mod = S.modules.find(m => m.id === id);
  if (mod?.mount || S.modules.some(m => m.mount?.to?.module === id)) {
    transient('⚠ 這組設計已有組立連接。請先到組立台拆下它與相連模組，再刪除；其他設計不會被連帶刪除。', 6000);   // 提示不是確認：走訊息帶，不開對話框
    return;
  }
  if (!window.confirm(`刪除「${tab.label}」及其 ${tab.count} 個零件？其他設計會保留，可按復原還原。`)) return;
  unloadDesigns([id]);
}
// 共用卸載入口：確認後一次復原，僅移除指定設計；不碰磁碟上的原始檔案。
function unloadDesigns(ids) {
  if(S.modules.some(m=>m.designInstance&&ids.includes(m.designInstance.sourceId)&&!ids.includes(m.id))){transient('此設計仍有共用的組立用件，請先移除那些用件');return;}
  pause(); pushUndo();
  bench.workReplaced();
  const targets=new Set(ids);
  const removed = new Set(ids.flatMap(id=>compsInFocus(S.comps, S.modules, id)));
  const remaining = S.comps.filter(c => !removed.has(c));
  const retainedParams = new Set(remaining.flatMap(c => ownedParamKeys(c)));
  removed.forEach(c => dropLiftState(S.comps, S.topo.params, c.id));
  removed.forEach(c => ownedParamKeys(c).forEach(k => { if (!retainedParams.has(k)) delete S.topo.params[k]; }));
  S.comps = remaining;
  S.modules = S.modules.filter(m => !targets.has(m.id));
  S.topo.assemblyMembers=(S.topo.assemblyMembers || []).filter(key=>!targets.has(key));
  ids.forEach(id=>{closedDesignTabs.delete(id);closedAssemblies.delete(id);});
  if(targets.has(ROOT_TAB))S.topo.rootDesignName='';
  if(!S.comps.length&&!S.modules.length){S.topo.params={theta:0};if(!S.topo.robot)S.topo.projectName='';}
  const points = pointIdsOf(remaining);
  S.topo.tracePoints = (S.topo.tracePoints || []).filter(p => points.has(p));
  if (!points.has(S.topo.tracePoint)) S.topo.tracePoint = '';
  if (!points.has(S.topo.referencePoint)) S.topo.referencePoint = '';
  knownCompIds = new Set(remaining.map(c => c.id));
  S.designFocus = resolveFocus(S.comps, S.modules, S.designFocus);
  clearSelectionAndEditors();
  rebuild(); setDesignFocus(S.designFocus);if(!inDesign())draw();
}
// M2：接合面工具。啟動時舞台只接受點目標與平移／縮放（見 mate-tool.js）；換分頁、切模式、開始畫圖、載入／清空都會關掉。
const mateTool = createMateTool({
  scheduleAutosave,
  svg, module: focusModule, points: () => lastFullPts, pushUndo, rebuild, draw, transient, pause,
  clearSelection: clearSelectionAndEditors, fit: () => fitForMate(),
  busy: () => !!(S.drawingLink || S.drawingTriangle || S.drawingPolygon || S.placingMotor || S.pickBars || S.dragShape)
});
function fitForMate() {   // 置中時多留箭頭的位置：箭頭是固定畫面大小，邊界換成世界 mm 要隨縮放重算幾次
  const b = currentBounds();
  if (!b) { fitView(); return; }
  let pad = 0;
  for (let i = 0; i < 3; i++) {
    View.fit({ minX: b.minX - 24 - pad, maxX: b.maxX + 24 + pad, minY: b.minY - 24 - pad, maxY: b.maxY + 24 + pad }, visibleUserRect(svg));
    pad = (mateTool.reach() + 6) / (View.getScale() * (svg.getScreenCTM()?.a || 1));
  }
  draw();
}
const designTabsUi = createDesignTabs({
  el: () => document.getElementById('designTabs'),
  tabs: () => {closedDesignTabs.delete(S.designFocus);return designTabs(S.comps, S.modules, focusOpts()).filter(t=>!closedDesignTabs.has(t.id));},
  focus: () => S.designFocus,
  active: inDesign,
  onFocus: id => setDesignFocus(id),
  onClose: closeDesignTab,
  onList: openDesignList,
  onRename: renameDesign,
  onNew: newDesign
});
function setViewPlane(id) {
  if (inDesign()) {
    // 設計模式沒有「平面」切換，只有分頁：進入某直角模組的平面＝聚焦那個模組；回主視圖＝聚焦它的宿主。
    const mod = focusModule();
    const host = mod && mod.mount && (mod.mount.orient || mod.mount.face) ? mod.mount.to.module : null;
    setDesignFocus(id || host || S.designFocus);
    return;
  }
  const next = id || null;
  S.viewPlane = next;
  validateViewPlane();
  // 選取的零件若不在新平面就取消選取，避免面板指著看不到的零件。
  const selMod = selectionModule(S.comps, { linkId: S.selectedLinkId, triangleId: S.selectedTriangleId, sliderId: S.selectedSliderId, gearId: S.selectedGearId, nodeId: S.selectedNodeId });
  const hasSel = S.selectedLinkId || S.selectedTriangleId || S.selectedSliderId || S.selectedGearId || S.selectedNodeId;
  if (hasSel && planeOf(S.comps, S.modules, selMod) !== S.viewPlane) clearSelectionAndEditors();
  draw();
  fitView();
}
// 目前視圖要畫的側影帶。compute(P) 以點表 P 重算多邊形（播放每幀更新用）；無法算出回 null。
function viewBands(pts) {
  const bands = [];
  if (!pts || !hasOrthogonalModules() || inDesign()) return bands;   // 設計模式只畫焦點分頁，不畫側影帶
  S.modules.forEach(M => {
    const orient = M.mount && M.mount.orient;
    if (!orient) return;
    const hostId = M.mount.to.module;
    if (planeOf(S.comps, S.modules, hostId) === S.viewPlane) {
      // 主視圖（或宿主所在平面）：子模組投影成一條帶。
      const compute = P => orthogonalBand(S.comps, S.modules, M.id, P, ORTHO_STACK_MM, S.topo.params, { asm: S.assembly, joint: jointSettingsNow() });
      const polygon = compute(pts);
      if (polygon) bands.push({ kind: 'child', id: M.id, label: `${M.name}（側影）`, polygon, compute, target: M.id });
    } else if (S.viewPlane === M.id) {
      // 子視圖：宿主在子平面裡畫成側影帶，點它回宿主平面。
      const host = S.modules.find(m => m.id === hostId);
      // C1：宿主邊可以是桿、三角板的邊或機架板的邊
      const hostEdge = orthogonalHostEdge(S.comps, S.modules, M.mount, pts, S.topo.params, { asm: S.assembly, joint: jointSettingsNow() });
      if (!hostEdge) return;
      const output = host && (host.outputs || []).find(o => o.id === M.mount.to.output);
      const edgeName = output ? output.name : (hostEdge.compId || '機架');
      const off = Number.isFinite(orient.offsetMm) ? orient.offsetMm : 0;   // 子模組沿邊滑動後，邊中點在 s = -off
      const standing = orient.edge === 'child';   // D3：子模組立在宿主板面上：宿主的板身在站立邊線下方（t∈[-板厚, 0]）
      const t0 = orient.side === -1 ? 0 : -HOST_BAND_MM, t1 = orient.side === -1 ? HOST_BAND_MM : 0;
      const compute = P => {
        const f = orthogonalFrame(S.comps, S.modules, M.id, P, S.topo.params, { asm: S.assembly, joint: jointSettingsNow() });
        const he = orthogonalHostEdge(S.comps, S.modules, M.mount, P, S.topo.params, { asm: S.assembly, joint: jointSettingsNow() });
        if (!f || !he) return null;
        const half = Math.hypot(he.b.x - he.a.x, he.b.y - he.a.y) / 2;
        const at = (sv, tv) => ({ x: f.base.x + sv * f.e.x + tv * f.f.x, y: f.base.y + sv * f.e.y + tv * f.f.y });
        if (standing) {
          const sgn = (f.d.x * he.d.x + f.d.y * he.d.y) >= 0 ? 1 : -1;   // face -1 時子模組的 e 與宿主邊方向相反
          const c = -off * sgn, T = hostPlateThickness(S.comps, he);
          return [at(c - half, -T), at(c + half, -T), at(c + half, 0), at(c - half, 0)];
        }
        return [at(-off - half, t0), at(-off + half, t0), at(-off + half, t1), at(-off - half, t1)];
      };
      const polygon = compute(pts);
      if (polygon) bands.push({ kind: 'host', id: M.id, label: `${host.name}・${edgeName}（側影）`, polygon, compute, target: planeOf(S.comps, S.modules, hostId) });
    }
  });
  return bands;
}
function drawBands(pts) {
  const bands = viewBands(pts);
  if (!bands.length) return;
  const layer = document.createElementNS(SVG_NS, 'g');
  layer.setAttribute('data-ortho-layer', '1');
  const defs = document.createElementNS(SVG_NS, 'defs');
  const pat = document.createElementNS(SVG_NS, 'pattern');
  pat.setAttribute('id', 'orthoHatch'); pat.setAttribute('width', 7); pat.setAttribute('height', 7);
  pat.setAttribute('patternUnits', 'userSpaceOnUse'); pat.setAttribute('patternTransform', 'rotate(45)');
  const bg = document.createElementNS(SVG_NS, 'rect');
  bg.setAttribute('width', 7); bg.setAttribute('height', 7); bg.setAttribute('fill', '#8e44ad'); bg.setAttribute('fill-opacity', 0.1);
  const ln = document.createElementNS(SVG_NS, 'line');
  ln.setAttribute('x1', 0); ln.setAttribute('y1', 0); ln.setAttribute('x2', 0); ln.setAttribute('y2', 7);
  ln.setAttribute('stroke', '#8e44ad'); ln.setAttribute('stroke-opacity', 0.55); ln.setAttribute('stroke-width', 2);
  pat.appendChild(bg); pat.appendChild(ln); defs.appendChild(pat); layer.appendChild(defs);
  bands.forEach(band => {
    const g = document.createElementNS(SVG_NS, 'g');
    const poly = document.createElementNS(SVG_NS, 'polygon');
    poly.setAttribute(band.kind === 'child' ? 'data-ortho-band' : 'data-ortho-host-band', band.id);
    poly.setAttribute('fill', 'url(#orthoHatch)'); poly.setAttribute('stroke', '#8e44ad');
    poly.setAttribute('stroke-width', 1.8); poly.setAttribute('stroke-dasharray', '6 4');
    poly.style.cursor = 'pointer';
    // 加寬的透明命中區（畫在可見多邊形之下）：薄帶也點得到。
    const hit = document.createElementNS(SVG_NS, 'polygon');
    hit.setAttribute('fill', 'transparent'); hit.setAttribute('stroke', 'transparent');
    hit.setAttribute('stroke-width', 14); hit.setAttribute('stroke-linejoin', 'round');
    hit.style.cursor = 'pointer'; hit.style.pointerEvents = 'all';
    [hit, poly].forEach(el => {
      el.addEventListener('pointerdown', e => e.stopPropagation());   // 不要被當成點背景而取消選取
      el.addEventListener('click', e => { e.stopPropagation(); setViewPlane(band.target); });
    });
    const title = document.createElementNS(SVG_NS, 'title');
    title.textContent = band.kind === 'child' ? `${band.label}：點一下進入此模組的平面（正視）` : `${band.label}：點一下回到宿主平面`;
    poly.appendChild(title);
    const text = document.createElementNS(SVG_NS, 'text');
    text.setAttribute('text-anchor', 'middle'); text.setAttribute('font-size', 12); text.setAttribute('font-weight', 700);
    text.setAttribute('fill', '#6c3483'); text.setAttribute('stroke', '#fff'); text.setAttribute('stroke-width', 3);
    text.setAttribute('paint-order', 'stroke'); text.style.pointerEvents = 'none';
    text.textContent = band.label;
    g.appendChild(hit); g.appendChild(poly); g.appendChild(text); layer.appendChild(g);
    const update = P => {
      const polygon = band.compute(P);
      g.style.display = polygon ? '' : 'none';
      if (!polygon) return;
      const ptsAttr = polygon.map(q => `${TX(q.x)},${TY(q.y)}`).join(' ');
      poly.setAttribute('points', ptsAttr); hit.setAttribute('points', ptsAttr);
      const cx = polygon.reduce((a, q) => a + q.x, 0) / polygon.length;
      // 標籤放在帶子下緣之外（畫面座標），不遮住斜線。
      text.setAttribute('x', TX(cx)); text.setAttribute('y', Math.max(...polygon.map(q => TY(q.y))) + 15);
    };
    update(pts); frameUpdaters.push(update);
  });
  svg.appendChild(layer);
}
const isHiddenSliderRailPoint = (id) => Model.isHiddenSliderRailPoint(S.comps, id);
const isBoxReference = (id) => S.comps.some(c=>c.boxPanel&&(c.p1?.id===id||c.p2?.id===id)||c.wheelWidthMm!==undefined&&c.p2?.id===id);
const isSliderMountPoint = (id) => Model.isSliderMountPoint(S.comps, id);
const sliderMountInfo = (id) => Model.sliderMountInfo(S.comps, id);
// 以「世界座標 world」為中心，找畫面上最近的接點（排除 exclude），門檻 maxDist。
const nearestDisplayToPoint = (world, exclude = [], maxDist = snapWorld()) => {
  const m = displayCoords();
  let best = null, bestD = maxDist,gear=null,gearD=maxDist;
  for (const id in m) {
    if (isHiddenSliderRailPoint(id) || isBoxReference(id)) continue;
    if (exclude.includes(id)) continue;
    const d = Math.hypot(m[id].x - world.x, m[id].y - world.y);
    if(d<gearD&&S.comps.some(c=>c.type==='gear'&&c.holes?.some(h=>h.id===id))){gearD=d;gear=id;}
    if (d < bestD) { bestD = d; best = id; }
  }
  return gear||best;
};
// 找最接近「某接點目前畫面位置」的另一個接點（拖曳吸附用）。
// 有模組時候選逐一比對：跨模組（D2）的候選要略過，不能只檢查最終挑到的那個。
const nearestDisplayTo = (id, exclude = [], world = null) => {
  const m = displayCoords();
  const d = world || m[id];
  if (!d) return null;
  const maxDist = snapWorld();
  const excludeSet = [id, ...exclude];
  const own=new Set(Model.pointRefs(S.comps,id).map(r=>r.comp));
  let best = null, bestD = maxDist,gear=null,gearD=maxDist;
  for (const cid in m) {
    if (isHiddenSliderRailPoint(cid) || isBoxReference(cid)) continue;
    if (excludeSet.includes(cid)) continue;
    if(Model.pointRefs(S.comps,cid).some(r=>own.has(r.comp)))continue;
    if (S.modules.length && !canMergePoints(S.comps, id, cid)) continue;
    const dist = Math.hypot(m[cid].x - d.x, m[cid].y - d.y);
    if(dist<gearD&&S.comps.some(c=>c.type==='gear'&&c.holes?.some(h=>h.id===cid))){gearD=dist;gear=cid;}
    if (dist < bestD) { bestD = dist; best = cid; }
  }
  return gear||best;
};
// 若 id 是某根「馬達輸入桿」的動端（非馬達中心那頭），回那根桿；否則 null。
const inputCrankMovingEnd = (id) => S.comps.find(c =>
  c.type === 'bar' && c.isInput && c.p1 && c.p2 &&
  ((c.p1.id === id && !c.p1.physicalMotor && c.p2.physicalMotor) ||
   (c.p2.id === id && !c.p2.physicalMotor && c.p1.physicalMotor))) || null;
// 拖曳試動：見 drive-drag.js
let driveDrag=null;
const driveHost={hasDrive:()=>hasDriveSource(),displayCoords,pointCoords,updateMotorSwitcher,range:()=>inputRockRange(),seed:()=>lastSolved,
  solveAt:(a,seed)=>{const sc=simulationScope(),p={thetaDeg:a,motorAngles:{...motorAnglesNow(),[String(S.activeMotor)]:a},_prevPoints:seed};return sc.assembly?solveAssembly(sc.assembly,p):solveTopology(sc.compiled,p);},
  setTheta:t=>{S.theta=t;S.topo.params.theta=t;const el=document.getElementById('thetaVal');if(el)el.textContent=angleLabel(t);}};
const loadDrive=()=>import('./drive-drag.js').then(m=>driveDrag=m),drive=(f,...a)=>driveDrag?driveDrag[f](driveHost,...a):(loadDrive(),false);
const rotateInputCrankToPoint=(bar,target)=>drive('rotateCrankTo',bar,target);
const drivePointTo=(id,w)=>typeof id==='string'&&drive('pullTip',id,w)?'tip':hasDriveSource()&&(id.call||!pointIsGround(id))&&drive('driveTo',id.call?id:p=>p[id],w);
const updatePointCoordsById = (id, x, y) => Model.updatePointCoordsById(S.comps, id, x, y);
const freezePointAtDisplay = (id) => Model.freezePointAtDisplay(S.comps, S.compiled, S.theta, id, motorAnglesNow());
const movePointById = (id, dx, dy) => Model.movePointById(S.comps, id, dx, dy);
const snapFrameCoord = (v) => Model.snapFrameCoord(v, LEGO_STEP);
const snapFramePoint = (p) => ({ x: snapFrameCoord(p.x), y: snapFrameCoord(p.y) });
// 固定孔永遠吸附 8 mm 世界格（G4a）：整組平移時以第一個固定孔對格，其餘剛性跟隨，不扭曲機架形狀。
const snapFrameNodesToGrid = () => {
  const ids = [...frameNodeIds()], first = ids.map(id => pointCoords()[id]).find(Boolean);
  if (first) ids.forEach(id => movePointById(id, snapFrameCoord(first.x) - first.x, snapFrameCoord(first.y) - first.y));
};
const pointIsGround = (id) => Model.pointIsGround(S.comps, id);
const pointIsRackHole = id => S.comps.some(c => c.type === 'rack' && Array.isArray(c.holes) && c.holes.some(h => h.id === id));
const removeMotorAtPoint = (id) => Model.removeMotorAtPoint(S.comps, id);
const removeAnchorsAtPoint = (id) => { S.comps = Model.removeAnchorsAtPoint(S.comps, id); };
const setPointType = (id, type) => Model.setPointType(S.comps, id, type);
const roleLabel = (id) => Model.roleLabel(S.comps, id);
const hasPoint = (id) => Model.hasPoint(S.comps, id);
// 普通孔只由插銷工具接合；拖曳負責姿態，動力輸出保留專用安裝。
const recomputeLengths = () => Model.recomputeLengths(S.comps, S.topo);
const fixedLinkFor = (id) => Model.fixedLinkFor(S.comps, id);
const freeLinkForPoint = (id) => Model.freeLinkForPoint(S.comps, id);
const freeTriangleForPoint = (id) => Model.freeTriangleForPoint(S.comps, id);
const pinnedTriangleForPoint = (id) => Model.pinnedTriangleForPoint(S.comps, id);
const lockedTriangleVertex = (id) => Model.lockedTriangleVertex(S.comps, id);
const solvePinnedConstraints = (id, target) => Model.solvePinnedConstraints(S.comps, S.topo, id, target);
const isFreeLink = (c) => Model.isFreeLink(S.comps, c);
const barsAtNode = (nodeId) => Model.barsAtNode(S.comps, nodeId);
const pointUseCount = (id) => Model.pointUseCount(S.comps, id);

// ---- 齒輪 / 齒條域：邏輯抽到 ./gear-editor.js，這裡注入 app 能力並把常用函式綁回原名 ----
const gearEditor = createGearEditor({
  pushUndo, pause, rebuild, draw, renderFrame, transient, scheduleAutosave,
  cancelMotorMode: (...a) => cancelMotorMode(...a),   // 延遲取用：motorTools 在下方才建立
  exitDrawTools: () => { Tools.exitDrawLink(); Tools.exitDrawTriangle(); Tools.exitDrawPolygon(); },
  openMobileEditPanel,
  hideEditorPanels: () => {
    document.getElementById('lenEditor').style.display = 'none';
    document.getElementById('roleEditor').style.display = 'none';
    document.getElementById('servoEditor').style.display = 'none';
    document.getElementById('strokeEditor').style.display = 'none';
    S.selectedSprocketId = null;
    const sprocketPanel = document.getElementById('sprocketEditor');
    if (sprocketPanel) sprocketPanel.style.display = 'none';
  },
  snapshotStr, updateUndoBtn, recordManualTrace,
  worldFromEvent, mobilePrompt, pointCoords, updatePointCoordsById, pointIsGround
});
const { gearById, gearMeshChain, gearMeshOff, syncGearMeshAnchoredAt, selectGear, deselectGear: deselectGearOnly, startGearManualRotate,
        rackBodyHeight, rackPinionThetaRange,
        addGearPair, addRackPinion, toggleRackOrientation,
        changeGearModule, changeGearTeeth, changeGearPinRadius, changeGearPinHoleDiameter,
        changeRackLength, changeRackBodyHeight, changeRackSlotLength, changeRackSlotWidth } = gearEditor;
// 取消齒輪選取時一併收掉鏈輪面板（鏈輪的選取與面板在 chain-editor.js，第一次用才載入）。
function deselectGear() {
  deselectGearOnly();
  if (S.selectedSprocketId) {
    S.selectedSprocketId = null;
    const panel = document.getElementById('sprocketEditor');
    if (panel) panel.style.display = 'none';
  }
}

// ---- 鏈輪＋鏈條域：./chain-editor.js 第一次用到才動態載入，不佔啟動時的 JS ----
let chainEditor = null, chainEditorLoading = null;
function withChainEditor(fn) {
  if (chainEditor) return fn(chainEditor);
  chainEditorLoading ||= import('./chain-editor.js').then(({ createChainEditor }) => {
    chainEditor = createChainEditor({
      svg, pushUndo, pause, rebuild, draw, setBanner, clearBanner, promptText, notify: transient,
      cancelMotorMode: (...a) => cancelMotorMode(...a),
      exitDrawTools: () => { Tools.exitDrawLink(); Tools.exitDrawTriangle(); Tools.exitDrawPolygon(); },
      deselectLink, openMobileEditPanel, closeMobileEditPanel,
      hideEditorPanels: () => {
        ['lenEditor', 'roleEditor', 'servoEditor', 'strokeEditor'].forEach(id => { const el = document.getElementById(id); if (el) el.style.display = 'none'; });
      },
      worldFromEvent, pointCoords, displayCoords: () => displayCoords(), nearestDisplayToPoint,
      projectWorld: { scale: () => View.getScale(), point: p => ({ x: TX(p.x), y: TY(p.y) }) },
      fitView: () => fitView()
    });
    return chainEditor;
  }).catch(error => { chainEditorLoading = null; throw error; });
  return chainEditorLoading.then(fn);
}
const startChainDrive = () => { if (S.mode !== 'design') return; withChainEditor(ed => ed.start()); };
const changeSprocketTeeth = delta => withChainEditor(ed => ed.changeTeeth(delta));
const setSprocketTeeth = raw => withChainEditor(ed => ed.setTeeth(raw));
const alignChain = () => withChainEditor(ed => ed.align());
const nudgeChain = d => withChainEditor(ed => ed.nudge(d));
const deleteSprocketDrive = () => withChainEditor(ed => ed.deleteDrive());
const selectSprocket = id => { if (ensureModuleHome(compModuleId(id))) return; withChainEditor(ed => ed.selectSprocket(id)); };

// ---- 滑軌域：邏輯抽到 ./slider-editor.js，同樣注入 app 能力並綁回原名 ----
const sliderEditor = createSliderEditor({
  pushUndo, rebuild, draw, pause, notify: transient,
  cancelMotorMode: (...a) => cancelMotorMode(...a),   // 延遲取用：motorTools 在下方才建立
  deselectGear, openMobileEditPanel,
  updatePointCoordsById, roundMm,
  renderLenEditor: Panels.renderLenEditor, setLenButtonTitles: Panels.setLenButtonTitles,
  updatePlateShapeControls: (comp) => updatePlateShapeControls(comp)
});
const { syncSliderGeometries, selectSlider, setSliderDetailRows,
        railLength, sliderBodyLength, sliderTravelStart, sliderTravelEnd,
        sliderProjectedDistance, normalizeSliderRange, changeRailLen,
        changeSliderBodyLen, changeSliderCarrierLen, changeSliderRailOffset,
        changeSliderTravelStart, changeSliderTravelEnd, toggleSliderBase, flipSlider } = sliderEditor;

// ---- 動力來源域：邏輯抽到 ./motor-tools.js（放置 / 指派輸入 / 型號查詢 / 有限行程）----
const motorTools = createMotorTools({
  svg, pushUndo, pause, rebuild, draw, setBanner, clearBanner, promptText,
  exitDrawTools: () => { Tools.exitDrawLink(); Tools.exitDrawTriangle(); Tools.exitDrawPolygon(); },
  deselectLink, openMobileEditPanel, updateRoleEditor: Panels.updateRoleEditor,
  barsAtNode, pointIsGround, pointUseCount, freezePointAtDisplay, setPointType,
  gearById, gearMeshChain, selectGear, rackPinionThetaRange,
  sliderProjectedDistance, railLength, sliderTravelStart, sliderTravelEnd
});
const { cancelMotorMode, placeMotor: placeLegacyMotor, handleMotorOnNode, tryPickBar,
        driveBarAt, driveSliderAt, driveGearAt,
        motorBarForCenter, motorTypeForCenter, inputRockRange: baseInputRockRange, setMotorWorldMount, setMotorOrientation, toggleMotorReverse } = motorTools;

function placeMotor() {
  if(S.pendingMotorType==='linear'){placeLegacyMotor();return;}
  configureMotorMount();
}
let motorInstallationLoading=false;
async function configureMotorMount(nodeId=null,initialOutputId='') {
  if(S.mode!=='design'||motorInstallationLoading)return;
  pause();cancelMotorMode();
  Tools.exitDrawLink();Tools.exitDrawTriangle();Tools.exitDrawPolygon();
  const scoped=viewComps(),existing=scoped.find(c=>
    ((c.type==='bar'||c.type==='triangle')&&c.isInput&&(c.motorMount?.center===nodeId||[c.p1,c.p2,c.p3,...(c.holes||[]),...(c.standardBlank?.mountHoles||[])].some(p=>p?.id===nodeId&&p.physicalMotor)))||
    (['gear','motor'].includes(c.type)&&c.p1?.id===nodeId&&c.p1.physicalMotor));
  const before=snapshotStr(),focus=S.designFocus,ids=new Set(scoped.map(c=>c.id));
  let openMotorInstallation;
  motorInstallationLoading=true;
  try { ({openMotorInstallation}=await import('./actuator-install-ui.js')); }
  catch { transient('安裝介面載入失敗，請再試一次。');return; }
  finally { motorInstallationLoading=false; }
  if(S.mode!=='design'||snapshotStr()!==before||S.designFocus!==focus){transient('作品已變更，請重新選擇安裝。');return;}
  openMotorInstallation({stage:svg,redraw:draw,source:{comps:scoped,params:S.topo.params,fabrication:S.fabrication,counter:S.counter,moduleId:focus==='#root'?null:focus},points:displayCoords(),
    review:(plan,notify)=>{if(S.mode!=='design'||S.designFocus!==focus||snapshotStr()!==before){notify('作品已變更，請重新開啟安裝。');return false;}const candidate=mountingCandidate(JSON.parse(before),plan,scoped);const order=new Map(JSON.parse(before).comps.map((c,i)=>[c.id,i]));candidate.comps.sort((a,b)=>(order.get(a.id)??Infinity)-(order.get(b.id)??Infinity));const holes=planActuatorPlateHoles(candidate,{assembly:true});if(!holes.ok&&!plan.release){notify(holes.message);return false;}if(holes.ok)candidate.comps=holes.comps;if(!confirmMountingChange(JSON.parse(before),candidate,{notify}))return false;plan.fullWork=candidate;return true;},
    motion:{thetaDeg:S.theta,motorAngles:motorAnglesNow()},type:S.pendingMotorType,
    existingId:existing?.id,initialOutputId,motorId:nextMotorId(),confirm:plan=>{
      if(S.mode!=='design'||snapshotStr()!==before||S.designFocus!==focus)return false;
      if(!plan.fullWork)return false;
      pushUndo();S.comps=plan.fullWork.comps;S.topo.params=plan.fullWork.params;S.counter=Math.max(S.counter,Store.highestIdNum(S.comps));
      if(plan.fabrication)Settings.applyFabricationProfile(plan.fabrication);
      activateMotor(plan.motor,plan.angle);S.selectedNodeId=plan.center;S.selectedLinkId=null;S.selectedTriangleId=null;deselectGear();
      rebuild();draw();Panels.updateRoleEditor();openMobileEditPanel();scheduleAutosave();if(plan.fabricationNote)transient(`${plan.fabricationNote}；可復原。`);return true;
    }});
}
gripperController = createGripperController({
  getComps: () => S.comps,
  getParams: () => S.topo.params,
  rebuild,
  draw,
  pause,
  pushUndo,
  fitView,
  isEditing: () => Boolean(!simulationScope().wholeWork || view3DActive || S.selectedLinkId || S.selectedTriangleId || S.selectedSliderId || S.selectedGearId || S.selectedNodeId),
  setPose: (theta, motor) => {
    if (String(S.activeMotor) !== String(motor)) activateMotor(motor, theta);
    else S.theta = theta;
    S.topo.params.theta = theta;
    document.getElementById('thetaVal').textContent = angleLabel(theta);
    draw();
  },
  getSnapshot: () => Store.toSnapshot(S.comps, S.topo, S.counter, motorSnapshotState()),
  applySnapshot: snapshot => applySnapshot(Store.normalizeSnapshot(snapshot), { source: 'gripper-operation' }),
  notify: transient
});
parallelLiftController = createParallelLiftController({
  getSnapshot: () => Store.toSnapshot(S.comps, S.topo, S.counter, motorSnapshotState()),
  applySnapshot: snapshot => applySnapshot(Store.normalizeSnapshot(snapshot), { source: 'parallel-lift-operation' }),
  pause, draw, fitView,
  isEditing: () => Boolean(!simulationScope().wholeWork || view3DActive || S.selectedLinkId || S.selectedTriangleId || S.selectedSliderId || S.selectedGearId || S.selectedNodeId),
  setPose: theta => { activateMotor('1', theta); S.topo.params.theta = theta; document.getElementById('thetaVal').textContent = angleLabel(theta); draw(); }
});
tippingBucketOperations = createTippingBucketOperationSession({
  getSnapshot: () => Store.toSnapshot(S.comps, S.topo, S.counter, motorSnapshotState()),
  applySnapshot: snapshot => applySnapshot(Store.normalizeSnapshot(snapshot), { source: 'tipping-bucket-operation' })
});
const inputRockRange = () => scopedAssemblyTask()?.plan?.range || (taskApplies(parallelLiftController) ? parallelLiftController.range() : taskApplies(gripperController)
  ? gripperController.range()
  : baseInputRockRange(simulationScope().comps));
const gripperObject = createGripperObject({
  svg, project: p => ({ x: TX(p.x), y: TY(p.y) }), worldFromEvent,
  getReference: () => taskApplies(gripperController) ? gripperController.reference() : null, getComps: () => S.comps,
  isEditing: () => Boolean(S.selectedLinkId || S.selectedTriangleId || S.selectedSliderId || S.selectedGearId || S.selectedNodeId || S.drawingLink || S.drawingTriangle || S.drawingPolygon),
  previewWidth: value => gripperController.previewWidth(value), commitWidth: value => gripperController.commitWidth(value),
  cancelPreview: () => gripperController.cancelPreview(), pause
});

// ---- 三點桿 / 板件域：邏輯抽到 ./plate-editor.js（Panels / plate-geometry 由該模組自行 import）----
const plateEditor = createPlateEditor({
  svg, pushUndo, pause, rebuild, draw, cancelMotorMode, deselectGear, openMobileEditPanel,
  setSliderDetailRows, setBanner, snapLego, worldFromEvent, pointCoords, updatePointCoordsById
});
const { selectTriangle, startShapeDrag, deleteShapeVertex, updatePlateShapeControls,
        setTriangleShapeMode, addTriangleOutlinePoint,
        triParamFor, setTriSide, changeTriSide } = plateEditor;
const memberEditor = createMemberEditor({
  validateCandidate: draft => {
    // An intentionally detached syringe cannot constrain a member being edited.
    const ids=new Set(viewComps().map(c=>c.id)),comps=draft.comps.filter(c=>ids.has(c.id)&&!(c.type==='syringe'&&!c.b?.componentId&&c.b?.position));
    try{
      const solved=solveTopology(compileTopology(comps,{...S.topo,params:{...draft.params}},new Set()),{thetaDeg:S.theta,motorAngles:motorAnglesNow()});
      return solved?.isValid===false ? resizeRefusal(solved) : '';
    }catch(e){return `孔距未修改：${e.message}`;}
  },
  resizeFusion: async (id,value) => {
    pause();const revision=snapshotStr();
    try {const {commitBarFusionResize}=await import('./bar-fusion-resize.js');
      commitBarFusionResize({S,id,value,revision,fingerprint:snapshotStr,positions:displayCoords,settings:Settings.exportSettings,comps:viewComps,pause,pushUndo,rebuild,draw,notify:transient});
    }catch(e){transient('合成尺寸未修改：'+e.message);draw();}
  },
  openMobileEditPanel,
  pause, pushUndo, rebuild, draw, reshapeTriangle: plateEditor.reshapeTriangle,
  updatePointCoordsById, notify: transient, holeDiameter: comp => memberHoleDiameter(comp, Settings.exportSettings())
});
let editingHandles=null;
const jawTipHandle = createJawTipHandle({ svg, project: p => ({ x: TX(p.x), y: TY(p.y) }), worldFromEvent,
  editor: memberEditor, getParams: () => S.topo.params });
// 馬達解除／軸心修復，按需載入。
const editApi=id=>({S,id,svg,fit:fitView,project:p=>({x:TX(p.x),y:TY(p.y)}),pause,pushUndo,rebuild,draw,notify:transient,save:scheduleAutosave,points:displayCoords,motion:{thetaDeg:S.theta,motorAngles:motorAnglesNow()}});
function motorRelease(action,id){return import('./motor-release.js').then(m=>m.run(action,{...editApi(id),refresh:()=>integrityHints('check')}));}
// 開檔檢查提示（I1／I3／I5）與其修復，按需載入。
function integrityHints(action,extra){return import('./integrity-hints.js').then(m=>m.run(action,{...editApi(),...extra}));}
// 狀態列點名「有一端沒接」時，指向的零件在畫布上標出來（同一個標示層）。
{const chip=document.getElementById('mechanismStatus'),mark=on=>integrityHints(on?'mark':'unmark',{issue:lastFrameIssue,comps:simulationScope().comps});
 for(const [a,on] of [['pointerenter',1],['focus',1],['pointerleave',0],['blur',0]])chip?.addEventListener(a,()=>mark(on));}
async function setMemberAsFrame(id=S.selectedTriangleId||S.selectedLinkId){
  if(!id||S.mode!=='design')return;
  pause();const revision=snapshotStr(),source={comps:structuredClone(viewComps()),params:{...S.topo.params},id,points:displayCoords(),motion:{thetaDeg:S.theta,motorAngles:motorAnglesNow()}};
  try{const {planMemberFrame}=await import('./member-frame.js');
    if(snapshotStr()!==revision){transient('作品已變更，請重新選取零件。');return;}
    const plan=planMemberFrame(source);if(!plan.ok){transient(plan.message);return plan;}if(plan.unchanged)return plan;
    const replacements=new Map(plan.comps.map(c=>[c.id,c]));
    if(!commitMountingEdit(S,d=>{d.comps=d.comps.map(c=>replacements.get(c.id)||c);},{pushUndo,notify:transient}))return;
    rebuild();draw();scheduleAutosave();transient('已設為機架：第一孔與第二孔已固定，可按復原還原。');return plan;
  }catch(e){transient('未設為機架：'+e.message);}
}
async function copyMember(mode) {
  const id=S.selectedTriangleId||S.selectedLinkId;
  if(!id || S.mode!=='design')return;
  pause();
  const revision=snapshotStr();
  const source={comps:S.comps,params:S.topo.params,modules:S.modules,counter:S.counter,id,positions:displayCoords(),settings:Settings.exportSettings()};
  try {
    const {openMemberCopy}=await import('./member-copy-dialog.js');
    if(snapshotStr()!==revision){transient('作品已變更，請重新選取零件。');return;}
    const {commitCopy}=await import('./member-copy.js');
    openMemberCopy({source,mode,onConfirm:plan=>{
      if(snapshotStr()!==revision)return '作品已變更，請取消後重新開啟。';
      // 規劃、一致性檢查、一次復原、一行回饋走共用編輯流程；副本寫入並重建後選取並置中。
      const rebuildAndSelect=()=>{
        rebuild();
        const c=S.comps.find(c=>c.id===plan.selectedId);
        if(c.type==='bar')selectLink(c.id);else selectTriangle(c.id);
        fitView();
      };
      return commitCopy({S,transient,pushUndo,pause,rebuild:rebuildAndSelect,draw},{id,mode:plan.mode,positions:source.positions,settings:source.settings});
    }});
  } catch(e) { console.error(e);transient('複製視窗載入失敗，請重試。'); }
}
let boxMakerDialog=null;
async function mountMemberToGear() {
  const id=S.selectedTriangleId||S.selectedLinkId;if(!id||S.mode!=='design')return;
  pause();const revision=snapshotStr(),source=JSON.parse(revision),positions=displayCoords();
  const motion={thetaDeg:S.theta,motorAngles:{...S.motorAngles,[String(S.activeMotor)]:S.theta}};
  try {
    const {openGearMemberMount,commitGearMemberMount}=await import('./gear-member-mount-ui.js');
    if(snapshotStr()!==revision){transient('作品已變更，請重新開啟安裝。');return;}
    openGearMemberMount({source,id,positions,motion,settings:Settings.exportSettings(),onConfirm:plan=>
      commitGearMemberMount({plan,revision,fingerprint:snapshotStr,pushUndo,apply:p=>{S.comps=p.comps;Object.assign(S.topo,p.references,{params:p.params});rebuild();draw();}})});
  } catch(e) {console.error(e);transient('安裝視窗載入失敗，尚未修改作品。');}
}
// 功能範例卡（js/blocks/start-gallery.js）：用到才載入，從「說明 → 功能範例」開啟，不自動跳出。
function openStartGallery(auto = false) {
  return import('./start-gallery.js').then(m => m.openStartGallery({ auto, requestExample, showAssembly: async () => { await bench.setMode(S.topo.assemblyMembers?.length > 1 ? 'bench' : 'design'); fitView(); }, hasWork: () => S.comps.length > 0 || S.modules.length > 0, startBar: () => window.blocks.openStandardBlank('bar') }))
    .catch(e => { console.error(e); transient('功能範例載入失敗，請重試。'); });
}
// 我的機器人（js/blocks/my-robot-ui.js）：功能清單與選機構；用到才載入。
const robotApi = { insert: id => moduleEditor.insertBuiltin(id), busy: () => bench.inCandidate(), notify: transient, pause, viewer: () => view3DActive ? viewer3D : null, model: () => lastShown, ranges: currentMotorRanges, redraw3D: push3D,
  // 模擬用：只換角度與姿態，不重建畫面。
  pose: angles => { for (const [id, a] of Object.entries(angles)) if (id === String(S.activeMotor)) S.theta = a; else S.motorAngles[id] = a; S.topo.params.theta = S.theta; renderFrame(); } };
const openRobot = (name, arg) => import('./my-robot-ui.js').then(m => m[name](arg, robotApi));
// 空白的機器人：改做別的時收掉
const blankRobot = () => !!S.topo.robot && !S.comps.length && !S.modules.length;
function dropBlankRobot(topo) { delete topo.robot; for (const k of ['projectName', 'rootDesignName']) if (topo[k] === '我的機器人') delete topo[k]; }
async function drawMechanism() {   // 不做整車，只畫一個機構
  if (blankRobot()) { pushUndo(); dropBlankRobot(S.topo); }
  await bench.setMode('design'); rebuild(); draw(); scheduleAutosave(); setMobilePanel('build'); setSheet('half');
}
async function openBoxMaker(kind) {   // kind：成品種類；ballCar 為撿球車，與盒櫃共用寫入流程
  if(bench.inCandidate?.()){transient('請先確認或取消接合預覽。');return;}
  pause();const before=snapshotStr(),source=JSON.parse(before),selected=S.comps.find(c=>c.id===(S.selectedLinkId || S.selectedTriangleId));
  try{
    const openDialog=kind==='ballCar'?(await import('./machines/car-dialog.js')).openCarDialog:(await PLUGINS.find(p=>p.id==='box-maker').load()).openBoxMaker;
    if(snapshotStr()!==before){transient('作品已變更，請重新開啟卡榫盒子。');return;}
    boxMakerDialog?.close();
    boxMakerDialog=await openDialog({source,kind,initialRoot:selected?.boxPanel?.rootPart || '',selectedPart:selected?.id,initialCar:selected?.moduleId,onConfirm:async plan=>{
      if(snapshotStr()!==before)return '作品已變更，請取消後重新開啟。';
      const normalized=Store.normalizeSnapshot(plan.work);if(!normalized)return '盒體資料無法保存，尚未修改作品。';
      if(!confirmMountingChange(source,normalized,{notify:transient}))return '已保留原孔位，請繼續調整。';
      if(kind!=='ballCar'&&blankRobot())dropBlankRobot(normalized);
      applySnapshot(normalized,{fit:false,source:'box-maker'});
      presetDesignFocus(plan.rootModule);await bench.setMode('bench');fitView();
      transient(kind==='ballCar'?'已加入組立。再按「撿球車」可改整車尺寸。':'已加入組立。選取板件可修改整個盒體。');return '';
    }});
  }catch(e){console.error(e);transient('載入失敗，請重試。');}
}
// ---- 模組拖曳安裝（D9）：邏輯在 ./module-drag.js；points() 取 draw()／renderFrame() 最近一次的求解點 ----
let lastFramePts = null;
const moduleDrag = createModuleDrag({
  svg, project: p => ({ x: TX(p.x), y: TY(p.y) }), worldFromEvent,
  // getScale() 是「svg user units / 世界 mm」；螢幕 px 再乘 CTM 才換得回世界長度。
  snapRadiusWorld: () => (mobilePrompt() ? 36 : 28) / (View.getScale() * (svg.getScreenCTM?.()?.a || 1)),
  pause, pushUndo, rebuild, draw, notify: transient,
  currentModuleId: () => selectionModule(S.comps, { linkId: S.selectedLinkId, triangleId: S.selectedTriangleId, sliderId: S.selectedSliderId, gearId: S.selectedGearId, nodeId: S.selectedNodeId }),
  points: () => lastFramePts,
  motorState: () => ({ activeMotor: String(S.activeMotor), theta: S.theta, motorAngles: S.motorAngles })
});

// ---- 節點角色域：邏輯抽到 ./node-editor.js（Panels 由該模組自行 import）----
const nodeEditor = createNodeEditor({
  setPointPosition:Input.setPointPosition,
  pushUndo, pause, rebuild, draw, setBanner, transient, scheduleAutosave,
  hasPoint, pointCoords, pointIsGround, updatePointCoordsById, snapFramePoint, syncGearMeshAnchoredAt,
  sliderMountInfo, removeMotorAtPoint, removeAnchorsAtPoint, setPointType, freezePointAtDisplay,
  motorBarForCenter, sliderTravelStart, sliderTravelEnd, railLength, normalizeSliderRange,
  traceIds: () => traceIds(),
  invalidateTrajectory: () => { manualTrace = {}; trajectoryCache = null; geomVersion++; },
  displayCoords: () => displayCoords()
});
const { changeStroke, changeServoAngle,
        setNodeRole, changeNodePos, removeNodeMotor:removeAttachedMotor,
        toggleTracePoint, toggleMeasurementReference,
        toggleGroundPositionLock, isGroundPositionUnlocked, relockGroundPosition } = nodeEditor;

function removeNodeMotor(){
  if(S.comps.some(c=>c.type==='motor'&&c.p1?.id===S.selectedNodeId))return deleteSelectedPart();
  return removeAttachedMotor();
}

// ---- 模組域：邏輯抽到 ./module-editor.js（模組庫 + 模組面板，M1c 刀 2）----
const moduleEditor = createModuleEditor({
  pushUndo, rebuild, draw, transient,
  downloadJson: (obj, name) => Store.downloadJson(obj, name),
  viewCenter: () => View.worldFromScreen(W * 0.5, H * 0.5),
  loadLibraryText: () => { try { return localStorage.getItem('cadcam.blocks.moduleLibrary'); } catch (_) { return null; } },
  saveLibraryText: text => { try { localStorage.setItem('cadcam.blocks.moduleLibrary', text); } catch (_) {} },
  select: (...a) => selectModuleTarget(...a),   // 延遲取用：selectLink 在後面才定義
  setViewPlane: id => setViewPlane(id),
  focusModule: id => presetDesignFocus(id),   // H1：插入模組後設計模式切到新模組的分頁
  fitToFocus: () => { validateViewPlane(); reconcileMotorState(); fitView(); }   // 新焦點的馬達清單也要跟著換
});
// ---- 組立台（SDD-ASSEMBLY-BENCH B3～B5）：邏輯在 ./bench-ui.js；這裡只提供狀態與 3D 的接線 ----
// 取消預覽時還原到接上前的快照；undoLen 之後（預覽與預覽中的調整）累積的復原紀錄一併丟掉。
function restoreBenchSnapshot(snap, undoLen) {
  const theta = S.theta;
  const norm = Store.normalizeSnapshot(JSON.parse(snap));
  if (norm) applySnapshot(norm, { recordUndo: false, fit: false, source: 'undo' });
  if (Number.isFinite(undoLen)) S.undoStack.length = Math.min(S.undoStack.length, undoLen);
  updateUndoBtn();
  S.theta = theta; S.topo.params.theta = theta;   // 取消預覽不該把姿勢歸零
  draw();
}
// 舊接法也以獨立作品建立場景；正式 2D、求解快取、存檔不受預覽影響。
const mateCandidate=createMateCandidate({
  readSource:()=>({comps:S.comps,modules:S.modules,topo:S.topo,fabrication:S.fabrication,exportSettings:Settings.exportSettings()}),
  model:(candidate,pose)=>faceCandidateModel({...candidate,work:{...candidate.work,...assemblyWork(candidate.work.comps,candidate.work.modules,candidate.work.topo)}},pose),
  readPose:()=>({theta:S.theta,motorAngles:motorAnglesNow()}),
  onChange:()=>{renderMateCandidate();bench.syncUI(true);bench.liveCheck();}
});
function setCandidate(c) { return mateCandidate.set(c); }
function renderMateCandidate() {
  if(placementSession)return true;
  if(faceWizardActive&&faceWizardModel){viewer3D?.update(faceWizardModel);return true;}
  const preview=mateCandidate.snapshot();if(!preview)return false;
  if(viewer3D&&preview.scene.model){viewer3D.update(preview.scene.model);viewer3D.setHighlight([]);viewer3D.setCollisionLocations(preview.result?.validation?.material?.findings || []);}
  return true;
}
const viewerSource=createAsyncResource(async()=>{const {createViewer}=await import('../blocks3d/viewer.js?v=20261007_m4b');return themed(createViewer(document.getElementById('view3d')));});
// 深色／淺色：色票在 blocks.html 的 :root；3D 底色與格線跟著換。
const themed = v => { const light = document.documentElement.dataset.theme === 'light'; v?.stageOverlay.theme(light ? { bg: '#e6ebf0', major: '#a9b8c6', minor: '#cdd7e0' } : { bg: '#111820', major: '#34475a', minor: '#202c38' }); return v; };
function toggleTheme() { const next = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light'; document.documentElement.dataset.theme = next; try { localStorage.setItem('blocks.theme', next); } catch (_) { /* 沒有儲存空間：只換這一次 */ } themed(viewer3D); draw(); }
// 我的機器人的四步工作台（stage-ui.js）：有機器人才載入；每次重畫後核對一次，內容沒變就不動 DOM。
let stageUi = null, stageLoading = null, lastShown = null;
function syncStage() {
  if (stageUi) { stageUi.sync(); return; }
  if (S.topo.robot && !stageLoading) stageLoading = import('./stage-ui.js').then(m => { stageUi = m.createStage(robotApi); stageUi.sync(); push3D(); }).catch(e => { console.error(e); stageLoading = null; });
}
async function set3D(on) { if (view3DActive !== !!on) await toggle3D();else if(on)viewer3D=await viewerSource.get(); }
const bench = createBench({
  prepareRoot: () => {
    if (bench.inCandidate()) return;
    const r = prepareRootDesign(S.comps, S.modules, S.topo);
    if (!r.ok) { transient(r.reason); return; }
    pause(); pushUndo();
    S.comps = r.comps; S.modules = r.modules; S.topo = r.topo;
    if (S.designFocus === ROOT_TAB) S.designFocus = r.moduleId;
    clearSelectionAndEditors();
    rebuild(); draw(); bench.select(r.moduleId);
    transient('已準備接合；原尺寸與動力設定保留，可按復原。接著選「接合預覽」。');
  },
  directOps,
  groupTree:tree=>{if(S.topo.robot)openRobot('groupTree',tree);},
  deleteDesign, openDesignList, changeMembership:requestAssemblyMembership, pause, isPlaying:()=>playbackActive, setCandidate, spawnPlate:id=>startPlacement(id,null,true), placementActive:()=>!!placementSession, placementDebug:()=>placementSession?.debug() || null, cancelPlacement,
  inCandidate: () => !!placementSession || faceWizardActive || !!mateCandidate.snapshot(), candidateSnapshot:()=>mateCandidate.snapshot(), takeCandidate:()=>mateCandidate.take(),
  faceWizardState:(active,model=null)=>{faceWizardActive=active;faceWizardModel=model;if(active&&model)viewer3D?.update(model);},
  pushUndo, rebuild, draw, transient, setViewPlane: id => setViewPlane(id),
  saveComposite: id => moduleEditor.saveCompositeToLibrary(id),   // B7
  exportComposite: id => moduleEditor.exportComposite(id),
  motorState: () => ({ activeMotor: String(S.activeMotor), theta: S.theta, motorAngles: S.motorAngles }),
  snapshotStr, restoreSnapshot: restoreBenchSnapshot, scheduleAutosave,
  applyGroupSnapshot: snapshot => applySnapshot(Store.normalizeSnapshot(snapshot), { source: 'rigid-group-operation' }),
  connectionPose:()=>({theta:S.theta,motorAngles:motorAnglesNow(),_prevPoints:lastFullPts}),
  adoptConnectionPose:points=>{lastSolved=structuredClone(points);prevSolved={};},
  getViewer: () => viewer3D, is3DActive: () => view3DActive, set3D, push3D: () => push3D(),
  // H1：組立 → 設計：焦點換成組立台選的模組（沒有就維持原本的分頁）。
  enterDesign: changed => { validateViewPlane(); reconcileMotorState(); saveFocus(); if (changed) fitView(); else draw(); },
  enterBench: async () => { pause();document.getElementById('motorInstallation')?.close();mateTool.reset();ensureRootDesign();await ensureDesignShelf();reconcileMotorState(); if(hydraulic?.active())draw(); },
  // B6：即時干涉用——目前作品的檢查參數（含各馬達行程），以及全行程時間軸點擊後把全部馬達設到指定角度。
  interferenceArgs: () => {
    const settings = { ...Settings.exportSettings(), drive: S.fabrication?.drive || FABRICATION_DEFAULTS.drive };
    return {
      ...assemblyWork(S.comps,S.modules,S.topo), params: S.topo.params, exportSettings: settings,
      cnc: S.fabrication?.cnc || FABRICATION_DEFAULTS.cnc, mounts: homeMountsNow(), ranges: currentMotorRanges(),
      joint: jointSettingsNow()   // F1：角碼規格
    };
  },
  setMotorAngles: angles => {
    pause();
    Object.keys(angles).forEach(id => {
      if (String(id) === String(S.activeMotor)) S.theta = angles[id]; else S.motorAngles[String(id)] = angles[id];
    });
    S.topo.params.theta = S.theta;
    const tv = document.getElementById('thetaVal');
    if (tv) tv.textContent = angleLabel(S.theta);
    draw();
  }
});
onPlaybackChange=()=>bench.liveCheck();
// 新插入模組與 3D 點選共用原零件編輯入口。
function selectModuleTarget(comp) {
  const {type,id,kind}=comp;
  pause();clearSelectionAndEditors();
  if (type === 'bar') selectLink(id);
  else if (type === 'triangle') selectTriangle(id);
  else if (type === 'gear') selectGear(id);
  else if (type === 'slider') selectSlider(id);
  else if (type === 'pulley' && kind === 'sprocket') selectSprocket(id);
  else if (type === 'syringe') loadSyringeUI().then(h=>h.open(comp));
}

// 隱性機架：所有 grounded 接點（fixed / motor / linear）視為同一個固定底座（機架）。
// 不是獨立物件，只是把散落的固定銷當成一組——拖機架把手時整組一起平移。
// 點 key 的掃描集中在 model.js（依 part-types 表），app 只負責把結果畫出來。
// 世界機架排除已安裝模組零件（SDD-ASSEMBLY-MODULES §4.2）：否則拖機架會把裝在宿主上的模組底座一起搬走。
function frameNodeIds() { return Model.frameNodeIds(worldFrameComps(inDesign() && S.modules.length ? viewComps() : S.comps, S.modules)); }   // 設計模式只動焦點分頁自己的固定銷
// 機架上各固定銷的座標（固定點不隨求解移動，直接用元件座標）。x 排序方便連線。
function frameNodes() { return Model.frameNodes(worldFrameComps(S.comps, S.modules)); }
// 機架「視覺」用的固定銷：排除滑塊自己的 rail 端點（p1/p2），保留 mount 點（m1/m2）。
// m1/m2 是真正鎖在機架上的孔；急回/滑塊範例需要把它們和曲柄軸畫成同一塊底座。
// 注意：移動仍以 frameNodeIds() 為準，滑塊照樣跟著走。
function frameConnectorNodes() { const w=inDesign()?{comps:S.comps,modules:S.modules}:assemblyWork(S.comps,S.modules,S.topo);return Model.frameConnectorNodes(machineFrameComps(w.comps,w.modules)); }   // M5a：未安裝的機構不撐大機架板（設計分頁看自己的另走 viewFrameNodes）

// syncSliderGeometries（滑軌幾何同步）已隨滑軌域移到 ./slider-editor.js

let gq=1,gm;
const gc=(f,...a)=>import('./grid-marks.js').then(m=>(gm=m)[f](...a));
let motorFabricationIssues=[];
function rebuild({save=true}={}) {
  const seats=planActuatorPlateHoles({comps:S.comps,params:S.topo.params,modules:S.modules,fabrication:S.fabrication},{assembly:true});
  motorFabricationIssues=seats.issues||[];
  syncSliderGeometries();
  adoptNewComps();               // H1：焦點是模組時，新畫的零件歸到那個模組
  if(S.modules.some(m=>m.designInstance)){
    const work={comps:S.comps,modules:S.modules,topo:S.topo,counter:S.counter};
    const validation=instanceCheckpoint?designInstances().validateDesignInstanceChange(instanceCheckpoint,work):{ok:true};
    const synced=validation.ok?designInstances().synchronizeDesignInstances(work):validation;
    if(synced.ok){S.comps=synced.comps;S.modules=synced.modules;S.topo=synced.topo;S.counter=synced.counter;}
    else if(instanceCheckpoint){const prior=structuredClone(instanceCheckpoint);S.comps=prior.comps;S.modules=prior.modules;S.topo=prior.topo;S.counter=prior.counter;transient(`未套用修改：${synced.reason}`);}
    else {transient(synced.reason);return;}
  }
  // 六面候選與正式作品共用normalize → rebake → compile → refresh次序。
  const prepared=prepareConnectionWork(S.comps,S.modules,S.topo,{exportSettings:Settings.exportSettings(),stockMm:Number(S.fabrication?.cnc?.stockThicknessMm) || FABRICATION_DEFAULTS.cnc.stockThicknessMm});
  S.modules=prepared.modules;S.compiled=prepared.compiled;
  instanceCheckpoint=S.modules.some(m=>m.designInstance)?structuredClone({comps:S.comps,modules:S.modules,topo:S.topo,counter:S.counter}):null;
  S.topo.assemblyMembers=normalizeAssemblyMembers(S.topo.assemblyMembers,S.comps,S.modules) ?? designIds(S.comps,S.modules);
  const namedTabs=designTabs(S.comps,S.modules,focusOpts());
  document.getElementById('assemblyViewHint').hidden=namedTabs.length<2;
  if(namedTabs.length===1){
    const only=namedTabs[0],name=only.id===ROOT_TAB?S.topo.rootDesignName:only.label;
    if(name)S.topo.projectName=normalizeProjectName(name);
  }
  if(prepared.warnings.length)transient(prepared.warnings[0]);
  // 雙軌：求解改讀這份，繪製仍讀 S.compiled；沒有模組時維持 null，求解走原本的 S.compiled（不重複編譯）。
  S.assembly = S.modules.length ? compileAssembly(S.comps, S.modules, S.topo, { live: true }) : null;
  lastSolved = {};               // 拓撲變了：丟掉舊解，避免拿到不相干的種子
  prevSolved = {};
  geomVersion++;                 // 結構/參數變了：讓軌跡快取失效（getTrajectoryData 重算）
  validateViewPlane();           // 先確定載入／刪除後的設計分頁，馬達控制才不會沿用隱藏模組。
  reconcileMotorState();         // 馬達被刪 / 改指派後：清掉殘留凍結角、控制權交回存在的馬達
  gripperController?.recompute();
  parallelLiftController?.recompute();
  document.getElementById('hint').style.display = S.comps.length ? 'none' : 'block';
  Panels.updateRoleEditor();
  if (S.selectedSprocketId) chainEditor?.updatePanel();   // 拖動、改齒數後面板上的鏈節與偏差跟著更新
  gc('sync',S,gq,setBanner,()=>gm.repaint()||draw());gq=0;
  if(save)scheduleAutosave();    // 任何結構變更都防丟（debounce，播放不觸發）
}

// 多馬達狀態與零件實況對齊：凍結表只留還存在的馬達；active 不存在時交棒給編號最小的那顆；
// 非控制中的馬達若沒有凍結角就補 0——否則 solver 會 fallback 到全域 θ，凍結的馬達跟著轉。
function reconcileMotorState() {
  const used = usedMotorIds();
  Object.keys(S.motorAngles).forEach(k => { if (!used.has(k)) delete S.motorAngles[k]; });
  if (used.size && !used.has(String(S.activeMotor))) {
    const next = [...used].sort((a, b) => Number(a) - Number(b))[0];
    activateMotor(next, Number(S.motorAngles[next]) || 0);
  }
  used.forEach(id => {
    if (id !== String(S.activeMotor) && S.motorAngles[id] === undefined) S.motorAngles[id] = 0;
  });
  // H1：設計模式只提供焦點分頁自己的馬達；控制中的不在其中就換成這頁的第一顆。
  const own = designMotorIds();
  if (own.size && !own.has(String(S.activeMotor))) {
    const first = [...own].sort((a, b) => Number(a) - Number(b))[0];
    activateMotor(first, Number(S.motorAngles[first]) || 0);
  }
  updateMotorSwitcher();
}

// 控制列的馬達切換 chips：≥2 顆馬達才顯示；點一下把控制權交給那顆（其他凍結在原角度）。
function updateMotorSwitcher() {
  const box = document.getElementById('motorSwitch');
  if (!box) return;
  const ids = [...designMotorIds()].sort((a, b) => Number(a) - Number(b));
  if (ids.length < 2) { box.style.display = 'none'; box.innerHTML = ''; return; }
  box.style.display = 'flex';
  box.innerHTML = '';
  ids.forEach(id => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'motor-chip' + (String(S.activeMotor) === id ? ' active' : '');
    b.textContent = 'M' + id;
    b.title = String(S.activeMotor) === id ? `馬達 ${id}（控制中）` : `切換控制馬達 ${id}`;
    b.onclick = () => switchActiveMotor(id);
    box.appendChild(b);
  });
}
function switchActiveMotor(id) {
  if (String(S.activeMotor) === String(id)) return;
  pause();                                   // 換手先停播，避免播放迴圈直接推進新馬達
  activateMotor(id, Number(S.motorAngles[id]) || 0);
  const thetaEl = document.getElementById('thetaVal');
  if (thetaEl) thetaEl.textContent = angleLabel(S.theta);
  updateMotorSwitcher();
  draw();                                    // 各馬達角度值不變，姿勢不動，只換控制權與軌跡掃描對象
}

let trajectoryModule=null;
function getTrajectoryData() {
  // 拖曳中不掃軌跡：每次移動 rebuild() 都讓快取失效，整段 sweepTopology（每個追蹤點 72 步）
  // 會把拖曳拖到掉幀。拖曳中軌跡本來就持續失真，乾脆不畫；放開時 drag end 走完整
  // rebuild+draw，軌跡即恢復。（shapeDrag 只改造形孔、不動 geomVersion，走快取即可不必跳過。）
  if (S.dragId || S.dragFrame || S.dragLinkId) return null;
  let ids = traceIds();
  // S4：預設點是固定／馬達軸心就不畫，避免「工作範圍 0 mm」的假量測。
  if (!ids.length && simulationScope().compiled) ids.push(...Motion.fallbackTraceIds(S.comps, simulationScope().compiled.tracePoint));
  const planeIds = viewPointIds();
  if (planeIds) ids = ids.filter(id => planeIds.has(id));   // 只畫目前平面的追蹤點
  const normalIds = new Set(ids);
  const swept = viewComps().find(c => c.id === sweepMemberId && ['bar', 'triangle'].includes(c.type));
  if (swept && !ids.length) ids.push(swept.p1.id);
  if (!simulationScope().compiled || !ids.length || !S.comps.length) return null;
  // 快取鍵＝結構版本號 geomVersion，取代每幀 JSON.stringify 整份快照（零件多時字串化本身會變慢）。
  // 軌跡只取決於 simulationScope().compiled 與 traceIds，兩者都只在 rebuild / 切換軌跡點變動、那兩處都會 +1，
  // 故版本號是完整且正確的失效訊號。多馬達後軌跡還取決於「掃哪顆馬達＋其他馬達凍在哪」，一併入鍵。
  const syringeId=hydraulic?.active()?.id;
  const motorKey = String(syringeId||'')+'|'+String(S.activeMotor) + '|' + JSON.stringify(syringeId?motorAnglesNow():S.motorAngles) + '|' + (inDesign() ? 'f:' + S.designFocus : (S.viewPlane || '')) + '|' + ids.join(',') + '|' + [...normalIds].join(',');
  if (trajectoryCache && trajectoryCache.version === geomVersion && trajectoryCache.motorKey === motorKey) return trajectoryCache.data;
  if(!trajectoryModule)trajectoryModule=import('./trajectory.js').then(m=>{trajectoryModule=m;draw();}).catch(()=>{trajectoryModule=null;transient('軌跡載入失敗，請重新整理。');});
  if(!trajectoryModule.scopeTrajectories)return null;
  let data;
  try {data=trajectoryModule.scopeTrajectories({scope:simulationScope(),params:S.topo.params,ids,syringeId,
    motion:{thetaDeg:S.theta,motorAngles:motorAnglesNow()},range:syringeId?null:inputRockRange(),sweepMotor:String(S.activeMotor)});}
  catch(_){data=[];}
  data.forEach(trace => { trace.sweepOnly = !normalIds.has(trace.id); });
  trajectoryCache = { version: geomVersion, motorKey, data };
  return data.length ? data : null;
}

function drawMemberSweep(data) {
  const member = viewComps().find(c => c.id === sweepMemberId && ['bar', 'triangle'].includes(c.type));
  if (!member) return;
  const group = document.createElementNS(SVG_NS, 'g');
  group.dataset.memberSweep = member.id;
  group.style.pointerEvents = 'none';
  group.setAttribute('stroke', member.color || '#3498db');
  group.setAttribute('stroke-opacity', '0.14');
  group.setAttribute('stroke-width', '3');
  memberSweepSegments(data?.[0]?.results, member.p1.id, (member.type === 'triangle' ? member.p3 : member.p2).id).forEach(({ a, b }) => {
    const line = document.createElementNS(SVG_NS, 'line');
    line.setAttribute('x1', TX(a.x)); line.setAttribute('y1', TY(a.y));
    line.setAttribute('x2', TX(b.x)); line.setAttribute('y2', TY(b.y));
    group.appendChild(line);
  });
  svg.appendChild(group);
}

function drawTraceTrajectory(trajectoryData) {
  const traces = Array.isArray(trajectoryData)
    ? trajectoryData
    : (trajectoryData && Array.isArray(trajectoryData.results) ? [{ id: '', results: trajectoryData.results }] : []);
  traces.forEach((trace, index) => {
    for(const pts of Motion.traceSegments(trace)){
      const poly = document.createElementNS(SVG_NS, 'polyline');
      poly.setAttribute('points', pts.map(p => `${TX(p.x)},${TY(p.y)}`).join(' '));
      poly.dataset.tracePoint=trace.id;
      poly.setAttribute('fill', 'none');
      poly.setAttribute('stroke', traceColor(index));
      poly.setAttribute('stroke-width', 2.5);
      poly.setAttribute('stroke-opacity', 0.72);
      poly.setAttribute('stroke-linejoin', 'round');
      poly.setAttribute('stroke-linecap', 'round');
      poly.style.pointerEvents = 'none';
      svg.appendChild(poly);
    }
  });
}

// 工作範圍 / 兩點夾持的純計算（workRangeFromTrace / clampRangeFromTraces /
// currentPointDistance）已抽到 ./measurement.js；這裡只留量測卡與量測線的呈現。

function updateWorkRangeCard(measurement) {
  const card = document.getElementById('workRangeCard');
  if (!card) return;
  card.style.display = measurement ? 'flex' : 'none';
  if (!measurement) return;
  const value = document.getElementById('workRangeValue');
  const detail = document.getElementById('workRangeDetail');
  if (measurement.kind === 'clamp') {
    value.textContent = `兩點距離 ${roundMm(measurement.min.distance)}–${roundMm(measurement.max.distance)} mm`;
    detail.textContent = Number.isFinite(measurement.currentDistance)
      ? `目前距離 ${roundMm(measurement.currentDistance)} mm`
      : `最小距離 ${roundMm(measurement.min.distance)} mm · 最大距離 ${roundMm(measurement.max.distance)} mm`;
    return;
  }
  value.textContent = `${measurement.partial?'有效段範圍':'工作範圍'}（直線）${roundMm(measurement.distance)} mm`;
  detail.textContent = `左右 ${roundMm(measurement.spanX)} mm · 上下 ${roundMm(measurement.spanY)} mm`;
}

function drawMeasurementLine(a, b, { dash = '6 5', opacity = '0.78' } = {}) {
  const group = document.createElementNS(SVG_NS, 'g');
  group.style.pointerEvents = 'none';
  const line = document.createElementNS(SVG_NS, 'line');
  line.setAttribute('x1', TX(a.x)); line.setAttribute('y1', TY(a.y));
  line.setAttribute('x2', TX(b.x)); line.setAttribute('y2', TY(b.y));
  line.setAttribute('stroke', '#117a45'); line.setAttribute('stroke-width', 1.5);
  line.setAttribute('stroke-dasharray', dash); line.setAttribute('stroke-opacity', opacity);
  group.appendChild(line);
  [a, b].forEach(p => {
    const dot = document.createElementNS(SVG_NS, 'circle');
    dot.setAttribute('cx', TX(p.x)); dot.setAttribute('cy', TY(p.y));
    dot.setAttribute('r', 5); dot.setAttribute('fill', '#fff');
    dot.setAttribute('stroke', '#117a45'); dot.setAttribute('stroke-width', 2);
    group.appendChild(dot);
  });
  svg.appendChild(group);
}

function drawWorkRange(trajectoryData, currentPoints) {
  liveClampPointIds = null;
  const traces = Array.isArray(trajectoryData) ? trajectoryData : (trajectoryData ? [trajectoryData] : []);
  // 只有夾持器才把雙追蹤點解讀成兩個夾爪端點；升降臂等機構的雙點
  // 可能只是用來觀察姿態，不能顯示成「可夾尺寸」。
  const reference = S.topo.referencePoint && currentPoints?.[S.topo.referencePoint];
  if (reference && traces.length === 1) {
    const range = workRangeFromTrace(traces[0]);
    const samples = (traces[0].results || []).filter(r => r?.isValid && r.B).map(r => r.B.y - reference.y);
    const current = currentPoints?.[traces[0].id];
    if (range && samples.length) {
      const value=document.getElementById('workRangeValue'), detail=document.getElementById('workRangeDetail'), card=document.getElementById('workRangeCard');
      card.style.display='flex'; value.textContent=`對基準高度 ${roundMm(Math.min(...samples))}–${roundMm(Math.max(...samples))} mm`;
      const dx=current ? current.x-reference.x : 0, dy=current ? current.y-reference.y : 0;
      detail.textContent=`目前高度 ${roundMm(dy)} mm · 水平偏移 ${roundMm(dx)} mm · 距離 ${roundMm(Math.hypot(dx,dy))} mm`;
      if (current) drawMeasurementLine(reference,current);
      return;
    }
  }
  if (traces.length >= 2) {
    const clamp = clampRangeFromTraces(traces[0], traces[1]);
    const pointIds = [traces[0].id, traces[1].id];
    liveClampPointIds = clamp ? pointIds : null;
    updateWorkRangeCard(clamp ? { kind: 'clamp', ...clamp, currentDistance: currentPointDistance(currentPoints, pointIds) } : null);
    if (!clamp) return;
    drawMeasurementLine(clamp.max.a, clamp.max.b);
    // 最小開口也標出來，讓使用者看得到可夾尺寸的兩個極限。
    drawMeasurementLine(clamp.min.a, clamp.min.b, { dash: '2 5', opacity: '0.5' });
    return;
  }
  const range = workRangeFromTrace(traces[0]);
  updateWorkRangeCard(range);
  if (range) drawMeasurementLine(range.a, range.b);
}

function updateLiveClampDistance(points) {
  const distance = currentPointDistance(points, liveClampPointIds);
  if (!Number.isFinite(distance)) return;
  const detail = document.getElementById('workRangeDetail');
  if (detail) detail.textContent = `目前距離 ${roundMm(distance)} mm`;
}

function traceIds() {
  return Array.from(new Set([
    ...(S.topo.tracePoints || []),
    ...(S.topo.tracePoint ? [S.topo.tracePoint] : [])
  ]));
}

function traceColor(index) {
  return ['#008060', '#8e44ad', '#d35400', '#2c6fbb', '#c0392b', '#16a085'][index % 6];
}

function recordManualTrace() {
  const ids = traceIds();
  if (!ids.length || !S.compiled || !S.comps.length) return;
  const { pts } = solveFrame();
  ids.forEach(id => {
    const p = pts[id];
    if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) return;
    const arr = manualTrace[id] || (manualTrace[id] = []);
    const last = arr[arr.length - 1];
    if (!last || Math.hypot(last.x - p.x, last.y - p.y) > 1) {
      arr.push({ x: p.x, y: p.y });
      if (arr.length > 400) arr.shift();
    }
  });
}

function drawManualTrace() {
  const planeIds = viewPointIds();
  const ids = traceIds().filter(id => !planeIds || planeIds.has(id));
  ids.forEach((id, index) => {
    const pts = manualTrace[id] || [];
    if (pts.length < 2) return;
    const poly = document.createElementNS(SVG_NS, 'polyline');
    poly.setAttribute('points', pts.map(p => `${TX(p.x)},${TY(p.y)}`).join(' '));
    poly.setAttribute('fill', 'none');
    poly.setAttribute('stroke', traceColor(index));
    poly.setAttribute('stroke-width', 2.5);
    poly.setAttribute('stroke-opacity', 0.72);
    poly.setAttribute('stroke-linejoin', 'round');
    poly.setAttribute('stroke-linecap', 'round');
    poly.style.pointerEvents = 'none';
    svg.appendChild(poly);
  });
}

// ---- 重建 / 播放兩條路徑共用的狀態與 helper ----
// build/update 分離：draw() 走完整重建並為每個會動的元素註冊一個 (pts)=>更新幾何 的閉包；
// 播放時 renderFrame() 只重解 + 跑這些閉包就地改 d/cx/transform，不拆 DOM（手機才不會每幀重建整棵樹）。
let frameUpdaters = [];        // 重建時填入：每個是 (pts)=>void，只改既有元素的幾何屬性
let sliderLayer = null;        // 滑軌動態層：播放時就地清空重畫（滑軌少，與重建共用同段碼＝零分歧）
let recountBanner = null;      // (pts, sol)=>void：播放時重算死點橫幅（沿用重建時的桿件清單）

// 解這一幀 + 推進位移歷史，回傳合併後的「點 id -> 畫面位置」。draw 與 renderFrame 共用同一套求解語意。
let lastFrameIssue = null;
function solveFrame() {
  const scope=simulationScope();
  let sol = null;
  // 帶「外插（上一幀＋速度）」的預測當種子：靠動量挑連續分支，平行四邊形不會翻成交叉。
  const seed = extrapolateSeed(lastSolved, prevSolved);
  const frameParams = { thetaDeg: S.theta, motorAngles: motorAnglesNow(), _prevPoints: seed };
  try { sol = scope.assembly ? solveAssembly(scope.assembly, frameParams) : solveTopology(scope.compiled, frameParams); } catch (_) {}
  lastFrameIssue = motionPoseIssue(scope.moving, sol);
  if (lastFrameIssue) sol = { ...sol, isValid: false, errorReason: lastFrameIssue.message };
  lastSolveValidity=materialSolveValidity(scope.moving,sol);
  // A loose pose is still a rigid solve: draw it.
  const solved = (sol && (sol.isValid !== false || lastFrameIssue?.code === 'underconstrained') && sol.points) ? sol.points : {};
  // 無效解整幀不採用，避免新舊接點混合而拉伸剛性零件；保留上一姿態。
  const newLast = { ...lastSolved };
  Object.keys(solved).forEach(id => {
    if (Number.isFinite(solved[id].x) && Number.isFinite(solved[id].y)) newLast[id] = solved[id];
  });
  prevSolved = lastSolved;
  lastSolved = newLast;
  // 合併位置：先用元件座標打底（未被解出的靜態點才畫得出來、拖得動），再用 lastSolved 覆蓋。
  const pts = pointCoords();
  Object.keys(lastSolved).forEach(id => { if (Number.isFinite(lastSolved[id].x)) pts[id] = lastSolved[id]; });
  return { pts, sol };
}

/** 使用者指的是哪一件：選到的零件，或選到的孔只屬於一件時的那一件。 */
function pickedPart(){
  const own=new Set(S.selectedNodeId&&Model.pointRefs(viewComps(),S.selectedNodeId).map(r=>r.comp.id));
  return S.selectedTriangleId||S.selectedLinkId||(own.size===1?[...own][0]:'');
}
function syncPalette() {
  const el=document.getElementById('mechanismStatus');
  creationPalette.sync({key:S.designFocus || ROOT_TAB,parts:viewComps().filter(c=>!['anchor','motor'].includes(c.type)),pick:pickedPart(),swing:['arm','gripper','aim','lift','storage'].some(f=>S.topo.robot?.slots?.[f]?.includes(S.designFocus||ROOT_TAB)),driven:hasDriveSource(),ready:el?.dataset.state==='ready'||el?.dataset.chip==='verify',status:el?.textContent||'',playing:!!document.getElementById('playBtn')?.classList.contains('playing'),
    drawing:!!(S.drawingLink||S.drawingTriangle||S.drawingPolygon),quiet:!!practice.id||S.mode!=='design'||viewComps().some(c=>c.boxPanel)});
}

function hasDriveSource() {
  return simulationScope().comps.some(c => c && c.isInput) || Model.motorPointIds(simulationScope().comps).size > 0;
}

function gearMeshHasWarning() {
  return simulationScope().comps.some(c => c && c.type === 'gear' && gearMeshOff(c));
}

function updateMechanismStatus(sol = null) {
  const all=S.comps,b=document.body;   // CSS 收起無用按鈕
  b.toggleAttribute('data-drive',!!Model.motorPointIds(all).size||all.some(c=>c.isInput||c.type==='syringe'));
  b.toggleAttribute('data-gears',all.some(c=>c.type==='gear'));
  const el = document.getElementById('mechanismStatus');
  if (!el) return;
  const seatIssue=motorFabricationIssues.find(i=>simulationScope().comps.some(c=>c.id===i.hostId));
  if(seatIssue){el.dataset.state='warn';el.dataset.chip='fabrication';el.textContent='已固定 · 加工待修正';el.title=seatIssue.message+' 安裝已保留；可修改、保存或解除，問題板件暫不輸出。';return;}
  const looseMotors=simulationScope().comps.filter(c=>c.type==='motor');
  if(looseMotors.length&&!Model.motorPointIds(simulationScope().comps.filter(c=>c.type!=='motor')).size){
    el.dataset.state='warn';el.dataset.chip='';
    el.textContent='馬達未接輸出 · 可先保存';
    el.title='接上輸出零件後再試動；現在仍可修改、保存與解除其他連接。';return;
  }
  if(simulationScope().comps.some(c=>c.type==='syringe')){
    el.dataset.state=sol?.isValid?'warn':'error';el.dataset.chip=sol?.isValid?'verify':'fix';
    el.textContent=sol?.isValid?'液壓幾何可行 · 製作待核對':'液壓姿勢待修正';
    el.title='針筒長度約束求解；干涉、固定與承重未驗證，不代表完整裝配驗證。';return;
  }
  let state = 'idle';
  let text = '尚未建立機構';
  let title = '';
  let chip = '';   // 播放列短字的細分類（CSS 依 data-chip 換字）
  const mobility = simulationScope().comps.length ? analyzeDof(simulationScope().moving) : null;
  if (simulationScope().comps.length) {
    title = mobility.mobilityOverride
      ? `組裝自由度：F = ${mobility.dof}（一般公式 ${mobility.formulaDof}；平行冗餘約束已校正）`
      : `理論自由度：F = ${mobility.dof}（剛體 ${mobility.bodies}、低副 ${mobility.lowerPairs}、高副 ${mobility.higherPairs}）`;
    const unsolvedIds = sol !== null ? unsolvedMovingPoints(simulationScope().moving, sol) : [];   // S3 漏解警示：只算一次
    if (taskApplies(gripperController) && !gripperController.currentPlan().ok) {
      state = 'error'; chip = 'fix';
      text = '夾爪任務待修正，請查看任務卡';
      title = gripperController.currentPlan().message;
    } else if (gearMeshHasWarning()) {
      state = 'error'; chip = 'mesh';
      text = '齒輪沒有咬合，請調整位置';
    } else if (sol?.isValid === false && hasDriveSource()) {
      ({ state, text } = invalidPoseStatus({ fromPractice: !!practice.id, edited: !!practice.id && isMechanismEdit(practice.base, Store.toSnapshot(S.comps, S.topo, S.counter, motorSnapshotState())), issue: lastFrameIssue, comps: simulationScope().comps }));
      if (text.startsWith('練習檔')) title = `這份練習檔刻意缺零件，補上後才能動；改壞了可按復原。\n${title}`;
    } else if (mobility.dof < 0) {
      state = 'error'; chip = 'over';
      text = '接點限制太多，機構可能卡住';
    } else if (mobility.dof === 0) {
      state = 'static';
      text = '目前是固定結構，沒有活動接點';
    } else if (!hasDriveSource()) {
      state = 'warn';
      text = mobility.dof === 1 ? '可以活動了：把動力來源放到轉軸' : '還太鬆：固定接點，或把孔接起來';
    } else if (simulationScope().compiled && sol === null && (simulationScope().compiled.steps || []).length) {
      state = 'error';
      text = '目前解不出動作，請檢查接點';
    } else if (unsolvedIds.length) {
      // S3 漏解警示：solver 回報有效，但有些會動的接點沒被解出來，停在原位卻沒提示。
      state = 'warn';
      text = `有 ${unsolvedIds.length} 個接點沒有被帶動（停在原位）`;
      title = `${title}\n沒有被帶動的接點：${unsolvedIds.map(id=>pointDisplayName(S.comps,id)).join('、')}`;
    } else if (mobility.dof === 1) {
      state = 'ready';
      text = '可以播放了';
    } else if (mobility.inputs >= mobility.dof) {
      // 多自由度但每個自由度都有馬達管：一次控制一顆、其他凍結，動作仍完全可預測。
      state = 'ready';
      text = `${mobility.inputs} 組動力已就緒，可以播放`;
    } else {
      state = 'warn';
      text = '還有未控制的活動部分，請補連接或動力';
    }
  }
  const support = validateSupports({comps:simulationScope().comps,modules:simulationScope().modules});
  if (state === 'ready') {
    state = support.ok ? 'warn' : 'error'; chip = support.ok ? 'verify' : 'fix';
    text = support.ok ? '可模擬 · 製作待核對' : '動力支撐有誤，請至組立查看';
    if(support.ok&&looseMotors.length)text='已連接部分可模擬 · 另有馬達未接輸出';
  }
  if(looseMotors.length)title+='\n未接輸出的馬達保持原位；接上輸出後才能控制它。';
  if(inDesign())title += '\n僅檢查目前設計；組立連接請至組立模式驗證。';
  title += '\n' + support.issues.map(i=>i.message).join('\n');
  el.dataset.state = state;
  if (chip) el.dataset.chip = chip; else delete el.dataset.chip;
  el.textContent = text;
  el.title = title;
  const feedback = { comps: simulationScope().moving, sol, compiled: simulationScope().compiled,
    hasDrive: hasDriveSource(), gearWarning: gearMeshHasWarning(), dof: mobility };
  // 教學提示按需載入。
  if (lastFrameIssue?.code === 'underconstrained') el.title += '\n' + lastFrameIssue.message;
  else if (['error', 'warn', 'static'].includes(state)) import('./teaching-feedback.js').then(m => { if (el.title === title) el.title += '\n' + m.getTeachingFeedback(feedback).message; });
}

// 算馬達本體的朝向（度）：對準接在中心、非曲柄的那根桿；沒有就朝滑軌另一固定孔；再沒有才朝最近地錨。
// 從 draw() 抽出，讓播放更新器每幀用新 pts 重算同一個角度（邏輯與原本一字不差）。
function computeMotorRotDeg(id, pts, groundIds) {
  return planMotorRotDeg({
    id, points: pts, groundIds, comps: S.comps, compiledSteps: S.compiled?.steps || [],
    sliderMountInfo, isHiddenSliderRailPoint
  });
}

// 馬達固定邏輯：輸出軸鎖在軸心；機身方向只看靜態裝配參考，不看播放後的 solved moving point。
// 這份 mount 同時供 2D/3D 使用，避免 3D 動畫時馬達跟著齒條/從動件轉。
function buildMotorMounts(motorIds, groundIds) {
  return planMotorMounts({
    motorIds, groundIds, staticPoints: pointCoords(), comps: S.comps,
    compiledSteps: S.compiled?.steps || [], sliderMountInfo,
    isHiddenSliderRailPoint, motorTypeForCenter
  });
}

// ---- 零件繪製分派表（slice 2：登錄表化）----
// PART_DRAW[type] = { phase, draw }：把 draw() 內依 `c.type===` 的繪製分流逐步收進表，達成「加機件＝加表項」。
//   phase 決定繪製時機：'underlay'＝畫在連桿之下（gear 等機件，draw(c, pts)）；
//                       'layered' ＝畫進 zlift 疊放層（三點桿，draw(c, pts, ctx) 用 ctx 取對應 <g>）。
// 放在 app.js（DOM 層）而非純資料的 part-types.js——後者不碰 DOM（CLAUDE.md 的 core/UI 邊界）。
// 各函式體照搬自原 draw() 內聯區塊、零行為改變：直接用 app 模組級的
// svg / TX / TY / frameUpdaters / pointCoords / selectGear / selectTriangle / gearMeshOff 等。
// 目前有 gear / triangle；bar / slider / 馬達之後逐刀填表（每刀瀏覽器驗證）。
function drawGearPart(c, pts) {
  const plate=S.comps.find(p=>p.fusedWith===c.id);
  const fusion=plate && Exporters.inspectFusion(S.comps,plate,S.topo.params,Settings.exportSettings());
  if(fusion?.ok) {
    frameUpdaters.push(drawFusion({svg,fusion,points:pts,project:p=>({x:TX(p.x),y:TY(p.y)}),
      blocked:()=>Boolean(S.drawingLink || S.drawingTriangle || S.drawingPolygon || S.placingMotor || S.pickBars),
      select:id=>{if(!ensureModuleHome(compModuleId(id)))selectTriangle(id);}}));
    return;
  }
  const update = renderGear({
    component: c, points: pts, svg, scale: View.getScale(),
    project: p => ({ x: TX(p.x), y: TY(p.y) }), params: S.topo.params,
    gearById, selected: c.id === S.selectedGearId, meshOff: gearMeshOff(c),
    interactionBlocked: () => Boolean(S.drawingLink || S.drawingTriangle || S.drawingPolygon || S.placingMotor || S.pickBars),
    onSelect: id => { if (ensureModuleHome(compModuleId(id))) return; selectGear(id); }, onRotate: startGearManualRotate
  });
  if (update) frameUpdaters.push(update);
}
function drawGearManualHandles(pts) {
  renderGearManualHandles({
    gears: viewComps().filter(c => c.type === 'gear'), points: pts, svg,
    scale: View.getScale(), project: p => ({ x: TX(p.x), y: TY(p.y) }),
    selectedGearId: S.selectedGearId, onRotate: startGearManualRotate,
    registerUpdate: update => frameUpdaters.push(update)
  });
}
// 三點桿：用圓角三角板呈現，同時仍保留每條邊/孔位的求解語法。phase 'layered'：畫進
// draw() 依 zlift 算好的疊放層（透過 ctx.groupForLayer/triLayerByKey/triKey 取得對應 <g>）。
// 函式體照搬自原 draw() 內聯三角板迴圈、零行為改變（內部解構改名 a,b,d 以免遮蔽參數 c）。
function drawTrianglePart(c, pts, ctx) {
  if(c.fusedWith && Exporters.inspectFusion(S.comps,c,S.topo.params,Settings.exportSettings()).ok)return;
  c = memberEditor.displayComp(c);
  const hostedPlateMounts = ctx.hostedMounts ? ctx.hostedMounts.get(c.id) : null;
  const plateExtras = (hostedPlateMounts && hostedPlateMounts.length)
    ? Exporters.plateMountExtras(hostedPlateMounts) : null;
  renderPlate({
    component: c, points: pts, ctx, svg, scale: View.getScale(),
    project: p => ({ x: TX(p.x), y: TY(p.y) }), selectedId: S.selectedTriangleId,
    interactionBlocked: () => Boolean(S.drawingLink || S.drawingTriangle || S.drawingPolygon || S.placingMotor || S.pickBars),
    onFreeDrag: (e,id) => { if(ensureModuleHome(compModuleId(id)))return true; return Input.startFreeLinkDrag(e,id); },
    onSelect: id => { if (ensureModuleHome(compModuleId(id))) return; selectTriangle(id); }, shapeMode: plateShapeMode, plateExtras,
    platePath, roundedPath: roundedTriangleHullPath, vertices: plateVertices, localToWorld,
    onShapeDrag: startShapeDrag, onDeleteShapeVertex: deleteShapeVertex,
    registerUpdate: update => frameUpdaters.push(update)
  });
}
// 造形點的局部座標系＝解出的 p1、p2（與 plate-geometry 一致）。
// 造形點拖曳（plateBasisFor / startShapeDrag / shapeDrag* / deleteShapeVertex）已移到 ./plate-editor.js

// 齒條（rack-and-pinion）：與小齒輪嚙合的直線齒桿，沿 axisDeg 平移。齒形由 createRackPath 產，
// 每幀只更新平移（齒桿是剛體，p1 為其上一個材料點，整條跟著 p1 移動）。
function drawRackPart(c, pts) {
  const update = drawRack({ component: c, points: pts, comps: S.comps, svg, scale: View.getScale(), project: p => ({ x: TX(p.x), y: TY(p.y) }), params: { ...S.topo.params, selectedGearId: S.selectedGearId }, bodyHeightFor: rackBodyHeight, phaseShiftFor: rackPhaseShift, onSelectGear: selectGear });
  if (update) frameUpdaters.push(update);
}


function drawWorkpiecePart(c,pts){
  renderWorkpiece({ component: c, points: pts, comps: S.comps, svg, scale: View.getScale(), project: p => ({ x: TX(p.x), y: TY(p.y) }), pulleyRadius, circleRectCompression });
}



function pulleyRadius(c, fallback = 32) {
  return Number(S.topo.params[c.radiusParam]) || fallback;
}

function pulleyPinRadius(c, pitchR) {
  return c.pinRadiusParam
    ? (Number(S.topo.params[c.pinRadiusParam]) || Math.round(pitchR * 0.65))
    : (Number.isFinite(Number(c.pinRadius)) ? Number(c.pinRadius) : pitchR * 0.65);
}

// 皮帶輪：p1 為中心，p2 為輪緣輸出孔；旋轉角由 solver 反映在 p2 位置。
function drawPulleyPart(c, pts) {
  const sprocket = c.kind === 'sprocket';
  const update = drawPulley({ component: c, points: pts, svg, scale: View.getScale(), project: p => ({ x: TX(p.x), y: TY(p.y) }), radius: pulleyRadius, pinRadius: pulleyPinRadius,
    ...(sprocket ? { selected: c.id === S.selectedSprocketId, onSelect: selectSprocket,
      interactionBlocked: () => Boolean(S.drawingLink || S.drawingTriangle || S.drawingPolygon || S.placingMotor || S.pickBars || S.placingChain) } : {}) });
  if (update) frameUpdaters.push(update);
}

// 開口皮帶：畫成「兩段外公切線 + 兩段包覆圓弧」的完整路徑；傳動數學由 solver 處理。
function drawBeltPart(c, pts) {
  const update = drawBelt({ component: c, points: pts, comps: S.comps, theta: () => S.theta, svg, scale: View.getScale(), project: p => ({ x: TX(p.x), y: TY(p.y) }), radius: pulleyRadius });
  if (update) frameUpdaters.push(update);
}

// 凸輪從動件：p1 為凸輪軸心，p2 為沿 axisDeg 直動的從動點；滾子中心由凸輪相切幾何推出。
function drawCamPart(c, pts) {
  const update = renderCam({
    component: c, points: pts, svg, scale: View.getScale(),
    project: p => ({ x: TX(p.x), y: TY(p.y) }), params: S.topo.params,
    theta: () => S.theta, camRadius, camFollowerState
  });
  if (update) frameUpdaters.push(update);
}

// 登錄表：phase 決定繪製時機——'underlay'＝連桿之下（gear/rack 等機件）、'layered'＝畫進 zlift 疊放層（三點桿）。
const PART_DRAW = {
  gear:     { phase: 'underlay', draw: drawGearPart },
  rack:     { phase: 'underlay', draw: drawRackPart },
  cam:      { phase: 'underlay', draw: drawCamPart },
  pulley:   { phase: 'underlay', draw: drawPulleyPart },
  workpiece:{ phase: 'underlay', draw: drawWorkpiecePart },
  belt:     { phase: 'underlay', draw: drawBeltPart },
  triangle: { phase: 'layered',  draw: drawTrianglePart },
};

function draw() { if(S.holdDraw||renderMateCandidate())return;const r=drawNow();syncStage();return r; }   // M4：接合精靈預覽中，重畫看的是候選的作品
const fusionEditor=createFusionEditor({settings:Settings.exportSettings,pause,pushUndo,rebuild,draw,save:scheduleAutosave,selectGear,selectTriangle,positions:displayCoords,notify:transient});
function drawNow() {
  hydraulic?.sync(lastFullPts);
  const unit=document.getElementById('thetaUnit');
  if(unit){unit.textContent=hydraulic?.active()?'':inputIsLinear()?' mm':'°';unit.parentElement.title=hydraulic?.active()?'目前伸出量':inputIsLinear()?'距行程起點的位移（mm）':'目前角度';}
  if(inputIsLinear())document.getElementById('thetaVal').textContent=angleLabel(S.theta);
  fusionEditor.sync();
  mateTool.sync();   // M2：換分頁／模式或開始畫圖時關掉接合面工具，並更新按鈕
  syncModulePlates();   // G1：作品內容變了才讓固定板 home 幾何作廢（θ 不算內容）
  validateViewPlane();
  document.getElementById('projectName').textContent=S.topo.projectName||'';
  designTabsUi.render();   // H1：設計分頁列
  designShelf?.render();
  queueMicrotask(syncPalette);   // 等狀態文字更新後再給建議
  designGuide.sync(viewComps(),S.selectedNodeId||S.selectedLinkId||S.selectedTriangleId,S.mode);
  document.getElementById('hint').style.display = (inDesign()?viewComps():assemblyWork(S.comps,S.modules,S.topo).comps).length ? 'none' : 'block';   // 焦點分頁是空的也要提示
  const planeHint = document.getElementById('viewPlaneHint');
  if (planeHint) {
    const viewMod = S.viewPlane ? S.modules.find(m => m.id === S.viewPlane) : null;
    planeHint.textContent = viewMod ? `正在編輯「${viewMod.name}」的平面（正視）` : '';
    planeHint.style.display = viewMod ? 'block' : 'none';
  }
  clearOffHomeModuleSelection();
  memberEditor.sync();
  sliderEditor.syncLengthInput();
  const sweepControl = document.getElementById('memberSweepControl');
  const sweepSelected = viewComps().find(c => (c.id === S.selectedLinkId && c.type === 'bar') || (c.id === S.selectedTriangleId && c.type === 'triangle'));
  sweepControl.hidden = !sweepSelected;
  document.getElementById('memberSweepLabel').textContent = sweepSelected?.type === 'triangle' ? '查看活動範圍（第 1–3 孔）' : '查看活動範圍';
  sweepControl.title = sweepSelected?.type === 'triangle' ? '顯示第 1 孔到第 3 孔的掃動範圍（雨刷範例為 B–E）；不是實體刷片面積。' : '顯示桿件兩端的掃動範圍；不是實體刷片面積。';
  document.getElementById('memberSweepToggle').checked = !!sweepSelected && sweepMemberId === sweepSelected.id;
  if (sweepMemberId && !S.comps.some(c => c.id === sweepMemberId && ['bar', 'triangle'].includes(c.type))) sweepMemberId = null;
  moduleEditor.sync();
  bench.syncUI();   // 組立台：模組清單與接法面板（非組立模式時直接略過）
  gripperController?.syncVisibility();
  parallelLiftController?.syncVisibility();
  while (svg.firstChild) svg.removeChild(svg.firstChild);
  drawFrameGrid();
  frameUpdaters = [];
  sliderLayer = null;
  recountBanner = null;
  if (!S.compiled || !S.comps.length) {
    // 機構已清空：作廢上一機構的模型快照。否則 drawGround() → motorFrameExportMounts()
    // 的預設參數會撿到舊 lastModelInputs 裡已刪馬達的安裝座，畫出一塊幽靈機架板。
    lastModelInputs = null;
    lastFullPts = null;
    drawGround();   // 空畫布：固定銷不足 → fallback 到地面基線
    liveClampPointIds = null;
    updateWorkRangeCard(null);
    updateMechanismStatus(null);
    updateSolveBanner(null, 0);
    Tools.drawDrawPreview();   // 空畫布也要顯示正在拉出的第一根連桿
    Tools.drawTrianglePreview();
    Tools.drawPolygonPreview();
    bench.drawDesignContext(svg,p=>({x:TX(p.x),y:TY(p.y)}));
    chainEditor?.drawPreview();   // 放鏈輪中：空畫布也要看到第一個鏈輪
    return;
  }

  const { pts: allPts, sol } = solveFrame();
  lastFullPts = allPts;
  // 目前平面：只畫這個平面的零件與點；solve／播放仍是全域（O3、O-D3）。
  const vComps = viewComps();
  const vIds = viewPointIds();
  const pts = filterToView(allPts, vIds);
  lastFramePts = pts;
  updateMechanismStatus(sol);
  const vis0 = S.compiled.visualization || { links: [], polygons: [] };
  const viewCompiled = !vIds ? S.compiled : {
    ...S.compiled,
    visualization: {
      ...vis0,
      links: (vis0.links || []).filter(l => vIds.has(l.p1) && vIds.has(l.p2)),
      polygons: (vis0.polygons || []).filter(pg => (pg.points || []).every(id => vIds.has(id)))
    }
  };

  // 全域（所有平面）的馬達中心：安裝座與匯出／3D 輸入維持全域，只有「畫什麼」依平面過濾。
  const sceneIdsAll = collectSceneIds({ compiled: S.compiled, comps: S.comps, motorPointIds: Model.motorPointIds(S.comps) });
  const allModelMotorIds = sceneIdsAll.modelMotorCenterIds;
  const sceneIds = collectSceneIds({ compiled: viewCompiled, comps: vComps, motorPointIds: Model.motorPointIds(vComps) });
  if (vIds) {
    sceneIds.motorCenterIds = new Set([...sceneIds.motorCenterIds].filter(id => vIds.has(id)));
    sceneIds.modelMotorCenterIds = new Set([...sceneIds.modelMotorCenterIds].filter(id => vIds.has(id)));
  }
  const { groundIds, motorCenterIds, modelMotorCenterIds, camCenterIds } = sceneIds;
  const motorMounts = buildMotorMounts(allModelMotorIds, groundIds);
  // 地基：用「當前」pts＋mount 算共用 frameGeometry（放馬達即變形），畫在最底層。
  // 已宣告宿主機架桿的 mount 不進地基——特徵切在宿主桿身上，2D 桿身照合併外形畫（見連桿迴圈）。
  const mountSplit2d = Exporters.splitMountsByHost(S.comps,
    motorFrameExportMounts({ pts: allPts, motorCenterIds: allModelMotorIds, motorMounts }));
  const frameGeometry2d = S.viewPlane ? null : Exporters.inspectFrameExport(
    viewFrameNodes(), Settings.exportSettings(), viewMounts(viewWorldMounts(mountSplit2d.free)));
  drawGround(frameGeometry2d);
  // G1：已安裝模組的固定板：主視圖畫同平面（plane null）的，「編輯這個模組」平面視圖畫該平面的；在所有零件之下，播放時跟著模組動。
  if (S.modules.some(m => m && m.mount)) {
    const platesNow = P => modulePlates.at(P, () => motorFrameExportMounts({ pts: pointCoords(), motorCenterIds: allModelMotorIds, motorMounts })).filter(pl => (pl.plane || null) === (S.viewPlane || null) && (!inDesign() || pl.moduleId === S.designFocus));   // 設計模式只畫焦點模組自己的底板
    renderModulePlates({ plates: platesNow(allPts), svg, project: p => ({ x: TX(p.x), y: TY(p.y) }), getPlates: platesNow, registerUpdate: fn => frameUpdaters.push(fn) });
  }
  const connectionExtras = S.modules.some(m=>m.mount?.face?.selection?.fastener || m.mount?.face?.selection?.brackets?.enabled&&(m.mount.face.selection.brackets.fitToEdge||vComps.some(c=>c.barFusion))) ? orthoExtrasNow() : null;
  const tabNutGeometry = connectionExtras?.tabNutGeometry || {};
  for(const c of vComps)if(c.boxPanel&&!tabNutGeometry[c.id])tabNutGeometry[c.id]=tabNutPartGeometry({},c);
  const renderScene = prepareRenderScene({
    compiled: viewCompiled, comps: vComps, points: pts, frameGeometry: frameGeometry2d, sceneIds,
    computeBodyLayers, motorAssemblyLayerForBody, motorMounts
  });
  const { isGroundBar, triangleEdgeKeys, triangleKey: triKey, bodyLayers, linkLayer, triangleLayerByKey: triLayerByKey } = renderScene;
  drawMotorMountHoles(motorCenterIds, motorMounts, pts);
  const trajectoryData = getTrajectoryData();
  const visibleTraces = trajectoryData?.filter(trace => !trace.sweepOnly);
  drawWorkRange(visibleTraces, pts);
  drawManualTrace();

  // 馬達本體是固定在機架背後的動力源，必須先建立在機件 underlay 之下；
  // 否則 2D 會看起來像馬達蓋在齒輪/齒條最前面。
  const motorLayer = document.createElementNS(SVG_NS, 'g');
  svg.appendChild(motorLayer);

  // 零件繪製分派（slice 2 登錄表化）— 'underlay' 機件畫在連桿之下（z 序與原本一致）。
  [...vComps.filter(c => c.type === 'belt'), ...vComps.filter(c => c.type !== 'belt')]
    .forEach(c => { const e = PART_DRAW[c.type]; if (e && e.phase === 'underlay') e.draw(c, pts); });

  // 依層級建立 <g> 容器，append 順序＝疊放順序（內層在底、外層在上）。
  // motorLayer 已經在 underlay 機件之前建立；節點等在這之後直接接到 svg（疊在最上層）。
  const sortedLayers = [...new Set(bodyLayers)].sort((a, b) => a - b);
  const layerGroups = new Map();
  sortedLayers.forEach(L => {
    const g = document.createElementNS(SVG_NS, 'g');
    layerGroups.set(L, g);
    svg.appendChild(g);
  });
  const groupForLayer = (L) => layerGroups.get(L) || motorLayer;

  // 三點桿繪製分派（slice 2 登錄表化）— 'layered' 畫進對應 zlift 疊放層（ctx 帶層查詢 helper）。
  // hostedMounts：靜態結構板承載的馬達安裝特徵（穿板槽/耳孔），板身直接開槽。
  const triCtx = { groupForLayer, triLayerByKey, triKey, tabNutGeometry, hostedMounts: mountSplit2d.hosted };
  vComps.forEach(c => { const e = PART_DRAW[c.type]; if (e && e.phase === 'layered') e.draw(c, pts, triCtx); });

  // 動力來源本體：畫在桿件底下，曲柄轉在它上面。依型號畫 TT馬達或 MG995 伺服。
  // 朝向＝對準接在馬達中心、非曲柄的那根桿（指向它的另一端）；沒有就朝最近的另一個地錨；都沒有才朝下。
  // 注意：馬達記在「節點」上（point.type='motor'），曲柄那根桿的 isInput 通常仍是 false，
  // 光靠 !c.isInput 排不掉曲柄。改用 input_crank 步驟算出曲柄動端，明確把曲柄那根桿排除。
  // 多馬達：標籤加編號（M1/M2…），控制中的那顆用醒目色，一眼看出現在在動誰。
  const multiMotor = designMotorIds().size > 1;
  const motorIdForCenter = (nodeId) => {
    for (const c of S.comps) {
      if (c.motorMount?.center === nodeId && (c.physicalMotor || c.motorMount.motor)) return String(c.physicalMotor || c.motorMount.motor);
      for (const pt of [c.p1, c.p2, c.p3, ...(c.holes || []), ...(c.standardBlank?.mountHoles || [])]) {
        if (pt && pt.id === nodeId && (pt.physicalMotor)) return String(pt.physicalMotor);
      }
    }
    return '';
  };
  motorCenterIds.forEach(id => {
    const p = pts[id]; if (!p || !Number.isFinite(p.x)) return;
    // 機架桿馬達：殼鎖在 motorCarrier 那根桿上，本體朝向跟著機架桿逐幀旋轉；
    // 世界機架馬達維持既有的一次性朝向（mount / computeMotorRotDeg）。
    const inputBarHere = S.comps.find(c => c.type === 'bar' && c.isInput && c.p1 && c.p2 &&
      ((c.p1.id === id && c.p1.physicalMotor) || (c.p2.id === id && c.p2.physicalMotor)));
    const carrierBar = inputBarHere && inputBarHere.motorCarrier && !['horizontal', 'vertical'].includes(motorMounts.get(id)?.orientation)
      ? S.comps.find(k => k.type === 'bar' && k.id === inputBarHere.motorCarrier) : null;
    const mount = motorMounts.get(id);
    const staticRotDeg = mount ? mount.rotDeg : computeMotorRotDeg(id, pts, groundIds);
    const rotFor = (P) => {
      if (!carrierBar || !carrierBar.p1 || !carrierBar.p2) return staticRotDeg;
      const farId = carrierBar.p1.id === id ? carrierBar.p2.id : carrierBar.p1.id;
      const ctr = P[id], far = P[farId];
      if (!ctr || !far || !Number.isFinite(far.x)) return staticRotDeg;
      return Math.atan2(-(far.x - ctr.x), -(far.y - ctr.y)) * 180 / Math.PI + (mount?.reversed ? 180 : 0) - (mount?.angleDeg||0);  // 同 computeMotorRotDeg 慣例
    };
    const rotDeg0 = rotFor(pts);
    const motorType = motorTypeForCenter(id), isServo = motorType === 'mg995';
    const body = isServo ? Render.drawMG995Servo(p.x, p.y, rotDeg0, motorLayer)
                         : motorType === 'n20' ? Render.drawN20Motor(p.x, p.y, rotDeg0, motorLayer) : Render.drawTTMotor(p.x, p.y, rotDeg0, motorLayer);
    body.dataset.motorBody=id;body.style.pointerEvents='auto';body.addEventListener('pointerdown',e=>guardedNodeDown(e,id));
    const mId = motorIdForCenter(id);
    const isActive = mId && String(S.activeMotor) === mId;
    const labelText = (isServo ? 'MG995' : motorType === 'n20' ? 'N20' : 'TT') + (multiMotor && mId ? `·M${mId}` : '') + (S.comps.some(c=>c.type==='motor'&&c.p1.id===id)?' · 未接輸出':'');
    const labelColor = multiMotor
      ? (isActive ? '#d35400' : '#95a5a6')
      : (isServo ? '#2c6fbb' : '#c9971b');
    const label = Render.drawMotorLabel(p.x, p.y, labelText, labelColor, motorLayer);
    // 每幀更新：本體只改 transform（位置+朝向）、標籤只改 x/y；縮放在播放時不變故內部尺寸免重算。
    const updateMotor = (P) => {
      const q = P[id];
      const ok = q && Number.isFinite(q.x) && Number.isFinite(q.y);
      body.style.display = ok ? '' : 'none';
      label.style.display = ok ? '' : 'none';
      if (!ok) return;
      body.setAttribute('transform', `translate(${TX(q.x)} ${TY(q.y)}) rotate(${rotFor(P)})`);
      label.setAttribute('x', TX(q.x));
      label.setAttribute('y', TY(q.y) - 16 * View.getScale());
    };
    // 凸輪軸心固定在機架上；馬達只需畫一次，避免加入一般曲柄的逐幀更新鏈。
    if (!camCenterIds.has(id)) frameUpdaters.push(updateMotor);
  });

  // 桿件：依層級放進對應的 <g>（內層在底、外層在上）；同層內紅色曲柄最後畫不被蓋住。
  const { linksToDraw, countMissing: countMissingLinks } = renderLinks({
    params:S.topo.params,exportSettings:{...Settings.exportSettings(),drive:S.fabrication?.drive},
    links: viewCompiled.visualization.links || [], comps: S.comps, points: pts, triangleEdgeKeys, isGroundBar,
    selectedLinkId: S.selectedLinkId, pickBars: S.pickBars,
    interactionBlocked: () => Boolean(S.drawingLink || S.drawingTriangle || S.drawingPolygon),
    onTryPick: tryPickBar,
    onFreeDrag: (e, linkId) => {
      if (ensureModuleHome(compModuleId(linkId))) { e?.preventDefault?.(); e?.stopPropagation?.(); return true; }
      return Input.startFreeLinkDrag(e, linkId);
    },
    onSelect: id => { if (ensureModuleHome(compModuleId(id))) return; selectLink(id); },
    groupForLayer, linkLayer, groundIds, hullRadius: HULL_R_WORLD, scale: View.getScale(),
    tabNutGeometry, connectionExtras, barHullPath, project: p => ({ x: TX(p.x), y: TY(p.y) }), hostedMounts: mountSplit2d.hosted,
    holeRadius: Settings.exportSettings().holeDiameterMm / 2,
    inspectHostedFrame: (nodes, mounts, comp) => Exporters.inspectFrameExport(nodes, { ...Settings.exportSettings(), barWidthMm: memberStock(comp).widthMm }, mounts),
    registerUpdate: update => frameUpdaters.push(update)
  });
  updateSolveBanner(sol, countMissingLinks(pts));
  recountBanner = (P, s) => updateSolveBanner(s, countMissingLinks(P));

  // 側影帶（直角安裝的子模組／子視圖裡的宿主）：用全域解 allPts 算，畫在零件之上、節點之下。
  drawBands(allPts);

  // 滑軌：放進專屬動態層。滑軌數量少且結構複雜（軌道/滑塊/活塞/固定孔多件），
  // 播放時就地清空重畫整層、與重建共用 drawSliders（零分歧），代價可忽略。
  sliderLayer = document.createElementNS(SVG_NS, 'g');
  svg.appendChild(sliderLayer);
  drawSliders(pts, sliderLayer);

  // 吸附高亮：拖曳時靠近的接點亮綠圈
  if ((S.dragId || S.dragLinkId) && S.snapTarget && pts[S.snapTarget] && Number.isFinite(pts[S.snapTarget].x)) {
    const t = pts[S.snapTarget];
    const ring = document.createElementNS(SVG_NS, 'circle');
    ring.setAttribute('cx', TX(t.x)); ring.setAttribute('cy', TY(t.y));
    ring.setAttribute('r', mobilePrompt() ? 24 : 14); ring.setAttribute('fill', 'none');
    ring.setAttribute('stroke', '#2ecc71'); ring.setAttribute('stroke-width', mobilePrompt() ? 4 : 3);
    svg.appendChild(ring);
  }

  // 節點（可拖曳；普通孔由插銷工具接合）
  // 節點型別（rect/circle）、樣式、半徑只由結構性狀態（地錨/馬達/固定孔/S.dragId）決定——
  // 播放期間這些都不變，故建一次、每幀只更新座標。
  // 齒輪輪緣銷不畫成通用浮動節點——改由齒輪自己畫成「螺栓孔」（見上面齒輪繪製）。
  const gearPinIds = new Set(vComps.filter(c => c.type === 'gear' && c.p2).map(c => c.p2.id));
  const pulleyPinIds = new Set(vComps.filter(c => c.type === 'pulley' && c.p2).map(c => c.p2.id));
  const camFollowerIds = new Set(vComps.filter(c => c.type === 'cam' && c.p2).map(c => c.p2.id));
  const workpieceIds = new Set(vComps.filter(c=>c.type==='workpiece'&&c.p1).map(c=>c.p1.id));
  const hiddenPointIds = new Set(Object.keys(pts).filter(id => isHiddenSliderRailPoint(id) || isSliderMountPoint(id)));
  const screenMatrix=svg.getScreenCTM(),screenBounds=svg.getBoundingClientRect();
  if(screenMatrix)for(const id of hiddenGridHoles(vComps,pts,{modules:S.modules,params:S.topo.params,
    keep:[S.selectedNodeId,S.dragId,S.topo.tracePoint,...S.topo.tracePoints||[]],bounds:screenBounds,
    project:p=>new DOMPoint(TX(p.x),TY(p.y)).matrixTransform(screenMatrix)}))hiddenPointIds.add(id);
  vComps.filter(c=>c.boxPanel).forEach(c=>[c.p1,c.p2].forEach(p=>hiddenPointIds.add(p.id)));
  vComps.filter(c=>c.wheelWidthMm!==undefined).forEach(c=>hiddenPointIds.add(c.p2.id));
  // 軸承與法蘭的非格孔沿用加工孔表，隨當前解更新。
  for(const [id,holes] of axleHoles(S.comps)){
    const c=vComps.find(q=>q.id===id);
    if(!c)continue;
    const circles=holes.map(()=>{
      const el=document.createElementNS(SVG_NS,'circle');
      el.setAttribute('fill','#fff');
      el.setAttribute('stroke','#334155');
      el.setAttribute('pointer-events','none');
      svg.append(el);
      return el;
    });
    const update=points=>{
      const a=points[c.p1.id],b=points[c.p2.id];
      if(!a||!b)return;
      const t=Math.atan2(b.y-a.y,b.x-a.x),cos=Math.cos(t),sin=Math.sin(t);
      holes.forEach(({u,v,diameterMm},i)=>{
        const el=circles[i];
        el.setAttribute('cx',TX(a.x+u*cos-v*sin));
        el.setAttribute('cy',TY(a.y+u*sin+v*cos));
        el.setAttribute('r',Math.abs(TX(diameterMm/2)-TX(0)));
      });
    };
    update(pts);
    frameUpdaters.push(update);
    for(const p of [c.p1,...c.holes||[]])if(holes.some(h=>Math.hypot((p.u??0)-h.u,(p.v??0)-h.v)<h.diameterMm/2))hiddenPointIds.add(p.id);
  }
  const nodeHoleRadii = new Map();
  for(const c of vComps.filter(c=>['bar','triangle'].includes(c.type))){
    for(const p of [c.p1,c.p2,c.p3].filter(Boolean))nodeHoleRadii.set(p.id,Math.max(nodeHoleRadii.get(p.id)||0,memberHoleDiameter(c,Settings.exportSettings())/2));
    for(const p of c.holes||[])nodeHoleRadii.set(p.id,Math.max(nodeHoleRadii.get(p.id)||0,(p.diameter||3.2)/2));
  }
  for (const gear of vComps.filter(c => c.type === 'gear')) {
    for (const h of gear.holes || []) nodeHoleRadii.set(h.id, h.diameter/2);
  }
  renderNodes({
    holeRadii: nodeHoleRadii,
    shaftCenterIds: new Set(vComps.filter(c=>c.isInput&&c.ttOutput==='shaft'&&(c.motorType || 'tt')==='tt').map(c=>c.motorMount?.center||c.p1.id)),
    points: pts, svg, groundIds, motorCenterIds, camCenterIds, hiddenPointIds, unusedIds: Exporters.undrilledIds(S.comps,S.modules,S.topo.params), pointLabel: id => pointDisplayName(vComps,id),
    gearPinIds, pulleyPinIds, camFollowerIds, workpieceIds, dragId: S.dragId,
    sliderMountInfo, project: p => ({ x: TX(p.x), y: TY(p.y) }),
    onPointerDown: guardedNodeDown, registerUpdate: update => frameUpdaters.push(update),
    mountedBaseIds: moduleMountedBaseIds(S.comps, S.modules), touchTargets: mobilePrompt()
  });

  drawGearManualHandles(pts);
  if(pinUI)pinUI.renderPins(vComps,pts,p=>({x:TX(p.x),y:TY(p.y)}),u=>frameUpdaters.push(u));
  else loadPinUI().then(()=>draw());
  drawFrameHandle();   // 機架移動把手：畫在節點之上，才點得到、拖得動
  const updateMemberDimensions = drawMemberDimensions({
    svg, comp: memberEditor.displayComp(memberEditor.selected()), points: pts, params: S.topo.params,
    selected: S.selectedTriangleId ? S.triSide : 'g', project: p => ({ x: TX(p.x), y: TY(p.y) }),
    onSelect: memberEditor.selectDimension
  });
  if (updateMemberDimensions) frameUpdaters.push(updateMemberDimensions);
  const updateJawTip = jawTipHandle.draw(pts);
  if (updateJawTip) frameUpdaters.push(updateJawTip);
  const updateModuleHandle = moduleDrag.draw(pts);
  if (updateModuleHandle) frameUpdaters.push(updateModuleHandle);
  const updateGripperObject = gripperObject.draw(pts);
  if (updateGripperObject) frameUpdaters.push(updateGripperObject);
  const updateMates = mateTool.render();   // M2：接合面（工具開著＝可點；平常＝淡淡的已標記號）
  if (updateMates) frameUpdaters.push(updateMates);
  Tools.drawDrawPreview();   // 畫桿模式：疊在最上層的拖曳預覽
  Tools.drawTrianglePreview(); // 三點桿模式：疊在最上層的三角預覽
  Tools.drawPolygonPreview();  // 多邊形板模式：疊在最上層的預覽
  chainEditor?.drawPreview();  // 鏈輪放置模式：第一個鏈輪與對齊後的第二個鏈輪預覽
  if(!hydraulic&&S.comps.some(c=>c.type==='syringe'))loadSyringeUI();
  hydraulic?.render(allPts,sol?.isValid===true);
  drawMemberSweep(trajectoryData);
  drawTraceTrajectory(visibleTraces); // Trace stays visible over plate faces; hit testing remains on the holes.
  if (S.topo.dimensions?.length && !dimUI) loadDimUI();
  const updateDims = dimUI?.render(allPts);   // 量尺：標註層疊在最上面，播放時逐幀更新
  if (updateDims) frameUpdaters.push(updateDims);

  gm?.drawMarks(S,svg,pts,TX,TY);
  // 編輯把手最後繪製，避免被針筒外形或尺寸標註遮住。
  if(!playbackActive&&(S.selectedNodeId||S.selectedLinkId||S.selectedTriangleId||S.selectedSliderId||S.selectedGearId||S.frameEditorOpen)){
    if(!editingHandles)editingHandles=import('./editing-handles.js').then(m=>{editingHandles=m;draw();});
    editingHandles.drawEditingHandles?.({mounts:motorMounts,pause,pushUndo,rebuild,notify:transient,svg,points:pts,project:p=>({x:TX(p.x),y:TY(p.y)}),member:memberEditor,slider:sliderEditor,gear:gearEditor,redraw:draw,openEditor:openMobileEditPanel,comps:viewComps(),frame:S.frameEditorOpen?{nodes:frameGroundInfo().nodes,geometry:frameGeometry2d,info:frameSizeInfo(),set:setFrameSize,change:changeFrameGround}:null});
  }

  // 把這一幀的姿勢同步給 3D 預覽（開著時才推；平面路徑零負擔）
  if(!playbackActive&&S.selectedSprocketId)chainEditor?.drawHandle();
  bench.drawDesignContext(svg,p=>({x:TX(p.x),y:TY(p.y)}));
  // polygons 一併帶上：3D 用它把三點桿畫成實心板，並過濾掉與三角板邊重疊的桿（避免分身）。
  // motorCenterIds：3D 把這些中心畫成沉在機構背面的馬達，輸出軸往上帶動曲柄。
  // motorTypes：每個馬達中心的型號（'tt'/'mg995'），讓 3D 也畫出對應外形。
  const motorTypes = new Map();
  allModelMotorIds.forEach(id => motorTypes.set(id, motorTypeForCenter(id)));
  lastModelInputs = buildPreviewModelInputs({
    comps: S.comps, params: S.topo.params, theta: S.theta,
    links: vIds ? [...(S.compiled.visualization.links || [])].sort((a, b) => (a.style === 'crank' ? 1 : 0) - (b.style === 'crank' ? 1 : 0)) : linksToDraw,
    points: allPts, groundIds, motorCenterIds: allModelMotorIds, motorTypes, motorMounts,
    polygons: S.compiled.visualization.polygons || [], sliderTravelStart, sliderTravelEnd,
    sliderBodyLength, rackBodyHeight, rackPhaseShift, pulleyRadius, pulleyPinRadius
  });
  // 直角子平面的 3D 場景另建：疊放層（zlift）要標到所有平面的連桿與三角板，不只目前視圖那一頁。
  if (hasOrthogonalModules()) markAllPlaneZlift(S.compiled.visualization.links, S.compiled.visualization.polygons || [], S.comps);
  // O6：有直角安裝時另備一份「全平面」輸入（3D 預覽依平面各建場景、再把子平面立起來）。
  lastModelInputsAll = !(hasOrthogonalModules() || (inDesign() && vIds)) ? null : buildPreviewModelInputs({   // 設計模式的 3D 也要全域輸入，再依焦點過濾
    comps: S.comps, params: S.topo.params, theta: S.theta,
    links: [...(S.compiled.visualization.links || [])].sort((a, b) => (a.style === 'crank' ? 1 : 0) - (b.style === 'crank' ? 1 : 0)),
    points: allPts, groundIds: sceneIdsAll.groundIds, motorCenterIds: allModelMotorIds, motorTypes, motorMounts,
    polygons: S.compiled.visualization.polygons || [], sliderTravelStart, sliderTravelEnd,
    sliderBodyLength, rackBodyHeight, rackPhaseShift, pulleyRadius, pulleyPinRadius
  });
  if (view3DActive) push3D();
}

// 8 mm LEGO-hole reference grid. It is deliberately a visual aid only; the
// actual snap remains in snapFramePoint() so all fixed-point editing paths use
// the same constraint.
function drawFrameGrid() {
  if (!(S.frameEditorOpen || S.dragFrame || (S.dragId && pointIsGround(S.dragId)))) return;   // 只在選到機架／拖固定孔時顯示
  const step = LEGO_STEP * View.getScale();
  if (!Number.isFinite(step) || step < 3) return;
  const mod = (value, divisor) => ((value % divisor) + divisor) % divisor;
  const x0 = mod(TX(0), step), y0 = mod(TY(0), step);
  const dots = document.createElementNS(SVG_NS, 'g');
  dots.setAttribute('aria-label', '8mm reference grid');
  dots.style.pointerEvents = 'none';
  const radius = Math.max(0.7, Math.min(1.4, step * 0.09));
  for (let x = x0; x <= W; x += step) {
    for (let y = y0; y <= H; y += step) {
      const dot = document.createElementNS(SVG_NS, 'circle');
      dot.setAttribute('cx', x.toFixed(2)); dot.setAttribute('cy', y.toFixed(2));
      dot.setAttribute('r', radius.toFixed(2)); dot.setAttribute('fill', '#9fb1c5'); dot.setAttribute('fill-opacity', '0.28');
      dots.appendChild(dot);
    }
  }
  svg.appendChild(dots);
}

// 滑軌繪製：畫進指定 parent。重建（draw）與播放（renderFrame）共用同一段碼，確保零分歧。
function drawSliders(pts, parent) {
  viewComps().filter(c => c.type === 'slider' && c.p1 && c.p2 && c.p3).forEach(sl => {
    const a = pts[sl.p1.id], b = pts[sl.p2.id], s = pts[sl.p3.id];
    const ma = sl.m1 && pts[sl.m1.id] ? pts[sl.m1.id] : a;
    const mb = sl.m2 && pts[sl.m2.id] ? pts[sl.m2.id] : b;
    if (![a, b].every(p => p && Number.isFinite(p.x))) return;
    const isSel = sl.id === S.selectedSliderId;
    Render.drawSliderTrack(a, b, isSel, parent, ma, mb);
    if (isSel) Render.drawSliderTravelMarks(a, b, sl.baseEnd === 'p2' ? b : a, sliderTravelStart(sl), sliderTravelEnd(sl), parent);
    if (s && Number.isFinite(s.x)) {
      const dirDeg = Math.atan2(TY(b.y) - TY(a.y), TX(b.x) - TX(a.x)) * 180 / Math.PI;
      if (sl.isInput) Render.drawPiston(a, b, s, sl.baseEnd === 'p2' ? b : a, parent);
      Render.drawSliderBlock(s, dirDeg, sl.isInput, isSel, parent, sliderBodyLength(sl));
      Render.drawMotorLabel(s.x, s.y, sl.isInput ? '活塞' : '滑塊', sl.isInput ? '#1f8f4e' : '#107a63', parent);
    }
    // 透明命中區：點軌道（非接點處）即選取滑軌，叫出屬性列。
    const hit = document.createElementNS(SVG_NS, 'path');
    hit.setAttribute('d', barHullPath(a, b));
    hit.setAttribute('fill', 'transparent');
    hit.setAttribute('data-pick-component',sl.id);
    hit.style.cursor = 'pointer';
    hit.addEventListener('pointerdown', (e) => {
      if (S.drawingLink || S.drawingTriangle || S.drawingPolygon || S.placingMotor || S.pickBars) return;
      e.stopPropagation();
      selectSlider(sl.id);
    });
    parent.appendChild(hit);
    // 固定孔畫在命中區之上，才能被點到（拖曳 / 放馬達）；否則命中區會把點擊吃掉。
    Render.drawSliderMountHole(ma, sl.m1?.id, isSel, 'M1', parent);
    Render.drawSliderMountHole(mb, sl.m2?.id, isSel, 'M2', parent);
    if (isSel) {
      Render.drawMountLabel(ma, 'M1', parent);
      Render.drawMountLabel(mb, 'M2', parent);
    }
  });
}

// 播放快路徑：只重解 + 跑各更新器就地改幾何，不拆 DOM 結構。只有 play() 迴圈會呼叫。
// 結構（零件/選取/縮放/拖曳）在播放期間不變，故安全；任何結構變更都走 draw() 完整重建。
function renderFrame(...a) { if(renderMateCandidate())return;return renderFrameNow(...a); }
function renderFrameNow() {
  const measuring=playbackProbe?.active(),started=measuring?performance.now():0;
  frame3dCpu={poseMs:0,submit3dMs:0};frameCpu=null;
  if (clearOffHomeModuleSelection()) { draw(); return; }
  if (!S.compiled || !S.comps.length || !frameUpdaters.length) { draw(); return; }
  const { pts: allPts, sol } = solveFrame();
  const solvedAt=measuring?performance.now():0;
  lastFullPts = allPts;
  const pts = filterToView(allPts);
  lastFramePts = pts;
  updateLiveClampDistance(pts);
  frameUpdaters.forEach(fn => fn(allPts));   // 更新器只碰自己的點 id；側影帶要用全域解
  // 滑軌動態層：就地清空重畫（共用 drawSliders）
  if (sliderLayer) {
    while (sliderLayer.firstChild) sliderLayer.removeChild(sliderLayer.firstChild);
    drawSliders(pts, sliderLayer);
  }
  if (recountBanner) recountBanner(pts, sol);
  updateMechanismStatus(sol);
  const drawnAt=measuring?performance.now():0;
  // 3D 鏡像：沿用重建時算好的結構，只換這一幀的 pts
  if (view3DActive && lastModelInputs) {
    const cams = (lastModelInputs.cams || []).map(c => ({ ...c, thetaDeg: S.theta }));
    lastModelInputs = { ...lastModelInputs, pts, cams };
    if (lastModelInputsAll) {
      const camsAll = (lastModelInputsAll.cams || []).map(c => ({ ...c, thetaDeg: S.theta }));
      lastModelInputsAll = { ...lastModelInputsAll, pts: allPts, cams: camsAll };
    }
    push3D();
  }
  if(measuring)frameCpu={solveMs:solvedAt-started,draw2dMs:drawnAt-solvedAt,...frame3dCpu,valid:lastSolveValidity.valid};
}

// 用最近一幀的求解結果建場景模型，推進 3D viewer
function push3D() { if(renderMateCandidate())return;return push3DNow(); }
function push3DNow() {
  const measuring=playbackProbe?.active(),started=measuring?performance.now():0;
  if (!viewer3D || !lastModelInputs) return;
  // 有直角安裝時，主平面場景只用主平面的輸入；其餘平面由 buildOrthogonalChildren 另建並立起來。
  // H1：設計模式的 3D 只畫焦點分頁（直角子模組在自己的平面平放，不立起來）；組立模式照舊畫全部。
  const designView = inDesign() && S.modules.length && lastModelInputsAll;
  function sceneFor(hidden) {
    const work=inDesign()?{comps:S.comps,modules:S.modules}:assemblyWork(S.comps,S.modules,S.topo);
    const sceneComps = hidden.size ? work.comps.filter(c=>!hidden.has(c.moduleId)) : work.comps;
    const sceneModules = hidden.size ? work.modules.filter(m=>!hidden.has(m.id)) : work.modules;
    const scoped=hidden.size || work.comps.length!==S.comps.length;
    const visibleInputs = input => scoped ? focusInputs(input,sceneComps) : input;
    const allPlanes = !designView && hasOrthogonalModules() && lastModelInputsAll ? visibleInputs(lastModelInputsAll) : null;
    const planesApi = designView ? focusInputs(lastModelInputsAll, viewComps()) : allPlanes ? planeInputs(allPlanes, sceneComps, sceneModules, null) : visibleInputs(lastModelInputs);
    const { links, pts, groundIds, motorCenterIds, motorTypes, motorMounts, polygons, sliders, gears, racks, cams, pulleys, belts } = planesApi;
    const stockMm=Number(S.fabrication?.cnc?.stockThicknessMm) || FABRICATION_DEFAULTS.cnc.stockThicknessMm;
    const catalog=(hidden.size?assemblyViewGeometrySource:partGeometrySource).get({comps:sceneComps,modules:sceneModules,params:S.topo.params,fabrication:S.fabrication || {},
      exportSettings:Settings.exportSettings(),frameNodes:designView?viewFrameNodes():Model.frameConnectorNodes(machineFrameComps(sceneComps,sceneModules)),mounts:scoped?undefined:homeMountsNow(),
      frameMounts:designView?viewMounts(viewWorldMounts(Exporters.splitMountsByHost(S.comps,homeMountsNow()).free)):undefined,includeSpareFrames:!inDesign()});
    const frameGeometry=designView&&S.viewPlane?null:catalog.parts.frame || null;
    const plates=catalog.frameHomes.filter(h=>!designView || h.moduleId===S.designFocus).map(h=>({moduleId:h.moduleId,plane:h.plane,
      outlines:h.geometry.outlines,outline:h.geometry.outlines[0],holes:h.geometry.holes,cutouts:h.geometry.cutouts,thicknessMm:catalog.parts[h.name]?.thicknessMm || h.stockMm}));
    const model=buildMaterialScene({comps:sceneComps,modules:sceneModules,params:S.topo.params,catalog,inputs:planesApi,allPlanes,
      points:allPlanes?allPlanes.pts:designView?lastModelInputsAll.pts:pts,stockMm,frameGeometry,plates,plane:designView?(S.viewPlane || null):null,
      assemblyScope:!designView,combineSyringeFrame:inDesign(),asm:inDesign()?S.assembly:simulationScope().assembly,plan:modulePlates.plan(),exportSettings:Settings.exportSettings(),joint:jointSettingsNow(),hullR:HULL_R_WORLD,solveValidity:lastSolveValidity});
    return {model,planesApi,allPlanes};
  }
  const hidden=inDesign()?new Set():closedAssemblyIds(S.modules);
  const {model,planesApi,allPlanes}=sceneFor(new Set());
  const shown=hidden.size?sceneFor(hidden).model:model;
  if(benchmarkSession&&!playbackProbe.active())benchmarkCoverage={materialParts:model.materialParts.length,holes:model.materialParts.reduce((n,p)=>n+p.geometry.holes.length,0),cutouts:model.materialParts.reduce((n,p)=>n+p.geometry.cutouts.length,0),bracketWings:model.materialParts.filter(p=>p.geometry.kind==='bracket-wing').length,screwInstances:model.materialParts.filter(p=>p.geometry.kind==='screw').length,legacyHardware:[model,...(model.orthogonal || []).map(c=>c.model)].map(m=>({motors:m.motors?.length || 0,pins:m.pins?.length || 0})),geometryCounters:viewer3D.cacheStats()};
  const posedAt=measuring?performance.now():0;
  if(inDesign())shown.syringes=assemblySyringeShapes(shown,viewComps(),S.modules,S.topo.params,lastFullPts,{flatten:true});
  hydraulic?.setMountPreview(shown.syringes || []);
  if(S.mode==='bench'&&S.topo.robot?.space?.boards)shown.brackets=[...(shown.brackets || []),...boardBoxes(shown.materialParts,S.topo.robot.space.boards)];
  if (S.mode === 'bench') stageUi?.dress(shown);
  viewer3D.update(shown); lastShown = shown;
  if(measuring)frame3dCpu={poseMs:posedAt-started,submit3dMs:performance.now()-posedAt};
  bench.afterScene({ pts: planesApi.pts, ptsAll: allPlanes ? allPlanes.pts : planesApi.pts, model, shown });
  if(S.mode==='bench'&&!playbackActive&&!bench.inCandidate?.())import('./machine-summary-ui.js').then(m=>m.showSummary(model,window.blocks));   // 組立台：接口標記跟著這一幀的宿主位置
}

function refresh3DView() {
  if (!viewer3D || !view3DActive) return;
  viewer3D.resize();
  push3D();
}

function syncMobilePanelTabs(active = document.body.dataset.mobilePanel || 'build') {
  document.querySelectorAll('.mobile-tab').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.tab === active);
  });
}

// Mobile editors use the canvas layout instead of covering the mechanism.
for (const panel of document.querySelectorAll('.inspector-panel')) {
  const done = document.createElement('button');
  done.type = 'button'; done.className = 'mobile-editor-done'; done.textContent = '完成／收合';
  done.addEventListener('click', () => setMobilePanel('view'));
  (panel.querySelector('.le-head')||panel).prepend(done);

}

function setMobilePanel(panel, {expandTools=true} = {}) {
  const next = ['build', 'edit', 'view', 'project'].includes(panel) ? panel : 'build';
  if(view3DActive&&inDesign()&&next!=='view')toggle3D();
  document.body.dataset.mobilePanel = next;
  if(next==='build' && expandTools)document.getElementById('creationTools').open=true;
  if (next !== 'edit') closeMobileEditPanel();
  syncMobilePanelTabs(next);
  // Switching panels preserves manual pan/zoom; the visible fit button resets it.
}

function openMobileEditPanel() {
  if (!mobilePrompt()) return;
  pause();
  document.body.dataset.mobileEditor = 'active';
  setMobilePanel('edit');
}

function closeMobileEditPanel() {
  delete document.body.dataset.mobileEditor;
  const more = document.getElementById('memberMore');
  if (more) more.open = false;
  const operations=document.getElementById('memberOperations');
  if(operations)operations.hidden=true;
  document.getElementById('memberOperationsToggle')?.setAttribute('aria-expanded','false');
}

// 切換 3D 唯讀預覽：首次開啟才動態載入 THREE viewer。
async function toggle3D() {
  view3DActive = !view3DActive;
  document.body.toggleAttribute('data-preview3d',view3DActive);
  const overlay = document.getElementById('view3d');
  overlay.querySelector('.view-presets').open=false;
  setCommandState('view3d', view3DActive);
  if (view3DActive) {
    // 開 3D 時收起 2D 的編輯小面板（避免疊在覆蓋層上）
    deselectLink();
    document.getElementById('roleEditor').style.display = 'none';
    document.getElementById('servoEditor').style.display = 'none';
    document.getElementById('strokeEditor').style.display = 'none';
    overlay.style.display = 'block';
    viewer3D ||= await viewerSource.get();
    if(!view3DActive){viewer3D.stop();return;}
    viewer3D.start();
    // 2D 播放不更新隱藏的 3D 輸入；切入時先同步目前姿態，避免暫停後顯示舊角度。
    renderFrame();
    refresh3DView();
    requestAnimationFrame(refresh3DView);
    setTimeout(refresh3DView, 120);
    setTimeout(refresh3DView, 360);
  } else {
    viewer3D?.stop();
    overlay.style.display = 'none';
  }
  gripperController.syncVisibility();
  parallelLiftController?.syncVisibility();
}

// 機架（隱性）：把所有固定銷用淡連接線＋陰影斜線串起來，讀作「同一個固定底座」。
// 畫在最底層（draw() 開頭呼叫）；可拖的機架把手另由 drawFrameHandle 畫在最上層。
// 沒有足夠固定銷時，退回 render.js 的飄浮地面基線（純繪圖基元）。
function drawGround(frameGeometry) {
  if (S.viewPlane) return;   // 子平面沒有世界機架
  if (focusModule()?.mount) return;   // 已安裝模組的底座由 drawModulePlates 畫，沒有世界機架
  const nodes = viewFrameNodes();
  const fg = frameGeometry || Exporters.inspectFrameExport(nodes, Settings.exportSettings(),
    viewMounts(viewWorldMounts(Exporters.splitMountsByHost(S.comps, motorFrameExportMounts()).free)));
  renderFrameGeometry({ nodes, frameGeometry: fg, svg, project: p => ({ x: TX(p.x), y: TY(p.y) }), drawBaseline: () => Render.drawGroundBaseline() });
}

function drawMotorMountHoles(motorIds, motorMounts, pts) {
  renderMotorMountHoles({
    motorIds, motorMounts, points: pts, svg, scale: View.getScale(),
    project: p => ({ x: TX(p.x), y: TY(p.y) }), motorTypeForCenter,
    rotationForCenter: motorMountPatternRotDegForCenter,
    ttSettings: Settings.ttMountSettings(), n20Settings: Settings.n20MountSettings(), mg995Settings: Settings.mg995MountSettings(),
    mg995SlotOutline: Exporters.mg995SlotOutline,
    registerUpdate: update => frameUpdaters.push(update)
  });
}

function frameSizeInfo() {
  const comps = viewComps(), nodes = Model.frameConnectorNodes(comps);
  const mounts = Exporters.splitMountsByHost(comps,deriveMotorMounts(comps,S.fabrication)).free;
  const geometry = Exporters.inspectFrameExport(nodes,Settings.exportSettings(),mounts);
  return {...geometry?.dimensions,thicknessMm:geometry?.thicknessMm || S.fabrication?.cnc?.stockThicknessMm || 3};
}
function frameAction(name,...args) {
  const revision=JSON.stringify([S.comps,S.topo.params,S.designFocus]);
  return import('./frame-hole-editor.js').then(m=>{if(revision!==JSON.stringify([S.comps,S.topo.params,S.designFocus]))return;return m[name]({S,viewComps,frameSizeInfo,frameGroundInfo,pause,pushUndo,transient,rebuild,draw,scheduleAutosave,svg,deselectLink,openMobileEditPanel,setBanner,clearBanner,settings:Settings.exportSettings(),mounts:()=>Exporters.splitMountsByHost(viewComps(),deriveMotorMounts(viewComps(),S.fabrication)).free},...args);});
}
function setFrameSize(key, raw) {
  if (!['lengthMm','widthMm','thicknessMm','auto'].includes(key)) return;
  const value=Number(raw), comps=viewComps(), nodes=Model.frameConnectorNodes(comps);
  if (!nodes.length) return;
  if (key!=='auto' && (!Number.isFinite(value) || value < (key==='thicknessMm'?.5:2) || value > (key==='thicknessMm'?30:2000))) {
    transient('請輸入有效尺寸：長寬 2–2000 mm，板厚 0.5–30 mm。'); Panels.updateFrameEditor(); return;
  }
  const stock={...frameStockOf(nodes)};
  if(key==='auto') {delete stock.lengthMm;delete stock.widthMm;}
  else {
    const info=frameSizeInfo(),minimum=key==='lengthMm'?info.minLength:key==='widthMm'?info.minWidth:0;
    stock[key]=Math.round(Math.max(value,minimum || 0)*10)/10;
    if(value<minimum) transient('已保留容納固定孔與馬達座的最小尺寸。');
  }
  pause();const ids=new Set(nodes.map(p=>p.id)),scope=new Set(comps.map(c=>c.id));
  if(!commitMountingEdit(S,d=>d.comps.filter(c=>scope.has(c.id)).forEach(c=>pointKeysFor(c).forEach(k=>{if(ids.has(c[k]?.id))c[k].frameStock={...stock};})),{pushUndo,notify:transient})){Panels.updateFrameEditor();return;}
  rebuild();draw();Panels.updateFrameEditor();scheduleAutosave();
}
function changeFrameGround(kind, delta, grid) {
  const next=planFrameGroundChange(frameGroundInfo().nodes,kind,Number(delta),grid);
  if(!next.ok){transient(next.reason);return;}
  pause();
  if(!commitMountingEdit(S,d=>Model.updatePointCoordsById(d.comps,next.id,next.x,next.y),{pushUndo,notify:transient}))return;
  rebuild();
  Panels.updateFrameEditor();
  draw();
}


function frameGroundInfo() {
  const points=pointCoords();
  const holes=new Set(S.comps.filter(c=>c.frameHole).map(c=>c.p1.id));
  return frameGroundAxis([...frameNodeIds()].map(id=>({id,...points[id],frameHole:holes.has(id)})));
}

// 機架移動把手：固定銷形心放一顆「🏠 機架」鈕，拖它＝把所有固定銷整組平移。
function drawFrameHandle() {
  if (S.viewPlane) return;
  const nodes = viewFrameNodes();
  if (nodes.length < 2) return;
  const cx = nodes.reduce((s, p) => s + p.x, 0) / nodes.length;
  const cy = nodes.reduce((s, p) => s + p.y, 0) / nodes.length;
  const x = TX(cx), y = TY(cy);
  const g = document.createElementNS(SVG_NS, 'g');
  g.setAttribute('transform', `translate(${x} ${y})`);
  g.style.cursor = 'move';
  const chip = document.createElementNS(SVG_NS, 'circle');
  chip.setAttribute('r', S.dragFrame ? 13 : 11);
  chip.setAttribute('fill', '#eef1f5');
  chip.setAttribute('stroke', S.dragFrame ? '#2ecc71' : '#9aa5b4');
  chip.setAttribute('stroke-width', 2);
  g.appendChild(chip);
  const icon = document.createElementNS(SVG_NS, 'text');
  icon.setAttribute('text-anchor', 'middle');
  icon.setAttribute('dominant-baseline', 'central');
  icon.setAttribute('font-size', '12');
  icon.textContent = '🏠';
  g.appendChild(icon);
  const title = document.createElementNS(SVG_NS, 'title');
  title.textContent = '機架：拖曳整組移動所有固定銷';
  g.appendChild(title);
  g.addEventListener('pointerdown', Input.onFrameHandleDown);
  svg.appendChild(g);
}

// ---- SVG 繪製基元已抽到 ./render.js（以 Render.* 呼叫）----

// ---- 零件：放下時自動設好「角色」----
function addAnchor() {
  pushUndo();
  const n = ++S.counter;
  Tools.exitDrawLink();
  Tools.exitDrawTriangle();
  Tools.exitDrawPolygon();
  cancelMotorMode();
  const p = mobilePrompt()
    ? View.worldFromScreen(W * 0.34, H * 0.62)
    : { x: -110, y: 0 };
  S.comps.push({ type: 'anchor', id: 'Anchor' + n, p1: { id: 'A' + n, type: 'fixed', x: p.x, y: p.y } });
  rebuild(); draw();
}

function clearAll() {
  pushUndo();
  pause();
  mateTool.reset();
  closedDesignTabs.clear();
  S.comps = []; S.modules = []; S.theta = 0; S.counter = 0;
  knownCompIds = null; S.designFocus = ROOT_TAB;
  S.activeMotor = '1'; S.motorAngles = {};
  S.selectedLinkId = null;
  S.selectedTriangleId = null;
  S.selectedSliderId = null;
  S.selectedNodeId = null;
  Tools.exitDrawLink();
  Tools.exitDrawTriangle();
  Tools.exitDrawPolygon();
  cancelMotorMode();
  closeMobileEditPanel();
  document.getElementById('lenEditor').style.display = 'none';
  document.getElementById('roleEditor').style.display = 'none';
  document.getElementById('servoEditor').style.display = 'none';
  document.getElementById('strokeEditor').style.display = 'none';
  document.getElementById('solveBanner').style.display = 'none';
  S.topo = { assemblyMembers: [], params: { theta: 0 }, tracePoint: '', tracePoints: [], referencePoint: '', dimensions: [] };
  dimUI?.reset();
  Settings.applyFabricationProfile(Settings.legacyLocalFabrication(), { source: '新作品：已帶入此瀏覽器的舊加工偏好' });
  manualTrace = {};
  document.getElementById('thetaVal').textContent = '0';
  rebuild(); draw();
}

async function confirmClearAll() {
  if (!window.confirm('確定要清空目前全部零件嗎？')) return;
  clearAll();
  await (await import('./entry-strip.js')).blankAgain();
}

// ---- 播放 ----
let playDir = 1;           // 目前轉動方向
let playPlan = { mode: 'rotate' }; // 'rotate'=整圈轉；{mode:'rock',lo,hi}=在極限間來回擺

function updateMotorDirectionButton() {
  const btn = document.getElementById('btnMotorDirection');
  if (!btn) return;
  btn.textContent = playDir > 0 ? '↻ 順時針' : '↺ 逆時針';
  btn.classList.toggle('active', playDir < 0);
  btn.title = playDir > 0 ? '目前順時針；點擊改為逆時針' : '目前逆時針；點擊改為順時針';
}
function toggleMotorDirection() {
  playDir *= -1;
  S.topo.params.motorDirection = playDir;
  updateMotorDirectionButton();
  scheduleAutosave();
  transient(playDir > 0 ? '↻ 馬達改為順時針' : '↺ 馬達改為逆時針');
}

function play() {
  if(hydraulic?.active())return hydraulic.play();
  const bucketIssue=bucketPlaybackIssue(); if(bucketIssue){transient(bucketIssue);return;}
  if (raf) return;
  if (taskApplies(parallelLiftController) && !parallelLiftController.currentPlan().ok) { transient(parallelLiftController.currentPlan().message); return; }
  if (!simulationScope().comps.length) { transient('先放一個零件，再開始組裝'); return; }
  if (taskApplies(gripperController) && !gripperController.currentPlan().ok) {
    transient(gripperController.currentPlan().message || '夾爪任務目前無法播放，請先修正尺寸或機構。');
    return;
  }
  if (!hasDriveSource()) { transient('先把動力來源放到轉軸，才能播放'); return; }
  const checked = checkPlaybackMotion();
  if (!checked.ok) { showMotionWarning(checked.message,checked); return; }
  playbackActive=true;onPlaybackChange();
  document.getElementById('playBtn').classList.add('playing');queueMicrotask(syncPalette);
  document.getElementById('playBtn').textContent = '⏸';
  playPlan = checked.plan;
  // 有限行程輸入（MG995 角度範圍 / 線性致動器行程）：覆寫成在兩端間來回擺。
  const ranged = inputRockRange();
  if (ranged && Number.isFinite(ranged.lo) && Number.isFinite(ranged.hi) && ranged.hi >= ranged.lo) {
    playPlan = { mode: 'rock', lo: ranged.lo, hi: ranged.hi };
    S.theta = Math.max(playPlan.lo, Math.min(playPlan.hi, S.theta));
  }
  if (playPlan.mode === 'rock' && playDir > 0 && S.theta >= playPlan.hi) playDir = -1;
  if (playPlan.mode === 'rock' && playDir < 0 && S.theta <= playPlan.lo) playDir = 1;
  draw();   // 先完整重建一次以建立場景與更新器，之後每幀走 renderFrame() 只更新幾何（不拆 DOM）
  let lastTs = null;
  const advanceRock = createRockStepper();
  const step = (ts) => {
    const measuring=playbackProbe?.active(),cpuStart=measuring?performance.now():0;
    const dt = lastTs == null ? NOMINAL_FRAME_DT_MS : ts - lastTs; // 第一幀用名目幀長，按下播放立即有反應
    lastTs = ts;
    const previousTheta = S.theta;
    if (playPlan.mode === 'rock') {
      // 搖桿：在 lo..hi 間來回擺，到極限就反向（真實的搖桿物理）
      const next = advanceRock(S.theta, playDir, playStepDeg(dt), playPlan.lo, playPlan.hi);
      if (next.resetSeed) prevSolved = lastSolved;
      S.theta = next.theta; playDir = next.direction;
    } else {
      // 曲柄／平行四邊形：順向整圈轉
      S.theta = advanceByTime(S.theta, dt, PLAY_SPEED_DEG_PER_SEC, playDir);
    }
    document.getElementById('thetaVal').textContent = angleLabel(S.theta);
    renderFrame();
    if (lastFrameIssue) {
      const message = `${S.theta.toFixed(1)}${inputIsLinear()?' mm':'°'}：${lastFrameIssue.message}`;
      S.theta = previousTheta; pause(); draw(); showMotionWarning(message); return;
    }
    const rendered=measuring?viewer3D.renderNow(ts):null;
    if(measuring&&benchmarkShapeKey!==viewer3D?.cacheStats?.().key)playbackProbe.abort('geometry_changed');
    if(measuring)playbackProbe.record({...frameCpu,submit3dMs:(frameCpu?.submit3dMs || 0)+rendered.cpuMs,rendererCpuMs:rendered.cpuMs,poseRevision:rendered.poseRevision,appRafTimestamp:ts,rendererRafTimestamp:rendered.rendererRafTimestamp,totalMs:performance.now()-cpuStart,rafIntervalMs:dt,theta:S.theta,geometryCounters:viewer3D?.cacheStats?.() && (({geometryBuilds,geometryReuses,geometryDisposals})=>({geometryBuilds,geometryReuses,geometryDisposals}))(viewer3D.cacheStats())});
    raf = requestAnimationFrame(step);
  };
  raf = requestAnimationFrame(step);
}
function pause() {
  hydraulic?.stop();
  if (raf) cancelAnimationFrame(raf);
  raf = null;playbackActive=false;
  onPlaybackChange();
  document.getElementById('playBtn').classList.remove('playing');queueMicrotask(syncPalette);
  document.getElementById('playBtn').textContent = '▶';
}

function showMotionWarning(message,issue={}) {
  clearBanner();const version=geomVersion;
  import('./motion-warning.js').then(m=>{if(version===geomVersion)m.showMotionWarning({message,svg,banner:document.getElementById('solveBanner'),issue,comps:simulationScope().comps,points:lastFullPts,project:p=>({x:TX(p.x),y:TY(p.y)}),select:c=>{if(c.type==='bar')selectLink(c.id);else if(c.type==='triangle')selectTriangle(c.id);else if(c.type==='gear')selectGear(c.id);}});}).catch(()=>transient(message));
}

function checkPlaybackMotion() {
  const scope = simulationScope();
  const solveAt = (angle, seed) => {
    const p = { thetaDeg: angle, motorAngles: { ...motorAnglesNow(), [String(S.activeMotor)]: angle }, _prevPoints: seed };
    return scope.assembly ? solveAssembly(scope.assembly, p) : solveTopology(scope.compiled, p);
  };
  let current = null;
  try { current = solveAt(S.theta, lastSolved); } catch (_) {}
  const issue = motionPoseIssue(scope.moving, current, { activeMotor: S.activeMotor });
  if (issue) return { ok: false, ...issue };
  const range = inputRockRange();
  const plan = range ? { mode: 'rock', lo: range.lo, hi: range.hi } : planMotion();
  return { ...inspectMotionRange({ comps: scope.moving, solveAt, theta: S.theta, plan, seed: lastSolved, activeMotor: S.activeMotor }), plan };
}
function togglePlay() {
  if(hydraulic?.active()){hydraulic.isPlaying()?pause():hydraulic.play();return;}
  const bucketIssue=bucketPlaybackIssue(); if(bucketIssue){transient(bucketIssue);return;}
  if (taskApplies(parallelLiftController) && !parallelLiftController.currentPlan().ok) { transient(parallelLiftController.currentPlan().message); return; }
  raf ? pause() : play();
}

function addLink() {
  pushUndo();
  const n = ++S.counter;
  cancelMotorMode();
  const linkCount = S.comps.filter(c => c.type === 'bar' && !c.isInput).length;
  const y = 45 + linkCount * 35; // 多根時錯開，避免一放就重疊
  const half = LINK_DEFAULT_LEN / 2;
  S.comps.push({
    type: 'bar', id: 'Link' + n, color: '#3498db',
    p1: { id: 'P' + n + 'a', type: 'floating', x: -half, y },
    p2: { id: 'P' + n + 'b', type: 'floating', x: half, y },
    lenParam: 'LL' + n, isInput: false, fixedLen: true // 連桿是固定長度的剛性桿
  });
  S.topo.params['LL' + n] = LINK_DEFAULT_LEN;
  rebuild(); draw();
  selectLink('Link' + n); // 放下就選取，方便馬上改長度
}

// ---- 工具模式（畫桿 / 畫滑軌 / 畫三點桿 / 連桿升級滑軌）已抽到 ./tools.js（以 Tools.* 呼叫）----

// ---- 馬達：放到接點上，挑一根連桿來驅動 ----
let bannerTimer = 0;
const bannerTtl = msg => sheetMode() ? messagePlacement(/^⚠/.test(msg) ? 'warn' : 'info').ttlMs : 1600;
function setBanner(text) {
  const el = document.getElementById('modeBanner');
  el.textContent = text;
  el.style.display = text ? 'block' : 'none';
  clearTimeout(bannerTimer);
  // 手機：提示幾秒後自己消失；正在畫桿、放馬達的操作提示留到操作結束
  if (text && sheetMode() && !(S.drawingLink || S.drawingTriangle || S.drawingPolygon || S.placingMotor || S.pickBars || S.placingChain)) bannerTimer = setTimeout(() => { if (el.textContent === text) clearBanner(); }, bannerTtl(text));
}
function clearBanner() { setBanner(''); }
function updateSolveBanner(sol, missingVisibleLinks) {
  const el = document.getElementById('solveBanner');
  if (!el) return;
  // Incomplete geometry is normal while drawing. Explicit play/export checks
  // use showMotionWarning; passive redraws only report failures during playback.
  const show = playbackActive && (missingVisibleLinks > 0 || (sol && sol.isValid === false));
  el.textContent = show ? (lastFrameIssue ? `暫停模擬：${lastFrameIssue.message}` : sol?.errorReason
    ? `${sol.errorReason}；已保留原姿態，請檢查桿長與固定接點。`
    : '目前姿勢無法求解，已保留原姿態；請檢查桿長與接點。') : '';
  el.style.display = show ? 'block' : 'none';
}
// cancelMotorMode 已隨動力來源域移到 ./motor-tools.js
// ---- 動力：「馬達」先選 TT／N20（powerMenu），舵機、線性致動器、針筒由各自按鈕直接進入 ----
function pickLinkTool(type) {
  if (type === 'triangle') Tools.startDrawTriangle('triangle');
  else if (type === 'polyline') Tools.startDrawTriangle('polyline');
  else if (type === 'jaw') Tools.startDrawTriangle('jaw');
  else Tools.startDrawLink();
}
function powerMenuEl() { return document.getElementById('powerMenu'); }
function openMotorChoice() {
  const m = powerMenuEl();
  if (m) m.style.display = (m.style.display === 'flex') ? 'none' : 'flex';
}
function closePowerMenu() {
  const m = powerMenuEl();
  if (m) m.style.display = 'none';
}
function setSelectedMotorType(type, source = 'node') {
  if(S.mode!=='design')return;
  if(source==='sprocket'){
    const chain=S.comps.find(c=>c.kind==='chain'&&(c.driver===S.selectedSprocketId||c.driven===S.selectedSprocketId));
    const driver=chain&&S.comps.find(c=>c.id===chain.driver);
    if(driver?.p1?.physicalMotor&&['tt','n20'].includes(type))motorTools.changeMotorTypeAt(driver.p1.id,type);
    return;
  }
  if(source==='gear'){
    const g=gearDriver(S.comps,S.selectedGearId);
    if(g&&!g.p1?.physicalMotor){S.pendingMotorType=type;configureMotorMount(null,g.id);return;}
  }
  const id=source==='gear' ? motorTools.setGearMotorType(S.selectedGearId,type) : motorTools.changeMotorTypeAt(S.selectedNodeId,type);
  if(!id)return;
  deselectLink();
  S.selectedNodeId=id;
  S.selectedGearId=null;
  document.getElementById('gearEditor').style.display='none';
  Panels.updateRoleEditor();
  openMobileEditPanel();
  draw();
  if(type==='mg995')requestAnimationFrame(()=>document.getElementById('servoEditor')?.scrollIntoView({block:'nearest'}));
}
function pickMotorType(type) {
  S.pendingMotorType = (type === 'mg995') ? 'mg995' : (type === 'linear') ? 'linear' : (type === 'n20') ? 'n20' : 'tt';
  closePowerMenu();
  placeMotor();
}
// 動力來源域（placeMotor / handleMotorOnNode / driveBarAt / driveSliderAt / driveGearAt /
// motorBarForCenter / motorTypeForCenter / inputRockRange）已移到 ./motor-tools.js

// rackPinionThetaRange（有限齒條的 theta 範圍）已隨齒輪 / 齒條域移到 ./gear-editor.js

// ---- 拖曳接點改姿態；普通連接統一由插銷工具建立----
// ---- 節點 / 連桿 / 機架拖曳處理已抽到 ./input.js（以 Input.* 呼叫；事件監聽見其 init）----

// ---- 選取連桿 + 改長度 ----
function selectLink(id, {openPanel=true} = {}) {
  cancelMotorMode();
  deselectGear();
  const c = S.comps.find(x => x.id === id && x.type === 'bar' && x.fixedLen);
  if (!c) return;
  if(openPanel)openMobileEditPanel();
  S.selectedLinkId = id;
  S.triSide = 'g';
  S.frameEditorOpen = false;
  S.selectedTriangleId = null;
  S.selectedNodeId = null;
  S.selectedSliderId = null;
  document.getElementById('roleEditor').style.display = 'none';
  document.getElementById('frameEditor').style.display = 'none';
  document.getElementById('servoEditor').style.display = 'none';
  document.getElementById('strokeEditor').style.display = 'none';
  document.getElementById('lenTitle').textContent = '連桿長度';
  Panels.setLenButtonTitles('短 8mm（少一孔）', '長 8mm（多一孔）');
  document.getElementById('triSideSelect').style.display = 'none';
  updatePlateShapeControls(null);
  document.getElementById('sliderFlipBtn').style.display = 'none';
  document.getElementById('sliderBaseBtn').style.display = 'none';
  document.getElementById('linkToRailBtn').style.display = (c.barFusionRoot || c.shape==='disk') ? 'none' : '';
  setSliderDetailRows(false);
  document.getElementById('zliftRow').style.display = 'flex';
  document.getElementById('lenControls').style.display = 'flex';
  document.getElementById('lenEditor').style.display = 'flex';
  Panels.renderLenEditor(Math.round(S.topo.params[c.lenParam] || 0));
  Panels.updateZliftButtons();
  draw();
}
// 三點桿 / 板件域（selectTriangle / 外形模式 / 造形點 / g・r1・r2 邊長）已移到 ./plate-editor.js
// 滑軌域（selectSlider / 尺寸與行程調整 / 固定端切換 / 翻面）已移到 ./slider-editor.js

// 把選取的桿件/三角板相對自動分層往上 / 往下挪一層（2D 疊放與 3D z 分層同步）。
// 一路往回挪到 0 就回到自動。zlift 只改疊放、不動拓撲，所以 draw() 即可、不必 rebuild。
function bringPart(dir) {
  const id = S.selectedLinkId || S.selectedTriangleId;
  if (!id) return;
  const c = S.comps.find(x => x.id === id);
  if (!c) return;
  pushUndo();
  const step = dir === 'up' ? 1 : -1;
  const root=fusionRoot(S.comps,c.id),next=Math.max(-4,Math.min(4,(c.zlift||0)+step));
  (root?S.comps.filter(p=>p.barFusionRoot===root.id):[c]).forEach(p=>{p.zlift=next;});
  if (!c.zlift) delete c.zlift;
  scheduleAutosave();
  Panels.updateZliftButtons();
  draw();
}


// 這個零件目前所屬的模組 id（沒標記＝根）。
function compModuleId(id) { return S.comps.find(c => c.id === id)?.moduleId || null; }

// D3：要動已安裝模組的零件前，若宿主鏈馬達不在組裝姿態（home）就先轉回去、重畫、提示，
// 這一下不執行原本動作（回傳 true 給呼叫端擋下）。
function ensureModuleHome(moduleId) {
  if (!moduleId || !S.modules.length) return false;
  const adj = homeAdjustment(S.modules, moduleId, { activeMotor: String(S.activeMotor), theta: S.theta, motorAngles: S.motorAngles });
  if (!adj) return false;
  pause();
  S.theta = adj.theta;
  S.motorAngles = adj.motorAngles;
  document.getElementById('thetaVal').textContent = angleLabel(S.theta);
  draw();
  transient('已回到組裝姿態，請再點一次進行修改');
  return true;
}

// D3：姿態離開 home 時，若目前選取的是已安裝模組的零件／節點，自動取消選取
// （避免播放中還顯示著把手、再拖曳寫錯座標）。
function clearOffHomeModuleSelection() {
  if (!S.modules.length) return false;
  const mod = selectionModule(S.comps, { linkId: S.selectedLinkId, triangleId: S.selectedTriangleId, sliderId: S.selectedSliderId, gearId: S.selectedGearId, nodeId: S.selectedNodeId });
  if (!mod) return false;
  if (!homeAdjustment(S.modules, mod, { activeMotor: String(S.activeMotor), theta: S.theta, motorAngles: S.motorAngles })) return false;
  S.selectedLinkId = S.selectedTriangleId = S.selectedSliderId = S.selectedNodeId = null;
  deselectGear();
  closeMobileEditPanel();
  document.getElementById('lenEditor').style.display = 'none';
  document.getElementById('roleEditor').style.display = 'none';
  document.getElementById('sliderBaseBtn').style.display = 'none';
  document.getElementById('linkToRailBtn').style.display = 'none';
  setSliderDetailRows(false);
  return true;
}

// D3 守門包住 Input.onNodeDown：按到已安裝模組的節點時，先回組裝姿態，這一下不下拉。
// renderNodes 與 Render.init 共用同一個包裝，行為才一致。
function guardedNodeDown(e, id, chosen) {
  if(!chosen)id=driveDrag?.nearestHit(e,id)||id;
  if (isBoxReference(id)) { e?.preventDefault?.(); e?.stopPropagation?.(); return; }
  if (ensureModuleHome(moduleOfPoint(S.comps, id))) { e?.preventDefault?.(); e?.stopPropagation?.(); return; }
  Input.onNodeDown(e, id);
}

let pinUI=null,pinReady;
function loadPinUI(){return pinReady ||= import('./pin-ui.js').then(m=>{
  pinUI=m;m.init({svg,pushUndo,pause,rebuild,draw,transient,fit:fitView,points:displayCoords,save:scheduleAutosave,
    banner:setBanner,clear:clearBanner,cancelMotor:cancelMotorMode,open:openMobileEditPanel});return m;
});}

function deselectLink() {
  if (!S.selectedLinkId && !S.selectedTriangleId && !S.selectedSliderId && !S.selectedGearId && !S.selectedSprocketId) return;
  S.selectedLinkId = null;
  S.selectedTriangleId = null;
  S.selectedSliderId = null;
  deselectGear();
  closeMobileEditPanel();
  document.getElementById('lenEditor').style.display = 'none';
  document.getElementById('sliderBaseBtn').style.display = 'none';
  document.getElementById('linkToRailBtn').style.display = 'none';
  setSliderDetailRows(false);
  draw();
}
async function deleteSelectedPart() {
  const before=JSON.stringify([S.comps,S.topo.params,S.selectedLinkId,S.selectedTriangleId,S.selectedSliderId,S.selectedGearId,S.selectedNodeId]);
  const {deleteSelectedPart:remove}=await import('./delete-part.js');
  if(before!==JSON.stringify([S.comps,S.topo.params,S.selectedLinkId,S.selectedTriangleId,S.selectedSliderId,S.selectedGearId,S.selectedNodeId]))return;
  remove({S,transient,pushUndo,pause,closeMobileEditPanel,setSliderDetailRows,rebuild,draw,points:lastFullPts});
}
// 分開咬合：規劃在按需載入的 gear-plan.js，提交走共用編輯流程（一致性檢查、一次復原、一行回饋）。
async function releaseGearMesh() {
  if(!S.selectedGearId){transient('請先選取要分開咬合的齒輪。');return;}
  const {releaseSelectedMesh}=await import('./gear-plan.js');
  releaseSelectedMesh({S,transient,pushUndo,pause,rebuild,draw,afterCommit:()=>gearEditor.updateGearEditor()});
}
function setLen(v) {
  if(fusionRoot(S.comps,S.selectedLinkId))return memberEditor.setValue(v);
  const c = S.comps.find(x => x.id === S.selectedLinkId);
  if (!c) return;
  pushUndo();
  const L = snapLego(v);     // 對齊 8mm 樂高格
  planSyringeAttachmentResize(S.comps, c, Number(S.topo.params[c.lenParam]), L)
    .forEach(({ id, ...patch }) => Object.assign(S.comps.find(c => c.id === id), patch));
  S.topo.params[c.lenParam] = L;
  // 把 b 端重新擺到半徑 L。用 updatePointCoordsById 更新「所有」共用此接點 id 的元件副本，
  // 不要只改 c.p2 一份：接點被別的桿共用時，只動本桿副本會讓其他副本留舊值；當這幀重解失敗
  // 退回元件座標時，可能被那份舊副本蓋回去，看起來長度沒同步變（要等播放重解成功才更新）。
  // 自由連桿的 b 端沒被共用，所以原本就看得到——共用（已連接）的才會卡住。
  const dx = (c.p2.x || 0) - (c.p1.x || 0), dy = (c.p2.y || 0) - (c.p1.y || 0);
  const d = Math.hypot(dx, dy) || 1;
  updatePointCoordsById(c.p2.id, (c.p1.x || 0) + dx / d * L, (c.p1.y || 0) + dy / d * L);
  Panels.renderLenEditor(L);
  rebuild(); draw();
}
function changeLen(delta) {
  if (S.selectedSliderId) { changeRailLen(Math.sign(delta) || 0); return; }
  memberEditor.change(delta);
}

// 節點角色域（角色 / X・Y 微調 / 拆馬達 / 分離 / 軌跡點 / 量測基準 / 位置鎖 / 伺服・行程面板）
// 已移到 ./node-editor.js

// ---- 指標 / 手勢事件監聽（拖曳 + pinch 縮放 + 畫圖模式起點）已抽到 ./input.js（init 內掛載）----

// 目前機構的世界外接框（給 fit 用）
function currentBounds() {
  const allPts = lastFullPts || (lastModelInputs && lastModelInputs.pts);
  if (!allPts) return null;
  const pts = filterToView(allPts);   // 只取目前平面的點
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, any = false;
  // 側影帶也納入範圍，進入／離開視圖時才看得到它。
  viewBands(allPts).forEach(b => b.polygon.forEach(p => {
    any = true;
    minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
  }));
  Object.values(pts).forEach(p => {
    if (p && Number.isFinite(p.x) && Number.isFinite(p.y)) {
      any = true;
      minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
      minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
    }
  });
  const plan = taskApplies(gripperController) ? gripperController.currentPlan() : null;
  const object = taskApplies(gripperController) ? gripperController.reference() : null;
  if (object) {
    minX = Math.min(minX, object.center.x - object.width / 2 - 15);
    maxX = Math.max(maxX, object.center.x + object.width / 2 + 15);
    minY = Math.min(minY, object.center.y - object.width / 2 - 40);
    maxY = Math.max(maxY, object.center.y + object.width / 2);
  }
  if (plan?.ok) [plan.open, plan.closed].forEach(pose => {
    if (!pose?.center || !Number.isFinite(pose.center.x) || !Number.isFinite(pose.center.y)) return;
    const halfWidth = Math.abs(pose.gap) / 2 + 2 * plan.radius;
    const halfHeight = plan.radius;
    any = true;
    minX = Math.min(minX, pose.center.x - halfWidth); maxX = Math.max(maxX, pose.center.x + halfWidth);
    minY = Math.min(minY, pose.center.y - halfHeight); maxY = Math.max(maxY, pose.center.y + halfHeight);
  });
  // 齒輪接點只有軸心與輸出孔，不能代表輪廓；納入齒頂圓，避免初載／置中裁掉齒輪。
  viewComps().filter(c => c.type === 'gear').forEach(c => {
    const p = c.p1 && pts[c.p1.id];
    if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) return;
    const teeth = Math.max(6, Math.round(Number(c.teeth) || 12));
    const radius = Number(S.topo.params[c.radiusParam]) || 40;
    const outerRadius = radius + 2 * radius / teeth;
    minX = Math.min(minX, p.x - outerRadius); maxX = Math.max(maxX, p.x + outerRadius);
    minY = Math.min(minY, p.y - outerRadius); maxY = Math.max(maxY, p.y + outerRadius);
  });
  viewComps().filter(c=>c.shape==='disk').forEach(c=>{const p=pts[c.p1.id];if(!p)return;const r=c.diameterMm/2;minX=Math.min(minX,p.x-r);maxX=Math.max(maxX,p.x+r);minY=Math.min(minY,p.y-r);maxY=Math.max(maxY,p.y+r);});
  // 一體式夾臂的末端造形超出三個求解點；納入完整輪廓。
  for(const id of viewComps().filter(c=>c.type==='syringe').flatMap(c=>c.jawIds||[])){
    const arm=viewComps().find(c=>c.id===id);if(!arm)continue;
    for(const p of createPlateGeometry(arm,[arm.p1,arm.p2,arm.p3].map(p=>allPts[p.id]||p)).outlines.flat()){
      any=true;minX=Math.min(minX,p.x);maxX=Math.max(maxX,p.x);minY=Math.min(minY,p.y);maxY=Math.max(maxY,p.y);
    }
  }
  // 針筒筒尾及自由夾片超出求解接點；置中也必須納入外形。
  for (const shape of syringeShapes(viewComps(), S.topo.params, allPts)) {
    const extent=Math.max(shape.r+5,shape.clamp?.extent||0),cos=Math.cos(shape.angle),sin=Math.sin(shape.angle);
    const corners=[shape.start-5,shape.end+5,shape.length+5].flatMap(u=>[-extent,extent].map(v=>({x:shape.a.x+u*cos-v*sin,y:shape.a.y+u*sin+v*cos})));
    for(const p of [...corners,...shape.tips.flatMap(t=>[t.a,t.b])]){
      any=true;minX=Math.min(minX,p.x);maxX=Math.max(maxX,p.x);minY=Math.min(minY,p.y);maxY=Math.max(maxY,p.y);
    }
  }
  return any ? { minX, maxX, minY, maxY } : null;
}
function fitView(inset = 0) {   // inset：頂端被檢查提示占去的畫面 px，置中時避開
  const b = currentBounds();
  // 接點外仍有馬達外殼與零件端圓；手機窄畫面也要留得住這些部分。
  let area = visibleUserRect(svg);   // 手機：只在抽屜與播放列以外置中
  if (inset > 0) { const r = svg.getBoundingClientRect(), k = svg.getScreenCTM()?.a || 1, a = area || { x: 0, y: 0, width: r.width / k, height: r.height / k }; area = { ...a, y: a.y + inset / k, height: a.height - inset / k }; }
  if (b) View.fit({ minX: b.minX - 24, maxX: b.maxX + 24, minY: b.minY - 24, maxY: b.maxY + 24 }, area); else View.resetView(area);
  draw();
  if (b && settleInside(svg, View)) draw();
}

window.addEventListener('resize', () => { refresh3DView(); draw(); });
window.addEventListener('orientationchange', () => {
  setTimeout(refresh3DView, 120);
  setTimeout(refresh3DView, 360);
});
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) setTimeout(refresh3DView, 80);
});

// ---- 課堂閉環：存檔 / 開啟 / 分享 ----
let transientTimer = 0;
function transient(msg, hold = 0) {
  setBanner(msg);
  clearTimeout(transientTimer);
  transientTimer = setTimeout(() => { if (document.getElementById('modeBanner').textContent === msg) clearBanner(); }, hold || (hydraulic?.active() ? Math.max(4000,Math.min(8000,msg.length*80)) : bannerTtl(msg)));
}
function motorMountPatternRotDegForCenter(id,pts,mount=null){
  return planMotorPatternRotDeg({id,pts,comps:S.comps,mount,fallbackRotDeg:()=>computeMotorRotDeg(id,pts || {},new Set())});
}
// 機架板上所有動力來源的加工孔位：TT＝軸孔＋螺絲孔＋定位孔、MG995＝穿板槽＋耳孔。
function motorFrameExportMounts(inputs = null) {
  inputs ||= (S.modules.some(m=>m.mount?.face)?lastModelInputsAll || lastModelInputs:lastModelInputs) || {};
  const work=representationWork();
  if(!inDesign())inputs=focusInputs(inputs,work.comps);
  return buildMotorExportMounts({...inputs,comps:work.comps,ttSettings:Settings.ttMountSettings(),n20Settings:Settings.n20MountSettings(),mg995Settings:Settings.mg995MountSettings(),typeForCenter:motorTypeForCenter,fallbackRotDeg:id=>computeMotorRotDeg(id,inputs.pts || {},new Set())});
}
// O4a：直角安裝轉接座的孔位（桿件孔＋子模組底板節點）；板厚用 CNC 設定的板材厚度。
// M5a：整台機器（底座＋裝在它身上的）；還沒接上的機構不進匯出、製作包與機架板。
function representationWork(){return inDesign()?{comps:S.comps,modules:S.modules}:assemblyWork(S.comps,S.modules,S.topo);}
const machineNow = () => {const w=representationWork();return {comps:machineComps(w.comps,w.modules),modules:machineModules(w.modules)};};
const exportWorldMounts = free => {const w=representationWork();return machineMounts(splitFrameMounts(free,w.comps,w.modules).world,w.comps,w.modules);};
// 畫面用：設計模式看焦點分頁自己的（不過濾）；組立模式只算機器的。
const viewWorldMounts = free => { const active=representationWork(),w = splitFrameMounts(free,active.comps,active.modules).world; return inDesign() && S.modules.length ? w : machineMounts(w,active.comps,active.modules); };
function orthoExtrasNow(machine = false) {
  const stockMm = Number(S.fabrication?.cnc?.stockThicknessMm) > 0 ? Number(S.fabrication.cnc.stockThicknessMm) : FABRICATION_DEFAULTS.cnc.stockThicknessMm;
  const M = machine ? machineNow() : representationWork();
  return orthogonalExportExtras(Exporters.machinedComps(M.comps, M.modules, S.topo.params), M.modules, S.topo.params, { stockMm, joint: jointSettingsNow(), exportSettings: Settings.exportSettings() });
}
// F1：作品目前的直角接合件設定（預設接合件種類與角碼規格）。
function jointSettingsNow() { return S.fabrication?.joint || FABRICATION_DEFAULTS.joint; }
// G1：作品內容的結構鍵（零件＋模組＋參數（不含 θ）＋加工／匯出設定）；沒有已安裝模組時不算。
function syncModulePlates() {
  const work=representationWork();
  if (!work.modules.some(m => m && m.mount)) { modulePlates.sync(''); return; }
  const { theta, ...params } = S.topo.params || {};
  modulePlates.sync(JSON.stringify([work.comps,work.modules, params, S.fabrication, Settings.exportSettings()]));
}
// G1：已安裝模組固定板的快取來源（home 幾何只在 draw() 重建時重算，播放每幀只做剛體變換）。
const modulePlates = createModulePlateSource(() => {
  const stockMm = Number(S.fabrication?.cnc?.stockThicknessMm) > 0 ? Number(S.fabrication.cnc.stockThicknessMm) : FABRICATION_DEFAULTS.cnc.stockThicknessMm;
  const exportSettings = Settings.exportSettings();
  return {
    ...representationWork(), params: S.topo.params, exportSettings, joint: jointSettingsNow(), stockMm,
    planArgs: { ...representationWork(), params: S.topo.params, exportSettings, cnc: S.fabrication?.cnc || FABRICATION_DEFAULTS.cnc, extras: orthoExtrasNow(), joint: jointSettingsNow() }
  };
});
// O4b：下載每個直角安裝的 3D 列印轉接座 STL（L 形，孔位與木板上的 ADAPTER_HOLE 對應）。
async function downloadAdapterStl() {
  const all = (orthoExtrasNow().adapters || []);
  if (!all.length) { transient('沒有直角安裝，不需要轉接座'); return; }
  const adapters = all.filter(a => a.kind !== 'bracket-m3');   // E1：金屬角碼是現成零件，不用列印
  if (!adapters.length) { transient('金屬角碼不需要列印'); return; }
  let adapterMesh,meshToStl;
  try{({adapterMesh,meshToStl}=await import('./adapter-stl.js'));}catch(e){transient('STL 輸出未載入：'+e.message);return;}
  const {mountedBracket}=await import('./bracket-maker.js');
  const printed=new Set(), warnings=[];
  adapters.forEach(a => {
    const bracket=a.tiltDeg?mountedBracket(a):null;
    if(bracket&&!bracket.ok){ warnings.push(bracket.reason); return; }
    if(bracket&&printed.has(bracket.name)) return;
    if(bracket){
      printed.add(bracket.name);
      if(!a.facePrint&&bracket.extensionMm) warnings.push(bracket.name+' 沿用板孔，M3 淨空不足，孔心需外移 '+bracket.extensionMm+' mm');
    }
    const name = bracket ? bracket.name.slice(0,-4) : `adapter-${a.moduleId}${a.tiltDeg ? `-tilt${a.tiltDeg}` : ''}`;   // D4：傾斜的轉接座檔名帶角度
    const stl = meshToStl(bracket?.mesh ?? adapterMesh({ lengthMm: a.lengthMm, wallMm: a.wallMm, flangeMm: a.flangeMm, flangeBMm: a.flangeBMm, holeDiameterMm: a.holeDiameterMm, holesPerFlange: a.holesPerFlange, tiltDeg: a.tiltDeg }), name);
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([stl], { type: 'model/stl' }));
    link.download = `${name}.stl`;
    document.body.appendChild(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  });
  transient(warnings.length ? warnings.join('、') : `已下載 ${printed.size+adapters.filter(a=>!a.tiltDeg).length} 個轉接座 STL`);
}
let nameTarget=null;
function openNameDialog(target){
  nameTarget=target;
  const dialog=document.getElementById('saveProjectDialog');
  const input=document.getElementById('saveProjectName');
  const tabs=designTabs(S.comps,S.modules,focusOpts());
  input.value=target ? tabs.find(t=>t.id===target)?.label || '設計' : S.topo.projectName || (tabs.length===1?tabs[0].label:'機構作品');
  document.getElementById('saveProjectTitle').textContent=target?'重新命名設計':'儲存作品';
  document.getElementById('saveNameLabel').textContent=target?'分頁名稱':'作品名稱';
  document.getElementById('saveNameHint').textContent=target?(tabs.length===1?'單一設計：分頁名稱與作品檔名同步。':'只修改此分頁名稱，作品名稱維持不變。'):'包含全部設計、未安裝件、組立成員與接合，下載為 .json 檔。';
  document.getElementById('saveNameSubmit').textContent=target?'確認改名':'下載存檔';
  dialog.showModal();input.focus();input.select();
}
function renameDesign(id){openNameDialog(id);}
function saveFile(){openNameDialog(null);}
function setDesignName(id,name){
  if(id===ROOT_TAB)S.topo.rootDesignName=name;
  else S.modules=S.modules.map(m=>m.id===id?{...m,name}:m);
}
document.getElementById('saveProjectForm').addEventListener('submit',async event=>{
  event.preventDefault();
  const name=normalizeProjectName(document.getElementById('saveProjectName').value);
  if(!name){document.getElementById('saveNameHint').textContent='請輸入有效名稱。';return;}
  const tabs=designTabs(S.comps,S.modules,focusOpts());
  const changesProject=(!nameTarget||tabs.length===1)&&S.topo.projectName!==name;
  const tabToRename=nameTarget || (tabs.length===1?tabs[0].id:null);
  const changesTab=tabToRename && tabs.find(t=>t.id===tabToRename)?.label!==name;
  if(changesProject||changesTab)pushUndo();
  if(nameTarget)setDesignName(nameTarget,name);
  else S.topo.projectName=name;
  if(tabs.length===1){S.topo.projectName=name;setDesignName(tabs[0].id,name);}
  scheduleAutosave();draw();
  if(!nameTarget)Store.downloadJson(await Store.toStoredShape(Store.toSnapshot(S.comps,S.topo,S.counter,motorSnapshotState())),name+'.json');
  document.getElementById('saveProjectDialog').close();
  transient(nameTarget?'已更新分頁名稱':`已下載 ${name}.json`);
});
// L4：機架（世界／模組）的孔與開口轉成 cnc-check 的零件形狀；無機架幾何回 null。
function cncFramePart(name, nodes, settings, mounts) {
  const g = Exporters.inspectFrameExport(nodes, settings, mounts);
  return g ? { name, holes: g.holes || [], cutouts: g.cutouts || [] } : null;
}
// 匯出後依刀徑顯示警告（前 3 條＋「…等 N 項」）；沒有警告就不動 banner。
// 收集 CNC 警告文字（刀徑檢查＋輪轂／舵盤孔位預設值提醒）；匯出提示與製作包共用。
function cncWarningList(parts) {
  const list = cncWarnings(parts.filter(Boolean), S.fabrication?.cnc || FABRICATION_DEFAULTS.cnc);
  // 輪轂／舵盤孔位若沒有作品明確設定，用的是常見預設值：提醒實量。
  // 作品的 drive 數值若都還是常見預設值（使用者沒實量改過），提醒一次；S.fabrication 載入後一定完整，不能用「有沒有 drive」判斷。
  const driveIsDefault = Object.entries(FABRICATION_DEFAULTS.drive).every(([k, v]) => (S.fabrication?.drive?.[k] ?? v) === v);
  if (driveIsDefault && parts.some(p => p && (p.holes || []).some(h => /^(TT_HUB_|MG995_HORN_)/.test(h.layer || '')))) {
    list.unshift('TT 輪轂／MG995 舵盤孔位用的是常見預設值，請實量後修改');
  }
  return list;
}
// L5c：依各馬達實際播放範圍取樣檢查干涉；馬達範圍＝暫時把 activeMotor 設成該顆呼叫 inputRockRange()，連續轉（沒範圍）用 [-180, 180]。
function currentMotorRanges() {
  const keep = S.activeMotor;
  const ranges = {};
  try {
    [...designMotorIds()].sort((a, b) => Number(a) - Number(b)).forEach(id => {
      S.activeMotor = id;
      const r = inputRockRange();
      ranges[id] = r && Number.isFinite(r.lo) && Number.isFinite(r.hi) ? { lo: r.lo, hi: r.hi } : { lo: -180, hi: 180 };
    });
  } finally { S.activeMotor = keep; }
  return ranges;
}
const homeMountsNow = () => {const inputs=S.modules.some(m=>m.mount?.face)?lastModelInputsAll || lastModelInputs:lastModelInputs;return inputs?motorFrameExportMounts({...inputs,pts:pointCoords()}):undefined;};
// L6：疊層＋自動隔圈＋剩下的干涉；製作包與橫幅共用。失敗時回 { plan, interference: [], ranges }（plan 可能為 null）。
function resolvedBuild(settings, mounts) {
  const cnc = S.fabrication?.cnc || FABRICATION_DEFAULTS.cnc;
  const ranges = currentMotorRanges();
  const args = { ...representationWork(), params: S.topo.params, exportSettings: settings, cnc, mounts, extras: orthoExtrasNow(), joint: jointSettingsNow() };
  try {
    return { ...resolveSpacers({ ...args, ranges }), ranges };
  } catch (e) {
    return { plan: buildPlan(args), interference: [], spacers: [], ranges };
  }
}
// L6b：目前作品各齒條的長槽限位建議（依干涉檢查）。
function currentRackStopSuggestions(settings, mounts, build = resolvedBuild(settings, mounts)) {
  try {
    return suggestRackStops({ ...representationWork(), params: S.topo.params, plan: build.plan, ranges: build.ranges, exportSettings: settings, mounts });
  } catch (e) { return []; }
}
// 套用建議：把各齒條長槽的縮短量寫進 slot.trimStart／trimEnd（>0 才寫，0 則移除）。
function applyRackStops() {
  const settings = { ...Settings.exportSettings(), drive: S.fabrication?.drive || FABRICATION_DEFAULTS.drive };
  const sug = currentRackStopSuggestions(settings, homeMountsNow());
  if (!sug.length) { transient('目前沒有需要限位的齒條'); return; }
  pause();
  if(!commitMountingEdit(S,d=>sug.forEach(s => {
    const rack = d.comps.find(c => c.type === 'rack' && c.id === s.rackId);
    if (!rack || !rack.slot || typeof rack.slot !== 'object') return;
    if (s.trimStart > 0) rack.slot.trimStart = s.trimStart; else delete rack.slot.trimStart;
    if (s.trimEnd > 0) rack.slot.trimEnd = s.trimEnd; else delete rack.slot.trimEnd;
  }),{pushUndo,notify:transient}))return;
  rebuild(); draw(); gearEditor.updateGearEditor(); scheduleAutosave();
  transient(sug.map(s => s.message).join(' '));
}
async function openAssemblySequence() {
  if (S.mode !== 'bench') { transient('請先切到組立模式。'); return; }
  if (renderMateCandidate()) { transient('請先確認或取消接合預覽。'); return; }
  pause();
  clearTimeout(S.autosaveTimer);
  Store.saveLocal(bench.autosaveSnapshot() || Store.toSnapshot(S.comps,S.topo,S.counter,motorSnapshotState()));
  const { openLessonSequence } = await import('./lesson-sequence-dialog.js');
  const saved = { theta: S.theta, motorAngles: { ...S.motorAngles }, activeMotor: S.activeMotor, lastSolved, prevSolved };
  const work0 = assemblyWork(S.comps,S.modules,S.topo);
  const hasMotor = work0.comps.some(c => ((c.type === 'bar' || c.type === 'triangle') && c.isInput) || (c.type === 'gear' && c.p1?.type === 'motor'));
  if (work0.comps.some(c => c.type === 'syringe') && !hasMotor) {
    const savedComps = S.comps;
    const savedPoints = { ...lastFullPts }, savedFocus = hydraulic?.active()?.id;
    const apply = (comps, points) => { S.comps = comps; rebuild({ save: false }); lastSolved = { ...points }; prevSolved = { ...points }; draw(); };
    openLessonSequence({ hydraulic: {
      readSource: () => ({ ...assemblyWork(S.comps,S.modules,S.topo), params: { ...S.topo.params } }),
      initialSequence: S.topo.hydraulicSequence,
      saveSequence: sequence => { pushUndo(); S.topo.hydraulicSequence = sequence; Store.saveLocal(Store.toSnapshot(S.comps,S.topo,S.counter,motorSnapshotState())); },
      svg,
      version: APP_VERSION,
      applyExtensions: (extensions, focusId) => {
        if (focusId) hydraulic?.select(focusId);
        apply(S.comps.map(c => c.type === 'syringe' && extensions[c.id] !== undefined ? { ...c, extension: extensions[c.id] } : c), lastFullPts);
        if (lastFrameIssue) throw new Error(lastFrameIssue.message);
      },
      restore: () => { hydraulic?.select(savedFocus); apply(savedComps, savedPoints); }
    } });
    return;
  }
  openLessonSequence({
    readSource: () => ({ ...assemblyWork(S.comps,S.modules,S.topo), params: { ...S.topo.params } }),
    readAngles: motorAnglesNow,
    initialSteps: S.topo.lessonSequence,
    saveSteps: steps => { pushUndo(); S.topo.lessonSequence=steps.map(({motor,angle,seconds})=>({motor,angle,seconds})); Store.saveLocal(Store.toSnapshot(S.comps,S.topo,S.counter,motorSnapshotState())); },
    capture: () => { if(!viewer3D||!view3DActive)throw Error('請先開啟組立 3D 畫面。');viewer3D.renderNow();return viewer3D.canvas; },
    version: APP_VERSION,
    applyAngles: angles => {
      Object.entries(angles).forEach(([id, angle]) => { if(id === String(S.activeMotor)) S.theta=angle; else S.motorAngles[id]=angle; });
      renderFrame();
      if(lastFrameIssue) throw new Error(lastFrameIssue.message);
    },
    restore: () => { S.theta=saved.theta;S.motorAngles={...saved.motorAngles};S.activeMotor=saved.activeMotor;lastSolved=saved.lastSolved;prevSolved=saved.prevSolved;draw(); }
  });
}
async function checkSliderTask() {
  if (S.mode !== 'design') { transient('請切回設計，選擇要檢查的推送器。'); return; }
  pause();
  const { checkSliderLesson, showSliderLessonResult } = await import('./lesson-check-dialog.js');
  showSliderLessonResult(checkSliderLesson({ comps: viewComps(), params: S.topo.params }), () => exportVideo('slider80'));
}
let videoExportLoading = false;
async function exportVideo(lessonId = null) {
  if(hydraulic?.active())return hydraulic.exportVideo();
  const bucketIssue=bucketPlaybackIssue(); if(bucketIssue){transient(bucketIssue);return;}
  if (videoExportLoading) return;
  if (S.mode !== 'design' || view3DActive) { transient('請先切回 2D 設計畫面，再匯出動畫'); return; }
  if (!S.comps.length || !hasDriveSource()) { transient('請先建立有動力的機構，再匯出動畫'); return; }
  if (taskApplies(gripperController) && !gripperController.currentPlan().ok) { transient('請先修正夾爪任務，再匯出動畫'); return; }
  if (taskApplies(parallelLiftController) && !parallelLiftController.currentPlan().ok) { transient('請先確認、取消或修正平行四連桿任務，再匯出動畫'); return; }
  const checked = checkPlaybackMotion();
  if (!checked.ok) { showMotionWarning(checked.message,checked); return; }
  videoExportLoading = true;
  try {
    const [{ exportAnimation }, { buildVideoEvidence }] = await Promise.all([import('./video-export.js'), import('./video-evidence.js')]);
    await exportAnimation({ svg, begin: () => {
      const fresh = checkPlaybackMotion();
      if (!fresh.ok) { showMotionWarning(fresh.message,fresh); throw new Error(fresh.message); }
      const evidence = buildVideoEvidence({ comps: viewComps(), params: S.topo.params, version: APP_VERSION, lessonId });
      const evidenceSource = JSON.stringify({ comps: viewComps(), params: S.topo.params });
      const theta = S.theta, direction = playDir, wasPlaying = !!raf;
      const savedLast = lastSolved, savedPrev = prevSolved;
      pause();
      const range = inputRockRange();
      const plan = range || planMotion();
      let directionNow = direction;
      const advanceRock = createRockStepper();
      draw();
      return {
        evidence,
        frame(dt) {
          if (JSON.stringify({ comps: viewComps(), params: S.topo.params }) !== evidenceSource) throw new Error('作品已變更，請重新驗證並錄影。');
          if (range || plan.mode === 'rock') {
            const next = advanceRock(S.theta, directionNow, playStepDeg(dt), plan.lo, plan.hi);
            if (next.resetSeed) prevSolved = lastSolved;
            S.theta = next.theta; directionNow = next.direction;
          } else S.theta = advanceByTime(S.theta, dt, PLAY_SPEED_DEG_PER_SEC, directionNow);
          renderFrame();
          if (lastFrameIssue) throw new Error(`停止錄影：${lastFrameIssue.message}`);
        },
        restore() { S.theta = theta; playDir = direction; lastSolved = savedLast; prevSolved = savedPrev; draw(); if (wasPlaying) play(); }
      };
    }});
  } catch (e) { transient('無法載入影片工具：' + e.message); }
  finally { videoExportLoading = false; }
}

let scopedExportLoading=false;
async function exportScopedFiles(format) {
  if(scopedExportLoading)return;
  scopedExportLoading=true;pause();hydraulic?.stop();
  try {
    const {openScopedExport}=await import('./export-dialog.js');
    openScopedExport({format,notify:transient,
      readSource:()=>({...facePackSource(),comps:S.comps,modules:S.modules}),
      readOptions:()=>({mode:S.mode,focus:S.designFocus,selectedId:
        [S.selectedTriangleId,S.selectedGearId,S.selectedLinkId,S.selectedSliderId].find(id=>viewComps().some(c=>c.id===id)) || null})});
  } catch(e){transient(`尚未匯出：${e.message}`);}finally{scopedExportLoading=false;}
}
function exportLinksSvg(){return exportScopedFiles('svg');}
function exportLinksDxf(f){return exportScopedFiles(f||'dxf');}
// 製作包用：與匯出相同的零件與機架幾何，只收集 CNC 檢查用的孔與開口（不下載檔案）。
function collectCncPartsAndFrameWarnings(settings) {
  const nodes = frameConnectorNodes(), mounts = machineMounts(motorFrameExportMounts(), representationWork().comps, representationWork().modules), M = machineNow();
  const pts = lastModelInputs && lastModelInputs.pts, extras = orthoExtrasNow(true);
  const cutNodes = withWorldAdapterNodes(nodes, extras);   // C1：機架板邊上的轉接座宿主孔
  const freeMounts = exportWorldMounts(Exporters.splitMountsByHost(M.comps, mounts).free);
  const frameWarnings = Exporters.frameExportWarnings(cutNodes, settings, freeMounts);
  const cncParts = [...Exporters.cncPartsForExport(Exporters.machinedComps(M.comps,M.modules,S.topo.params), pts, S.topo.params, settings, mounts, extras), cncFramePart('frame', cutNodes, settings, freeMounts)];
  moduleFrameExports(M.comps, M.modules, S.topo.params).forEach(entry => {
    const modNodes = withAdapterNodes(entry.moduleId, moduleFrameNodes(entry, Model.frameConnectorNodes(entry.comps)), extras);
    const homeMounts = homeMountsNow();
    const modFree = splitFrameMounts(Exporters.splitMountsByHost(M.comps, homeMounts).free, M.comps, M.modules).byModule[entry.moduleId] || [];
    frameWarnings.push(...Exporters.frameExportWarnings(modNodes, settings, modFree));
    cncParts.push(cncFramePart(entry.fileBase, modNodes, settings, modFree));
  });
  return { cncParts, frameWarnings };
}
// L5b：下載製作包 HTML。
async function saveBuildPack(html,title,partCount,work=machineNow()) {
  const powerSource=freezePowerWork(S,work,motorAnglesNow(),window.blocks.torqueSpecIds?.()||{});
  html=await gc('addGridToBuildPack',html,S);
  html=await import('./power-check.js').then(m=>m.addPowerCheckToBuildPack(html,powerSource));
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${title.replace(/[\\/:*?"<>|]+/g, '_')}-製作包.html`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  transient(`已產生製作包（${partCount} 片板件）`);
}
const facePackSource=()=>({...representationWork(),topo:S.topo,fabrication:S.fabrication,exportSettings:Settings.exportSettings(),stockMm:S.fabrication?.cnc?.stockThicknessMm || FABRICATION_DEFAULTS.cnc.stockThicknessMm,joint:S.fabrication?.joint || FABRICATION_DEFAULTS.joint});
const facePackDownload=createFaceExportCoordinator({readSource:facePackSource,readPose:()=>({theta:S.theta,motorAngles:motorAnglesNow(),_prevPoints:lastFullPts}),isPlaying:()=>playbackActive,pause,notify:transient,download:async result=>{
  const title=result.work.modules.map(m=>m.name).filter(Boolean).join('＋') || '機構作品';
  const {faceBuildPackHtml}=await import('./face-export.js');
  let html=faceBuildPackHtml(result);
  try{if(result.work.comps.some(c=>c.kind==='chain')){const {addChainToBuildPack}=await import('./chain-manufacturing.js');html=addChainToBuildPack(html,result.work.comps,result.work.params,{holeDiameterMm:result.work.exportSettings?.frameHoleDiameterMm});}}catch(e){transient(`鏈條購買清單未加入：${e.message}`);}
  if(S.topo.robot?.space?.boards)html=(await import('./electronics.js')).addBoardsToPack(html,S.topo.robot);
  saveBuildPack(html,title,result.plan.parts.length,result.work);
}});
async function downloadBuildPack() {
  let buildPackHtml;
  try { ({buildPackHtml} = await import('./build-plan.js')); }
  catch (e) { transient('無法載入製作包：' + e.message); return; }
  const seats=planActuatorPlateHoles({comps:representationWork().comps,params:S.topo.params,modules:S.modules,fabrication:S.fabrication});
  if(!seats.ok){transient(`尚未產生製作包：加工待修正，${seats.message}`);return;}
  if(hydraulic?.active())return hydraulic.exportWork('pack');
  if(usesFaceExport(facePackSource())){
    const result=await facePackDownload.run();
    if(!result.ok)transient(`尚未產生製作包：${result.reason}`);
    return;
  }
  const invalid=representationWork().comps.filter(c=>c.fusedWith).map(c=>Exporters.inspectFusion(representationWork().comps,c,S.topo.params,Settings.exportSettings())).find(f=>!f.ok);
  if(invalid){transient(`尚未匯出：${invalid.reason}`);return;}
  const settings = { ...Settings.exportSettings(), drive: S.fabrication?.drive || FABRICATION_DEFAULTS.drive };
  const stockWarnings = memberStockWarnings(machineNow().comps, settings);
  if (stockWarnings.length) { transient(`尚未產生製作包：${stockWarnings[0]}`); return; }
  const cnc = S.fabrication?.cnc || FABRICATION_DEFAULTS.cnc;
  const homeMounts = homeMountsNow();
  try { Exporters.assertFusionFeatures(representationWork().comps,homeMounts,orthoExtrasNow()); } catch(e) { transient(e.message);return; }
  let build = resolvedBuild(settings, homeMounts);
  if (build.plan.parts.length) {   // 樞軸螺絲、隔套與圓頭改用 3D 預覽的同一份資料（按製作包才載入）
    try { build = (await import('./pivot-pack.js')).pivotPackBuild(facePackSource(), build); }
    catch (e) { transient(`尚未產生製作包：樞軸五金無法核對，${e.message}`); return; }
  }
  const { plan, interference } = build;
  if (!plan.parts.length) { transient('沒有可匯出的零件或機架'); return; }
  const suggestions = currentRackStopSuggestions(settings, homeMounts, build);
  const { cncParts, frameWarnings } = collectCncPartsAndFrameWarnings(settings);
  const warnings = [...(build.warning ? [build.warning] : []), ...frameWarnings, ...cncWarningList(cncParts)];
  // 目前沒有作品名稱欄位：有模組就用模組名稱串起來，否則「機構作品」。
  const title = representationWork().modules.map(m => m && m.name).filter(Boolean).join('＋') || '機構作品';
  let html = buildPackHtml(plan, { title, cnc, warnings, interference, suggestions, modules: representationWork().modules }).replace('</body>', (build.instructionsHtml || '') + '</body>');
  if (representationWork().comps.some(c => c.kind === 'chain')) {   // 鏈傳動：購買清單與長孔說明（第一次用到才載入）
    const { addChainToBuildPack } = await import('./chain-manufacturing.js');
    html = addChainToBuildPack(html, representationWork().comps, S.topo.params, { holeDiameterMm: settings.frameHoleDiameterMm });
  }
  saveBuildPack(html,title,plan.parts.length);
}
function openFile() {
  if(!S.comps.length && !S.modules.length){pickWorkFile();return;}
  const dialog=document.createElement('dialog');dialog.id='openWorkDialog';
  dialog.style.cssText='max-width:400px;width:calc(100vw - 64px);border:1px solid var(--l2);border-radius:var(--r);padding:20px;';
  const title=document.createElement('h3');title.textContent='開啟另一份作品';dialog.append(title);
  const note=document.createElement('p');note.textContent='選擇並成功讀取檔案後，會替換目前全部設計與組立接合，不是加入零件。需要保留目前作品，請先存檔。';dialog.append(note);
  const button=(label,fn)=>{const b=document.createElement('button');b.textContent=label;b.style.cssText='min-height:44px;margin:4px;';b.onclick=fn;dialog.append(b);};
  button('先存檔',()=>{dialog.close();saveFile();});
  button('選擇作品檔',()=>{dialog.close();pickWorkFile();});
  button('取消',()=>dialog.close());
  dialog.addEventListener('close',()=>dialog.remove(),{once:true});document.body.append(dialog);dialog.showModal();
}
function pickWorkFile() {
  const inp = document.createElement('input');
  inp.type = 'file';
  inp.accept = 'application/json,.json';
  inp.onchange = () => {
    const f = inp.files && inp.files[0];
    if (!f) return;
    const r = new FileReader();
    r.onload = async () => {
      try {
        const incoming = await normalizeIncomingSnapshotAsync(JSON.parse(r.result));
        const norm = incoming.norm;
        if (!norm) { transient('⚠ ' + incoming.error); return; }
        if(!norm.projectName)norm.projectName=normalizeProjectName(f.name);
        applySnapshot(norm, { source: 'external' });
        // applySnapshot 已清除舊教學卡，或依任務 marker 恢復夾爪；不再覆寫其狀態。
        transient('已開啟');
      } catch (e) { transient('⚠ 讀取失敗：' + (e.message || e)); }
    };
    r.readAsText(f);
  };
  inp.click();
}
async function share() {
  let url;
  try {
    url = Store.buildShareUrl(await Store.toStoredShape(Store.toSnapshot(S.comps, S.topo, S.counter, motorSnapshotState())));
  } catch (e) {
    transient('⚠ ' + (e.message || '無法產生連結'));
    return;
  }
  try {
    await navigator.clipboard.writeText(url);
    transient('連結已複製，貼給別人就能打開');
  } catch (_) {
    window.prompt('複製這條連結分享：', url);
  }
}

// ---- 啟動：分享連結優先，其次 localStorage 自動還原，否則空白 ----
async function init() {
  Render.init({ svg, onNodeDown: guardedNodeDown });   // 注入繪製基元的外部依賴（預設 parent + 固定孔互動）
  Panels.init({ pointCoords, sliderMountInfo, roleLabel, triParamFor, hasPoint, motorBarForCenter, pointIsGround, isGroundPositionUnlocked, frameSizeInfo, frameGroundInfo });
  Tools.init({ svg, draw, rebuild, pushUndo, pause, cancelMotorMode, deselectLink, selectLink, selectTriangle, selectSlider,
               setBanner, clearBanner, worldFromEvent, pointCoords, nearestDisplayToPoint, snapWorld,
               mobilePrompt, promptText, displayPointCoords: displayCoords, notify: transient });
  Input.init({ svg, draw, rebuild, pause, cancelMotorMode, deselectLink, selectLink, selectTriangle,
               worldFromEvent, pointCoords, mobilePrompt,
               snapshotStr, updateUndoBtn, nearestDisplayTo, nearestDisplayToPoint, displayCoords,
               movePointById, updatePointCoordsById, recomputeLengths,
               isFreeLink, freeLinkForPoint, freeTriangleForPoint, pinnedTriangleForPoint, lockedTriangleVertex, fixedLinkFor, inputCrankMovingEnd,
               handleMotorOnNode, setSliderDetailRows, frameNodeIds, pointIsGround, recordManualTrace, solvePinnedConstraints,
               nodeDownEntry: guardedNodeDown,
               selectOverlapComponent: (id, dragEvent) => {
                 if (ensureModuleHome(compModuleId(id))) return;
                 const comp = S.comps.find(c => c.id === id);
                 if (!comp) return;
                 if (dragEvent && Input.startFreeLinkDrag(dragEvent, id)) return;
                 selectModuleTarget(comp);
               },
               snapFramePoint, snapFrameNodesToGrid, openMobileEditPanel, closeMobileEditPanel, openFrameEditor: () => { S.frameEditorOpen = true; Panels.updateFrameEditor(); }, transient,
               isGroundPositionUnlocked, relockGroundPosition, rotateInputCrankToPoint, drivePointTo, driveBody:(c,g)=>drive('bodyProbe',c,g), pointIsRackHole, driveState:()=>!hasDriveSource()?'none':driveDrag?'ready':'loading' });
  Settings.init({ rebuild, draw, pushUndo, pause, scheduleAutosave, notify: transient });
  Settings.loadExportSettings();
  Settings.loadTtMountSettings();
  Settings.loadMg995MountSettings();
  document.getElementById('memberSweepToggle').onchange = event => {
    sweepMemberId = event.target.checked ? (S.selectedLinkId || S.selectedTriangleId) : null;
    draw();
  };
  let loaded = false;
  try {
    const hashObj = Store.readShareFromHash();
    if (hashObj) {
      const project = hashObj.kind === 'blocks-envelope' ? hashObj.project : hashObj;
      if (Store.hasMotorParts(project) || project?.modules?.some(m => m.designInstance || m.mount?.face?.selection?.pin)) {
        // 需要按需模組的作品先完成載入，再套用分享資料。
        loaded = true;
        normalizeIncomingSnapshotAsync(hashObj).then(incoming => {
          if (!incoming.norm) throw new Error(incoming.error);
          applySnapshot(incoming.norm, { recordUndo: false, source: 'share' });
        }).catch(e => { console.warn('share link load failed:', e); transient('⚠ ' + (e.message || '分享連結讀取失敗')); });
      } else {
        const incoming = normalizeIncomingSnapshot(hashObj);
        if (!incoming.norm) throw new Error(incoming.error);
        applySnapshot(incoming.norm, { recordUndo: false, source: 'share' }); loaded = true;
      }
    }
  } catch (e) {
    console.warn('share link load failed:', e);
    transient('⚠ 分享連結讀取失敗');
  }
  if (!loaded && !benchmarkSession && !gripperPilotSession) {
    const rawLocal=Store.loadLocal();
    await Store.prepareMotorParts(rawLocal);
    const local = Store.normalizeSnapshot(rawLocal);
    if (local && (local.comps.length || local.robot)) { applySnapshot(local, { recordUndo: false, source: 'local-autosave' }); loaded = true; if (!local.robot) import('./entry-strip.js').then(m => m.showEntry()); }
  }
  if (!loaded) { rebuild(); draw(); }
  setMobilePanel('build', {expandTools:false});
  updateUndoBtn();
  if(!location.hash&&new URLSearchParams(location.search).has('example')){
    import('./example-entry.js').then(m=>m.offerExampleFromUrl({loadExample,insertModule:id=>moduleEditor.insertBuiltin(id),notify:transient})).catch(()=>transient('範例載入失敗，請重試。'));
  }
  // 開啟規則見 SDD-WORKBENCH-UI 3.1；課程連結用 ?start=design。
  let page = new URLSearchParams(location.search).get('start'); try { page ||= localStorage.getItem('blocks.start'); } catch (_) { /* 讀不到儲存空間：照一般開啟 */ }
  if (page === 'design' && blankRobot()) drawMechanism();
  else if (!loaded) { if (page !== 'design' && !benchmarkSession && !gripperPilotSession && !new URLSearchParams(location.search).has('example')) openRobot('openRobot', ''); }
  else if (S.topo.robot && (!S.comps.length || Object.values(S.topo.robot.slots).some(v => v.length))) bench.setMode('bench');
}

window.blocks = { openBracketMaker:id=>import('./bracket-maker-ui.js').then(m=>m.openBracketMaker(id==null?null:orthoExtrasNow().adapters?.find(a=>a.moduleId===id&&a.tiltDeg))), inspectPin:at=>loadPinUI().then(m=>m.inspectPin(at)), startPin:()=>loadPinUI().then(m=>m.startPin()), startDrawStandardBar:()=>Tools.startDrawStandardBar(), pushUndo, pause, rebuild, scheduleAutosave, openStandardBlank:kind=>import('./standard-blank-ui.js').then(m=>m.openStandardBlank(kind,{big:!!S.topo.robot&&!viewComps().length,start:Tools.startStandardBlank,update:Tools.updateStandardBlank,confirm:Tools.confirmStandardBlank,cancel:Tools.cancelStandardBlank})), selectModuleTarget, draw, startChainDrive, changeSprocketTeeth, setSprocketTeeth, alignChain, nudgeChain, deleteSprocketDrive, setSelectedMotorType, openAssemblySequence, openDesignList, checkSliderTask, exportVideo, setViewPlane, setDesignFocus: id => setDesignFocus(id), newDesign, designTabs: () => designTabs(S.comps, S.modules, focusOpts()), setMode: bench.setMode, benchSelect: bench.select, benchPickPort: bench.pickPort, benchCommit: bench.commit, benchCancel: bench.cancel, benchAdjust: bench.adjust, benchShowAll: bench.setShowAll, benchDebug: bench.debug, mateWizardDebug: bench.mateWizardDebug, benchLiveCheck: bench.liveCheck, benchTimeline: bench.runTimeline, benchJump: bench.jumpTo, placeMotor, openMotorChoice, pickMotorType, pickLinkTool, setMobilePanel, changeServoAngle, changeStroke, flipSlider, toggleSliderBase, convertLinkToSlider: Tools.convertLinkToSlider, changeSliderBodyLen, changeSliderCarrierLen, changeSliderRailOffset, changeSliderTravelStart, changeSliderTravelEnd, changeNodePos, addAnchor, addGearPair, addRackPinion, toggleRackOrientation, changeGearModule, changeGearTeeth, changeGearPinRadius, changeGearPinHoleDiameter, changeRackLength, changeRackBodyHeight, changeRackSlotLength, changeRackSlotWidth, applyRackStops, clearRackStops: gearEditor.clearRackStops, addLink, startDrawLink: Tools.startDrawLink, startDrawDisk: Tools.startDrawDisk, startDrawRail: Tools.startDrawRail, startDrawPolygon: Tools.startDrawPolygon, startDrawTriangle: () => Tools.startDrawTriangle('triangle'), startDrawJaw: () => Tools.startDrawTriangle('jaw'), clearAll, confirmClearAll, togglePlay, toggleMotorDirection, setLen, changeLen, setTriSide, setTriangleShapeMode, addTriangleOutlinePoint, selectLink, setNodeRole, removeNodeMotor, toggleTracePoint, toggleMeasurementReference, toggleGroundPositionLock, configureMotorMount, setMotorWorldMount, setMotorOrientation, toggleMotorReverse, deleteSelectedPart, releaseGearMesh, bringPart, toggle3D, fitView, undo: undoStep, redo: redoStep, saveFile, exportStep: () => import('./step-export.js').then(m => m.exportStepFile({ S, design: inDesign(), motorAngles: motorAnglesNow(), notify: transient })), setExportSetting: Settings.setExportSetting, setTtMountSetting: Settings.setTtMountSetting, setMg995MountSetting: Settings.setMg995MountSetting, setCncSetting: Settings.setCncSetting, setDriveSetting: Settings.setDriveSetting, setJointSetting: Settings.setJointSetting, exportLinksSvg, exportLinksDxf, downloadBuildPack, downloadAdapterStl, openFile, share, loadExample, requestExample };
window.blocks.openMech = async () => {
  const { openMech } = await import('./mech-lang/ui.js');
  const restore2D = !view3DActive;
  await set3D(true);
  openMech(JSON.parse(snapshotStr()), viewer3D, () => { if (restore2D) set3D(false); }, applySnapshot);
};
window.blocks.openVersions = () => import('./version-compare-ui.js').then(m => m.openVersions({
  ...robotApi, snapshot: () => JSON.parse(snapshotStr()),
  restore: snapshot => {
    const norm = Store.normalizeSnapshot(snapshot);
    if (!norm) throw Error('作品格式無效');
    applySnapshot(norm);
  }
}));
window.blocks.changeFrameGround = changeFrameGround;
window.blocks.setFrameSize = setFrameSize;
for(const name of ['startFrameHole','setFrameHole','removeFrameHole'])window.blocks[name]=(...args)=>frameAction(name,...args);
// H1 除錯／測試：設計模式目前看得到的零件與點（畫面實際畫的那一份）。
window.blocks.designDebug = () => ({
  mode: S.mode, focus: S.designFocus, viewPlane: S.viewPlane,
  comps: viewComps().map(c => c.id),
  points: Object.keys(lastFramePts || {}),
  hidden: S.comps.filter(c => !viewComps().includes(c)).map(c => c.id),
  motors: [...designMotorIds()]
});
Object.assign(window.blocks, commandActions, { openExamples: exampleController.openExamples,
  openBoxMaker, drawMechanism, openStartGallery: () => openStartGallery(), openRobot: fn => openRobot('openRobot', fn), toggleTheme,
  copyMember,
  mountMemberToGear,
  setGearPinRadius: gearEditor.setGearPinRadius,
  setGearTeeth: gearEditor.setGearTeeth,
  openGearHolePlacement: mode=>{if(mode!=='mirror'){document.getElementById('gearMore').open=true;openMobileEditPanel();document.querySelector('#gearHoleAngleVal input')?.focus();return;}return import('./gear-hole-dialog.js').then(m=>m.openGearHoleDialog({S,pause,snapshotStr,pushUndo,rebuild,draw,updateGearEditor:gearEditor.updateGearEditor,notify:transient})).catch(e=>{console.error(e);transient('孔位設定載入失敗，請重試。');});},
  mateTool: on => mateTool.set(!!on), mateDebug: () => mateTool.debug(),
  setTriSide: memberEditor.selectDimension,
  setMemberDimension: memberEditor.setValue,
  setRailLength: sliderEditor.setRailLength,
  setMemberMirror: memberEditor.setMirror,
  setMemberStock: memberEditor.setStock,
  setMemberAsFrame, motorRelease,
  setMemberMaterial: memberEditor.setMaterial
});
if (gripperPilotSession) window.blocks.gripperPilot = {
  prepare: request => gripperController.operations.prepare(request),
  confirm: () => gripperController.operations.confirm(),
  cancel: () => gripperController.operations.cancel(),
  bucketPrepare: request => { const r=tippingBucketOperations.prepare(request); bucketOperationPending=r.ok; bucketOperationFocus=S.designFocus; return r; },
  bucketConfirm: () => { const r=tippingBucketOperations.confirm(); bucketOperationPending=false; return r; },
  bucketCancel: () => { tippingBucketOperations.cancel(); bucketOperationPending=false; },
  parallelPrepare: request => parallelLiftController.operations.prepare(request),
  parallelConfirm: () => parallelLiftController.operations.confirm(),
  parallelCancel: () => parallelLiftController.operations.cancel(),
  snapshot: () => Store.toSnapshot(S.comps, S.topo, S.counter, motorSnapshotState()),
  reopen: snapshot => { const norm = Store.normalizeSnapshot(snapshot); if (!norm) throw Error('作品格式無效'); applySnapshot(norm, { source: 'gripper-pilot' }); },
};
function loadSyringeUI(){return hydraulicLoading??=import('./syringe-ui.js').then(m=>{hydraulic=m.createSyringeUI({warnMotion:issue=>showMotionWarning(issue.message,issue),clearSelection:clearSelectionAndEditors,showEditor:openMobileEditPanel,is3D:()=>view3DActive,capture:()=>{viewer3D.renderNow();return viewer3D.canvas;},svg,comps:viewComps,points:()=>lastFullPts,seed:pts=>{lastSolved={...pts};prevSolved={...pts};},pushUndo,pause,rebuild,draw,save:scheduleAutosave,notify:transient,applyFabrication:Settings.applyFabricationProfile,setFrame:setMemberAsFrame,
  playing:on=>{playbackActive=on;const b=document.getElementById('playBtn');b.classList.toggle('playing',on);b.textContent=on?'⏸':'▶';}
});draw();return hydraulic;},e=>{hydraulicLoading=null;transient('針筒介面載入失敗，請再試一次。');throw e;});}
// 量尺（js/blocks/dimension-ui.js）：第一次用到才載入，不佔啟動大小。
let dimLoading = null;
function loadDimUI() {
  return dimLoading ??= import('./dimension-ui.js?v=20261027_dim1').then(m => {
    dimUI = m.createDimensionUI({ svg, comps: viewComps, scopeComps: () => simulationScope().comps, points: () => lastFullPts,
      pushUndo, save: scheduleAutosave, notify: transient, draw, pause, version: () => geomVersion,
      dragging: () => !!(S.dragId || S.dragFrame || S.dragLinkId), inputRange: () => inputRockRange(),
      frozenAngles: frozenMotorAngles, motion: () => ({ thetaDeg: S.theta, motorAngles: motorAnglesNow() }) });
    draw();
    return dimUI;
  }, e => { dimLoading = null; transient('量尺載入失敗'); throw e; });
}
window.blocks.startDimension = async pointId => (await loadDimUI()).start(typeof pointId === 'string' ? pointId : undefined);
window.blocks.startDimensionFromNode = () => window.blocks.startDimension(S.selectedNodeId || undefined);
window.blocks.addSyringe=(...a)=>loadSyringeUI().then(h=>h.add(...a));
window.blocks.addFixedSyringe=(...a)=>loadSyringeUI().then(h=>h.addFixed(...a));
// AI 提案面板（ai-review-ui.js，只由本機橋接插入）用的接頭。
let aiPreview=false;
window.blocks.host={ready:init(),is3D:()=>view3DActive,set3D,norm:Store.normalizeSnapshot,load:normalizeIncomingSnapshotAsync,
  // 清空後模組清單仍留著；沒有零件就視為空白作品，否則正規化會整份拒收。
  work:()=>{const w=JSON.parse(S.preDragSnap||snapshotStr());if(!w.comps.length)w.modules=[];return w;},
  busy:()=>!aiPreview&&bench.inCandidate()?'組立預覽進行中，請先確認或取消，再請 AI 讀取。':'',
  selection:()=>[S.selectedLinkId,S.selectedTriangleId,S.selectedSliderId,S.selectedGearId,S.selectedNodeId].filter(Boolean),
  apply:n=>{if(!confirmMountingChange(JSON.parse(snapshotStr()),n,{notify:transient}))return false;applySnapshot(n,{fit:false,source:'ai'});fitView();return true;},
  previewing:()=>aiPreview&&!!mateCandidate.snapshot(),
  preview:async c=>{aiPreview=!!c;if(c)pause();setCandidate(c);if(!c){viewer3D?.releaseFit?.();draw();return false;}await set3D(true);draw();return !!mateCandidate.snapshot()?.scene.model;},
  fit:insetBottom=>viewer3D?.fitTo?.(null,{fill:.6,insetBottom})};
// 共用狀態詳情。
{
  const $=id=>document.getElementById(id),chip=$('mechanismStatus'),detail=$('mechanismDetails'),banner=$('solveBanner');
  const paint=()=>{detail.firstElementChild.textContent=[chip.textContent,banner.style.display==='block'?banner.textContent:'',chip.title].filter(Boolean).join('\n');};
  chip.addEventListener('click',()=>{paint();detail.style.setProperty('--status-bottom',`${innerHeight-chip.getBoundingClientRect().top+8}px`);});
  const observer=new MutationObserver(paint);
  observer.observe(chip,{attributeFilter:['title']});
  observer.observe(banner,{attributes:true,childList:true});
}
// 手機直立才需要的抽屜與訊息帶（work-sheet.js）：第一次在手機版面才載入，桌機不下載。
{ const mq = matchMedia(SHEET_QUERY), load = () => import('./work-sheet.js'); mq.matches ? load() : mq.addEventListener('change', load, { once: true }); }
window.blocks.toggleRulers = createCanvasRulers(svg);
window.blocks.directOps=directOps;
if(benchmarkSession){
 Object.assign(window.blocks,{benchmark:{identity:{source:'current',token:LOAD_GRAPH_TOKEN},async load(snapshot){playbackProbe.abort('work_changed');const norm=Store.normalizeSnapshot(snapshot);if(!norm)throw Error('無效量測作品');applySnapshot(norm,{recordUndo:false,source:'benchmark'});bench.setMode('bench');await set3D(true);viewer3D.stop();return benchmarkCoverage;},
  start(meta){pause();viewer3D.stop();benchmarkShapeKey=viewer3D?.cacheStats?.().key;playbackProbe.start({...meta,sourceToken:LOAD_GRAPH_TOKEN,userAgent:navigator.userAgent,viewport:{width:innerWidth,height:innerHeight,dpr:devicePixelRatio},renderer:{antialias:true,pixelRatio:Math.min(devicePixelRatio || 1,2),schedule:'app rAF calls the same renderNow as viewer rAF; one submission per pose'},cpuOnly:true});play();},
  abort(reason){playbackProbe.abort(reason);pause();},result:()=>playbackProbe.snapshot(),status:()=>playbackProbe.status(),cache:()=>viewer3D?.cacheStats?.()}});
 document.addEventListener('visibilitychange',()=>{if(document.hidden){playbackProbe.abort('page_hidden');pause();}});
 window.addEventListener('pagehide',()=>playbackProbe.abort('reload_or_navigation'));
}

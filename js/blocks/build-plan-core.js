import { mountedBracket } from './bracket-maker.js';
import {axleSpacerPlan} from './axle-set.js';
import {rollerSections} from './disk-plate.js';
import {planActuatorPlateHoles} from './actuator-plate-holes.js';
import {tabNutPartGeometry} from './tab-nut-plan.js';
import {syringeClampFrameNodes} from './syringe-shape.js';
import {actuatorMountSettings} from './fabrication-profile.js';
import {inspectBarFusion} from './bar-fusion-geometry.js';
import { memberStock } from './member-stock.js';
import { frameStockOf } from './frame-stock.js';
/**
 * blocks / build-plan
 *
 * L5a 實體疊層與關節模型：純函式，不碰 DOM、不改輸入。
 * 回答兩件事給零件清單、組裝說明、干涉檢查用：
 *   - parts：每片會匯出的板（名稱與匯出檔名一致）在第幾層、多厚。
 *   - joints：哪些點被同一根螺絲／銷穿過，跨哪幾層、總厚多少。
 * 零件集合與 app.js 的 exportLinksDxf 一致（世界機架只含不屬於已安裝模組的零件；
 * 每個已安裝模組另有 <moduleId>-frame）。
 */
import {
  safeName, normalizeExportSettings, assertFusionFeatures,
  exportableLinks, exportablePlates, exportableGears, exportableRacks,
  inspectLinkExport, inspectPlateExport, inspectFrameExport,
  splitMountsByHost, hostedBarGeometry, machinedComps
} from './exporters.js?v=20261007_7';
import { frameConnectorNodes, motorPointIds, pointCoords, frameNodeIds, sliderMountInfo, isHiddenSliderRailPoint } from './model.js';
import { machineFrameComps, machineMounts, moduleFrameExports, moduleFrameNodes, moduleOfPoint, splitFrameMounts, planeOf } from './assembly.js?v=20261007_m5a';
import { machineComps, machineModules, spareModules } from './assembly-roles.js';
import { orthogonalExportExtras, withAdapterNodes, withWorldAdapterNodes, jointSpec } from './orthogonal-joint.js';
import { motorMountPatternRotDegForCenter, buildMotorMounts } from './motor-mounts.js';
import { computeBodyLayers } from '../blocks3d/scene-model.js';
import { motorTypeAt } from './motor-tools.js';
import { pointKeysFor } from './part-types.js';

export const DEFAULT_STOCK_THICKNESS_MM = 3;

export const finitePos = v => Number.isFinite(Number(v)) && Number(v) > 0;

// 群組鍵：已安裝模組（有 mount）用模組 id，其餘（根、未安裝模組、找不到的模組）＝null。
function groupKeyOf(comp, modById) {
  const mod = comp && comp.moduleId ? modById.get(comp.moduleId) : null;
  return mod && mod.mount ? mod.id : null;
}

// 外接矩形（mm，取一位小數）：outlines＝點陣列的陣列。
function boundsOf(outlines) {
  const pts = (outlines || []).flat().filter(p => p && Number.isFinite(p.x) && Number.isFinite(p.y));
  if (!pts.length) return { widthMm: 0, heightMm: 0 };
  const xs = pts.map(p => p.x), ys = pts.map(p => p.y);
  const r = v => Math.round(v * 10) / 10;
  return { widthMm: r(Math.max(...xs) - Math.min(...xs)), heightMm: r(Math.max(...ys) - Math.min(...ys)) };
}

// 圓孔依圖層計數：{ TT_SCREW: 2, PIVOT_HOLE: 3 }
function holeLayersOf(holes) {
  const out = {};
  (holes || []).forEach(h => { const k = h.layer || 'HOLE'; out[k] = (out[k] || 0) + 1; });
  return out;
}

// 沒給 mounts 時，用 comps 的座標自行規劃馬達安裝座（與 app.js motorFrameExportMounts 同形狀）；
// 機身方向與 app 的 motorMountPatternRotDegForCenter 相同（沿用靜態座標，不看 solver）。
export function deriveMotorMounts(list,fabrication) {
  const pts = pointCoords(list);
  const ids = new Set(motorPointIds(list));
  const planned = buildMotorMounts({
    motorIds: ids, groundIds: frameNodeIds(list), staticPoints: pts, comps: list, compiledSteps: [],
    sliderMountInfo: id => sliderMountInfo(list, id), isHiddenSliderRailPoint: id => isHiddenSliderRailPoint(list, id),
    motorTypeForCenter: id => motorTypeAt(list, id)
  });
  const mounts = [];
  ids.forEach(id => {
    const center = pts[id];
    if (!center) return;
    const mount = planned.get(id);
    const visual = mount?.rotDeg || 0;
    mounts.push({
      kind: motorTypeAt(list, id),
      pointId: id, frameBody: mount && mount.frameBody, center, rotDeg: motorMountPatternRotDegForCenter({id,pts,comps:list,mount,fallbackRotDeg:()=>visual}), settings: {}
    });
  });
  return fabrication?mounts.map(m=>({...m,settings:actuatorMountSettings(fabrication,m.kind)})):mounts;
}

// 隔圈輸入正規化：[{ plane?, below, mm }] → 依（平面, below）合併（取最大 mm）、丟掉無效項。
// below＝L 表示在第 L-1 層與第 L 層之間留 mm 的間隙；plane 為 null／undefined 代表主平面，輸出時省略該欄位。
// 排序：主平面在前，其他平面依 id，再依 below。
export function normalizeSpacers(spacers) {
  const byKey = new Map();
  (Array.isArray(spacers) ? spacers : []).forEach(s => {
    if (!s || !Number.isInteger(s.below)) return;
    const mm = Number(s.mm);
    if (!Number.isFinite(mm) || mm <= 0) return;
    const plane = s.plane == null ? null : String(s.plane);
    const key = `${plane == null ? '' : plane}\u0000${s.below}`;
    const prev = byKey.get(key);
    byKey.set(key, { plane, below: s.below, mm: Math.max(prev ? prev.mm : 0, mm) });
  });
  return [...byKey.values()]
    .sort((a, b) => ((a.plane == null ? 0 : 1) - (b.plane == null ? 0 : 1)) ||
      (a.plane === b.plane ? 0 : a.plane < b.plane ? -1 : 1) || (a.below - b.below))
    .map(g => g.plane == null ? { below: g.below, mm: g.mm } : { plane: g.plane, below: g.below, mm: g.mm });
}

// 隔圈所屬平面（主平面＝null）。
export const gapPlane = g => (g && g.plane != null ? g.plane : null);

export function buildPlan({ comps, modules = [], params = {}, exportSettings = {}, cnc, mounts, spacers, extras, joint, fabrication } = {}) {
  const seats=modules.some(m=>m.designInstance)?planActuatorPlateHoles({comps,modules,params,fabrication},{assembly:true}):{};if(seats.ok)comps=seats.comps;
  // M5a：只有「機器」（底座＋裝在它身上的）進製作計畫；還沒接上的機構與它們的底板都不算，只列在 plan.spare。
  const spare = spareModules(modules);
  const allComps = Array.isArray(comps) ? comps : [], allMods = Array.isArray(modules) ? modules : [];
  const list = machinedComps(machineComps(allComps, allMods), allMods, params);
  const modList = machineModules(allMods);
  const longSpacers = axleSpacerPlan(allComps,modList);
  if (spare.length) { mounts = Array.isArray(mounts) ? machineMounts(mounts, allComps, allMods) : mounts; extras = undefined; }   // 傳進來的馬達座／接合孔可能含未安裝機構的，重算
  const modById = new Map(modList.map(m => [m.id, m]));
  const stockMm = finitePos(cnc && cnc.stockThicknessMm) ? Number(cnc.stockThicknessMm) : DEFAULT_STOCK_THICKNESS_MM;
  const settings = normalizeExportSettings(exportSettings);
  // 直角安裝的轉接座孔（沒傳就依 comps／modules 自算）。
  const orthoExtras = extras || orthogonalExportExtras(list, modList, params, { stockMm, joint, exportSettings: settings });
  const extraHolesOf = comp => (orthoExtras.linkHoles && orthoExtras.linkHoles[comp.rollerId??comp.id]) || [];
  const plateHolesOf = comp => (orthoExtras.plateHoles && orthoExtras.plateHoles[comp.id]) || [];   // C1：三角板上的轉接座孔
  const thicknessOf = comp => {
    const t = comp?.wheelWidthMm ?? (comp && comp.stock && comp.stock.thicknessMm);
    return finitePos(t) ? Number(t) : stockMm;
  };

  // ---- 1. 零件清單（與匯出檔一一對應）----
  const parts = [];
  const partPoints = new Map();   // part.name -> [{ id, holeDiameterMm, kind?, guide? }]
  const addPart = (part, points) => { parts.push(part); partPoints.set(part.name, points); };
  const partByComp = new Map();   // comp.id -> part
  const partsOfGroup = new Map(); // groupKey -> parts[]
  const pushGroup = (key, part) => {
    if (!partsOfGroup.has(key)) partsOfGroup.set(key, []);
    partsOfGroup.get(key).push(part);
  };
  const frameHole = settings.frameHoleDiameterMm;

  // 馬達安裝座：有宿主桿／板的特徵切進該零件，其餘依所屬群組進世界機架或模組機架（同 app 匯出）。
  const exp = { ...exportSettings };
  const allMounts = Array.isArray(mounts) ? mounts : deriveMotorMounts(list,fabrication);
  const { hosted, free } = splitMountsByHost(list, allMounts);
  assertFusionFeatures(list,allMounts,orthoExtras);
  const freeSplit = splitFrameMounts(free, list, modList);
  const geomInfo = g => ({
    ...boundsOf(g ? (g.outlines || (g.outline ? [g.outline] : [])) : []),
    holeLayers: holeLayersOf(g && g.holes)
  });
  const seedPts = pointCoords(list);

  // 機架板：世界機架（不屬於已安裝模組的零件）與每個已安裝模組的 <moduleId>-frame。
  const worldNodes = frameConnectorNodes(machineFrameComps(list, modList));
  if (worldNodes.length) {
    // C1：直角安裝在機架板邊上的轉接座孔（不參與外框、不列入關節點）。
    const worldCut = withWorldAdapterNodes(worldNodes, orthoExtras);
    const part = { name: 'frame', kind: 'frame', compId: null, moduleId: null, plane: null, layer: 0, thicknessMm: frameStockOf(worldCut).thicknessMm || stockMm, ...geomInfo(inspectFrameExport(worldCut, exp, freeSplit.world)) };
    addPart(part, worldNodes.map(n => ({ id: n.id, holeDiameterMm: finitePos(n.holeDiameterMm) ? Number(n.holeDiameterMm) : frameHole, mountBolt: n.holeLayer === 'MOUNT_BOLT' })));
    pushGroup(null, part);
  }
  moduleFrameExports(list, modList, params).forEach(entry => {
    const baseNodes = moduleFrameNodes(entry, frameConnectorNodes(entry.comps));
    if (!baseNodes.length) return;
    const nodes = withAdapterNodes(entry.moduleId, baseNodes, orthoExtras);
    const part = { name: entry.fileBase, kind: 'frame', compId: null, moduleId: entry.moduleId, plane: planeOf(list, modList, entry.moduleId), layer: 0, thicknessMm: frameStockOf(nodes).thicknessMm || stockMm, ...geomInfo(inspectFrameExport(nodes, exp, freeSplit.byModule[entry.moduleId] || [])) };
    // 轉接座孔只是板上的孔，不是關節：不列入關節點。
    addPart(part, nodes.filter(n => n.holeLayer !== 'ADAPTER_HOLE').map(n => ({ id: n.id, holeDiameterMm: finitePos(n.holeDiameterMm) ? Number(n.holeDiameterMm) : frameHole, mountBolt: n.holeLayer === 'MOUNT_BOLT' })));
    pushGroup(entry.moduleId, part);
  });

  const memberPart = (comp, kind, geometry) => ({
    name: safeName(comp.id), kind, compId: comp.id, moduleId: comp.moduleId || null, plane: planeOf(list, modList, comp), layer: 0, thicknessMm: thicknessOf(comp), ...geomInfo(geometry)
  });
  const bodies = new Map();       // groupKey -> [{ part, joints, lift }]（齒輪先、桿件、板件）
  const addBody = (key, part, joints, comp) => {
    if (!bodies.has(key)) bodies.set(key, []);
    bodies.get(key).push({ part, joints, lift: Number(comp.zlift) || 0 });
  };
  const pointsOf = (comp, keys, hole) => keys.filter(k => comp[k] && comp[k].id).map(k => ({ id: comp[k].id, holeDiameterMm: hole }));
  const linkHole = settings.holeDiameterMm;

  const gears = exportableGears(list, params, exportSettings);
  const links = exportableLinks(list, seedPts, params);
  const plates = exportablePlates(list, seedPts);
  const racks = exportableRacks(list, params);

  gears.forEach(({ comp, geometry, fusedPlate }) => {
    const part = memberPart(comp, 'gear', geometry);
    if(fusedPlate){part.thicknessMm=memberStock(fusedPlate).thicknessMm;part.fusedMembers=[comp.id,fusedPlate.id];partByComp.set(fusedPlate.id,part);}
    const pinHole = finitePos(comp.pinHoleDiameter) ? Number(comp.pinHoleDiameter) : linkHole;
    const joints=fusedPlate?pointsOf(fusedPlate,['p1','p2','p3'],linkHole).map(p=>({...p,holeDiameterMm:p.id===comp.p2.id?Math.max(pinHole,linkHole):p.holeDiameterMm})):[{ id: comp.p1.id, holeDiameterMm: linkHole }, { id: comp.p2.id, holeDiameterMm: pinHole }];
    addPart(part,joints);
    partByComp.set(comp.id, part);
    const key = groupKeyOf(comp, modById);
    pushGroup(key, part);
    addBody(key, part, joints.map(p=>p.id), comp);
  });
  links.forEach(({ comp, length }) => {
    const fusion=comp.barFusion ? inspectBarFusion(list,comp,params,exp,orthoExtras) : null;
    if(fusion&&!fusion.ok)throw Error(fusion.reason);
    const hostGeometry = fusion ? fusion.geometry : hosted.has(comp.id) ? hostedBarGeometry(comp, seedPts, exp, hosted.get(comp.id), extraHolesOf(comp)) : null;
    const geometry=tabNutPartGeometry(orthoExtras,comp,{local:true}) || hostGeometry || inspectLinkExport(comp, length, exp, extraHolesOf(comp));
    for(const c of list.filter(c=>c.type==='syringe'&&c.b?.componentId===comp.id)){
      const h={x:c.b.u,y:c.b.v,r:linkHole/2,id:`${c.id}_rod`,layer:'SYRINGE_ROD'};
      if(!geometry.holes.some(q=>Math.hypot(q.x-h.x,q.y-h.y)<.001))geometry.holes.push(h);
    }
    const part = memberPart(comp, comp.wheelWidthMm!==undefined?'wheel':'member', geometry);
    const sections=rollerSections(comp);
    if(sections)part.thicknessMm=sections.end;
    if(fusion?.frameThicknessMm)part.thicknessMm=fusion.frameThicknessMm;
    const joints=comp.barFusion ? [...new Set([...comp.barFusion.points.map(p=>p.id),...(comp.barFusion.framePointIds||[])])].map(id=>({id,holeDiameterMm:hostGeometry?.holes.find(h=>h.id===id)?.r*2||linkHole})) : pointsOf(comp, comp.wheelWidthMm!==undefined?['p1']:['p1','p2'],linkHole);
    if(comp.barFusion){part.fusedMembers=comp.barFusion.members;for(const id of part.fusedMembers)partByComp.set(id,part);}
    addPart(part, joints);
    partByComp.set(comp.id, part);
    const key = groupKeyOf(comp, modById);
    pushGroup(key, part);
    addBody(key, part, joints.map(p=>p.id), comp);
  });
  plates.forEach(({ comp, points }) => {
    const geometry = tabNutPartGeometry(orthoExtras,comp) || inspectPlateExport(comp, points, exp, hosted.get(comp.id), plateHolesOf(comp));
    // The build list includes the same physical clamp holes as the export catalog.
    for(const n of syringeClampFrameNodes(list.filter(c=>c.type!=='syringe'||c.a?.componentId===comp.id),[comp.p1,comp.p2,comp.p3].filter(Boolean))){
      const old=geometry.holes.find(h=>Math.hypot(h.x-n.x,h.y-n.y)<.001);
      if(old)old.r=Math.max(old.r,n.holeDiameterMm/2);
      else geometry.holes.push({x:n.x,y:n.y,r:n.holeDiameterMm/2,id:n.id,layer:n.holeLayer});
    }
    const part = memberPart(comp, 'member', geometry);
    addPart(part, pointsOf(comp, ['p1', 'p2', 'p3'], linkHole));
    partByComp.set(comp.id, part);
    const key = groupKeyOf(comp, modById);
    pushGroup(key, part);
    addBody(key, part, [comp.p1.id, comp.p2.id, comp.p3.id], comp);
  });
  racks.forEach(({ comp, geometry }) => {
    const part = memberPart(comp, 'rack', geometry);
    const pts = (comp.holes || []).filter(h => h && h.id).map(h => ({ id: h.id, holeDiameterMm: finitePos(h.diameter) ? Number(h.diameter) : null }));
    // 導銷：framePins 穿過齒條的長槽（槽不是孔，所以孔徑留給機架節點記錄）。
    (Array.isArray(comp.framePins) ? comp.framePins : []).forEach(id => {
      if (id) pts.push({ id, holeDiameterMm: null, guide: true });
    });
    addPart(part, pts);
    partByComp.set(comp.id, part);
    pushGroup(groupKeyOf(comp, modById), part);
  });

  // ---- 2. 疊層 ----
  // 群組起始層 B：根＝0；已安裝模組＝宿主輸出端 body 所在零件的層＋1（宿主先算）。
  const baseOf = new Map();
  const layersDone = new Set();
  const layoutGroup = (key, stack = new Set()) => {
    if (layersDone.has(key)) return;
    if (stack.has(key)) { baseOf.set(key, 0); layersDone.add(key); return; }   // 安裝鏈成環：保底
    stack.add(key);
    let B = 0;
    if (key !== null && (modById.get(key).mount.orient || modById.get(key).mount.face)) {
      B = 0;   // 直角安裝：子模組在自己的平面疊層，從第 0 層起（O-D4）
    } else if (key !== null) {
      const mod = modById.get(key);
      const hostKey = groupKeyOf({ moduleId: mod.mount.to.module }, modById);
      layoutGroup(hostKey, stack);
      const host = modById.get(mod.mount.to.module);
      const output = host && (host.outputs || []).find(o => o.id === mod.mount.to.output);
      const body = output && output.body;
      let bodyPart = body && body.id ? partByComp.get(body.id) : null;
      if (!bodyPart && output && output.at) {
        // kind:'points' 沒有零件 id：取宿主群組裡含這個輸出點的零件中最高層。
        const hit = (partsOfGroup.get(hostKey) || []).filter(p => (partPoints.get(p.name) || []).some(q => q.id === output.at) && p.kind !== 'frame');
        bodyPart = hit.sort((a, b) => b.layer - a.layer)[0] || null;
      }
      B = (bodyPart ? bodyPart.layer : baseOf.get(hostKey) || 0) + 1;
    }
    baseOf.set(key, B);
    // 機架板＝B
    (partsOfGroup.get(key) || []).filter(p => p.kind === 'frame').forEach(p => { p.layer = B; });
    // 齒輪與桿件／板件：剛體疊層，正規化成最小值 0 後放在機架板上一層起。
    const groupBodies = bodies.get(key) || [];
    if (groupBodies.length) {
      const groundIds = new Set();
      list.forEach(c => {
        if (groupKeyOf(c, modById) !== key) return;
        pointKeysFor(c).forEach(k => {
          const p = c[k];
          if (p && p.id && (p.type === 'fixed' || p.type === 'motor')) groundIds.add(p.id);
        });
      });
      const raw = computeBodyLayers(groupBodies.map(b => ({ joints: b.joints, lift: b.lift })), groundIds);
      const min = Math.min(...raw);
      const max = Math.max(...raw);
      const flipped = !!(key !== null && modById.get(key).mount.flip);
      if (flipped) {
        // L7 翻面：疊層鏡射——零件先、底板最外層（B＋(max-min)＋1），MG995 機身因此朝外。
        groupBodies.forEach((b, i) => { b.part.layer = B + (max - raw[i]); });
        (partsOfGroup.get(key) || []).filter(p => p.kind === 'frame').forEach(p => { p.layer = B + (max - min) + 1; });
      } else {
        groupBodies.forEach((b, i) => { b.part.layer = B + 1 + (raw[i] - min); });
      }
    }
    // 齒條：與帶動它的小齒輪同層（嚙合同平面）；沒有 pinion 就 B＋1。
    list.forEach(c => {
      if (c.type !== 'rack' || !partByComp.has(c.id) || groupKeyOf(c, modById) !== key) return;
      const pinionPart = c.pinion ? partByComp.get(c.pinion) : null;
      partByComp.get(c.id).layer = pinionPart ? pinionPart.layer : B + 1;
    });
    stack.delete(key);
    layersDone.add(key);
  };
  [null, ...modList.filter(m => m && m.mount).map(m => m.id)].forEach(k => layoutGroup(k));

  // ---- 3. 關節 ----
  // 只合併同一平面內的點（不同平面的零件不會穿過同一根螺絲）：鍵＝「平面\0點 id」。
  const byId = new Map();   // 平面＋點 id -> [{ part, info }]
  parts.forEach(part => {
    const seen = new Set();
    (partPoints.get(part.name) || []).forEach(info => {
      if (!info.id || seen.has(info.id)) return;
      seen.add(info.id);
      const key = `${part.plane == null ? '' : part.plane}\u0000${info.id}`;
      if (!byId.has(key)) byId.set(key, []);
      byId.get(key).push({ part, info });
    });
  });
  const motorIds = new Set(motorPointIds(list));
  list.forEach(c => { if (c && (c.type === 'bar' || c.type === 'triangle') && c.motorMount && c.motorMount.center) motorIds.add(c.motorMount.center); });

  // 每層厚度＝該層零件最大厚度；空層用墊片（CNC 板厚）。
  // 每個平面各自一條疊層軸（O-D4）：鍵＝「平面:層」。
  const layerThickness = new Map();
  const lk = (plane, l) => `${plane == null ? '' : plane}:${l}`;
  parts.forEach(p => layerThickness.set(lk(p.plane, p.layer), Math.max(layerThickness.get(lk(p.plane, p.layer)) || 0, p.thicknessMm)));
  const thickAt = (plane, l) => layerThickness.get(lk(plane, l)) || stockMm;
  const r3 = v => Math.round(v * 1000) / 1000;
  const spanOf = (plane, lo, hi) => {
    let sum = 0;
    for (let l = lo; l <= hi; l++) sum += thickAt(plane, l);
    return r3(sum);
  };
  // 隔圈：層與層之間額外留的間隙（mm）。每片板的 zMm＝底面高度＝下面各層厚度＋跨過的隔圈。
  const gaps = normalizeSpacers(spacers);
  parts.forEach(p => {
    const minLayer = Math.min(...parts.filter(q => q.plane === p.plane).map(q => q.layer));
    let z = 0;
    for (let l = minLayer; l < p.layer; l++) z += thickAt(p.plane, l);
    gaps.forEach(g => { if (gapPlane(g) === (p.plane == null ? null : p.plane) && g.below > minLayer && g.below <= p.layer) z += g.mm; });
    p.zMm = r3(z);
  });

  // L7 隔柱：螺絲兩端之間、沒有這個關節任何零件的層（中間空著）要用隔柱撐住。
  // 一段空層的隔柱長度＝空層厚度＋落在那段空隙裡的隔圈（隔圈併進隔柱，不另外列隔圈）。
  const standoffOf = (plane, lo, hi, jointLayers) => {
    const has = new Set(jointLayers);
    let sum = 0;
    const absorbed = new Set();
    let prev = lo;
    for (let l = lo + 1; l <= hi; l++) {
      if (!has.has(l)) continue;
      if (l - prev > 1) {
        for (let k = prev + 1; k < l; k++) sum += thickAt(plane, k);
        gaps.forEach(g => { if (gapPlane(g) === plane && g.below > prev && g.below <= l) { sum += g.mm; absorbed.add(g.below); } });
      }
      prev = l;
    }
    return { mm: r3(sum), absorbed };
  };
  const joints = [];
  byId.forEach((entries, key) => {
    if (entries.length < 2) return;
    const id = key.slice(key.indexOf('\u0000') + 1);
    const plane = entries[0].part.plane == null ? null : entries[0].part.plane;
    const layers = entries.map(e => e.part.layer);
    const lo = Math.min(...layers), hi = Math.max(...layers);
    let kind = 'pivot';
    if (entries.some(e => e.info.guide)) kind = 'guide-pin';
    else if (entries.some(e => e.info.mountBolt)) kind = 'mount-bolt';
    else if (motorIds.has(id)) kind = 'motor-shaft';
    const hole = entries.map(e => e.info.holeDiameterMm).find(v => finitePos(v));
    const planeGaps = gaps.filter(g => gapPlane(g) === plane);
    const standoff = standoffOf(plane, lo, hi, layers);
    const crossed = planeGaps.filter(g => g.below > lo && g.below <= hi && !standoff.absorbed.has(g.below)).map(g => ({ ...g }));
    const absorbedMm = planeGaps.filter(g => standoff.absorbed.has(g.below)).reduce((s, g) => s + g.mm, 0);
    joints.push({
      id,
      kind,
      plane,
      parts: entries.map(e => e.part.name),
      layers: [lo, hi],
      holeDiameterMm: hole === undefined ? null : Number(hole),
      spanMm: r3(spanOf(plane, lo, hi) + crossed.reduce((s, g) => s + g.mm, 0) + absorbedMm),
      standoffMm: standoff.mm,
      spacers: crossed
    });
  });
  joints.sort((a, b) => (a.layers[0] - b.layers[0]) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

  // 直角轉接座：每個直角模組一個關節，連宿主桿與子模組底板（STL 另外列印；孔已切進兩片板）。
  (orthoExtras.adapters || []).forEach(a => {
    const hostPart = a.hostCompId ? partByComp.get(a.hostCompId) : parts.find(p => p.name === a.hostPartName);
    const childPart = parts.find(p => p.name === a.childPart);
    if (!hostPart || !childPart) return;
    const spec = a.spec || jointSpec(a.kind || 'printed', joint);   // F1：角碼規格取作品的加工設定
    const bracketKind = !!a.kind && a.kind !== 'printed';
    joints.push({
      id: `ADP-${a.moduleId}`,
      kind: 'adapter',
      plane: null,
      parts: [hostPart.name, childPart.name],
      layers: [hostPart.layer, childPart.layer],   // 兩個平面各自的層號，僅供參考
      holeDiameterMm: a.holeDiameterMm,
      // E1：角碼的螺絲只穿過木板、鎖進角碼厚 1.2 mm 的螺牙；列印版穿過板厚＋轉接座壁厚。
      jointKind: a.kind || 'printed',
      spanMm: r3(Math.max(hostPart.thicknessMm, childPart.thicknessMm) + (bracketKind ? spec.thicknessMm : a.wallMm)),
      // F1：角碼的名稱與尺寸存在關節上，五金清單／製作包不必再查設定。
      ...(bracketKind ? {
        jointLabel: spec.label, thicknessMm: spec.thicknessMm, widthMm: spec.widthMm, longLegMm: spec.longLegMm,
        shortLegMm: spec.shortLegMm, bracketCount: a.physical?.length || spec.count,
        ...(a.physical ? { connectionId:a.connectionId,physical:a.physical,hardware:a.physical.flatMap(b=>b.hardware) } : {})
      } : {}),
      standoffMm: 0,
      spacers: [],
      holesPerFlange: a.holesPerFlange,
      ...(a.facePrint?{printCount:a.physical.length,connectionId:a.connectionId,physical:a.physical,hardware:a.physical.flatMap(b=>b.hardware)}:{}),
      ...(a.tiltDeg ? { tiltDeg: a.tiltDeg, ...printedBracketInfo(a) } : {}),   // D4：傾斜角（兩翼夾角＝90°＋tiltDeg）
      ...(a.stand ? { stand: { face: a.stand.face } } : {})   // D3：子模組立在宿主板面上
    });
  });

  for(const p of orthoExtras.tabNutPlans || [])if(p.ok)for(const q of p.sets)joints.push({id:`TAB-${q.connectionId.replace('connection:','')}`,kind:'tab-nut',jointKind:'tab-nut-m3',parts:[p.host.compId,p.child.compId],layers:[],spanMm:q.settings.screwLengthMm,holeDiameterMm:q.settings.clearanceDiameterMm,spacers:[],settings:q.settings});

  // ---- 4. 馬達 ----
  const motors = [...motorIds].map(centerId => {
    const m = moduleOfPoint(list, centerId);
    const key = m != null ? groupKeyOf({ moduleId: m }, modById) : null;
    const plateName = key === null ? 'frame' : `${key}-frame`;
    return { type: motorTypeAt(list, centerId), centerId, plate: partPoints.has(plateName) ? plateName : null };
  });

  return { parts, joints, motors, gaps, spare,axles:modList.flatMap(m=>m.mount?.face?.selection?.axles||[]).map(r=>longSpacers.has(r)?{...r,longSpacer:true,...longSpacers.get(r)}:r),assemblyPins:modList.flatMap(m=>m.mount?.face?.selection?.pin?[m.mount.face.selection.pin]:[]),omittedGridHoles:Object.entries(orthoExtras.tabNutGeometry||{}).filter(([,g])=>g.omittedHoleIds?.length).map(([partId,g])=>({partId,ids:[...new Set(g.omittedHoleIds)]})),n20Spec:exportSettings.drive?.n20Spec===1,diagnostics:orthoExtras.diagnostics || [] };
}

function printedBracketInfo(a) {
  const b=mountedBracket(a);
  if(!b.ok) return {printWarning:b.reason};
  return {stlName:b.name, ...(!a.facePrint&&b.extensionMm?{printWarning:'M3 淨空不足，孔心需外移 '+b.extensionMm+' mm'}:{})};
}

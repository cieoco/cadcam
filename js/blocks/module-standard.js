/**
 * Read-only module standardization layer (SDD-MODULE-TO-MACHINE Stage M1).
 * Derives module boundaries, interfaces, drives, transfer paths, parameters,
 * motion envelopes, fabrication summaries, and evidence strictly from existing
 * catalog registries, templates, and normalized works without mutating input or global S.
 */
import { BUILTIN_MODULES } from './builtin-module-list.js';
import { MODULE_SOURCES, isAcceptedModule } from './module-sources.js';
import { moduleSpecMeta } from './module-spec-meta.js';
import { builtinTemplate, loadModuleTemplates } from './builtin-templates.js';
import {
  instantiateTemplate,
  instantiateComposite,
  dropOutsideJoints,
  COMPOSITE_MAX_MODULES
} from './module-operations.js';
import { normalizeSnapshot } from './schema.js';
import { selectableMountSurfaces } from './mount-surfaces.js';
import { isFixedMountPart } from './part-types.js';
import { pointCoords } from './model.js';
import { motorRecords } from './motor-roles.js';
import { liftState, liftGuides } from './lift-state.js';
import { crossPins } from './second-support.js';
import { FABRICATION_DEFAULTS } from './fabrication-profile.js';
import { layout, upperDrive } from '../../examples/roller-layout.js';

export const STANDARD_SCHEMA_VERSION = 1;

const clone = v => JSON.parse(JSON.stringify(v));

function sourceRecordOf(entry) {
  if (!entry) return null;
  const src = MODULE_SOURCES[entry.source];
  if (!src) return null;
  return src.parts?.[entry.id] || (src.module === entry.id ? src : null);
}

function resolveSourceEntry(rawSource) {
  if (typeof rawSource !== 'string' || !rawSource) {
    return { sourceId: null, entry: null, sourceMeta: null, provenance: 'missing-source' };
  }
  const byId = BUILTIN_MODULES.find(b => b.id === rawSource);
  if (byId) {
    const sourceMeta = sourceRecordOf(byId);
    return {
      sourceId: byId.id,
      entry: byId,
      sourceMeta,
      provenance: isAcceptedModule(byId) ? 'accepted-builtin' : 'legacy-builtin'
    };
  }
  const bySource = BUILTIN_MODULES.filter(b => b.source === rawSource);
  if (bySource.length === 1) {
    const b = bySource[0];
    return {
      sourceId: b.id,
      entry: b,
      sourceMeta: sourceRecordOf(b),
      provenance: isAcceptedModule(b) ? 'accepted-builtin' : 'legacy-builtin'
    };
  }
  if (bySource.length > 1) {
    return { sourceId: null, entry: null, sourceMeta: null, provenance: 'ambiguous-source' };
  }
  return { sourceId: null, entry: null, sourceMeta: null, provenance: 'unknown-source' };
}

function hasIndependentRecognizedSource(mod) {
  return !!resolveSourceEntry(mod?.source).sourceId;
}

function isLockedMount(mount) {
  const sel = mount?.face?.selection;
  if (!mount) return false;
  if (sel?.fastener) return true;
  if (sel?.pin?.locked) return true;
  if (sel?.brackets?.enabled) return true;
  if (Array.isArray(sel?.axles) && sel.axles.some(a => a?.locked)) return true;
  if (mount.orient?.joint) return true;
  return false;
}

function mountFastenerKind(mount) {
  const sel = mount?.face?.selection;
  if (sel?.fastener?.kind) return sel.fastener.kind;
  if (sel?.pin?.locked) return 'pin-locked';
  if (sel?.brackets?.enabled) return 'brackets';
  if (Array.isArray(sel?.axles) && sel.axles.some(a => a?.locked)) return 'axle-locked';
  if (mount?.orient?.joint?.kind) return mount.orient.joint.kind;
  return null;
}

/**
 * Enumerate the standardized built-in module catalog directly from existing registries.
 * Never instantiates templates or builds 3D geometry.
 */
export function listStandardModules() {
  const accepted = BUILTIN_MODULES.filter(isAcceptedModule);
  const legacyCount = BUILTIN_MODULES.length - accepted.length;
  const openOnlySources = Object.entries(MODULE_SOURCES)
    .filter(([, v]) => v?.kind === 'open')
    .map(([sourceId, v]) => ({
      sourceId,
      note: v.note || '',
      parts: Object.keys(v.parts || {})
    }));

  let singleCount = 0;
  let compositeCount = 0;
  const entries = accepted.map(entry => {
    const rec = sourceRecordOf(entry);
    const kind = rec?.kind || 'single';
    if (kind === 'composite') compositeCount++;
    else singleCount++;
    const meta = moduleSpecMeta(entry.id);
    return {
      id: entry.id,
      name: entry.name,
      description: entry.description,
      source: entry.source,
      kind,
      root: entry.root || null,
      part: entry.part || null,
      primaryUse: meta?.primaryUse || null,
      secondaryUses: meta?.secondaryUses ? [...meta.secondaryUses] : [],
      motionKind: meta?.motionKind || null,
      gripKind: meta?.gripKind ?? null,
      payload: meta?.payload ? clone(meta.payload) : null,
      forwardAxis: meta?.forwardAxis ? clone(meta.forwardAxis) : null,
      mountRoles: meta?.mountRoles ? clone(meta.mountRoles) : null,
      evidenceIndex: meta?.evidenceIndex ? clone(meta.evidenceIndex) : null,
      catalogHint: meta?.catalogHint || entry.description
    };
  });

  return {
    totalBuiltin: BUILTIN_MODULES.length,
    acceptedCount: entries.length,
    singleCount,
    compositeCount,
    openOnlySources,
    legacyCount,
    entries
  };
}

/**
 * Resolve a module's ownership boundary inside a work without mutating it.
 * Stops descendant collection at any child that declares an independent recognized source.
 */
export function resolveModuleBoundary(work, rootModuleId) {
  const modules = Array.isArray(work?.modules) ? work.modules : [];
  const rootMod = modules.find(m => m && m.id === rootModuleId);
  if (!rootMod) {
    return {
      ok: false,
      reason: '找不到指定的模組實例',
      rootId: rootModuleId ?? null,
      memberIds: [],
      externalChildren: [],
      isComposite: false,
      sourceId: null,
      entry: null,
      provenance: 'missing-module'
    };
  }

  const { sourceId, entry, sourceMeta, provenance } = resolveSourceEntry(rootMod.source);
  const knownSingle = sourceMeta?.kind === 'single';

  const memberIds = [rootMod.id];
  const memberSet = new Set(memberIds);
  const externalChildren = [];

  if (!knownSingle) {
    const queue = [rootMod.id];
    while (queue.length) {
      const cur = queue.shift();
      for (const child of modules) {
        if (!child || child.mount?.to?.module !== cur) continue;
        if (memberSet.has(child.id)) continue;
        if (hasIndependentRecognizedSource(child)) {
          if (!externalChildren.includes(child.id)) externalChildren.push(child.id);
          continue;
        }
        memberSet.add(child.id);
        memberIds.push(child.id);
        queue.push(child.id);
      }
    }
  } else {
    for (const child of modules) {
      if (child && child.mount?.to?.module === rootMod.id && !externalChildren.includes(child.id)) {
        externalChildren.push(child.id);
      }
    }
  }

  const isComposite = sourceMeta?.kind === 'composite' || memberIds.length > 1;
  return {
    ok: true,
    rootId: rootMod.id,
    memberIds,
    externalChildren,
    isComposite,
    sourceId,
    entry,
    provenance
  };
}

function collectInternalAndExternalSeams(workMods, workComps, memberSet, externalChildren) {
  const occupiedFaces = new Map(); // `${moduleId}:${partId}` -> Set(face)
  const addOccupied = (moduleId, partId, face) => {
    if (!moduleId || !partId || !face) return;
    const key = `${moduleId}:${partId}`;
    if (!occupiedFaces.has(key)) occupiedFaces.set(key, new Set());
    occupiedFaces.get(key).add(face);
  };

  const outputPartMap = new Map();
  for (const m of workMods) {
    for (const o of m.outputs || []) {
      if (o?.id && o?.body?.id) outputPartMap.set(`${m.id}:${o.id}`, o.body.id);
    }
  }

  const outerPinReinforcements = new Set();
  const occupiedByExternal = [];

  for (const m of workMods) {
    const mount = m.mount;
    if (!mount?.to?.module) continue;
    const hostModId = mount.to.module;
    const childIsMember = memberSet.has(m.id);
    const hostIsMember = memberSet.has(hostModId);
    const hostPartId = mount.to.output ? outputPartMap.get(`${hostModId}:${mount.to.output}`) : mount.to.body || null;
    const sel = mount.face?.selection;

    if (childIsMember && hostIsMember) {
      if (sel?.hostFace && hostPartId) addOccupied(hostModId, hostPartId, sel.hostFace);
      if (sel?.childFace && mount.face?.childPart) addOccupied(m.id, mount.face.childPart, sel.childFace);
      if (sel?.pin?.locked && (!m.outputs || !m.outputs.length)) {
        outerPinReinforcements.add(m.id);
      }
      for (const peer of sel?.fastener?.peers || []) {
        if (peer?.moduleId && peer?.partId && memberSet.has(peer.moduleId)) {
          addOccupied(peer.moduleId, peer.partId, sel?.hostFace || 'seam');
        }
      }
    } else if (hostIsMember && !childIsMember) {
      if (sel?.hostFace && hostPartId) addOccupied(hostModId, hostPartId, sel.hostFace);
      occupiedByExternal.push({
        hostModuleId: hostModId,
        hostPartId,
        hostOutputId: mount.to.output || null,
        hostFace: sel?.hostFace || null,
        childModuleId: m.id,
        locked: isLockedMount(mount)
      });
    }
  }

  const extChildrenSet = new Set(externalChildren);
  const mountedChildren = workMods
    .filter(m => extChildrenSet.has(m.id))
    .map(m => ({
      moduleId: m.id,
      name: m.name || m.id,
      source: m.source || null,
      to: clone(m.mount?.to || null),
      locked: isLockedMount(m.mount),
      fastenerKind: mountFastenerKind(m.mount)
    }));

  return { occupiedFaces, outerPinReinforcements, occupiedByExternal, mountedChildren };
}

const ALL_SIX_FACES = ['top', 'bottom', 'front', 'back', 'left', 'right'];

function buildInterfaces({ work, workComps, workMods, workParams, workExportSettings, workFabrication, stockMm, rootMod, boundary, memberSet, memberMods, memberComps, liftGuideIds }) {
  const { occupiedFaces, outerPinReinforcements, occupiedByExternal, mountedChildren } =
    collectInternalAndExternalSeams(workMods, workComps, memberSet, boundary.externalChildren);

  const attachToHost = [];
  const hostForOthers = [];
  const motionOutputs = [];
  const transferPorts = [];

  for (const m of memberMods) {
    let surfaces = [];
    try {
      surfaces = selectableMountSurfaces({
        comps: workComps,
        modules: workMods,
        moduleId: m.id,
        params: workParams,
        exportSettings: workExportSettings,
        thicknessMm: stockMm,
        fabrication: workFabrication
      }) || [];
    } catch {
      surfaces = [];
    }

    const ownComps = memberComps.filter(c => c.moduleId === m.id);
    const isRoot = m.id === rootMod.id;
    const isOuterPinLayer = outerPinReinforcements.has(m.id);
    const modLocked = m.mount ? isLockedMount(m.mount) : true;
    const modFastener = m.mount ? mountFastenerKind(m.mount) : null;

    // Inspect surfaces derived from selectableMountSurfaces
    const seenParts = new Set();
    for (const s of surfaces) {
      const partId = s.compId || s.framePartId || 'frame';
      const comp = s.compId ? ownComps.find(c => c.id === s.compId) : null;
      const canBeFixedBase = s.kind === 'frame' || isFixedMountPart(comp);
      const movable = !canBeFixedBase;

      if (canBeFixedBase) {
        seenParts.add(partId);
        const occSet = occupiedFaces.get(`${m.id}:${partId}`) || new Set();
        const occList = [...occSet];
        const availableFaces = ALL_SIX_FACES.filter(f => !occSet.has(f));
        const extCount = occupiedByExternal.filter(e => e.hostModuleId === m.id && e.hostPartId === partId).length;

        if (!isOuterPinLayer) {
          const isPositionedOnly = !isRoot && m.mount && !modLocked;
          hostForOthers.push({
            moduleId: m.id,
            moduleName: m.name || m.id,
            partId,
            partName: comp?.name || s.name || partId,
            surfaceKind: s.kind,
            isRoot,
            movable: false,
            canBeFixedBase: true,
            mountStatus: isRoot ? 'root' : (modLocked ? 'locked' : 'positioned-only'),
            fastenerKind: modFastener,
            occupied: extCount > 0,
            externalMountCount: extCount,
            occupiedFaces: occList,
            availableFaces,
            matesReceive: m.mates?.receive ? clone(m.mates.receive) : [],
            faceParts: m.faceParts ? clone(m.faceParts) : null,
            note: isPositionedOnly ? '上層或附屬板件已定位但尚未與支撐結構鎖固，承載力未驗證' : null
          });
        }

        if (isRoot || !m.mount) {
          attachToHost.push({
            moduleId: m.id,
            partId,
            partName: comp?.name || s.name || partId,
            surfaceKind: s.kind,
            basePointId: m.base || null,
            movable: false,
            canBeFixedBase: true,
            occupied: !!m.mount,
            occupiedFaces: occList,
            availableFaces,
            matesAttach: m.mates?.attach ? clone(m.mates.attach) : null,
            faceParts: m.faceParts ? clone(m.faceParts) : null,
            currentMount: m.mount ? clone(m.mount) : null
          });
        }
      }
    }

    // Fallback when selectableMountSurfaces produced nothing for a fixed plate/bar with base
    if (!seenParts.size && m.base) {
      const baseComp = ownComps.find(c => isFixedMountPart(c));
      if (baseComp && !isOuterPinLayer) {
        const occSet = occupiedFaces.get(`${m.id}:${baseComp.id}`) || new Set();
        const occList = [...occSet];
        const availableFaces = ALL_SIX_FACES.filter(f => !occSet.has(f));
        if (isRoot || !m.mount) {
          attachToHost.push({
            moduleId: m.id,
            partId: baseComp.id,
            partName: baseComp.name || baseComp.id,
            surfaceKind: 'output',
            basePointId: m.base,
            movable: false,
            canBeFixedBase: true,
            occupied: !!m.mount,
            occupiedFaces: occList,
            availableFaces,
            matesAttach: m.mates?.attach ? clone(m.mates.attach) : null,
            faceParts: m.faceParts ? clone(m.faceParts) : null,
            currentMount: m.mount ? clone(m.mount) : null
          });
        }
        hostForOthers.push({
          moduleId: m.id,
          moduleName: m.name || m.id,
          partId: baseComp.id,
          partName: baseComp.name || baseComp.id,
          surfaceKind: 'output',
          isRoot,
          movable: false,
          canBeFixedBase: true,
          mountStatus: isRoot ? 'root' : (modLocked ? 'locked' : 'positioned-only'),
          fastenerKind: modFastener,
          occupied: false,
          externalMountCount: 0,
          occupiedFaces: occList,
          availableFaces,
          matesReceive: m.mates?.receive ? clone(m.mates.receive) : [],
          faceParts: m.faceParts ? clone(m.faceParts) : null,
          note: null
        });
      }
    }

    // Declared mechanical/tool outputs (excluding structural face-part-* outputs on fixed plates)
    for (const out of m.outputs || []) {
      const bodyComp = out?.body?.id ? ownComps.find(c => c.id === out.body.id) : null;
      const fixedHost = bodyComp && isFixedMountPart(bodyComp);
      if (bodyComp?.boxPanel || (fixedHost && String(out.id).startsWith('face-part-'))) continue;
      const isOccupied = occupiedByExternal.some(e => e.hostModuleId === m.id && e.hostOutputId === out.id);
      motionOutputs.push({
        moduleId: m.id,
        outputId: out.id,
        name: out.name || out.id,
        at: out.at,
        body: out.body ? clone(out.body) : null,
        bolts: out.bolts ? [...out.bolts] : [],
        orthogonal: out.orthogonal ? clone(out.orthogonal) : null,
        movable: !fixedHost,
        canBeFixedBase: false,
        isToolEnd: !fixedHost,
        occupied: isOccupied
      });
    }

    // Moving slider carriages: explicitly marked movable & NOT canBeFixedBase
    for (const sl of ownComps.filter(c => c.type === 'slider')) {
      motionOutputs.push({
        moduleId: m.id,
        outputId: `slider-${sl.id}`,
        name: sl.name || '活動滑塊',
        at: sl.p3?.id || null,
        body: { kind: 'slider-carriage', id: sl.id },
        movable: true,
        canBeFixedBase: false,
        isToolEnd: false,
        occupied: false,
        note: '活動滑塊為運動輸出件，不可直接作為固定安裝基準'
      });
    }
  }

  // Conveyor transfer ports belong strictly to transferPorts (never motionOutputs or bolt holes)
  for (const guideId of liftGuideIds) {
    const guideComp = memberComps.find(c => c.id === guideId);
    const modId = guideComp?.moduleId || rootMod.id;
    transferPorts.push(
      { portId: `transfer-inlet-${guideId}`, kind: 'transfer-inlet', label: '球路入口', guideCompId: guideId, moduleId: modId, movable: false, isBoltHole: false, isMechanicalAxis: false },
      { portId: `transfer-channel-${guideId}`, kind: 'transfer-channel', label: '垂直導球通道', guideCompId: guideId, moduleId: modId, movable: false, isBoltHole: false, isMechanicalAxis: false },
      { portId: `transfer-exit-${guideId}`, kind: 'transfer-exit', label: '後送出口', guideCompId: guideId, moduleId: modId, movable: false, isBoltHole: false, isMechanicalAxis: false }
    );
  }

  const secondSupports = [];
  for (const id of boundary.memberIds) {
    for (const pin of crossPins(work, id)) {
      secondSupports.push({ moduleId: id, pinModuleId: pin.module, index: pin.index, locked: false });
    }
  }

  return {
    attachToHost,
    hostForOthers,
    motionOutputs,
    transferPorts,
    externalMounts: {
      selfMount: rootMod.mount
        ? {
            moduleId: rootMod.id,
            to: clone(rootMod.mount.to),
            kind: rootMod.mount.face ? 'face' : (rootMod.mount.orient ? 'orthogonal' : 'planar'),
            locked: isLockedMount(rootMod.mount),
            fastenerKind: mountFastenerKind(rootMod.mount)
          }
        : null,
      mountedChildren,
      occupiedByExternal
    },
    secondSupports
  };
}

function hasPointOrHoleId(comp, pointId) {
  if (!comp || !pointId) return false;
  return (
    [comp.p1, comp.p2, comp.p3].some(p => p?.id === pointId) ||
    (Array.isArray(comp.holes) && comp.holes.some(h => h?.id === pointId)) ||
    (Array.isArray(comp.standardBlank?.mountHoles) && comp.standardBlank.mountHoles.some(h => h?.id === pointId))
  );
}

function buildDrive({ memberComps, memberMods, rootMod, workParams, liftGuideIds }) {
  const channels = [];
  const passiveInputs = [];
  const records = motorRecords(memberComps);

  for (const rec of records) {
    const comp = memberComps.find(c => c.id === rec.ownerId) || {};
    const indepFrameBody = comp.motorMount?.frameBody || comp.mount?.frameBody;
    const hasFrame = rec.independent
      ? (indepFrameBody
          ? memberComps.some(c => c.id === indepFrameBody)
          : !!comp.drives?.body)
      : (!comp.motorMount || (
          Boolean(comp.motorMount.frameBody) &&
          memberComps.some(c => c.id === comp.motorMount.frameBody)
        ));
    const hasOutput = rec.independent
      ? Boolean(rec.centerId) && memberComps.some(other =>
          other !== comp && (
            [other.p1, other.p2, other.p3].some(p => p?.id === rec.centerId) ||
            (comp.drives?.body && other.id === comp.drives.body && hasPointOrHoleId(other, rec.centerId))
          )
        )
      : (!comp.motorMount || (
          (!comp.motorMount.outputBody || memberComps.some(c => c.id === comp.motorMount.outputBody)) &&
          (!rec.centerId || hasPointOrHoleId(comp, rec.centerId))
        ));
    const connected = hasFrame && hasOutput;
    channels.push({
      channelId: `motor-${rec.motor}-${rec.ownerId}`,
      motorId: rec.motor,
      kind: rec.type,
      compId: rec.ownerId,
      moduleId: comp.moduleId || rootMod.id,
      carrier: rec.carrierId || rec.frameBodyId || null,
      rangeDeg: rec.type === 'mg995'
        ? [Number(comp.servoStart ?? 0), Number(comp.servoEnd ?? 90)]
        : [0, 360],
      connected,
      limits: rec.type === 'mg995'
        ? '舵機擺角受 servoStart/servoEnd 限制；未實測扭矩負載'
        : '連續旋轉；未實測扭矩、輪胎摩擦與行進負載'
    });
  }

  for (const guideId of liftGuideIds) {
    const st = liftState(memberComps, workParams, guideId) || {};
    const guideComp = memberComps.find(c => c.id === guideId);
    const shaftMask = Number.isInteger(st.liftAxes) ? st.liftAxes : 0;
    const driveStage = Number.isInteger(st.liftDrive) ? st.liftDrive : 0;
    const rpm = st.roller_rpm ?? 300;
    channels.push({
      channelId: `conveyor-drive-${guideId}`,
      motorId: null,
      kind: 'jga25-370',
      compId: guideId,
      moduleId: guideComp?.moduleId || rootMod.id,
      carrier: guideId,
      rpm,
      sprocket: '#25 11T',
      shaftMask,
      driveStage,
      rangeDeg: [0, 360],
      connected: driveStage >= 2 && shaftMask === 15,
      specOrigin: '指定值（未實測負載）',
      limits: '上置馬達與 #25 11T 鏈傳動為幾何與節奏示意，鏈條張力與負載未實測'
    });
  }

  for (const sl of memberComps.filter(c => c.type === 'slider' && !c.isInput)) {
    passiveInputs.push({
      kind: 'passive-rail',
      compId: sl.id,
      moduleId: sl.moduleId || rootMod.id,
      m1: sl.m1?.id || null,
      m2: sl.m2?.id || null,
      travelEnd: workParams[sl.lenParam] ?? sl.travelEnd ?? null,
      note: '被動滑軌由連桿帶動，無獨立直線馬達；導槽間隙與摩擦未實測'
    });
  }

  for (const syr of memberComps.filter(c => c.type === 'syringe')) {
    passiveInputs.push({
      kind: 'syringe',
      compId: syr.id,
      moduleId: syr.moduleId || rootMod.id,
      note: '針筒推拉行程；接觸、水路與負載未實測'
    });
  }

  const status = channels.length ? '已識別動力通道' : (passiveInputs.length ? '僅被動輸入' : '無動力通道');
  const reason = channels.length
    ? `共 ${channels.length} 路獨立動力`
    : (passiveInputs.length ? '僅有被動滑軌或手動連桿，須外部輸入帶動' : '模組內未偵測到馬達或輸送傳動');

  return { channels, passiveInputs, status, reason };
}

function layoutForGuide(state) {
  if (state && Object.hasOwn(state, 'roller_count')) {
    return layout(...['d', 'h', 'rpm', 'count', 'diameter', 'strands', 'gap'].map(k => state['roller_' + k]));
  }
  return layout();
}

async function buildTransfer({ work, memberComps, workParams, liftGuideIds, includeGeometry, pose, externalMounts }) {
  if (!liftGuideIds.length) {
    return { status: '不適用', reason: '此模組沒有物件輸送路徑' };
  }
  const guide = liftGuideIds[0];
  const st = liftState(memberComps, workParams, guide) || {};
  let g;
  try {
    g = layoutForGuide(st);
  } catch (err) {
    return { status: '不相容', guideCompId: guide, reason: err.message };
  }

  const baseTransfer = {
    status: '已解析（局部座標）',
    kind: 'vertical-ball-conveyor',
    guideCompId: guide,
    diameterMm: g.d,
    liftHeightMm: g.h,
    exitTravelMm: g.travel,
    inletLocal: { x: g.x, y: 0, z: 0 },
    peakLocal: { x: g.x, y: g.h, z: 0 },
    exitLocal: { x: g.x + g.travel, y: g.h, z: 0 },
    referenceFrame: 'module-local',
    worldPoseStatus: '待核對',
    note: '未執行 3D 組立姿態換算（需 includeGeometry: true）'
  };

  if (!includeGeometry) return baseTransfer;

  try {
    const [{ faceCandidateModel }, { loadAssemblyPinScene }, { rollerPlacement }, { Vector3 }] = await Promise.all([
      import('./face-candidate.js'),
      import('../blocks3d/assembly-pin-runtime.js'),
      import('../blocks3d/roller-preview.js'),
      import('../vendor/three.module.js')
    ]);
    if (work.modules?.some(m => m.mount?.face?.selection?.pin || m.mount?.face?.selection?.axles)) {
      await loadAssemblyPinScene();
    }
    const scene = faceCandidateModel({ work }, pose);
    if (!scene?.solveValidity?.valid) {
      return {
        ...baseTransfer,
        status: '待核對',
        worldPoseStatus: '不相容',
        reason: scene?.solveValidity?.reason || '幾何姿態求解失敗'
      };
    }
    const placement = rollerPlacement(scene.model, guide);
    if (!placement?.matrix) {
      return {
        ...baseTransfer,
        status: '待核對',
        worldPoseStatus: '待核對',
        reason: '無法計算輸送架 3D 空間變換矩陣'
      };
    }

    const pt = (x, y, z) => {
      const v = new Vector3(x, y, z).applyMatrix4(placement.matrix);
      return { x: +v.x.toFixed(4), y: +v.y.toFixed(4), z: +v.z.toFixed(4) };
    };
    const inlet = pt(placement.g.x, 0, 0);
    const peak = pt(placement.g.x, placement.g.h, 0);
    const exit = pt(placement.g.x + placement.g.travel, placement.g.h, 0);
    const lx = peak.x - inlet.x, ly = peak.y - inlet.y, lz = peak.z - inlet.z;
    const liftHeightMm = +Math.hypot(lx, ly, lz).toFixed(4);
    const verticalLiftMm = +lz.toFixed(4);
    const liftLen = liftHeightMm || 1;
    const liftDirection = {
      x: +(lx / liftLen).toFixed(6),
      y: +(ly / liftLen).toFixed(6),
      z: +(lz / liftLen).toFixed(6)
    };
    const dx = exit.x - peak.x;
    const dy = exit.y - peak.y;
    const dz = exit.z - peak.z;
    const exitLen = Math.hypot(dx, dy, dz) || 1;
    const exitDirection = {
      x: +(dx / exitLen).toFixed(6),
      y: +(dy / exitLen).toFixed(6),
      z: +(dz / exitLen).toFixed(6)
    };

    const mountedOnHost = !!externalMounts?.selfMount;
    return {
      status: '已計算（世界座標）',
      kind: 'vertical-ball-conveyor',
      guideCompId: guide,
      diameterMm: placement.g.d,
      liftHeightMm,
      verticalLiftMm,
      liftDirection,
      exitTravelMm: placement.g.travel,
      inlet,
      peak,
      exit,
      exitDirection,
      referenceFrame: 'world',
      worldPoseStatus: '已計算',
      vehicleRelativeDirectionStatus: mountedOnHost ? '待核對（須依車體前向軸比對）' : '待核對（尚未裝車）',
      note: '入口至最高點高度差依同一世界座標系量測，並未以側板長度替代'
    };
  } catch (err) {
    return {
      ...baseTransfer,
      status: '待核對',
      worldPoseStatus: '不相容',
      reason: err.message
    };
  }
}

function buildParameters({ memberComps, workParams, rootMod, stockMm, liftGuideIds, fnInfo }) {
  const adjustable = [];
  const computed = [];
  const fixedSpecs = [
    { name: '標準孔格距', value: 8, unit: 'mm' },
    { name: '預設板厚', value: stockMm, unit: 'mm' }
  ];
  const requirements = fnInfo?.payload ? [clone(fnInfo.payload)] : [];

  for (const c of memberComps) {
    const modId = c.moduleId || rootMod.id;
    if (!c.boxPanel && c.type === 'bar' && c.shape !== 'disk' && c.lenParam && Object.hasOwn(workParams, c.lenParam)) {
      adjustable.push({
        key: c.lenParam,
        compId: c.id,
        moduleId: modId,
        kind: 'bar-length',
        value: workParams[c.lenParam],
        unit: 'mm',
        step: c.snapLength === false ? 1 : 8,
        label: c.name || c.id
      });
    } else if (c.type === 'bar' && c.shape === 'disk') {
      fixedSpecs.push({
        name: `輪子規格 (${c.id})`,
        compId: c.id,
        diameterMm: c.diameterMm ?? 65,
        wheelWidthMm: c.wheelWidthMm ?? stockMm
      });
    } else if (c.type === 'triangle') {
      const isPlate = c.standardBlank?.kind === 'plate';
      if (c.gParam && Object.hasOwn(workParams, c.gParam)) {
        adjustable.push({
          key: c.gParam,
          compId: c.id,
          moduleId: modId,
          kind: isPlate ? 'plate-length' : 'triangle-g',
          value: workParams[c.gParam],
          unit: 'mm',
          step: c.snapLength === false ? 1 : 8,
          label: `${c.name || c.id} 底邊`
        });
      }
      if (c.r1Param && Object.hasOwn(workParams, c.r1Param)) {
        adjustable.push({
          key: c.r1Param,
          compId: c.id,
          moduleId: modId,
          kind: isPlate ? 'plate-height' : 'triangle-r1',
          value: workParams[c.r1Param],
          unit: 'mm',
          step: c.snapLength === false ? 1 : 8,
          label: `${c.name || c.id} 高度/側邊`
        });
      }
      if (c.r2Param && Object.hasOwn(workParams, c.r2Param)) {
        const targetList = isPlate ? computed : adjustable;
        targetList.push({
          key: c.r2Param,
          compId: c.id,
          moduleId: modId,
          kind: isPlate ? 'plate-diagonal' : 'triangle-r2',
          value: workParams[c.r2Param],
          unit: 'mm',
          ...(isPlate ? {} : { step: c.snapLength === false ? 1 : 8 })
        });
      }
    } else if (c.type === 'slider' && c.lenParam && Object.hasOwn(workParams, c.lenParam)) {
      adjustable.push({
        key: c.lenParam,
        compId: c.id,
        moduleId: modId,
        kind: 'slider-length',
        value: workParams[c.lenParam],
        unit: 'mm',
        step: 8,
        label: c.name || '滑軌長度'
      });
    } else if (c.type === 'rack' && c.lenParam && Object.hasOwn(workParams, c.lenParam)) {
      adjustable.push({
        key: c.lenParam,
        compId: c.id,
        moduleId: modId,
        kind: 'rack-length',
        value: workParams[c.lenParam],
        unit: 'mm',
        step: 8,
        label: c.name || '齒條長度'
      });
    } else if (c.type === 'gear' && c.radiusParam && Object.hasOwn(workParams, c.radiusParam)) {
      adjustable.push({
        key: c.radiusParam,
        compId: c.id,
        moduleId: modId,
        kind: 'gear-radius',
        value: workParams[c.radiusParam],
        teeth: c.teeth || null,
        unit: 'mm',
        step: 1,
        label: c.name || c.id
      });
      if (c.mesh) {
        const mate = memberComps.find(g => g.id === c.mesh);
        if (mate?.teeth && c.teeth) {
          computed.push({
            key: `gearRatio:${mate.id}->${c.id}`,
            kind: 'gear-ratio',
            driverTeeth: mate.teeth,
            drivenTeeth: c.teeth,
            ratio: +(c.teeth / mate.teeth).toFixed(4),
            unit: 'ratio'
          });
        }
      }
    }

    if (c.motorType === 'mg995') {
      adjustable.push(
        {
          key: `${c.id}.servoStart`,
          compId: c.id,
          moduleId: modId,
          kind: 'servo-start',
          value: Number(c.servoStart ?? 0),
          unit: '°',
          step: 1,
          label: `${c.id} 起始角度`
        },
        {
          key: `${c.id}.servoEnd`,
          compId: c.id,
          moduleId: modId,
          kind: 'servo-end',
          value: Number(c.servoEnd ?? 90),
          unit: '°',
          step: 1,
          label: `${c.id} 結束角度`
        }
      );
    }
  }

  for (const guideId of liftGuideIds) {
    const st = liftState(memberComps, workParams, guideId) || {};
    if (st.liftAxes !== undefined) {
      adjustable.push({
        key: `liftAxes.${guideId}`,
        compId: guideId,
        kind: 'lift-axes-mask',
        value: st.liftAxes,
        unit: 'mask',
        step: 1,
        min: 0,
        max: 15,
        label: '四軸組裝遮罩'
      });
    }
    if (st.liftDrive !== undefined) {
      adjustable.push({
        key: `liftDrive.${guideId}`,
        compId: guideId,
        kind: 'lift-drive-stage',
        value: st.liftDrive,
        unit: 'stage',
        step: 1,
        min: 0,
        max: 3,
        label: '鏈傳動階段'
      });
    }
    try {
      const g = layoutForGuide(st);
      const drv = upperDrive(g, 17, true);
      computed.push({
        key: `transferLayout.${guideId}`,
        kind: 'conveyor-layout',
        shaftStepMm: +g.step.toFixed(4),
        firstShaftMm: +g.first.toFixed(4),
        guideLengthMm: g.guideLength,
        exitTravelMm: g.travel,
        upperMotorChainLinks: drv.links
      });
    } catch {
      // Skip layout computed fields if out of range
    }
    fixedSpecs.push(
      { name: '軸承', spec: '608ZZ', innerMm: 8, outerMm: 22, widthMm: 7 },
      { name: '傳動軸', spec: 'Ø8×205 mm', diameterMm: 8, lengthMm: 205, count: 4 },
      { name: '鏈輪', spec: '#25 11T', pitchMm: 6.35, teeth: 11 },
      { name: '驅動馬達', spec: 'JGA25-370', rpm: st.roller_rpm ?? 300, specOrigin: '指定值（未實測負載）' }
    );
  }

  return { adjustable, computed, fixedSpecs, requirements };
}

function computeStatic2dBounds(memberComps) {
  const coords = pointCoords(memberComps);
  const pts = Object.values(coords).filter(p => p && Number.isFinite(p.x) && Number.isFinite(p.y));
  // Box datum points span the centreline, so include the panel width.
  for(const c of memberComps.filter(c=>c.boxPanel)){
    const {p1:a,p2:b}=c,dx=b.x-a.x,dy=b.y-a.y;
    const scale=c.stock?.widthMm/(2*Math.hypot(dx,dy));
    if(Number.isFinite(scale))for(const p of [a,b])for(const sign of [-1,1])
      pts.push({x:p.x-sign*dy*scale,y:p.y+sign*dx*scale});
  }
  if (!pts.length) return null;
  const xs = pts.map(p => p.x);
  const ys = pts.map(p => p.y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  return {
    minX: +minX.toFixed(3),
    maxX: +maxX.toFixed(3),
    minY: +minY.toFixed(3),
    maxY: +maxY.toFixed(3),
    widthMm: +(maxX - minX).toFixed(3),
    heightMm: +(maxY - minY).toFixed(3)
  };
}

async function buildEnvelope({ work, memberComps, memberSet, includeEnvelope }) {
  const static2dBounds = computeStatic2dBounds(memberComps);
  const maintenanceSpace = { status: '待核對', reason: '組裝工具與維修餘裕尚未定義' };

  if (!includeEnvelope) {
    return {
      static2dBounds,
      motionSampled: { status: '待核對', reason: '未執行多幀取樣（需 includeEnvelope: true）' },
      maintenanceSpace,
      status: '僅靜態2D',
      reason: '快速模式僅回傳 2D 靜態座標範圍，不建構 3D 包絡'
    };
  }

  try {
    const [{ faceCandidateModel }, { loadAssemblyPinScene }, { applyMatrix4 }] = await Promise.all([
      import('./face-candidate.js'),
      import('../blocks3d/assembly-pin-runtime.js'),
      import('../blocks3d/orthogonal-3d.js')
    ]);
    if (work.modules?.some(m => m.mount?.face?.selection?.pin || m.mount?.face?.selection?.axles)) {
      await loadAssemblyPinScene();
    }

    const motors = motorRecords(memberComps);
    const sampleFractions = motors.length ? [0, 0.5, 1] : [0];
    const sampleAngles = [];
    let validAll = true;
    let minX = Infinity, maxX = -Infinity;
    let minY = Infinity, maxY = -Infinity;
    let minZ = Infinity, maxZ = -Infinity;

    const memberCompIds = new Set(memberComps.map(c => c.id));

    for (const frac of sampleFractions) {
      const motorAngles = {};
      for (const rec of motors) {
        const comp = memberComps.find(c => c.id === rec.ownerId) || {};
        if (rec.type === 'mg995') {
          const lo = Number(comp.servoStart ?? 0);
          const hi = Number(comp.servoEnd ?? 90);
          motorAngles[rec.motor] = +(lo + frac * (hi - lo)).toFixed(3);
        } else {
          motorAngles[rec.motor] = +(frac * 240).toFixed(3);
        }
      }
      const firstMotor = motors[0]?.motor;
      const theta = firstMotor ? motorAngles[firstMotor] : 0;
      sampleAngles.push({ theta, motorAngles });

      const scene = faceCandidateModel({ work }, { theta, motorAngles });
      if (!scene?.solveValidity?.valid) {
        validAll = false;
        continue;
      }
      for (const part of scene.model?.materialParts || []) {
        if (!memberSet.has(part.moduleId) && !memberCompIds.has(part.partId)) continue;
        const t = Number(part.geometry?.thicknessMm) || 3;
        for (const ring of part.geometry?.outlines || []) {
          for (const pt of ring) {
            for (const z of [-t / 2, t / 2]) {
              const w = applyMatrix4(part.pose.matrix, { x: pt.x, y: pt.y, z });
              if (!Number.isFinite(w.x) || !Number.isFinite(w.y) || !Number.isFinite(w.z)) continue;
              minX = Math.min(minX, w.x); maxX = Math.max(maxX, w.x);
              minY = Math.min(minY, w.y); maxY = Math.max(maxY, w.y);
              minZ = Math.min(minZ, w.z); maxZ = Math.max(maxZ, w.z);
            }
          }
        }
      }
    }

    const worldBox = Number.isFinite(minX)
      ? {
          min: { x: +minX.toFixed(3), y: +minY.toFixed(3), z: +minZ.toFixed(3) },
          max: { x: +maxX.toFixed(3), y: +maxY.toFixed(3), z: +maxZ.toFixed(3) },
          size: { x: +(maxX - minX).toFixed(3), y: +(maxY - minY).toFixed(3), z: +(maxZ - minZ).toFixed(3) }
        }
      : null;

    return {
      static2dBounds,
      motionSampled: {
        status: '已取樣',
        poseCount: sampleAngles.length,
        sampleAngles,
        validAll,
        worldBox,
        note: '離散角度取樣結果；單純取樣通過不能證明連續運動全程無碰撞'
      },
      maintenanceSpace,
      status: validAll && worldBox ? '已取樣' : '待核對',
      reason: validAll ? '已完成離散姿態 3D 包絡取樣' : '部分取樣姿態無法求解'
    };
  } catch (err) {
    return {
      static2dBounds,
      motionSampled: { status: '不相容', reason: err.message },
      maintenanceSpace,
      status: '不相容',
      reason: err.message
    };
  }
}

async function buildFabrication({ work, memberComps, memberMods, rootMod, workParams, workFabrication, workExportSettings, stockMm, liftGuideIds, includeFabrication }) {
  const plates = [];
  const otherParts = [];
  const fasteners = [];
  const purchasedParts = [];

  for (const c of memberComps) {
    const modId = c.moduleId || rootMod.id;
    if (c.shape === 'disk') {
      purchasedParts.push({ kind: 'wheel', compId: c.id, moduleId: modId, diameterMm: c.diameterMm ?? 65, wheelWidthMm: c.wheelWidthMm ?? stockMm });
      continue;
    }
    if (['triangle', 'bar', 'rack'].includes(c.type)) {
      plates.push({
        compId: c.id,
        name: c.name || c.id,
        type: c.type,
        blankKind: c.standardBlank?.kind || null,
        moduleId: modId,
        thicknessMm: c.stock?.thicknessMm ?? stockMm
      });
    } else if (['gear', 'slider', 'cam', 'pulley'].includes(c.type)) {
      otherParts.push({
        compId: c.id,
        name: c.name || c.id,
        type: c.type,
        blankKind: c.standardBlank?.kind || null,
        moduleId: modId
      });
    }
  }

  for (const m of memberMods) {
    const sel = m.mount?.face?.selection;
    if (sel?.fastener?.kind) {
      fasteners.push({ moduleId: m.id, kind: sel.fastener.kind, partId: m.mount.face.childPart || null });
    }
    if (sel?.pin) {
      fasteners.push({ moduleId: m.id, kind: 'pin', diameterMm: sel.pin.diameterMm ?? 3, locked: !!sel.pin.locked });
    }
    if (sel?.brackets?.enabled) {
      fasteners.push({ moduleId: m.id, kind: 'brackets', partId: sel.brackets.childPart || null });
    }
    if (Array.isArray(sel?.axles)) {
      for (const ax of sel.axles) {
        fasteners.push({ moduleId: m.id, kind: 'axle', locked: !!ax.locked, gapMm: ax.gap ?? 0 });
      }
    }
    if (m.mount?.orient?.joint?.kind) {
      fasteners.push({ moduleId: m.id, kind: m.mount.orient.joint.kind });
    }
  }

  for (const rec of motorRecords(memberComps)) {
    purchasedParts.push({ kind: 'actuator', motorType: rec.type, motorId: rec.motor, compId: rec.ownerId });
  }

  for (const guideId of liftGuideIds) {
    const st = liftState(memberComps, workParams, guideId) || {};
    const mask = st.liftAxes || 0;
    const shaftCount = [0, 1, 2, 3].filter(i => (mask >> i) & 1).length;
    if (shaftCount) {
      purchasedParts.push(
        { kind: 'shaft', spec: 'Ø8×205 mm', count: shaftCount },
        { kind: 'bearing', spec: '608ZZ', count: shaftCount * 2 }
      );
    }
    if ((st.liftDrive || 0) >= 1) {
      purchasedParts.push({ kind: 'sprocket-chain', spec: '#25 11T 鏈輪與鏈條', count: shaftCount });
    }
    if ((st.liftDrive || 0) >= 2) {
      purchasedParts.push({ kind: 'motor', spec: 'JGA25-370 300 rpm', count: 1, specOrigin: '指定值（未實測負載）' });
    }
  }

  if (!includeFabrication) {
    return {
      plates,
      otherParts,
      fasteners,
      purchasedParts,
      exportSupport: {
        svg: '未檢查',
        dxf: '未檢查',
        stl: '不適用',
        note: '需 includeFabrication: true 才會執行實際 DXF 匯出檢查'
      },
      status: '待核對',
      reason: '僅靜態盤點零件與外購件，尚未執行匯出檢查'
    };
  }

  try {
    const { prepareScopedExport } = await import('./export-scope.js');
    const scopedComps = clone(memberComps);
    const scopedMods = clone(memberMods).map(m => (m.id === rootMod.id ? { ...m, mount: null } : m));
    dropOutsideJoints(scopedMods, scopedComps);
    const scopedSource = {
      comps: scopedComps,
      modules: scopedMods,
      topo: { params: clone(workParams) },
      fabrication: clone(workFabrication),
      exportSettings: clone(workExportSettings)
    };
    const res = prepareScopedExport(scopedSource, { scope: 'assembly' }, 'dxf');
    return {
      plates,
      otherParts,
      fasteners,
      purchasedParts,
      exportSupport: {
        svg: '支援（未執行）',
        dxf: '已檢查',
        stl: '不適用',
        dxfFileCount: res.files.length,
        dxfFiles: res.files.map(f => f.name),
        warnings: res.warnings || [],
        cncWarnings: res.cncWarnings || []
      },
      status: '已檢查',
      reason: `DXF 可輸出 ${res.files.length} 件板材檔案`
    };
  } catch (err) {
    return {
      plates,
      otherParts,
      fasteners,
      purchasedParts,
      exportSupport: {
        svg: '未檢查',
        dxf: '失敗',
        stl: '不適用',
        error: err.message
      },
      status: '不相容',
      reason: err.message
    };
  }
}

function buildEvidence({ boundary, fnMeta, transfer, envelope, fabrication, includeGeometry, includeEnvelope, includeFabrication }) {
  const accepted = boundary.entry ? isAcceptedModule(boundary.entry) : false;
  const records = [];
  if (fnMeta?.evidenceIndex?.tests?.length) {
    for (const t of fnMeta.evidenceIndex.tests) {
      records.push({ kind: 'catalog-test-ref', ref: t, status: '索引記錄' });
    }
  }
  if (includeGeometry) {
    records.push({ kind: 'geometry-check', status: transfer.worldPoseStatus || '已檢查' });
  }
  if (includeEnvelope) {
    records.push({ kind: 'envelope-sample', status: envelope.motionSampled?.status || '已取樣' });
  }
  if (includeFabrication) {
    records.push({ kind: 'dxf-export-check', status: fabrication.status });
  }

  const unverified = new Set(fnMeta?.evidenceIndex?.unverified || ['承載能力', '雷射切縫補償與實體組裝']);
  unverified.add('實體製作與實物測試');
  if (!includeGeometry) unverified.add('3D 組立姿態幾何（未帶 includeGeometry: true）');
  if (!includeEnvelope) unverified.add('多幀運動包絡（未帶 includeEnvelope: true）');
  if (!includeFabrication) unverified.add('DXF 加工檔實際輸出（未帶 includeFabrication: true）');
  unverified.add('全行程實體碰撞與連續干涉（本階段未執行）');

  return {
    catalogStatus: accepted ? '通過（加入目錄驗收）' : (boundary.entry ? '舊目錄保留項目（未列積木模組）' : '未登記來源'),
    geometryVerified: includeGeometry ? (transfer.worldPoseStatus === '已計算' || transfer.status === '不適用' ? '已計算' : transfer.worldPoseStatus || '待核對') : '未檢查',
    motionVerified: includeEnvelope ? (envelope.motionSampled?.validAll ? '已離散取樣（不代表連續無碰撞）' : '取樣失敗或未完整') : '未檢查',
    interferenceChecked: '未檢查',
    fabricationChecked: includeFabrication ? fabrication.status : '未檢查',
    physicalTested: false,
    records,
    unverified: [...unverified]
  };
}

/**
 * Inspect a module instance in a work purely read-only.
 */
export async function inspectModuleInstance(
  work,
  rootModuleId,
  { includeGeometry = false, includeEnvelope = false, includeFabrication = false, pose = { theta: 0 } } = {}
) {
  const boundary = resolveModuleBoundary(work, rootModuleId);
  if (!boundary.ok) {
    return {
      ok: false,
      schemaVersion: STANDARD_SCHEMA_VERSION,
      reason: boundary.reason,
      rootId: rootModuleId ?? null
    };
  }

  const workComps = Array.isArray(work?.comps) ? work.comps : [];
  const workMods = Array.isArray(work?.modules) ? work.modules : [];
  const workParams = work?.topo?.params || work?.params || {};
  const workFabrication = work?.fabrication || FABRICATION_DEFAULTS;
  const workExportSettings = work?.exportSettings || workFabrication?.export || {};
  const stockMm = work?.stockMm || Number(workFabrication?.cnc?.stockThicknessMm) || FABRICATION_DEFAULTS.cnc.stockThicknessMm;

  const rootMod = workMods.find(m => m.id === boundary.rootId);
  const memberSet = new Set(boundary.memberIds);
  const memberMods = boundary.memberIds.map(id => workMods.find(m => m.id === id)).filter(Boolean);
  const memberComps = workComps.filter(c => memberSet.has(c.moduleId));

  const memberPlateIds = new Set(memberComps.map(c => c.id));
  const liftGuideIds = liftGuides(workComps, workParams).filter(id => memberPlateIds.has(id));

  const fnMeta = moduleSpecMeta(boundary.sourceId);
  const fnInfo = fnMeta
    ? { status: '已登記', ...clone(fnMeta) }
    : {
        status: '未知',
        reason: '未登記標準化用途說明',
        primaryUse: null,
        secondaryUses: [],
        motionKind: null,
        gripKind: null,
        payload: null,
        forwardAxis: null,
        mountRoles: null
      };

  const identity = {
    moduleId: rootMod.id,
    name: rootMod.name || boundary.entry?.name || rootMod.id,
    sourceId: boundary.sourceId,
    sourceExample: boundary.entry?.source || null,
    kind: resolveSourceEntry(rootMod.source).sourceMeta?.kind || (boundary.isComposite ? 'composite' : (boundary.sourceId ? 'single' : 'unknown')),
    isComposite: boundary.isComposite,
    rootId: rootMod.id,
    memberIds: [...boundary.memberIds],
    memberCount: boundary.memberIds.length,
    slotLimit: COMPOSITE_MAX_MODULES,
    externalChildren: [...boundary.externalChildren],
    provenance: boundary.provenance,
    sourceVersion: boundary.sourceId ? `blocks-v${work?.v || 1}` : null
  };

  const interfaces = buildInterfaces({
    work,
    workComps,
    workMods,
    workParams,
    workExportSettings,
    workFabrication,
    stockMm,
    rootMod,
    boundary,
    memberSet,
    memberMods,
    memberComps,
    liftGuideIds
  });

  const drive = buildDrive({ memberComps, memberMods, rootMod, workParams, liftGuideIds });
  const transfer = await buildTransfer({
    work,
    memberComps,
    workParams,
    liftGuideIds,
    includeGeometry,
    pose,
    externalMounts: interfaces.externalMounts
  });
  const parameters = buildParameters({ memberComps, workParams, rootMod, stockMm, liftGuideIds, fnInfo });
  const envelope = await buildEnvelope({ work, memberComps, memberSet, includeEnvelope });
  const fabrication = await buildFabrication({
    work,
    memberComps,
    memberMods,
    rootMod,
    workParams,
    workFabrication,
    workExportSettings,
    stockMm,
    liftGuideIds,
    includeFabrication
  });
  const evidence = buildEvidence({
    boundary,
    fnMeta,
    transfer,
    envelope,
    fabrication,
    includeGeometry,
    includeEnvelope,
    includeFabrication
  });

  return {
    ok: true,
    schemaVersion: STANDARD_SCHEMA_VERSION,
    identity,
    function: fnInfo,
    interfaces,
    drive,
    transfer,
    parameters,
    envelope,
    fabrication,
    evidence
  };
}

/**
 * Instantiate a built-in catalog module into an isolated work (never touching S)
 * and inspect it with inspectModuleInstance.
 */
export async function inspectCatalogModule(moduleId, options = {}) {
  const entry = BUILTIN_MODULES.find(m => m.id === moduleId);
  if (!entry) {
    return { ok: false, schemaVersion: STANDARD_SCHEMA_VERSION, reason: '找不到內建模組項目', moduleId };
  }
  let template = builtinTemplate(moduleId);
  if (!template && entry.blocks) {
    await loadModuleTemplates();
    template = builtinTemplate(moduleId);
  }
  if (!template) {
    return { ok: false, schemaVersion: STANDARD_SCHEMA_VERSION, reason: '找不到模組範本（JSON 範例可能尚未載入）', moduleId, catalogEntry: entry };
  }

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
  if (!normalized) {
    return { ok: false, schemaVersion: STANDARD_SCHEMA_VERSION, reason: '模組實例正規化失敗', moduleId, catalogEntry: entry };
  }
  const work = { ...normalized, topo: { params: normalized.params } };
  const inspection = await inspectModuleInstance(work, rootId, options);
  return { ...inspection, catalogEntry: clone(entry) };
}

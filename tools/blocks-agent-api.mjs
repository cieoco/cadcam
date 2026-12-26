/**
 * High-level 8 mm standard-block session & recipe builder for AI agents and CLI scripts.
 * Reuses js/blocks/* and js/core/* directly — no second solver, no DOM, no npm dependencies.
 * Every produced file is a standard editable blocks.json (with blocks-envelope when required).
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { makeStandardBlank, convertStandardOutput, standardGearHoles } from '../js/blocks/standard-blank.js';
import '../js/blocks/arm-blank.js';
import { holeWorld, localHoles } from '../js/core/local-holes.js';
import { pointKeysFor } from '../js/blocks/part-types.js';
import { planMemberFrame } from '../js/blocks/member-frame.js';
import { planMotorInstallation, actuatorHostPoints } from '../js/blocks/actuator-installation.js';
import { planActuatorPlateHoles } from '../js/blocks/actuator-plate-holes.js';
import { planWheel } from '../js/blocks/wheel.js';
import { planInsertPin, planPinLock } from '../js/blocks/pin-ops.js';
import { prepareDesignPlacement } from '../js/blocks/design-placement.js';
import { createDesignInstance, synchronizeDesignInstances } from '../js/blocks/design-instances.js';
import { insertOffset } from '../js/blocks/module-ops.js';
import { buildMountSurfaces } from '../js/blocks/mount-surfaces.js';
import { buildFaceCandidate, faceCandidateModel, validateFaceCandidate } from '../js/blocks/face-candidate.js';
import { TAB_NUT_DEFAULTS } from '../js/blocks/tab-nut-geometry.js';
import { FABRICATION_DEFAULTS } from '../js/blocks/fabrication-profile.js';
import { normalizeSnapshot, toSnapshot } from '../js/blocks/schema.js';
import { prepareMotorParts, storedProject, readStoredProject } from '../js/blocks/project-envelope.js';
import { toMotorParts } from '../js/blocks/motor-part.js';
import { compileTopology } from '../js/core/topology.js';
import { compileAssembly, solveAssembly } from '../js/blocks/assembly.js';
import { motionPoseIssue, inspectMotionRange } from '../js/blocks/solve-health.js';
import { planMotion } from '../js/blocks/motion.js';
import { analyzeDof } from '../js/blocks/dof.js';
import { pointCoords } from '../js/blocks/model.js';
import { prepareScopedExport } from '../js/blocks/export-scope.js';
import { encodeSnapshot, decodeShareString } from '../js/share-codec.js';
import { assemblyWork } from '../js/blocks/assembly-membership.js';
import { PLACEMENT_PLANES } from '../js/blocks/placement-plane.js';
import { listStandardModules, inspectModuleInstance, inspectCatalogModule } from '../js/blocks/module-standard.js';
import { suggestModules, proposeModuleComposition, applyModuleComposition, undoModuleComposition, workRevision } from '../js/blocks/module-composer.js';
import { BLOCK_EXAMPLES, loadUnitStarts } from '../js/blocks/examples.js';
import { MODULE_SOURCES } from '../js/blocks/module-sources.js';
import { registerJsonEntry } from '../js/blocks/json-examples.js';
import { loadModuleTemplates } from '../js/blocks/builtin-templates.js';
import { faceFileExportData } from '../js/blocks/face-export-core.js';
import { tabNutPartGeometry } from '../js/blocks/tab-nut-plan.js';
import { checkBoxTools, boxToolPath } from '../js/plugins/box-maker/box-machining.js';
import { partDisplayName } from '../js/blocks/display-labels.js';
import { partLabel } from '../js/blocks/part-labels.js';
import { diffWorks, workKey } from '../js/blocks/work-diff.js';
import { PRODUCTS, productAt, planProductChange } from '../js/plugins/panel-products/products.js';
import { drawerState, setDrawerOpen } from '../js/plugins/panel-products/joins.js';
import { planBoxChange } from '../js/plugins/box-maker/box-operations.js';
import { BOX_DEFAULTS, FINGER_BOX_DEFAULTS, BOX_BOUNDS } from '../js/plugins/box-maker/box-config.js';
import { createLiveBridge, NOT_CONNECTED } from './blocks-live.mjs';

const clone = v => structuredClone(v);
const DEG = Math.PI / 180;
const EPS = 1e-6;
const fail = (code, message, extra = {}) => ({ ok: false, code, message, ...extra });

const sessions = new Map();
let sessionSeq = 0;
let proposalSeq = 0;
let builtinModulesReadyPromise = null;

async function ensureBuiltinModulesLoaded() {
  if (!builtinModulesReadyPromise) {
    builtinModulesReadyPromise = (async () => {
      await loadUnitStarts();
      const indexUrl = new URL('../examples/index.json', import.meta.url);
      const manifest = JSON.parse(readFileSync(indexUrl, 'utf8'));
      const entries = Array.isArray(manifest?.examples) ? manifest.examples : [];
      for (const e of entries) {
        if (!e?.id || !e?.file) continue;
        if (!(MODULE_SOURCES[e.id]?.module || MODULE_SOURCES[e.id]?.parts)) continue;
        const fileUrl = new URL(`../${e.file.replace(/^\/+/, '')}`, import.meta.url);
        const raw = JSON.parse(readFileSync(fileUrl, 'utf8'));
        await prepareMotorParts(raw);
        registerJsonEntry(e, raw, BLOCK_EXAMPLES, {});
      }
      await loadModuleTemplates();
    })().catch(err => {
      builtinModulesReadyPromise = null;
      throw err;
    });
  }
  return builtinModulesReadyPromise;
}

function syncTopo(work) {
  if (!work || typeof work !== 'object') return work;
  const params = work.params || work.topo?.params || {};
  work.params = params;
  work.topo = { ...(work.topo || {}), params };
  // Placement edits the session list. Keep a composed work's topology in sync
  // so that the next proposal starts with the current assembly.
  if (Array.isArray(work.assemblyMembers) && Array.isArray(work.topo.assemblyMembers)) {
    work.topo.assemblyMembers = work.assemblyMembers;
  }
  return work;
}

function reindexSession(session) {
  const work = session.work;
  const modIds = new Set((work.modules || []).map(m => m.id));
  for (const [k, id] of session.designs) if (!modIds.has(id)) session.designs.delete(k);
  for (const [k, id] of session.instances) if (!modIds.has(id)) session.instances.delete(k);
  for (const id of session.parts.keys()) if (!modIds.has(id)) session.parts.delete(id);
  for (const m of work.modules || []) {
    if (!m.designInstance) {
      if (![...session.designs.values()].includes(m.id)) session.designs.set(m.name || m.id, m.id);
      if (!session.parts.has(m.id)) session.parts.set(m.id, new Map());
    } else if (![...session.instances.values()].includes(m.id)) {
      session.instances.set(m.name || m.id, m.id);
    }
  }
  for (const c of work.comps || []) {
    if (c.moduleId) {
      if (!session.parts.has(c.moduleId)) session.parts.set(c.moduleId, new Map());
      session.parts.get(c.moduleId).set(c.id, c.id);
    }
  }
}

function freshFabrication({ thicknessMm = 3, cableNotch } = {}) {
  const fab = clone(FABRICATION_DEFAULTS);
  if (Number.isFinite(thicknessMm) && thicknessMm > 0) fab.cnc.stockThicknessMm = thicknessMm;
  if (cableNotch && Number.isFinite(cableNotch.widthMm) && Number.isFinite(cableNotch.depthMm)) {
    fab.mg995Mount.cableNotchWidthMm = cableNotch.widthMm;
    fab.mg995Mount.cableNotchDepthMm = cableNotch.depthMm;
  }
  return fab;
}

function nextCounter(work) {
  work.counter = (Number(work.counter) || 0) + 1;
  return work.counter;
}

function nextMotorNumber(work) {
  const used = new Set();
  for (const c of work.comps) {
    for (const o of [c, c.p1, c.p2, c.p3]) {
      const m = o?.physicalMotor ?? o?.motor;
      if (m !== undefined && m !== null && m !== '') used.add(String(m));
    }
  }
  let n = 1;
  while (used.has(String(n))) n++;
  return String(n);
}

function ensureDesign(session, designName = '主設計') {
  const key = String(designName || '主設計').trim() || '主設計';
  if (session.designs.has(key)) return session.designs.get(key);
  const id = `Mod${nextCounter(session.work)}`;
  session.work.modules.push({ id, name: key, base: null, outputs: [], mount: null });
  session.designs.set(key, id);
  if (!session.parts.has(id)) session.parts.set(id, new Map());
  return id;
}

function resolveModuleId(session, ref) {
  if (!ref) return null;
  if (session.instances.has(ref)) return session.instances.get(ref);
  if (session.designs.has(ref)) return session.designs.get(ref);
  const direct = session.work.modules.find(m => m.id === ref || m.name === ref);
  return direct ? direct.id : null;
}

function resolveComp(session, designRef, partRef) {
  const modId = designRef ? resolveModuleId(session, designRef) : null;
  if (modId && session.parts.get(modId)?.has(partRef)) {
    const cid = session.parts.get(modId).get(partRef);
    return session.work.comps.find(c => c.id === cid) || null;
  }
  return session.work.comps.find(c => (!modId || c.moduleId === modId) && (c.id === partRef || c.name === partRef)) || null;
}

function rotatePoint(p, pivot, rad) {
  const dx = p.x - pivot.x, dy = p.y - pivot.y, c = Math.cos(rad), s = Math.sin(rad);
  return { x: pivot.x + dx * c - dy * s, y: pivot.y + dx * s + dy * c };
}

function rotateCompAround(comp, pivot, deg) {
  const rad = deg * DEG;
  if (Math.abs(rad) < 1e-12) return;
  for (const k of pointKeysFor(comp)) {
    if (comp[k]) Object.assign(comp[k], rotatePoint(comp[k], pivot, rad));
  }
}

function translateComp(comp, dx, dy) {
  for (const k of pointKeysFor(comp)) {
    if (comp[k]) {
      comp[k].x += dx;
      comp[k].y += dy;
    }
  }
}

/**
 * Resolve a human-friendly 1-based hole spec on any standard blank or wheel.
 * - plate / lshape: [col, row] (1-based) or exact hole id
 * - bar: integer k (1..holes) or 'p1'/'p2' or exact hole id
 * - arms: 'center' | 'arm1:k' | 'arm2:k' | 'arm3:k' (1-based arm & hole)
 * - wheel / disk: 'center' | 1 | 'p1'
 */
export function resolveHole(comp, spec) {
  if (!comp) return null;
  const points = actuatorHostPoints(comp);
  if (typeof spec === 'string') {
    if (comp.type==='gear' && /^mount[0-9]+$/.test(spec)) return points.find(p=>p.id===comp.id+'_'+spec);
    const direct = points.find(p => p.id === spec || p.key === spec);
    if (direct) return direct;
    if (spec === 'center' || spec === 'A') return points.find(p => p.key === 'p1') || null;
    if (spec === 'B') return points.find(p => p.key === 'p2') || null;
    if (spec === 'C') return points.find(p => p.key === 'p3') || null;
    const armMatch = /^arm([123]):(\d+)$/i.exec(spec.trim());
    if (armMatch && comp.standardBlank?.kind === 'arms') {
      const armIdx = Number(armMatch[1]) - 1;
      const holeNum = Number(armMatch[2]);
      const arm = comp.standardBlank.arms?.[armIdx];
      if (!arm || holeNum < 1 || holeNum > arm.holes) return null;
      if (armIdx === 0 && holeNum === arm.holes) return points.find(p => p.key === 'p2') || null;
      if (armIdx === 1 && holeNum === arm.holes) return points.find(p => p.key === 'p3') || null;
      const suffix = `_A${armIdx}_${holeNum}`;
      return points.find(p => p.id.endsWith(suffix)) || null;
    }
  }
  if (comp.shape === 'disk' && (spec === 1 || spec === '1' || spec === 'center' || spec === undefined)) {
    return points.find(p => p.key === 'p1') || null;
  }
  if (comp.shape === 'disk' && Array.isArray(spec) && spec.length === 2 && spec.every(Number.isFinite)) {
    const [u, v] = spec, L = Math.hypot(comp.p2.x - comp.p1.x, comp.p2.y - comp.p1.y);
    if (Math.hypot(u, v) < 1e-4) return points.find(p => p.key === 'p1') || null;
    if (Math.hypot(u - L, v) < 1e-4) return points.find(p => p.key === 'p2') || null;
    return points.find(p => Math.hypot((p.u ?? -999) - u, (p.v ?? -999) - v) < 1e-4) || null;
  }
  if (comp.type === 'bar' && (typeof spec === 'number' || /^\d+$/.test(String(spec)))) {
    const k = Number(spec);
    if (!Number.isInteger(k) || k < 1) return null;
    const uTarget = (k - 1) * 8;
    const a = comp.p1, b = comp.p2, L = Math.hypot(b.x - a.x, b.y - a.y);
    if (uTarget === 0) return points.find(p => p.key === 'p1') || null;
    if (Math.abs(uTarget - L) < 1e-4) return points.find(p => p.key === 'p2') || null;
    return points.find(p => Math.abs((p.u ?? -999) - uTarget) < 1e-4 && Math.abs(p.v ?? 0) < 1e-4) || null;
  }
  if (comp.type === 'gear' && Array.isArray(spec) && spec.length === 2 && spec.every(Number.isFinite)) {
    const [uTarget, vTarget] = spec;
    if (Math.abs(uTarget) < 1e-4 && Math.abs(vTarget) < 1e-4) return points.find(p => p.key === 'p1') || null;
    return points.find(p => Math.abs((p.u ?? -999) - uTarget) < 1e-4 && Math.abs((p.v ?? -999) - vTarget) < 1e-4) || null;
  }
  if (Array.isArray(spec) && spec.length === 2 && spec.every(n => Number.isInteger(n) && n >= 1)) {
    const [col, row] = spec;
    const uTarget = (col - 1) * 8;
    const vTarget = (row - 1) * 8;
    if (uTarget === 0 && vTarget === 0) return points.find(p => p.key === 'p1') || null;
    const a = comp.p1, b = comp.p2, d = comp.p3;
    const L = Math.hypot(b.x - a.x, b.y - a.y);
    if (Math.abs(uTarget - L) < 1e-4 && vTarget === 0) return points.find(p => p.key === 'p2') || null;
    if (d) {
      const H = Math.hypot(d.x - a.x, d.y - a.y);
      if (uTarget === 0 && Math.abs(vTarget - H) < 1e-4) return points.find(p => p.key === 'p3') || null;
    }
    return points.find(p => Math.abs((p.u ?? -999) - uTarget) < 1e-4 && Math.abs((p.v ?? -999) - vTarget) < 1e-4) || null;
  }
  return null;
}

function sharedJointIds(comps, comp) {
  const own = new Set(actuatorHostPoints(comp).map(p => p.id));
  const out = new Set();
  for (const o of comps) {
    if (o === comp) continue;
    for (const p of actuatorHostPoints(o)) if (own.has(p.id)) out.add(p.id);
  }
  return [...out];
}

function isCompletelyFree(comps, comp) {
  if (comp.isInput || comp.physicalMotor || comp.motorMount) return false;
  if (pointKeysFor(comp).some(k => comp[k] && (comp[k].type === 'fixed' || comp[k].physicalMotor))) return false;
  if ((comp.holes || []).some(h => h.type === 'fixed')) return false;
  // 齒條孔不在 actuatorHostPoints 裡，另外核對：已接在齒條上的零件不可再被移走。
  const onRack = new Set(comps.filter(c => c.type === 'rack').flatMap(c => (c.holes || []).map(h => h.id)));
  if (actuatorHostPoints(comp).some(p => onRack.has(p.id))) return false;
  return sharedJointIds(comps, comp).length === 0;
}

function twoCircleIntersections(c1, r1, c2, r2) {
  const dx = c2.x - c1.x, dy = c2.y - c1.y, d = Math.hypot(dx, dy);
  if (d < 1e-9 || d > r1 + r2 + 1e-6 || d < Math.abs(r1 - r2) - 1e-6) return [];
  const a = (r1 * r1 - r2 * r2 + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, r1 * r1 - a * a));
  const mx = c1.x + (a * dx) / d, my = c1.y + (a * dy) / d;
  const rx = (-dy * h) / d, ry = (dx * h) / d;
  return [{ x: mx + rx, y: my + ry }, { x: mx - rx, y: my - ry }];
}

function holeDistance(comp, idA, idB) {
  const pts = actuatorHostPoints(comp);
  const a = pts.find(p => p.id === idA), b = pts.find(p => p.id === idB);
  return a && b ? Math.hypot(b.x - a.x, b.y - a.y) : null;
}

function rotateBodyHoleToTarget(comp, pivotId, movingHoleId, target) {
  const pts = actuatorHostPoints(comp);
  const pivot = pts.find(p => p.id === pivotId);
  const moving = pts.find(p => p.id === movingHoleId);
  if (!pivot || !moving) return false;
  const a0 = Math.atan2(moving.y - pivot.y, moving.x - pivot.x);
  const a1 = Math.atan2(target.y - pivot.y, target.x - pivot.x);
  rotateCompAround(comp, pivot, (a1 - a0) / DEG);
  return true;
}

function syncSharedInstancesIfAny(work) {
  if (!work.modules.some(m => m.designInstance)) return { ok: true, work };
  const r = synchronizeDesignInstances({ comps: work.comps, modules: work.modules, topo: { params: work.params, assemblyMembers: work.assemblyMembers }, counter: work.counter });
  if (!r.ok) return { ok: false, reason: r.reason };
  return { ok: true, work: { ...work, comps: r.comps, modules: r.modules, params: r.topo.params, counter: r.counter } };
}

function getSession(workId) {
  const s = sessions.get(workId);
  if (!s) return null;
  return s;
}

function buildSnapshotObject(work) {
  const snap = toSnapshot(work.comps, {
    params: work.params,
    tracePoint: work.tracePoints?.[0] || '',
    tracePoints: work.tracePoints || [],
    referencePoint: work.referencePoint || '',
    assemblyMembers: work.assemblyMembers || [],
    projectName: work.projectName || '',
    rootDesignName: work.rootDesignName || ''
  }, work.counter, {
    activeMotor: work.activeMotor || '1',
    motorAngles: work.motorAngles || {},
    fabrication: work.fabrication,
    modules: work.modules
  });
  return snap;
}

// ============================================================================
// Public Session API
// ============================================================================

export function createWork({ name = '新積木作品', thicknessMm = 3, cableNotch } = {}) {
  const workId = `work_${++sessionSeq}`;
  const work = syncTopo({
    comps: [],
    modules: [],
    params: { theta: 0 },
    counter: 0,
    fabrication: freshFabrication({ thicknessMm, cableNotch }),
    projectName: String(name || '新積木作品'),
    rootDesignName: '',
    assemblyMembers: [],
    tracePoints: [],
    referencePoint: '',
    activeMotor: '1',
    motorAngles: {}
  });
  const session = { workId, work, designs: new Map(), parts: new Map(), instances: new Map(), undoStack: [], proposals: new Map(), blank: { cableNotch } };
  sessions.set(workId, session);
  return { ok: true, workId, name: work.projectName, thicknessMm: work.fabrication.cnc.stockThicknessMm };
}

export async function loadWork({ path: filePath, json } = {}) {
  let raw = json;
  if (typeof filePath === 'string' && filePath.trim()) {
    raw = JSON.parse(readFileSync(resolve(filePath), 'utf8'));
  } else if (typeof raw === 'string') {
    raw = JSON.parse(raw);
  }
  if (!raw || typeof raw !== 'object') return fail('invalid_input', '請提供有效的 blocks.json 路徑或 JSON 物件。');
  await prepareMotorParts(raw);
  const norm = normalizeSnapshot(raw);
  if (!norm) return fail('normalize_failed', '無法正規化作品檔，格式不合法或不支援。');
  const workId = `work_${++sessionSeq}`;
  const work = syncTopo({
    comps: norm.comps,
    modules: norm.modules || [],
    params: norm.params || { theta: 0 },
    counter: norm.counter || 0,
    fabrication: norm.fabrication || freshFabrication(),
    projectName: norm.projectName || '載入作品',
    rootDesignName: norm.rootDesignName || '',
    assemblyMembers: norm.assemblyMembers || [],
    tracePoints: norm.tracePoints || [],
    referencePoint: norm.referencePoint || '',
    activeMotor: norm.activeMotor || '1',
    motorAngles: norm.motorAngles || {}
  });
  const session = { workId, work, designs: new Map(), parts: new Map(), instances: new Map(), undoStack: [], proposals: new Map() };
  for (const m of work.modules) {
    if (!m.designInstance) {
      session.designs.set(m.name || m.id, m.id);
      session.parts.set(m.id, new Map());
    } else {
      session.instances.set(m.name || m.id, m.id);
    }
  }
  for (const c of work.comps) {
    if (c.moduleId) {
      if (!session.parts.has(c.moduleId)) session.parts.set(c.moduleId, new Map());
      session.parts.get(c.moduleId).set(c.id, c.id);
    }
  }
  sessions.set(workId, session);
  return { ok: true, workId, summary: inspectWork({ workId }) };
}

export function inspectWork({ workId } = {}) {
  const session = getSession(workId);
  if (!session) return fail('work_not_found', `找不到工作階段 ${workId}。`);
  const { work } = session;
  const designs = work.modules.filter(m => !m.designInstance).map(m => ({
    id: m.id,
    name: m.name,
    base: m.base,
    placementPlane: m.placementPlane || null,
    mountedTo: m.mount?.to?.module || null,
    parts: work.comps.filter(c => c.moduleId === m.id).map(c => ({
      id: c.id,
      type: c.type,
      kind: c.standardBlank?.kind || (c.wheelWidthMm !== undefined ? 'wheel' : c.shape || c.type),
      name: c.name || c.id,
      isInput: !!c.isInput,
      motorType: c.motorType || null,
      motor: c.physicalMotor || c.motor || null,
      holeCount: (c.holes?.length || 0) + pointKeysFor(c).filter(k => c[k]).length,
      parkedHoles: c.standardBlank?.mountHoles?.length || 0,
      pinLocks: c.pinLocks?.length || 0
    }))
  }));
  const instances = work.modules.filter(m => m.designInstance).map(m => ({
    id: m.id,
    name: m.name,
    sourceId: m.designInstance.sourceId,
    placementPlane: m.placementPlane || null,
    mountedTo: m.mount?.to?.module || null,
    fastener: m.mount?.face?.selection?.fastener ? 'tab-nut' : m.mount?.face?.selection?.brackets ? 'bracket' : null
  }));
  return {
    ok: true,
    workId,
    projectName: work.projectName,
    thicknessMm: work.fabrication?.cnc?.stockThicknessMm || 3,
    assemblyMembers: work.assemblyMembers,
    designs,
    instances
  };
}

export function addPart({
  workId,
  design = '主設計',
  id: alias,
  kind,
  cols,
  rows,
  holes,
  armRows = 1,
  arms,
  diameterMm = 65,
  widthMm,
  thicknessMm,
  origin = { x: 0, y: 0 },
  angleDeg = 0,
  drill,
  manufacturedHoles,
  on,
  hole,
  teeth = 16,
  module: gearModule = 4,
  pinRadius,
  phase = 0,
  mesh,
  mountHoles,
  extraHoles,
  standard = true,
  pinion,
  length = 128,
  axisDeg = 90,
  sign = 1,
  bodyHeight = 22,
  slot,
  framePins,
  rackHoles,
  m1,
  m2,
  railOffset = 8,
  carriageLen = 32,
  p3,
  zlift,
  ground = false,
  color,
  name
} = {}) {
  const session = getSession(workId);
  if (!session) return fail('work_not_found', `找不到工作階段 ${workId}。`);
  if (!['plate', 'bar', 'lshape', 'arms', 'wheel', 'disk', 'gear', 'rack', 'slider'].includes(kind)) {
    return fail('invalid_kind', `不支援的零件種類 "${kind}"，請用 plate / bar / lshape / arms / wheel / disk / gear / rack / slider。`);
  }
  const draft = clone(session.work);
  const tempSession = { ...session, work: draft, designs: new Map(session.designs), parts: new Map([...session.parts].map(([k, v]) => [k, new Map(v)])), instances: new Map(session.instances) };
  const modId = ensureDesign(tempSession, design);
  const stockThick = Number.isFinite(thicknessMm) ? thicknessMm : (draft.fabrication?.cnc?.stockThicknessMm || 3);

  let createdComp = null;
  let addedParams = {};

  if (kind === 'wheel') {
    const r = planWheel({ comps: draft.comps, params: draft.params, modules: draft.modules, fabrication: draft.fabrication }, {
      diameterMm,
      widthMm: widthMm ?? 15,
      position: origin,
      moduleId: modId
    });
    if (!r.ok) return fail('wheel_failed', r.message);
    draft.comps = r.comps;
    draft.params = r.params;
    createdComp = draft.comps.find(c => c.id === r.wheelId);
    if (origin && Number.isFinite(Number(origin.x)) && Number.isFinite(Number(origin.y))) {
      translateComp(createdComp, Number(origin.x) - createdComp.p1.x, Number(origin.y) - createdComp.p1.y);
    }
    if (Number.isFinite(Number(zlift))) createdComp.zlift = Math.round(Number(zlift));
    if (name) createdComp.name = name;
  } else if (kind === 'disk') {
    // 切割圓盤：中心孔＋工作孔（距中心 pinRadius）。extraHoles 為相對中心的 [u, v] 毫米座標。
    const D = Number(diameterMm), pr = Number(pinRadius) || 16;
    const spots = [[pr, 0], ...(Array.isArray(extraHoles) ? extraHoles : [])];
    if (!(D >= 20 && D <= 2000) || spots.some(h => !Array.isArray(h) || !h.every(Number.isFinite) || Math.hypot(...h) + 1.6 + 3 > D / 2))
      return fail('invalid_disk', '圓盤直徑須為 20–2000 mm，工作孔到外緣至少留 3 mm 材料。');
    const n = nextCounter(draft), lenParam = `DiskPin${n}`, cx = Number(origin.x) || 0, cy = Number(origin.y) || 0;
    createdComp = {
      type: 'bar', id: `Disk${n}`, name: name || '圓盤', shape: 'disk', diameterMm: D, moduleId: modId,
      color: (color && /^#[0-9a-fA-F]{6}$/.test(color)) ? color : '#374151',
      frameSeparate: true, fixedLen: true, snapLength: false, isInput: false, lenParam,
      p1: { id: `Disk${n}.A`, type: 'floating', x: cx, y: cy },
      p2: { id: `Disk${n}.B`, type: 'floating', x: cx + pr, y: cy },
      ...(spots.length > 1 ? { holes: spots.slice(1).map(([u, v], i) => ({ id: `Disk${n}.H${i}`, u, v, diameter: 3.2, type: 'floating' })) } : {}),
      ...(Number.isFinite(Number(zlift)) ? { zlift: Math.round(Number(zlift)) } : {})
    };
    draft.comps.push(createdComp);
    draft.params[lenParam] = pr;
  } else if (kind === 'gear') {
    const n = nextCounter(draft);
    const t = Math.max(6, Math.round(Number(teeth) || 16));
    const mod = Math.max(1, Number(gearModule) || 4);
    const R = (t * mod) / 2;
    const useStandard = mountHoles === undefined && standard !== false;
    const pR = Number.isFinite(Number(pinRadius)) ? Number(pinRadius)
      : (useStandard ? Math.max(8, Math.round((R * 0.5) / 8) * 8) : Math.round(R * 0.6));
    let cx = Number(origin.x) || 0, cy = Number(origin.y) || 0, centerId = `GC${n}`, centerType = 'floating';
    if (on) {
      const hostOrig = resolveComp(tempSession, design, on);
      const hostComp = hostOrig ? draft.comps.find(c => c.id === hostOrig.id) : null;
      const hostHole = hostComp ? resolveHole(hostComp, hole) : null;
      if (!hostHole) return fail('hole_not_found', `在 "${on}" 上找不到齒輪軸心孔 ${JSON.stringify(hole)}。`);
      cx = hostHole.x; cy = hostHole.y; centerId = hostHole.id; centerType = hostComp.p1.type === 'fixed' && hostComp.p2.type === 'fixed' ? 'fixed' : hostHole.type || 'floating';
    }
    if (mountHoles !== undefined && (!Array.isArray(mountHoles) || mountHoles.some(h =>
      !Array.isArray(h) || h.length !== 2 || !h.every(Number.isFinite) || Math.hypot(...h)+1.6 >= R-1.25*mod)))
      return fail('invalid_gear_holes', '齒輪固定孔須位於齒根圓內。');
    const driver = mesh ? resolveComp(tempSession, design, mesh) : null;
    if (mesh && (driver?.type !== 'gear' || driver.module !== mod ||
        Math.abs(Math.hypot(cx-driver.p1.x,cy-driver.p1.y)-R-driver.teeth*mod/2)>0.01))
      return fail('invalid_mesh', '嚙合齒輪須使用相同模數，軸距須等於兩個節圓半徑之和。');
    const radians = (Number(phase) || 0) * Math.PI / 180;
    const radiusParam = `GR${n}`;
    const gearHoles = mountHoles
      ? mountHoles.map(([u, v], i) => ({ id: `Gear${n}_mount${i}`, u, v, diameter: 3.2, type: 'floating' }))
      : (useStandard ? standardGearHoles({ id: `Gear${n}`, teeth: t, module: mod }) : []);
    createdComp = {
      type: 'gear',
      id: `Gear${n}`,
      moduleId: modId,
      color: (color && /^#[0-9a-fA-F]{6}$/.test(color)) ? color : '#e74c3c',
      ...(name ? { name } : {}),
      p1: { id: centerId, type: centerType, x: cx, y: cy },
      p2: { id: `GP${n}`, type: 'floating', x: cx + pR*Math.cos(radians), y: cy + pR*Math.sin(radians) },
      ...(driver ? {mesh:driver.id} : {}),
      ...(useStandard ? { standardBlank: { kind: 'gear', ...(drill === 'all' ? { drill: 'all' } : {}) } } : {}),
      ...(gearHoles.length ? { holes: gearHoles } : {}),
      radiusParam,
      pinRadius: pR,
      teeth: t,
      module: mod,
      phase: Number(phase) || 0,
      ...(Number.isFinite(Number(zlift)) ? { zlift: Math.round(Number(zlift)) } : {})
    };
    draft.comps.push(createdComp);
    draft.params[radiusParam] = R;
  } else if (kind === 'rack') {
    const n = nextCounter(draft);
    const pinOrig = pinion ? resolveComp(tempSession, design, pinion) : null;
    const pinComp = pinOrig ? draft.comps.find(c => c.id === pinOrig.id && c.type === 'gear') : null;
    if (!pinComp) return fail('pinion_not_found', `在設計 "${design}" 找不到小齒輪 "${pinion}"。`);
    const R = Number(draft.params[pinComp.radiusParam]) || (pinComp.teeth * pinComp.module) / 2;
    const aDeg = Math.round(Number(axisDeg) || 0);
    const aRad = aDeg * DEG;
    const nx = -Math.sin(aRad), ny = Math.cos(aRad);
    const rx = Number.isFinite(Number(origin?.x)) && origin?.x !== undefined && pinion == null ? Number(origin.x) : pinComp.p1.x - R * nx;
    const ry = Number.isFinite(Number(origin?.y)) && origin?.y !== undefined && pinion == null ? Number(origin.y) : pinComp.p1.y - R * ny;
    const lenParam = `RKL${n}`;
    const resolvedPins = [];
    for (const fp of Array.isArray(framePins) ? framePins : []) {
      if (typeof fp === 'string') { resolvedPins.push(fp); continue; }
      const hostOrig = resolveComp(tempSession, design, fp.on);
      const hostComp = hostOrig ? draft.comps.find(c => c.id === hostOrig.id) : null;
      const hostHole = hostComp ? resolveHole(hostComp, fp.hole) : null;
      if (!hostHole) return fail('hole_not_found', `在 "${fp.on}" 找不到齒條導銷孔 ${JSON.stringify(fp.hole)}。`);
      resolvedPins.push(hostHole.id);
    }
    createdComp = {
      type: 'rack',
      id: `Rack${n}`,
      moduleId: modId,
      color: (color && /^#[0-9a-fA-F]{6}$/.test(color)) ? color : '#16a085',
      ...(name ? { name } : {}),
      p1: { id: `RK${n}`, type: 'floating', x: rx, y: ry },
      pinion: pinComp.id,
      lenParam,
      axisDeg: aDeg,
      sign: Number(sign) < 0 ? -1 : 1,
      bodyHeight: Number(bodyHeight) || 22,
      ...(slot ? { slot } : {}),
      ...(resolvedPins.length ? { framePins: resolvedPins } : {}),
      ...(Array.isArray(rackHoles) && rackHoles.length ? { holes: rackHoles.map(h => ({ id: h.id, type: 'floating', u: Number(h.u) || 0, v: Number(h.v) || 0, diameter: Number(h.diameter) || 3.2, ...(h.role ? { role: h.role } : {}) })) } : {})
    };
    draft.comps.push(createdComp);
    draft.params[lenParam] = Number(length) || 128;
  } else if (kind === 'slider') {
    const n = nextCounter(draft);
    const resolveMount = spec => {
      if (!spec || typeof spec !== 'object') return null;
      if (spec.on) {
        const hostOrig = resolveComp(tempSession, design, spec.on);
        const hostComp = hostOrig ? draft.comps.find(c => c.id === hostOrig.id) : null;
        const h = hostComp ? resolveHole(hostComp, spec.hole) : null;
        return h ? { id: h.id, type: 'fixed', x: h.x, y: h.y } : null;
      }
      return { id: spec.id || `SM${n}`, type: 'fixed', x: Number(spec.x) || 0, y: Number(spec.y) || 0 };
    };
    const ptM1 = resolveMount(m1);
    const ptM2 = resolveMount(m2);
    if (!ptM1 || !ptM2) return fail('slider_mount_missing', '滑軌需要有效的 m1 與 m2 固定孔位。');
    const carrierLen = Math.hypot(ptM2.x - ptM1.x, ptM2.y - ptM1.y);
    if (carrierLen <= 2 * Number(railOffset || 0)) return fail('slider_too_short', '滑軌兩端固定距過短。');
    const ux = (ptM2.x - ptM1.x) / carrierLen, uy = (ptM2.y - ptM1.y) / carrierLen;
    const off = Math.max(0, Number(railOffset) || 8);
    const trackLen = carrierLen - 2 * off;
    const sa = { id: `Sa${n}`, type: 'fixed', x: ptM1.x + ux * off, y: ptM1.y + uy * off };
    const sb = { id: `Sb${n}`, type: 'fixed', x: ptM2.x - ux * off, y: ptM2.y - uy * off };
    const sp3 = p3 && Number.isFinite(Number(p3.x)) && Number.isFinite(Number(p3.y))
      ? { id: p3.id || `SP${n}`, type: 'floating', x: Number(p3.x), y: Number(p3.y) }
      : { id: `SP${n}`, type: 'floating', x: (sa.x + sb.x) / 2, y: (sa.y + sb.y) / 2 };
    const lenParam = `SL${n}`;
    createdComp = {
      type: 'slider',
      id: `Slider${n}`,
      moduleId: modId,
      color: (color && /^#[0-9a-fA-F]{6}$/.test(color)) ? color : '#16a085',
      ...(name ? { name } : {}),
      m1: ptM1,
      m2: ptM2,
      p1: sa,
      p2: sb,
      p3: sp3,
      lenParam,
      carrierLen,
      railOffset: off,
      carriageLen: Number(carriageLen) || 32,
      travelStart: 0,
      travelEnd: trackLen,
      sign: Number(sign) < 0 ? -1 : 1
    };
    draft.comps.push(createdComp);
    draft.params[lenParam] = trackLen;
  } else {
    const n = nextCounter(draft);
    const blankKind = kind === 'lshape' ? 'l' : kind;
    const req = { kind: blankKind, n, origin: { x: Number(origin.x) || 0, y: Number(origin.y) || 0 } };
    if (blankKind === 'bar') {
      req.columns = Number(holes ?? cols ?? 8);
      if (Number.isFinite(widthMm)) req.widthMm = widthMm;
    } else if (blankKind === 'plate') {
      req.columns = Number(cols ?? 6);
      req.rows = Number(rows ?? 4);
    } else if (blankKind === 'l') {
      req.columns = Number(cols ?? 6);
      req.rows = Number(rows ?? 6);
      req.armRows = Number(armRows ?? 1);
    } else if (blankKind === 'arms') {
      if (!Array.isArray(arms)) return fail('invalid_arms', 'arms 零件需要 arms: [{ holes, angleDeg }, ...]。');
      req.arms = arms.map(a => ({ holes: Number(a.holes), angleDeg: Number(a.angleDeg) }));
    }
    const made = makeStandardBlank(req);
    if (!made.ok) return fail('blank_failed', made.message);
    createdComp = made.comp;
    if (Number.isFinite(Number(zlift))) createdComp.zlift = Math.round(Number(zlift));
    createdComp.moduleId = modId;
    if (createdComp.stock) {
      createdComp.stock.thicknessMm = stockThick;
      if (Number.isFinite(widthMm)) createdComp.stock.widthMm = widthMm;
    }
    if (drill === 'all' && createdComp.standardBlank) createdComp.standardBlank.drill = 'all';
    for (const mh of Array.isArray(manufacturedHoles) ? manufacturedHoles : []) {
      const h = resolveHole(createdComp, mh);
      if (!h) return fail('hole_not_found', `找不到預鑽孔位 ${JSON.stringify(mh)}。`);
      const target = ['p1', 'p2', 'p3'].map(k => createdComp[k]).find(p => p?.id === h.id) || (createdComp.holes || []).find(p => p?.id === h.id);
      if (target) target.manufactured = true;
    }
    if (color && /^#[0-9a-fA-F]{6}$/.test(color)) createdComp.color = color;
    if (name) createdComp.name = name;
    if (angleDeg) rotateCompAround(createdComp, createdComp.p1, Number(angleDeg));
    addedParams = made.params;
    draft.comps.push(createdComp);
    Object.assign(draft.params, addedParams);
  }

  if (ground) {
    const gr = planMemberFrame({ comps: draft.comps, params: draft.params, id: createdComp.id });
    if (!gr.ok) return fail('ground_failed', gr.message);
    draft.comps = gr.comps;
    createdComp = draft.comps.find(c => c.id === createdComp.id);
    const mod = draft.modules.find(m => m.id === modId);
    if (mod && !mod.base) mod.base = createdComp.p1.id;
  }

  const synced = syncSharedInstancesIfAny(draft);
  if (!synced.ok) return fail('sync_failed', synced.reason);

  session.work = syncTopo(synced.work);
  session.designs = tempSession.designs;
  session.parts = tempSession.parts;
  const partMap = session.parts.get(modId);
  partMap.set(createdComp.id, createdComp.id);
  if (alias) partMap.set(String(alias), createdComp.id);

  return {
    ok: true,
    design,
    moduleId: modId,
    partId: createdComp.id,
    alias: alias || createdComp.id,
    kind,
    grounded: !!ground,
    holeCount: (createdComp.holes?.length || 0) + pointKeysFor(createdComp).filter(k => createdComp[k]).length
  };
}

export function mountMotor({
  workId,
  design = '主設計',
  id: alias,
  motorType = 'mg995',
  on = 'world',
  hole,
  position = { x: 0, y: 0 },
  face = 'back',
  orientation,
  angleDeg = 0,
  reversed = false,
  servo,
  drives,
  driveEnd = 'p1',
  outputPlate = false
} = {}) {
  const session = getSession(workId);
  if (!session) return fail('work_not_found', `找不到工作階段 ${workId}。`);
  const draft = clone(session.work);
  const modId = resolveModuleId(session, design);
  if (!modId) return fail('design_not_found', `找不到設計 "${design}"。`);

  let hostComp = null;
  let hostHole = null;
  if (on && on !== 'world') {
    const hostOrig = resolveComp(session, design, on);
    if (!hostOrig) return fail('host_not_found', `在設計 "${design}" 找不到承載零件 "${on}"。`);
    hostComp = draft.comps.find(c => c.id === hostOrig.id);
    hostHole = resolveHole(hostComp, hole);
    if (!hostHole) return fail('hole_not_found', `在 "${on}" 上找不到指定孔位 ${JSON.stringify(hole)}。`);
  }

  let outputComp = null;
  let resolvedDriveEnd = driveEnd;
  if (drives) {
    const outOrig = resolveComp(session, design, drives);
    if (!outOrig) return fail('output_not_found', `在設計 "${design}" 找不到輸出零件 "${drives}"。`);
    outputComp = draft.comps.find(c => c.id === outOrig.id);
    if (outputComp.type === 'triangle' && outputComp.standardBlank?.kind === 'plate') {
      const outHole = resolveHole(outputComp, driveEnd);
      if (!outHole) return fail('hole_not_found', `在 "${drives}" 上找不到指定輸出孔位 ${JSON.stringify(driveEnd)}。`);
      resolvedDriveEnd = outHole.key;
    }
    if (outputComp.shape === 'disk' && hostComp) {
      // Align wheel center onto host shaft hole before planMotorInstallation.
      const dx = hostHole.x - outputComp.p1.x, dy = hostHole.y - outputComp.p1.y;
      translateComp(outputComp, dx, dy);
    }
  }

  const motorId = nextMotorNumber(draft);
  const resolvedOrientation = orientation || (hostComp ? 'follow-frame' : 'horizontal');
  const req = {
    type: motorType,
    motorId,
    hostId: hostComp ? hostComp.id : 'world',
    hostEnd: hostHole ? hostHole.key : 'p1',
    position: hostHole ? { x: hostHole.x, y: hostHole.y } : position,
    face,
    orientation: resolvedOrientation,
    angleDeg: Number(angleDeg) || 0,
    reversed: !!reversed,
    ...(outputComp ? { outputId: outputComp.id, outputEnd: resolvedDriveEnd } : {}),
    ...(motorType === 'mg995' && Array.isArray(servo) ? { start: Number(servo[0]), end: Number(servo[1]) } : {})
  };

  const plan = planMotorInstallation({
    comps: draft.comps,
    params: draft.params,
    modules: draft.modules,
    fabrication: draft.fabrication,
    counter: draft.counter,
    moduleId: modId
  }, req, pointCoords(draft.comps), {});

  if (!plan.ok) return fail('motor_install_failed', plan.message);
  draft.comps = plan.comps;
  draft.params = plan.params;

  if (outputPlate && outputComp && outputComp.type === 'bar') {
    const idx = draft.comps.findIndex(c => c.id === outputComp.id);
    const conv = convertStandardOutput(draft.comps[idx], draft.params, draft.comps);
    if (!conv.ok) return fail('output_plate_failed', conv.message);
    draft.comps[idx] = conv.comp;
    Object.assign(draft.params, conv.params);
    const holesRes = planActuatorPlateHoles({
      comps: draft.comps,
      params: draft.params,
      modules: draft.modules,
      fabrication: draft.fabrication
    }, { assembly: true });
    if (!holesRes.ok) return fail('output_plate_holes_failed', holesRes.message);
    draft.comps = holesRes.comps;
  }

  // Ensure moduleId is preserved on independent motor if created
  for (const c of draft.comps) {
    if (!c.moduleId && c.type === 'motor') c.moduleId = modId;
  }

  const synced = syncSharedInstancesIfAny(draft);
  if (!synced.ok) return fail('sync_failed', synced.reason);
  session.work = syncTopo(synced.work);
  if (alias && !outputComp) {
    const createdMotor = session.work.comps.find(c => c.type === 'motor' && String(c.physicalMotor) === motorId);
    if (createdMotor) session.parts.get(modId)?.set(String(alias), createdMotor.id);
  }

  return {
    ok: true,
    design,
    motor: motorId,
    motorType,
    centerHoleId: plan.center,
    hostId: plan.hostId,
    outputId: plan.outputId || null,
    mountIssue: plan.mountIssue || null,
    simulation: plan.simulation
  };
}

/** 齒條孔由求解器直接帶動（位移 s＝R·θ）。零件接上時共用該孔的接點，第二孔須已對齊，不移動齒條。 */
function pinToRack(session, draft, { rackId, rackHole, partId, partHole }) {
  const rack = draft.comps.find(c => c.id === rackId), part = draft.comps.find(c => c.id === partId);
  if (!['bar', 'triangle'].includes(part.type)) return fail('rack_pin_unsupported', '齒條孔只能接桿件或板件。');
  const hole = (rack.holes || []).find(h => h.id === rackHole);
  if (!hole) return fail('hole_not_found', `在齒條 "${rackId}" 上找不到孔位 ${JSON.stringify(rackHole)}。`);
  if (hole.role) return fail('rack_pin_unsupported', '請改用有固定 u、v 座標的齒條孔。');
  const at = resolveHole(part, partHole);
  if (!at) return fail('hole_not_found', `在 "${partId}" 上找不到孔位 ${JSON.stringify(partHole)}。`);
  const a = (Number(rack.axisDeg) || 0) * DEG, ux = Math.cos(a), uy = Math.sin(a);
  const target = { x: rack.p1.x + ux * hole.u - uy * hole.v, y: rack.p1.y + uy * hole.u + ux * hole.v };
  if (isCompletelyFree(draft.comps, part)) translateComp(part, target.x - at.x, target.y - at.y);
  const now = resolveHole(part, partHole), gap = Math.hypot(now.x - target.x, now.y - target.y);
  if (gap > 1e-3) return fail('pin_failed', `齒條孔與零件孔相差 ${gap.toFixed(2)} mm，請先對齊方向與孔距。`);
  for (const k of pointKeysFor(part)) if (part[k]?.id === at.id) part[k].id = hole.id;
  for (const h of part.holes || []) if (h.id === at.id) h.id = hole.id;
  const synced = syncSharedInstancesIfAny(draft);
  if (!synced.ok) return fail('sync_failed', synced.reason);
  session.work = syncTopo(synced.work);
  return { ok: true, jointId: hole.id, locked: false, message: '已接上齒條孔；兩孔都接上後會隨齒條平移。' };
}

export function insertPin({
  workId,
  design = '主設計',
  partA,
  holeA,
  partB,
  holeB,
  locked = false,
  branch = 1
} = {}) {
  const session = getSession(workId);
  if (!session) return fail('work_not_found', `找不到工作階段 ${workId}。`);
  const draft = clone(session.work);
  const compAOrig = resolveComp(session, design, partA);
  const compBOrig = resolveComp(session, design, partB);
  if (!compAOrig) return fail('part_not_found', `找不到零件 "${partA}"。`);
  if (!compBOrig) return fail('part_not_found', `找不到零件 "${partB}"。`);
  if (compAOrig.id === compBOrig.id) return fail('self_pin', '不能把同一個零件的兩個孔互相插銷。');

  if (compAOrig.type === 'rack' || compBOrig.type === 'rack') return pinToRack(session, draft, compAOrig.type === 'rack'
    ? { rackId: compAOrig.id, rackHole: holeA, partId: compBOrig.id, partHole: holeB }
    : { rackId: compBOrig.id, rackHole: holeB, partId: compAOrig.id, partHole: holeA });

  let a = draft.comps.find(c => c.id === compAOrig.id);
  let b = draft.comps.find(c => c.id === compBOrig.id);
  let hA = resolveHole(a, holeA);
  let hB = resolveHole(b, holeB);
  if (!hA) return fail('hole_not_found', `在 "${partA}" 上找不到孔位 ${JSON.stringify(holeA)}。`);
  if (!hB) return fail('hole_not_found', `在 "${partB}" 上找不到孔位 ${JSON.stringify(holeB)}。`);

  // Smart geometric alignment before calling planInsertPin:
  const freeA = isCompletelyFree(draft.comps, a);
  const freeB = isCompletelyFree(draft.comps, b);
  if (freeA && !freeB) {
    translateComp(a, hB.x - hA.x, hB.y - hA.y);
  } else if (freeB && !freeA) {
    translateComp(b, hA.x - hB.x, hA.y - hB.y);
  } else if (freeA && freeB) {
    translateComp(b, hA.x - hB.x, hA.y - hB.y);
  } else if (Math.hypot(hA.x - hB.x, hA.y - hB.y) > 1e-4) {
    // Attempt clean dyad / 2-circle closure when each body is free to swing around 1 pivot
    const jointsA = sharedJointIds(draft.comps, a);
    const jointsB = sharedJointIds(draft.comps, b);
    const fixedPtsA = actuatorHostPoints(a).filter(p => p.type === 'fixed' || p.physicalMotor).map(p => p.id);
    const fixedPtsB = actuatorHostPoints(b).filter(p => p.type === 'fixed' || p.physicalMotor).map(p => p.id);
    const pivotA = [...new Set([...jointsA, ...fixedPtsA])];
    const pivotB = [...new Set([...jointsB, ...fixedPtsB])];
    const canSwingA = pivotA.length === 1 && !a.isInput && pivotA[0] !== hA.id;
    const canSwingB = pivotB.length === 1 && !b.isInput && pivotB[0] !== hB.id;
    if (canSwingA && !canSwingB) {
      const rA = holeDistance(a, pivotA[0], hA.id);
      const pA = actuatorHostPoints(a).find(p => p.id === pivotA[0]);
      if (Math.abs(Math.hypot(hB.x - pA.x, hB.y - pA.y) - rA) < 1e-3) {
        rotateBodyHoleToTarget(a, pivotA[0], hA.id, hB);
      }
    } else if (!canSwingA && canSwingB) {
      const rB = holeDistance(b, pivotB[0], hB.id);
      const pB = actuatorHostPoints(b).find(p => p.id === pivotB[0]);
      if (Math.abs(Math.hypot(hA.x - pB.x, hA.y - pB.y) - rB) < 1e-3) {
        rotateBodyHoleToTarget(b, pivotB[0], hB.id, hA);
      }
    } else if (canSwingA && canSwingB) {
      const pA = actuatorHostPoints(a).find(p => p.id === pivotA[0]);
      const pB = actuatorHostPoints(b).find(p => p.id === pivotB[0]);
      const rA = holeDistance(a, pivotA[0], hA.id);
      const rB = holeDistance(b, pivotB[0], hB.id);
      const pts = twoCircleIntersections(pA, rA, pB, rB);
      if (!pts.length) {
        return fail('closure_unreachable', `兩件繞各自樞軸無法相交（距離 ${Math.hypot(pB.x - pA.x, pB.y - pA.y).toFixed(2)} mm，半徑 ${rA.toFixed(2)} + ${rB.toFixed(2)} mm）。`);
      }
      const chosen = Number(branch) === -1 ? pts[1] : pts[0];
      rotateBodyHoleToTarget(a, pivotA[0], hA.id, chosen);
      rotateBodyHoleToTarget(b, pivotB[0], hB.id, chosen);
    }
  }

  // Re-resolve world coords after alignment
  hA = resolveHole(a, holeA);
  hB = resolveHole(b, holeB);
  const workInput = {
    comps: draft.comps,
    params: draft.params,
    modules: draft.modules,
    counter: draft.counter,
    points: pointCoords(draft.comps),
    theta: 0,
    motorAngles: {}
  };
  let pinned = planInsertPin(workInput, { ownerId: a.id, otherId: b.id, from: hA.id, to: hB.id });
  if (!pinned.ok) {
    // Retry reversed owner/other in case B is the moving follower
    pinned = planInsertPin(workInput, { ownerId: b.id, otherId: a.id, from: hB.id, to: hA.id });
  }
  if (!pinned.ok) return fail('pin_failed', pinned.message);

  draft.comps = pinned.comps;
  draft.params = pinned.params || draft.params;

  const sharedId = pinned.retarget ? pinned.retarget[1] : hB.id;
  if (locked) {
    const lockRes = planPinLock({
      comps: draft.comps,
      params: draft.params,
      counter: draft.counter,
      points: pointCoords(draft.comps)
    }, { ownerId: a.id, otherId: b.id, at: sharedId });
    if (!lockRes.ok) return fail('pin_lock_failed', lockRes.message);
    draft.comps = lockRes.comps;
  }

  const synced = syncSharedInstancesIfAny(draft);
  if (!synced.ok) return fail('sync_failed', synced.reason);
  session.work = syncTopo(synced.work);
  return { ok: true, jointId: sharedId, locked: !!locked, message: pinned.message };
}

export function placeDesign({ workId, design, as: alias, plane = 'xy' } = {}) {
  const session = getSession(workId);
  if (!session) return fail('work_not_found', `找不到工作階段 ${workId}。`);
  if (!PLACEMENT_PLANES.includes(plane)) return fail('invalid_plane', `placementPlane 須為 xy / xz / yz。`);
  const sourceId = resolveModuleId(session, design);
  if (!sourceId) return fail('design_not_found', `找不到設計 "${design}"。`);

  const draft = clone(session.work);
  const alreadyIncluded = draft.assemblyMembers.includes(sourceId);

  let placedId = sourceId;
  if (!alreadyIncluded) {
    const ready = prepareDesignPlacement({ comps: draft.comps, modules: draft.modules, topo: { params: draft.params } }, sourceId);
    if (!ready.ok) return fail('place_failed', ready.reason);
    draft.comps = ready.comps;
    draft.modules = ready.modules.map(m => m.id === sourceId ? { ...m, placementPlane: plane } : m);
    draft.assemblyMembers = [...new Set([...draft.assemblyMembers, sourceId])];
  } else {
    const own = draft.comps.filter(c => c.moduleId === sourceId);
    const mod = draft.modules.find(m => m.id === sourceId);
    const base = own.flatMap(c => pointKeysFor(c).map(k => c[k])).find(p => p?.id === mod?.base) || own[0]?.p1 || { x: 0, y: 0 };
    const delta = insertOffset(draft.comps, own, 40, draft.params, { sideBySide: true });
    const inst = createDesignInstance({
      comps: draft.comps,
      modules: draft.modules,
      topo: { params: draft.params, assemblyMembers: draft.assemblyMembers },
      counter: draft.counter
    }, sourceId, { x: base.x + delta.dx, y: base.y + delta.dy });
    if (!inst.ok) return fail('instance_failed', inst.reason);
    placedId = inst.moduleId;
    draft.comps = inst.comps;
    draft.modules = inst.modules.map(m => m.id === placedId ? { ...m, placementPlane: plane } : m);
    draft.params = inst.topo.params;
    draft.assemblyMembers = inst.topo.assemblyMembers;
    draft.counter = inst.counter;
  }

  session.work = syncTopo(draft);
  if (alias) session.instances.set(String(alias), placedId);
  return { ok: true, design, placedId, alias: alias || design, sharedInstance: alreadyIncluded, plane };
}

function normalizeRelationInput(r) {
  const kind = r.kind === 'face-to-face' ? 'mate' : r.kind;
  const toArr = v => Array.isArray(v) ? v : [v];
  return {
    kind,
    hostFaces: toArr(r.hostFaces ?? r.host),
    childFaces: toArr(r.childFaces ?? r.child),
    offsetMm: Number(r.offsetMm ?? r.offset ?? 0)
  };
}

export async function mateDesigns({
  workId,
  child,
  host,
  childPart,
  hostPart,
  relations = [],
  hostFace: explicitHostFace,
  childFace: explicitChildFace,
  gap: explicitGap = 0,
  quarterTurns = 0,
  rotationDeg,
  offsetU = 0, offsetV = 0,
  fastener = null,
  reselect = false
} = {}) {
  const session = getSession(workId);
  if (!session) return fail('work_not_found', `找不到工作階段 ${workId}。`);
  const childId = resolveModuleId(session, child);
  const hostId = resolveModuleId(session, host);
  if (!childId) return fail('child_not_found', `找不到安裝件 "${child}"。`);
  if (!hostId) return fail('host_not_found', `找不到承接件 "${host}"。`);
  const isPinMate = fastener?.kind === 'pin';
  if (!isPinMate && (!Array.isArray(relations) || !relations.length)) return fail('invalid_relations', '請至少提供一組面關係 relations。');

  const draft = clone(session.work);
  const stockMm = Number(draft.fabrication?.cnc?.stockThicknessMm) || FABRICATION_DEFAULTS.cnc.stockThicknessMm;
  const exportSettings = draft.fabrication?.export || FABRICATION_DEFAULTS.export;
  const active = assemblyWork(draft.comps, draft.modules, { assemblyMembers: draft.assemblyMembers, params: draft.params });

  const pickPart = (modId, requested) => {
    const own = active.comps.filter(c => c.moduleId === modId);
    if (requested) {
      const hit = own.find(c => c.id === requested || c.name === requested);
      if (hit) return hit.id;
    }
    const plate = own.find(c => c.type === 'triangle' && c.standardBlank?.kind === 'plate');
    if (plate) return plate.id;
    const surfaces = buildMountSurfaces({ comps: active.comps, modules: active.modules, params: draft.params, moduleId: modId, exportSettings, thicknessMm: stockMm, drilling: true }).surfaces || [];
    return surfaces[0]?.compId || 'frame';
  };

  const resolvedHostPart = pickPart(hostId, hostPart);
  const resolvedChildPart = pickPart(childId, childPart);
  const faceRelations = isPinMate ? undefined : relations.map(normalizeRelationInput);
  const primaryMate = faceRelations ? (faceRelations.find(r => r.kind === 'mate') || faceRelations[0]) : null;
  const hostFace = explicitHostFace || primaryMate?.hostFaces?.[0] || 'top';
  const childFace = explicitChildFace || primaryMate?.childFaces?.[0] || 'bottom';
  const gap = isPinMate ? Number(explicitGap) || 0 : (primaryMate.kind === 'mate' && primaryMate.offsetMm >= 0 ? primaryMate.offsetMm : 0);

  const selection = {
    hostFace,
    childFace,
    alignU: 0,
    alignV: 0,
    offsetU,
    offsetV,
    gap,
    quarterTurns: Number.isInteger(quarterTurns) ? quarterTurns : 0,
    ...(Number.isFinite(Number(rotationDeg)) ? { rotationDeg: Number(rotationDeg) } : {}),
    ...(faceRelations ? { faceRelations } : {})
  };

  if (fastener) {
    if (fastener.kind === 'pin') {
      const hostComp = active.comps.find(c => c.id === resolvedHostPart);
      const childComp = active.comps.find(c => c.id === resolvedChildPart);
      const hostHoleId = typeof fastener.hostHole === 'string' && hostComp?.type === 'rack'
        ? fastener.hostHole
        : (resolveHole(hostComp, fastener.hostHole)?.id || fastener.hostHole);
      const childHoleId = resolveHole(childComp, fastener.childHole)?.id || fastener.childHole;
      if (!hostHoleId || !childHoleId) return fail('invalid_pin', '插銷接合需要有效的 hostHole 與 childHole。');
      selection.pin = {
        hostHole: hostHoleId,
        childHole: childHoleId,
        diameterMm: Number(fastener.diameterMm) || 3,
        locked: fastener.locked !== false
      };
    } else if (fastener.kind === 'tab-nut' || fastener.kind === 'tab-nut-m3') {
      const tabSettings = {
        ...TAB_NUT_DEFAULTS,
        contactMode: 'actual',
        ...(Number.isInteger(fastener.setCount) ? { setCount: fastener.setCount } : {}),
        ...(Number.isFinite(fastener.alongMm) ? { alongMm: fastener.alongMm } : {})
      };
      if (Array.isArray(fastener.peers) && fastener.peers.length) {
        tabSettings.peers = fastener.peers.map(p => {
          const pmId = resolveModuleId(session, p.module || p.moduleId);
          return {
            moduleId: pmId,
            partId: pickPart(pmId, p.part || p.partId),
            settings: {
              ...TAB_NUT_DEFAULTS,
              contactMode: 'actual',
              ...(Number.isInteger(p.setCount) ? { setCount: p.setCount } : {}),
              ...(Number.isFinite(p.alongMm) ? { alongMm: p.alongMm } : {})
            }
          };
        });
      }
      selection.fastener = tabSettings;
    } else if (fastener.kind === 'bracket') {
      selection.brackets = {
        enabled: true,
        childPart: resolvedChildPart,
        fitToEdge: true,
        offsets: fastener.offsets ?? {}
      };
    } else {
      return fail('invalid_fastener', `不支援的固定方式 "${fastener.kind}"，請用 tab-nut 或 bracket。`);
    }
  }

  const source = {
    comps: active.comps,
    modules: active.modules,
    topo: { params: draft.params, assemblyMembers: draft.assemblyMembers },
    params: draft.params,
    fabrication: draft.fabrication,
    exportSettings,
    stockMm,
    joint: draft.fabrication?.joint
  };
  const built = buildFaceCandidate(source, {
    childId,
    hostEndpoint: { moduleId: hostId, partId: resolvedHostPart },
    childEndpoint: { partId: resolvedChildPart },
    selection,
    reselect
  });
  if (!built.ok) {
    const v = built.validation ? { status: built.validation.status, checks: built.validation.checks } : null;
    return fail('mate_build_failed', built.reason, { validation: v });
  }
  const validated = await validateFaceCandidate(built, { theta: 0, motorAngles: {} });
  if (!validated.saveable) {
    const v = validated.validation ? { status: validated.validation.status, checks: validated.validation.checks, material: validated.validation.material } : null;
    return fail('mate_validation_failed', validated.reason || '組立候選未通過材料或固定核對。', { validation: v });
  }

  // Merge validated assembly work back into draft
  const updatedByMod = new Map(validated.work.modules.map(m => [m.id, m]));
  draft.modules = draft.modules.map(m => updatedByMod.get(m.id) || m);
  draft.params = { ...draft.params, ...validated.work.params };
  session.work = syncTopo(draft);

  return {
    ok: true,
    childId,
    hostId,
    fastener: fastener?.kind || null,
    materialStatus: validated.validation?.material?.status || 'unknown',
    findingsCount: validated.validation?.material?.findings?.length || 0
  };
}

export async function checkWork({ workId, checkExport = true, checkMaterial = true, checkPivotHardware = false, sampleAngles = [], cncDiameterMm } = {}) {
  const session = getSession(workId);
  if (!session) return fail('work_not_found', `找不到工作階段 ${workId}。`);
  const issues = [];
  const snap = buildSnapshotObject(session.work);

  // 1. Storage roundtrip (motor-part-v2 + blocks-envelope + normalizeSnapshot)
  let envelope, restored;
  try {
    const motorShaped = toMotorParts(snap);
    envelope = storedProject(motorShaped);
    await prepareMotorParts(envelope);
    const unwrapped = readStoredProject(envelope);
    restored = normalizeSnapshot(unwrapped);
    if (!restored) issues.push({ area: 'schema', severity: 'error', message: '正規化回讀失敗。' });
    // 超過設計數上限時，正規化會丟掉多出來的設計；零件還在、歸屬沒了。
    const lost = restored ? (snap.modules || []).filter(m => !restored.modules?.some(r => r.id === m.id)) : [];
    if (lost.length) issues.push({ area: 'schema', severity: 'error', message: `設計數超過上限 ${snap.modules.length - lost.length} 個，存檔會遺失：${lost.map(m => m.name || m.id).join('、')}。` });
  } catch (e) {
    issues.push({ area: 'schema', severity: 'error', message: `封裝／正規化失敗：${e.message}` });
  }

  // 2. Share codec roundtrip
  let shareOk = false;
  if (restored) {
    try {
      const encoded = encodeSnapshot(toSnapshot(restored.comps, restored, restored.counter, restored));
      const decoded = normalizeSnapshot(decodeShareString(encoded));
      shareOk = !!decoded && decoded.comps.length === restored.comps.length;
      if (!shareOk) issues.push({ area: 'share', severity: 'error', message: '分享編解碼往返不一致。' });
    } catch (e) {
      issues.push({ area: 'share', severity: 'error', message: `分享編解碼失敗：${e.message}` });
    }
  }

  // 3. DOF & Motion sweep
  const motionReport = { initialValid: false, motors: [] };
  const s = restored || snap;
  try {
    const compiled = compileTopology(s.comps, { params: s.params }, new Set());
    const asm = compileAssembly(s.comps, s.modules, { params: s.params });
    const pose0 = solveAssembly(asm, { thetaDeg: 0 });
    const issue0 = motionPoseIssue(s.comps, pose0);
    motionReport.initialValid = !issue0;
    if (issue0) {
      motionReport.initialIssue = issue0;
      issues.push({ area: 'motion', severity: 'error', code: issue0.code, message: issue0.message || `初始姿態失敗：${issue0.code}` });
    }
    const motorIds = new Set();
    for (const c of s.comps) {
      for (const o of [c, c.p1, c.p2, c.p3]) {
        if (o?.physicalMotor) motorIds.add(String(o.physicalMotor));
      }
    }
    for (const mid of motorIds) {
      const frozen = Object.fromEntries([...motorIds].map(id => [id, 0]));
      const drive = s.comps.find(c => c.motorType === 'mg995' && String(c.physicalMotor || c.p1?.physicalMotor) === mid);
      const solve = p => solveAssembly(asm, p);
      const plan = drive
        ? { mode: 'rock', lo: Math.min(drive.servoStart, drive.servoEnd), hi: Math.max(drive.servoStart, drive.servoEnd) }
        : planMotion(compiled, { params: s.params }, 0, pose0.points, { active: mid, frozen }, solve);
      const range = inspectMotionRange({
        comps: s.comps,
        theta: 0,
        plan,
        solveAt: (thetaDeg, _prevPoints) => solve({ thetaDeg, _prevPoints, motorAngles: { ...frozen, [mid]: thetaDeg } })
      });
      motionReport.motors.push({ motor: mid, mode: plan.mode, lo: plan.lo, hi: plan.hi, ok: range.ok, ...(range.ok ? {} : { reason: range.reason || range.message }) });
      if (!range.ok) {
        issues.push({ area: 'motion', severity: 'error', motor: mid, message: `馬達 M${mid} 行程檢查未通過：${range.reason || range.message || JSON.stringify(range)}` });
      }
    }
  } catch (e) {
    issues.push({ area: 'motion', severity: 'error', message: `運動求解例外：${e.message}` });
  }

  // 4. Strict actuator plate machining check
  const machiningReport = { ok: true, message: null };
  try {
    const strict = planActuatorPlateHoles({ comps: s.comps, params: s.params, modules: s.modules, fabrication: s.fabrication || FABRICATION_DEFAULTS }, { assembly: false });
    machiningReport.ok = strict.ok;
    if (!strict.ok) {
      machiningReport.message = strict.message;
      issues.push({ area: 'machining', severity: 'error', message: strict.message });
    }
  } catch (e) {
    machiningReport.ok = false;
    machiningReport.message = e.message;
    issues.push({ area: 'machining', severity: 'error', message: `板材安裝核對例外：${e.message}` });
  }

  // 5. 3D material interference check (single pose + optional sampled poses)
  const materialReport = { checked: false, status: 'skipped', findings: [], notChecked: [] };
  if (checkMaterial && s.comps.length) {
    try {
      const active = assemblyWork(s.comps, s.modules, { assemblyMembers: s.assemblyMembers, params: s.params });
      // 還沒進組立的設計各自獨立，座標重疊不代表相撞：逐個設計檢查。
      const known = new Set(s.modules.map(m => m.id)), own = id => s.comps.filter(c => id === '#root' ? !known.has(c.moduleId) : c.moduleId === id);
      const scopes = active.comps.length ? [active] : [{ comps: own('#root'), modules: [] }, ...s.modules.map(m => ({ comps: own(m.id), modules: [{ ...m, mount: null }] }))].filter(x => x.comps.length);
      const works = scopes.map(scope => ({
        comps: scope.comps,
        modules: scope.modules,
        topo: { params: s.params, ...(active.comps.length ? { assemblyMembers: s.assemblyMembers } : {}) },
        params: s.params,
        fabrication: s.fabrication || FABRICATION_DEFAULTS,
        exportSettings: (s.fabrication || FABRICATION_DEFAULTS).export,
        stockMm: Number((s.fabrication || FABRICATION_DEFAULTS).cnc?.stockThicknessMm) || 3,
        joint: (s.fabrication || FABRICATION_DEFAULTS).joint
      }));
      const { checkMaterialInterference } = await import('../js/blocks/material-interference.js');
      const { motorCollisionParts } = await import('../js/blocks3d/motor-collision.js');
      const { withPivotHardware } = await import('../js/blocks3d/pivot-hardware.js');
      const poses = [0, ...sampleAngles].filter((v, i, a) => Number.isFinite(v) && a.indexOf(v) === i);
      materialReport.posesChecked = 0;
      const covered = new Set();
      for (const workForScene of works) for (const theta of poses) {
        const scene = faceCandidateModel({ work: workForScene }, { theta, motorAngles: {} });
        if (!scene?.solveValidity?.valid) {
          issues.push({ area: 'material', severity: 'warn', theta, message: '姿態解不出來，零件互撞沒有檢查。' });
          if (materialReport.status !== 'fail') materialReport.status = 'unchecked';
          continue;
        }
        materialReport.checked = true;
        materialReport.posesChecked++;
        // 沒接上主組立的設計不在這次互撞檢查裡，要說出來。
        const seen = new Set([...(scene.model.materialParts || []), ...(scene.model.collisionParts || [])].map(q => String(q.partId).split('/')[0]));
        const designOf = c => s.modules.find(m => m.id === c.moduleId)?.name || '主設計';
        for (const c of s.comps) if (seen.has(c.id)) covered.add(designOf(c));
        materialReport.notChecked = [...new Set(s.comps.filter(c => c.type !== 'motor' && c.type !== 'anchor').map(designOf))].filter(name => !covered.has(name));
        if (materialReport.status === 'skipped') materialReport.status = 'pass';
        const decorated = checkPivotHardware ? withPivotHardware(scene.model) : scene.model;
        const existingCols = new Set((decorated.collisionParts || []).map(p => p.partId));
        const collisionParts = [...(decorated.collisionParts || []), ...motorCollisionParts(decorated, workForScene.fabrication).filter(p => !existingCols.has(p.partId))];
        const mat = checkMaterialInterference({ ...decorated, collisionParts, poseRevision: String(theta) });
        if (mat.status === 'fail') {
          materialReport.status = 'fail';
          for (const f of mat.findings || []) {
            const parts = f.parts || f.partIds;
            const nameOf = id => { const c = s.comps.find(q => q.id === String(id).split('/')[0]); return c?.name || s.modules.find(m => m.id === c?.moduleId)?.name || String(id); };
            const message = f.message || `「${(parts || []).map(nameOf).join('」和「')}」互撞`;
            materialReport.findings.push({ theta, kind: f.kind || f.reason, parts, message, point: f.point || f.position });
            issues.push({ area: 'material', severity: 'error', theta, parts, message });
          }
        }
      }
      if (!materialReport.posesChecked) {
        materialReport.status = 'not_checked';
        issues.push({ area: 'material', severity: 'error', message: '沒有任何姿態完成 3D 材料干涉檢查。' });
      }
    } catch (e) {
      materialReport.status = 'error';
      issues.push({ area: 'material', severity: 'warn', message: `3D 材料干涉檢查失敗：${e.message}` });
    }
  }

  // 6. SVG & DXF export check
  const fabrication = s.fabrication || clone(FABRICATION_DEFAULTS);
  const toolDiameterMm = Number(cncDiameterMm ?? fabrication.cnc?.toolDiameterMm ?? FABRICATION_DEFAULTS.cnc.toolDiameterMm);
  machiningReport.cnc = { toolDiameterMm, checked: false, warnings: [] };
  const exportReport = { checked: false, svg: null, dxf: null };
  if (checkExport && s.comps.length) {
    exportReport.checked = true;
    const scope = s.assemblyMembers?.length ? 'assembly' : 'design';
    const focus = s.modules?.find(m => !m.designInstance)?.id || '#root';
    const exportSource = { ...s, topo: s, fabrication: { ...fabrication, cnc: { ...fabrication.cnc, toolDiameterMm } }, exportSettings: (s.fabrication || FABRICATION_DEFAULTS).export };
    for (const fmt of ['svg', 'dxf']) {
      try {
        const out = prepareScopedExport(exportSource, { scope, focus }, fmt);
        const bad = out.files.some(f => !f.text || /(NaN|Infinity)/.test(f.text));
        if (!machiningReport.cnc.checked) machiningReport.cnc = { toolDiameterMm, checked: true, warnings: readableParts(out.cncWarnings || [], s) };
        exportReport[fmt] = { ok: !bad && out.files.length > 0, fileCount: out.files.length, files: out.files.map(f => f.name), notices: out.notices || [] };
        if (bad || !out.files.length) issues.push({ area: 'export', severity: 'error', format: fmt, message: `${fmt.toUpperCase()} 匯出異常或無有效板件。` });
      } catch (e) {
        exportReport[fmt] = { ok: false, error: e.message };
        issues.push({ area: 'export', severity: 'error', format: fmt, message: `${fmt.toUpperCase()} 匯出被拒：${e.message}` });
      }
    }
  }

  // 板件傢俱另逐片試排刀具路徑（榫齒避空、槽寬），寫出不可行的原因。
  const panels = s.comps.filter(c => c.boxPanel);
  if (checkExport && panels.length) {
    try {
      const data = faceFileExportData({ ...s, topo: s, fabrication, exportSettings: fabrication.export }, { theta: 0 });
      const reasons = [];
      for (const c of panels) {
        const name = s.modules.find(m => m.id === c.moduleId)?.name || c.name || '板件';
        try {
          checkBoxTools([c], toolDiameterMm);
          boxToolPath(c.boxPanel, tabNutPartGeometry(data.extras, c, { local: true }).outlines[0], toolDiameterMm);
        } catch (e) { reasons.push(`${name}：${e.message}`); }
      }
      machiningReport.cnc = { toolDiameterMm, checked: true, warnings: [...reasons, ...machiningReport.cnc.warnings] };
    } catch (e) {
      machiningReport.cnc.warnings.push(`板件刀具路徑未檢查：${e.message}`);
    }
  }

  const dof = analyzeDof(s.comps, s.params);
  const hasError = issues.some(i => i.severity === 'error');
  return {
    ok: !hasError,
    workId,
    dof: { mobility: dof.dof, label: dof.label || null },
    shareRoundtrip: shareOk,
    motion: motionReport,
    machining: machiningReport,
    material: materialReport,
    export: exportReport,
    issues
  };
}

export function saveWork({ workId, outPath } = {}) {
  const session = getSession(workId);
  if (!session) return fail('work_not_found', `找不到工作階段 ${workId}。`);
  const snap = buildSnapshotObject(session.work);
  const payload = storedProject(toMotorParts(snap));
  const text = JSON.stringify(payload, null, 2);
  if (outPath) {
    const abs = resolve(outPath);
    mkdirSync(dirname(abs), { recursive: true });
    writeFileSync(abs, text + '\n', 'utf8');
    return { ok: true, workId, outPath: abs, bytes: Buffer.byteLength(text), requires: payload.requires || [] };
  }
  return { ok: true, workId, payload, bytes: Buffer.byteLength(text), requires: payload.requires || [] };
}

export async function buildRecipe({ recipe, outPath, check = true } = {}) {
  if (!recipe || typeof recipe !== 'object') return fail('invalid_recipe', '請提供有效的配方物件。');
  const created = createWork({ name: recipe.name || '配方作品', thicknessMm: recipe.thicknessMm ?? 3, cableNotch: recipe.cableNotch });
  const { workId } = created;
  const log = [];

  for (const [designName, spec] of Object.entries(recipe.designs || {})) {
    for (const p of spec.parts || []) {
      const r = addPart({ workId, design: designName, ...p });
      if (!r.ok) return { ...r, step: { design: designName, part: p }, workId, log };
      log.push({ op: 'add_part', design: designName, partId: r.partId, alias: r.alias });
    }
    const install = after => {
      for (const { afterPins, ...m } of spec.motors || []) {
        if (!!afterPins !== after) continue;
        const r = mountMotor({ workId, design: designName, ...m });
        if (!r.ok) return { ...r, step: { design: designName, motor: m }, workId, log };
        log.push({ op: 'mount_motor', design: designName, motor: r.motor, outputId: r.outputId });
      }
    };
    const before = install(false);
    if (before) return before;
    for (const pin of spec.pins || []) {
      const req = Array.isArray(pin)
        ? { partA: pin[0], holeA: pin[1], partB: pin[2], holeB: pin[3], ...(pin[4] || {}) }
        : pin;
      const r = insertPin({ workId, design: designName, ...req });
      if (!r.ok) return { ...r, step: { design: designName, pin }, workId, log };
      log.push({ op: 'insert_pin', design: designName, jointId: r.jointId, locked: r.locked });
    }
    // 裝在活動零件上的馬達（afterPins）要等閉環插銷接好才安裝。
    const late = install(true);
    if (late) return late;
  }

  for (const step of recipe.assembly || []) {
    if (step.place) {
      const r = placeDesign({ workId, design: step.place, as: step.as, plane: step.plane || 'xy' });
      if (!r.ok) return { ...r, step, workId, log };
      log.push({ op: 'place_design', placedId: r.placedId, alias: r.alias, plane: r.plane });
    } else if (step.mate) {
      const r = await mateDesigns({
        workId,
        child: step.mate,
        host: step.to || step.host,
        childPart: step.childPart,
        hostPart: step.hostPart,
        relations: step.relations,
        hostFace: step.hostFace,
        childFace: step.childFace,
        gap: step.gap,
        quarterTurns: step.quarterTurns,
        rotationDeg: step.rotationDeg,
        offsetU: step.offsetU, offsetV: step.offsetV,
        fastener: step.fastener
      });
      if (!r.ok) return { ...r, step, workId, log };
      log.push({ op: 'mate_designs', childId: r.childId, hostId: r.hostId, fastener: r.fastener });
    }
  }

  if (recipe.axles) {
    const session = getSession(workId);
    session.work.modules = clone(session.work.modules);
    for (const [owner, rows] of Object.entries(recipe.axles)) {
      const mod = session.work.modules.find(m => m.id === resolveModuleId(session, owner));
      const site = ([design, part, x, y]) => [resolveComp(session, design, part)?.id, x, y];
      const {normalizeAxles} = await import('../js/blocks/assembly-pin-contract.js');
      const axles = normalizeAxles(rows.map(([a,b,locked,gap=0]) => ({a:site(a),b:site(b),locked,gap})));
      if (!axles || !mod?.mount?.face) return fail('invalid_axles', '找不到轉軸接合板件');
      mod.mount.face.selection.axles = axles;
    }
    await prepareMotorParts(session.work);
  }
  const checkResult = check ? await checkWork({ workId, sampleAngles: recipe.sampleAngles || [] }) : null;
  const saved = outPath ? saveWork({ workId, outPath }) : null;
  return {
    ok: checkResult ? checkResult.ok : true,
    workId,
    summary: inspectWork({ workId }),
    log,
    check: checkResult,
    saved
  };
}

/** 由外框需求產生櫃體或開口盒。與畫面「由外框開始」共用格式、檢查與生成。 */
export async function makeCabinet({ workId, brief, outPath } = {}) {
  const B = '../js/plugins/box-maker/';
  const [{ readBrief, briefClears, briefWidths }, G, { planBoxChange }, { boxesInWork }] = await Promise.all([import(`${B}shell-brief.js`), import(`${B}shell-generator.js`), import(`${B}box-operations.js`), import(`${B}box-generator.js`)]);
  const read = readBrief(brief);
  if (!read.ok) return fail('invalid_brief', read.errors.join('；'), { errors: read.errors });
  const missing = ['widthMm', 'depthMm', 'heightMm', 'open'].filter(k => read.brief[k] === undefined);
  if (missing.length) return fail('brief_incomplete', `缺少 ${missing.join('、')}，不代為猜測。`, { missing });
  const session = workId ? getSession(workId) : null;
  if (workId && !session) return fail('work_not_found', `找不到工作階段 ${workId}。`);
  const outer = { ...G.SHELL_DEFAULTS, ...read.brief }, shape = G.shellShape(read.brief.open), layers = read.brief.layers || [{ use: 'open' }];
  const source = session ? { ...session.work } : { comps: [], modules: [], params: { theta: 0 }, counter: 0, assemblyMembers: [], fabrication: freshFabrication({ thicknessMm: outer.thicknessMm }) };
  let plan;
  if (shape.kind === 'box') plan = await planBoxChange(source, G.shellBox(outer));
  else {
    const split = briefClears(outer, shape, layers);
    if (!split.ok) return fail('invalid_brief', split.errors.join('；'), { errors: split.errors });
    const wide = briefWidths(outer, layers);
    if (!wide.ok) return fail('invalid_brief', wide.errors.join('；'), { errors: wide.errors });
    const settings = G.shellSettings(outer, shape, split.clears, wide.cols), bad = G.shellProblem(settings);
    plan = bad ? { ok: false, reason: bad } : await G.planShell(source, settings, layers.map(l => ({ cols: (l.cols || [l]).map(c => ({ use: c.use })) })));
  }
  if (!plan.ok) return fail('cannot_build', plan.reason);
  const target = session || getSession(createWork({ name: `${shape.name}`, thicknessMm: outer.thicknessMm }).workId);
  const before = session ? clone(session.work) : null;
  target.work = syncTopo({ ...target.work, comps: plan.work.comps, modules: plan.work.modules, params: plan.work.params, counter: plan.work.counter, assemblyMembers: [...new Set([...(target.work.assemblyMembers || []), ...plan.work.modules.filter(m => !source.modules.some(o => o.id === m.id)).map(m => m.id)])] });
  reindexSession(target);
  if (before) session.undoStack.push({ before, appliedRevision: workRevision(target.work) });
  const cells = shape.kind === 'box' ? [] : G.shellCells(target.work, plan.rootPart);
  const saved = outPath ? saveWork({ workId: target.workId, outPath }) : null;
  return { ok: true, workId: target.workId, rootPart: plan.rootPart, shape: shape.name, outerMm: { width: outer.widthMm, depth: outer.depthMm, height: outer.heightMm }, thicknessMm: outer.thicknessMm,
    panels: plan.work.modules.length - source.modules.length, layers: cells.map((c, i) => ({ layer: i + 1, clearMm: c.clearMm, ...(c.cols.length === 1 ? { use: c.use, ...(c.boxId ? { drawerOuterMm: drawerSize(target.work, c.boxId) } : {}) } : { cols: c.cols.map(v => ({ use: v.use, widthMm: v.widthMm, ...(v.boxId ? { drawerOuterMm: drawerSize(target.work, v.boxId) } : {}) })) }) })), drawers: boxesInWork(target.work).length,
    verified: '幾何與整組干涉；配合鬆緊、防脫與承重未驗', saved };
}
function drawerSize(work, boxId) {
  const s = work.comps.find(c => c.id === boxId).boxPanel.settings, t = s.thicknessMm;
  return { width: s.lengthMm + 2 * t, depth: s.widthMm + 2 * t, height: s.heightMm + t };
}

export function listModules() {
  return { ok: true, ...listStandardModules() };
}

export async function inspectModule({ workId, moduleId, includeGeometry = false, includeEnvelope = false, includeFabrication = false, pose } = {}) {
  if (workId !== undefined && workId !== null && workId !== '') {
    const session = getSession(workId);
    if (!session) return fail('work_not_found', `找不到工作階段 ${workId}。`);
    const resolvedId = resolveModuleId(session, moduleId);
    if (!resolvedId) return fail('module_not_found', `找不到模組 "${moduleId}"。`, { workId });
    return inspectModuleInstance(session.work, resolvedId, { includeGeometry, includeEnvelope, includeFabrication, pose });
  }
  await ensureBuiltinModulesLoaded();
  return inspectCatalogModule(moduleId, { includeGeometry, includeEnvelope, includeFabrication, pose });
}

export async function suggestModulesForGoal({ workId, goal = {}, limit = 5 } = {}) {
  await ensureBuiltinModulesLoaded();
  let session = null;
  if (workId !== undefined && workId !== null && workId !== '') {
    session = getSession(workId);
    if (!session) return fail('work_not_found', `找不到工作階段 ${workId}。`);
  }
  return suggestModules(goal, { work: session?.work || null, limit });
}

export async function proposeComposition({ workId, includeWork = false, ...request } = {}) {
  const session = getSession(workId);
  if (!session) return fail('work_not_found', `找不到工作階段 ${workId}。`);
  await ensureBuiltinModulesLoaded();

  const hostModuleId = request.hostModuleId
    ? (resolveModuleId(session, request.hostModuleId) || request.hostModuleId)
    : request.hostModuleId;
  const chassisId = request.chassisId
    ? (resolveModuleId(session, request.chassisId) || request.chassisId)
    : request.chassisId;

  const res = await proposeModuleComposition(session.work, { ...request, hostModuleId, chassisId });
  if (res.canApply) {
    const proposalId = `prop_${++proposalSeq}`;
    session.proposals.set(proposalId, res);
    const out = { ...res, proposalId, workId };
    if (!includeWork) {
      delete out.candidateWork;
      delete out.positionedWork;
    }
    return out;
  }
  const out = { ...res, workId };
  if (!includeWork) {
    delete out.candidateWork;
    delete out.positionedWork;
  }
  return out;
}

export function applyComposition({ workId, proposalId } = {}) {
  const session = getSession(workId);
  if (!session) return fail('work_not_found', `找不到工作階段 ${workId}。`);
  const proposal = session.proposals.get(proposalId);
  if (!proposal) return fail('proposal_not_found', `找不到候選方案 ${proposalId}。`, { workId });

  const applied = applyModuleComposition(session.work, proposal, { undoStack: session.undoStack });
  if (!applied.ok) {
    return { ok: false, code: applied.code, message: applied.reason, workId };
  }
  session.work = syncTopo(applied.work);
  reindexSession(session);
  session.proposals.delete(proposalId);
  return {
    ok: true,
    workId,
    addedModuleId: applied.addedModuleId,
    addedMemberIds: applied.addedMemberIds,
    undoDepth: session.undoStack.length,
    summary: inspectWork({ workId })
  };
}

export function undoWork({ workId } = {}) {
  const session = getSession(workId);
  if (!session) return fail('work_not_found', `找不到工作階段 ${workId}。`);
  const restored = undoModuleComposition(session.undoStack, session.work);
  if (!restored.ok) {
    return { ok: false, code: restored.code, message: restored.reason, workId };
  }
  session.work = syncTopo(restored.work);
  reindexSession(session);
  return {
    ok: true,
    workId,
    remainingUndo: restored.remainingUndo,
    summary: inspectWork({ workId })
  };
}

// ============================================================================
// 板件作品（整理盒／堆疊盒／抽屜櫃／工具架）
// ============================================================================

// 加工訊息裡的內部零件名換成看得懂的名字。
function readableParts(messages, work) {
  const names = new Map();
  for (const m of work.modules || []) names.set(`${m.id}-frame`, `${m.name || '設計'}的底板`);
  names.set('frame', partLabel('frame', work.comps, work.modules));
  for (const c of work.comps) {
    const mod = (work.modules || []).find(m => m.id === c.moduleId);
    const alone = mod && work.comps.filter(o => o.moduleId === mod.id).length === 1;
    names.set(c.id, c.name || (alone ? mod.name : null) || partDisplayName(work.comps, c.id));
  }
  return messages.map(text => {
    const hit = [...names.keys()].sort((a, b) => b.length - a.length).find(n => text.startsWith(`${n}（`));
    return hit ? names.get(hit) + text.slice(hit.length) : text;
  });
}

const PANEL_KINDS = ['organizer', ...PRODUCTS.map(p => p.kind)];
const BOX_FIELDS = [['lengthMm', '內長'], ['widthMm', '內寬'], ['heightMm', '內高'], ['thicknessMm', '板厚'], ['clearanceMm', '配合總間隙']];

export function panelProductFields() {
  return [{
    kind: 'organizer', name: '整理盒',
    fields: BOX_FIELDS.map(([key, label]) => ({ key, label, unit: 'mm', min: BOX_BOUNDS[key][0], max: BOX_BOUNDS[key][1], default: FINGER_BOX_DEFAULTS[key] })),
    options: `jointKind "finger"（指接榫，預設）或 "m3"（螺絲卡榫，間隙預設 ${BOX_DEFAULTS.clearanceMm}、耳緣 flangeMm ${BOX_DEFAULTS.flangeMm}、每邊 jointsPerEdge "auto"）；panels {front,back,left,right,lid}；divider {x,y,thicknessMm,clearanceMm,endGapMm,topGapMm}（僅指接榫）`
  }, ...PRODUCTS.map(p => ({
    kind: p.kind, name: p.name,
    fields: p.fields.map(f => ({ key: f.key, label: f.label, group: f.group, unit: f.key === 'toolCount' ? '個' : 'mm', min: f.min, max: f.max, default: p.defaults[f.key] }))
  }))];
}
export function panelSettingsHelp() {
  return panelProductFields().map(p => `【${p.kind} ${p.name}】` + p.fields.map(f => `${f.key}=${f.label}(${f.unit} ${f.min}–${f.max}，預設 ${f.default})`).join('、') + (p.options ? `；${p.options}` : '')).join('\n');
}

const panelSource = work => ({
  ...clone(work), topo: undefined,
  stockMm: Number(work.fabrication?.cnc?.stockThicknessMm) || 3,
  exportSettings: work.fabrication?.export || { holeDiameterMm: 3.4 }
});

function panelsInWork(work) {
  const source = panelSource(work), name = c => work.modules.find(m => m.id === c.moduleId)?.name || c.id;
  const out = [];
  for (const c of work.comps) {
    if (c.boxPanel?.product) {
      const info = productAt(source, c.id);
      out.push({ kind: c.boxPanel.product.kind, part: c.id, name: name(c), settings: info?.settings || c.boxPanel.product.settings, complete: !!info?.complete, ...(info?.reason ? { reason: info.reason } : {}) });
    } else if (c.boxPanel?.role === 'base' && c.boxPanel.rootPart === c.id) {
      const drawer = drawerState(source, c.id);
      out.push({ kind: 'organizer', part: c.id, name: name(c), settings: c.boxPanel.settings,
        ...(drawer ? { drawer: { cabinet: drawer.cabinetRoot, level: drawer.level, openMm: drawer.open, maxOpenMm: drawer.max } } : {}) });
    }
  }
  return out;
}

export function listPanelProducts({ workId } = {}) {
  if (!workId) return { ok: true, kinds: panelProductFields() };
  const session = getSession(workId);
  if (!session) return fail('work_not_found', `找不到工作階段 ${workId}。`);
  return { ok: true, workId, kinds: panelProductFields(), inWork: panelsInWork(session.work) };
}

function adoptPanelWork(session, next) {
  const { comps, modules, params, counter, assemblyMembers } = next;
  session.work = syncTopo({ ...session.work, comps, modules, params, counter, topo: undefined, ...(assemblyMembers ? { assemblyMembers } : {}) });
  reindexSession(session);
}
const panelPart = (work, ref) => work.comps.find(c => c.boxPanel && (c.id === ref || c.name === ref))
  || work.comps.find(c => c.boxPanel && work.modules.find(m => m.id === c.moduleId)?.name === ref);

export async function panelProduct({ workId, kind, settings = {}, part } = {}) {
  const session = getSession(workId);
  if (!session) return fail('work_not_found', `找不到工作階段 ${workId}。`);
  const source = panelSource(session.work);
  let comp = null;
  if (part !== undefined && part !== '') {
    comp = panelPart(session.work, part);
    if (!comp) return fail('part_not_found', `找不到板件 "${part}"。`);
  }
  const unknown = Object.keys(settings).filter(k => {
    const target = kind || (comp && (productAt(source, comp.id)?.kind || 'organizer'));
    if (target === 'organizer') return !(k in BOX_DEFAULTS || ['jointKind', 'fingerSegments', 'divider'].includes(k));
    const product = PRODUCTS.find(p => p.kind === target);
    return product && !(k in product.defaults);
  });
  if (unknown.length) return fail('unknown_setting', `未知的設定：${unknown.join('、')}。`);

  const product = comp && productAt(source, comp.id);
  let result;
  if (kind === 'organizer' || (!kind && comp && !product) || (!kind && !comp)) {
    if (!kind && !comp) return fail('invalid_kind', `請指定 kind：${PANEL_KINDS.join(' / ')}。`);
    const rootPart = comp?.boxPanel.rootPart || null;
    const prior = rootPart && session.work.comps.find(c => c.id === rootPart)?.boxPanel?.settings;
    const base = prior || (settings.jointKind === 'm3' ? BOX_DEFAULTS : FINGER_BOX_DEFAULTS);
    const merged = { ...base, ...settings, ...(base.panels ? { panels: { ...base.panels, ...settings.panels } } : {}) };
    if (merged.jointKind === 'm3') delete merged.jointKind;
    result = await planBoxChange(source, merged, { rootPart });
  } else {
    if (kind && !PANEL_KINDS.includes(kind)) return fail('invalid_kind', `不支援的作品種類 "${kind}"。`);
    result = await planProductChange(source, settings, { kind, rootPart: product ? product.root : null });
  }
  if (!result.ok) return fail('panel_failed', result.reason);
  adoptPanelWork(session, result.work);
  return { ok: true, workId, part: result.rootPart, moduleId: result.rootModule, parts: panelsInWork(session.work) };
}

export function setDrawer({ workId, part, open } = {}) {
  const session = getSession(workId);
  if (!session) return fail('work_not_found', `找不到工作階段 ${workId}。`);
  const comp = panelPart(session.work, part);
  if (!comp) return fail('part_not_found', `找不到抽屜 "${part}"。`);
  const result = setDrawerOpen(panelSource(session.work), { boxRoot: comp.boxPanel.rootPart, open: Number(open) });
  if (!result.ok) return fail('drawer_failed', result.reason);
  adoptPanelWork(session, result.work);
  return { ok: true, workId, parts: panelsInWork(session.work) };
}

// ============================================================================
// 畫布（本機橋接）：AI 只能讀取與提案；套用只在網頁上由使用者按下。
// ============================================================================

let bridge = null;
const TITLE_MAX = 80, REASON_MAX = 600;
export const UNVERIFIED = Object.freeze(['實物配合', '承載', '磨耗']);

export async function closeCanvas() {
  const open = bridge;
  bridge = null;
  if (open) await (await open).close();
}
export async function openCanvas() {
  bridge ||= createLiveBridge().catch(error => { bridge = null; throw error; });
  const live = await bridge;
  return { ok: true, url: live.url, connected: live.connected(),
    message: live.connected() ? '畫面已連上。' : '請使用者用瀏覽器開啟這個網址。' };
}

async function normalized(raw) {
  const copy = clone(raw);
  await prepareMotorParts(copy);
  return normalizeSnapshot(copy);
}
const proposedSnapshot = session => storedProject(toMotorParts({ ...buildSnapshotObject(session.work), ...session.live?.extra }));

export async function readCanvas() {
  if (!bridge) return fail('canvas_not_open', '請先呼叫 open_canvas。');
  const read = await (await bridge).requestCanvas();
  if (!read.ok) return read;
  const loaded = await loadWork({ json: clone(read.snapshot) });
  if (!loaded.ok) return loaded;
  const session = getSession(loaded.workId), base = await normalized(read.snapshot);
  const extra = Object.fromEntries(['dimensions', 'loads', 'gravity', 'lessonSequence', 'hydraulicSequence'].filter(k => base?.[k] !== undefined).map(k => [k, base[k]]));
  session.live = { base: read.snapshot, extra };
  session.live.initial = workKey(await normalized(proposedSnapshot(session)));
  const { comps, modules } = session.work, ids = new Set(modules.map(m => m.id));
  const selected = read.selection.map(id => {
    const c = comps.find(q => q.id === id) || comps.find(q => pointKeysFor(q).some(k => q[k]?.id === id));
    return c && { selected: id, partId: c.id, name: c.name || modules.find(m => m.id === c.moduleId)?.name || partDisplayName(comps, c.id) };
  }).filter(Boolean);
  return {
    ok: true,
    workId: loaded.workId,
    summary: loaded.summary,
    rootParts: comps.filter(c => !ids.has(c.moduleId)).map(c => ({ id: c.id, type: c.type, name: c.name || c.id })),
    panelProducts: panelsInWork(session.work),
    selected
  };
}

/** 使用者作品原本就有的問題不算在提案頭上，只提醒。 */
async function existingErrors(base) {
  const loaded = await loadWork({ json: clone(base) });
  if (!loaded.ok) return new Set();
  try { return new Set(checkSummary(await checkWork({ workId: loaded.workId, checkExport: false })).errors); }
  finally { sessions.delete(loaded.workId); }
}

function checkSummary(check, existing = new Set()) {
  const blocking = i => i.severity === 'error' && !['machining', 'export'].includes(i.area) || ['error', 'unchecked'].includes(check.material.status) && i.area === 'material';
  const list = messages => { const all = [...new Set(messages)]; return all.length > 30 ? [...all.slice(0, 30), `另有 ${all.length - 30} 項`] : all; };
  const found = check.issues.filter(blocking).map(i => i.message);
  const errors = list(found.filter(m => !existing.has(m)));
  return {
    applicable: errors.length === 0,
    errors,
    warnings: list([...(check.material.notChecked.length ? [`沒接上組立，未檢查互撞：${check.material.notChecked.join('、')}`] : []), ...found.filter(m => existing.has(m)).map(m => `原本就有：${m}`), ...check.issues.filter(i => !blocking(i)).map(i => i.message), ...check.machining.cnc.warnings]),
    cncDiameterMm: check.machining.cnc.toolDiameterMm,
    unverified: [...UNVERIFIED]
  };
}

export async function proposeToCanvas({ workId, title, reason = '' } = {}) {
  if (!bridge) return fail('canvas_not_open', '請先呼叫 open_canvas。');
  const session = getSession(workId);
  if (!session) return fail('work_not_found', `找不到工作階段 ${workId}。`);
  if (typeof title !== 'string' || !title.trim()) return fail('invalid_title', '請提供簡短標題。');
  if (title.length > TITLE_MAX || String(reason).length > REASON_MAX) return fail('text_too_long', `標題最多 ${TITLE_MAX} 字、說明最多 ${REASON_MAX} 字。`);
  if (!session.live && !session.blank) return fail('read_canvas_first', '請先 read_canvas，再修改回傳的 workId。');
  const live = await bridge;
  const canvas = live.connected() ? await live.requestCanvas() : null;
  if (canvas && !canvas.ok) return canvas;
  let base;
  if (session.live) {
    base = session.live.base;
    if (canvas && workKey(await normalized(canvas.snapshot)) !== workKey(await normalized(base))) return fail('stale_canvas', '使用者在你讀取後改過作品。請重新 read_canvas。');
  } else {
    if (!canvas) return fail('canvas_timeout', NOT_CONNECTED);
    const current = await normalized(canvas.snapshot);
    if (!current) return fail('normalize_failed', '目前畫布的內容無法讀取，請使用者重新整理網頁。');
    if (current.comps.length || current.modules?.length) return fail('read_canvas_first', '畫布上已有作品，請先 read_canvas，再修改回傳的 workId。');
    base = canvas.snapshot;
    // 空白畫布：沿用使用者的加工設定，只帶入 create_work 指定的板厚與缺口。
    if (current.fabrication) {
      const own = session.work.fabrication, next = clone(current.fabrication);
      next.cnc = { ...next.cnc, stockThicknessMm: own.cnc.stockThicknessMm };
      if (session.blank.cableNotch) next.mg995Mount = { ...next.mg995Mount, ...own.mg995Mount };
      session.work.fabrication = next;
    }
  }
  const work = proposedSnapshot(session);
  const before = await normalized(base), after = await normalized(work);
  if (!after) return fail('normalize_failed', '提案無法正規化。');
  const unchanged = session.live ? workKey(after) === session.live.initial : !after.comps.length;
  const changes = unchanged ? [] : diffWorks(before, after);
  if (!changes.length) return fail('no_change', '草稿和畫布上的作品沒有差別，沒有送出。');
  const check = checkSummary(await checkWork({ workId }), session.live ? await existingErrors(base) : undefined);
  const proposalId = live.propose({ title: title.trim(), reason: String(reason), base, work, check });
  return { ok: true, proposalId, status: 'waiting', connected: live.connected(), changes, check,
    message: '已送到畫面。只有使用者能套用；用 proposal_status 查看結果。' };
}

export async function proposalStatus({ proposalId, waitSeconds = 0 } = {}) {
  if (!bridge) return fail('canvas_not_open', '請先呼叫 open_canvas。');
  const wait = Math.min(60, Math.max(0, Number(waitSeconds) || 0));
  const result = await (await bridge).status(proposalId, wait * 1000);
  return result.status === 'stale' ? { ...result, message: '使用者改過作品，提案已過期。請重新 read_canvas。' } : result;
}

export const TOOL_HANDLERS = {
  open_canvas: openCanvas,
  read_canvas: readCanvas,
  propose_to_canvas: proposeToCanvas,
  proposal_status: proposalStatus,
  list_panel_products: listPanelProducts,
  panel_product: panelProduct,
  set_drawer_open: setDrawer,
  create_work: createWork,
  load_work: loadWork,
  inspect_work: inspectWork,
  add_part: addPart,
  mount_motor: mountMotor,
  insert_pin: insertPin,
  place_design: placeDesign,
  mate_designs: mateDesigns,
  build_recipe: buildRecipe,
  make_cabinet: makeCabinet,
  check_work: checkWork,
  save_work: saveWork,
  list_modules: listModules,
  inspect_module: inspectModule,
  suggest_modules: suggestModulesForGoal,
  propose_module_composition: proposeComposition,
  apply_module_composition: applyComposition,
  undo_work: undoWork
};

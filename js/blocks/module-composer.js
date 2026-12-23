/**
 * Pure read-only module suggestion, composition proposal, commit, and undo
 * (SDD-MODULE-TO-MACHINE Stage 2). Never touches DOM, node:fs, or global S.
 */
import { BUILTIN_MODULES } from './builtin-module-list.js';
import { builtinTemplate, loadModuleTemplates } from './builtin-templates.js';
import { loadUnitStarts } from './examples.js';
import { listStandardModules, resolveModuleBoundary, inspectModuleInstance } from './module-standard.js';
import { VERDICT, checkModuleJoin, checkModuleCompatibility, ballTaskTolerances } from './module-compatibility.js';
import {
  instantiateTemplate,
  instantiateComposite,
  insertOffset,
  translateModule,
  translateComposite
} from './module-operations.js';
import { compsInPlane } from './assembly.js';
import { deriveMotorMounts } from './build-plan-core.js';
import { planActuatorPlateHoles } from './actuator-plate-holes.js';
import { FABRICATION_DEFAULTS } from './fabrication-profile.js';
import { prepareMotorParts } from './project-envelope.js';
import { loadAssemblyPinScene } from '../blocks3d/assembly-pin-runtime.js';
import { selectableMountSurfaces } from './mount-surfaces.js';
import { isFixedMountPart, pointKeysFor } from './part-types.js';
import { dropChildPlate, overHost, movedCollisions } from './drop-mount.js';
import { buildFaceCandidate, validateFaceCandidate } from './face-candidate.js';
import { faceFastenerSelection } from './fastener-choice.js';
import { TAB_NUT_DEFAULTS } from './tab-nut-geometry.js';
import { placedModuleAxes, placedFaceSelection } from './face-placement-direction.js';
import { boxFaces } from './face-mate.js';
import { pointCoords } from './model.js';
import { moduleSpecMeta } from './module-spec-meta.js';

const BROAD_FACES = new Set(['top', 'bottom']);

const clone = v => (v == null ? v : JSON.parse(JSON.stringify(v)));

function stableStringify(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  const keys = Object.keys(value).filter(k => value[k] !== undefined).sort();
  return `{${keys.map(k => `${JSON.stringify(k)}:${stableStringify(value[k])}`).join(',')}}`;
}

function syncTopoParams(work) {
  if (!work || typeof work !== 'object') return work;
  const params = work.topo?.params || work.params || {};
  work.topo = { ...(work.topo || {}), params };
  work.params = work.topo.params;
  return work;
}

/**
 * Deterministic string revision key of a work's persisted state for stale-proposal protection.
 */
export function workRevision(work) {
  if (!work || typeof work !== 'object') return 'rev:empty';
  // Apply and undo replace the whole snapshot, including both representations
  // of assemblyMembers, motor poses, reference points and project settings.
  return 'rev:' + stableStringify(work);
}

function inferSlotCost(entry, joinVerdict) {
  const fromJoin = joinVerdict?.details?.neededSlots;
  if (Number.isInteger(fromJoin)) return fromJoin;
  const tpl = builtinTemplate(entry.id);
  if (tpl?.kind === 'blocks-composite' && Array.isArray(tpl.modules)) return tpl.modules.length;
  if (tpl) return 1;
  return entry.kind === 'single' ? 1 : null;
}

function effectiveTaskGoal(goal) {
  const task = goal?.task && typeof goal.task === 'object' ? goal.task : null;
  let primaryUse = typeof goal?.primaryUse === 'string' && goal.primaryUse ? goal.primaryUse : null;
  if (!primaryUse && task?.kind) {
    if (task.kind === 'ball-transfer') primaryUse = '輸送與推送';
    else if (task.kind === 'lift' || task.kind === 'support-check') primaryUse = '升降';
    else if (task.kind === 'grip') primaryUse = '夾取';
    else if (task.kind === 'chassis') primaryUse = '移動';
  }
  if (!primaryUse && task?.liftHeightMm !== undefined) primaryUse = '升降';
  const gripKind = goal?.gripKind || task?.gripKind || null;
  const keywords = (Array.isArray(goal?.keywords) ? goal.keywords : (typeof goal?.keywords === 'string' ? [goal.keywords] : []))
    .map(k => String(k || '').trim())
    .filter(Boolean);
  return { task, primaryUse, gripKind, keywords };
}

function scoreCatalogEntry(entry, { work, task, primaryUse, gripKind, keywords }) {
  const fitReasons = [];
  const mismatchReasons = [];
  let score = 0;
  let requirementMismatch = false;

  const secondary = Array.isArray(entry.secondaryUses) ? entry.secondaryUses : [];
  const useMatched = !primaryUse || entry.primaryUse === primaryUse || secondary.includes(primaryUse);
  if (primaryUse) {
    if (entry.primaryUse === primaryUse) {
      score += 40;
      fitReasons.push(`主要用途為「${primaryUse}」`);
    } else if (secondary.includes(primaryUse)) {
      score += 20;
      fitReasons.push(`次要用途支援「${primaryUse}」`);
    } else {
      mismatchReasons.push(`主要用途為「${entry.primaryUse || '未知'}」，非指定的「${primaryUse}」`);
    }
  }

  let taskModeOk = true;
  if (task?.kind === 'chassis') {
    if (secondary.includes('載台承接')) {
      score += 25;
      fitReasons.push('具備載台承接板件之移動底盤');
    } else {
      taskModeOk = false;
      if (entry.primaryUse === '移動') mismatchReasons.push('單腿步態機構，無載台承接板件');
    }
  } else if (task?.kind === 'support-check') {
    if (/第二支點/.test(entry.mountRoles?.hostForOthers || '')) {
      score += 30;
      fitReasons.push('支援獨立第二支點核對');
    } else if (entry.primaryUse === '升降') {
      score += 10;
    }
  }

  if (gripKind) {
    if (entry.gripKind === gripKind) {
      score += 30;
      fitReasons.push(`夾取型態符合「${gripKind}」`);
    } else {
      requirementMismatch = true;
      mismatchReasons.push(
        entry.gripKind
          ? `夾取型態為「${entry.gripKind}」，不符合指定的「${gripKind}」`
          : `此模組非「${gripKind}」夾取機構`
      );
    }
  }

  if (task?.liftHeightMm !== undefined && task.kind !== 'ball-transfer') {
    // The catalog has no verified vertical travel for an ordinary arm.
    // Neither its link length nor a conveyor's ball path proves this travel.
    taskModeOk = false;
    mismatchReasons.push(`升程 ${task.liftHeightMm} mm 待核對，目錄缺少該機構的垂直行程資料`);
  }

  if (task?.kind === 'ball-transfer') {
    if (entry.payload?.kind === '球體') {
      const { tolDia, tolLift } = ballTaskTolerances(task);
      score += 30;
      fitReasons.push('具備垂直球體輸送路徑與規格定義');
      if (task.ballDiameterMm !== undefined && (!Number.isFinite(task.ballDiameterMm) || !Number.isFinite(entry.payload.targetDiameterMm))) {
        requirementMismatch = true;
        mismatchReasons.push('球徑需求或目錄規格缺少有效數值，待核對');
      } else if (Number.isFinite(task.ballDiameterMm)) {
        const diff = Math.abs(task.ballDiameterMm - entry.payload.targetDiameterMm);
        if (diff > tolDia) {
          requirementMismatch = true;
          mismatchReasons.push(
            `球徑需求 ${task.ballDiameterMm} mm 與此模組規格 ${entry.payload.targetDiameterMm} mm 相差 ${+diff.toFixed(1)} mm（超過 ±${tolDia} mm）`
          );
        } else {
          score += 15;
          fitReasons.push(`球徑規格 ${entry.payload.targetDiameterMm} mm 符合需求 ${task.ballDiameterMm} mm`);
        }
      }
      if (task.liftHeightMm !== undefined && (!Number.isFinite(task.liftHeightMm) || !Number.isFinite(entry.payload.targetLiftMm))) {
        requirementMismatch = true;
        mismatchReasons.push('升程需求或目錄規格缺少有效數值，待核對');
      } else if (Number.isFinite(task.liftHeightMm)) {
        const diff = Math.abs(task.liftHeightMm - entry.payload.targetLiftMm);
        if (diff > tolLift) {
          requirementMismatch = true;
          mismatchReasons.push(
            `升程需求 ${task.liftHeightMm} mm 與此模組規格 ${entry.payload.targetLiftMm} mm 相差 ${+diff.toFixed(1)} mm（超過 ±${tolLift} mm）`
          );
        } else {
          score += 15;
          fitReasons.push(`垂直升程規格 ${entry.payload.targetLiftMm} mm 符合需求 ${task.liftHeightMm} mm`);
        }
      }
      if (task.exitDirection) {
        fitReasons.push(`具後送球路出口（安裝於底盤後須依車頭方向核對 ${task.exitDirection} 朝向）`);
      }
    } else {
      requirementMismatch = true;
      taskModeOk = false;
      mismatchReasons.push('無垂直球體輸送規格（無球徑與升程定義）');
    }
  }

  let matchedKwCount = 0;
  if (keywords.length) {
    const haystack = [
      entry.name,
      entry.description,
      entry.motionKind,
      entry.catalogHint,
      entry.primaryUse,
      ...secondary
    ].filter(Boolean).join(' ').toLowerCase();
    for (const kw of keywords) {
      if (haystack.includes(kw.toLowerCase())) {
        matchedKwCount++;
        score += 15;
        fitReasons.push(`符合關鍵字「${kw}」`);
      } else {
        mismatchReasons.push(`未包含關鍵字「${kw}」`);
      }
    }
  }

  const joinVerdict = work ? checkModuleJoin(work, entry.id) : null;
  const joinBlocked = joinVerdict?.status === VERDICT.INCOMPATIBLE;
  if (joinBlocked) {
    score -= 50;
    mismatchReasons.push(joinVerdict.reason);
  } else if (joinVerdict?.status === VERDICT.NEEDS_CHECK) {
    score -= 5;
  } else if (joinVerdict?.status === VERDICT.PASS) {
    score += 10;
  }

  const hasFilter = Boolean(primaryUse || gripKind || task?.kind || keywords.length);
  const keywordsOk = !keywords.length || matchedKwCount === keywords.length;
  const exactMatch = !requirementMismatch &&
    useMatched &&
    taskModeOk &&
    keywordsOk &&
    !joinBlocked &&
    (hasFilter ? fitReasons.length > 0 : true);

  const relevant = !hasFilter
    ? true
    : (useMatched && primaryUse !== null) || matchedKwCount > 0 || (task?.kind === 'ball-transfer' && entry.primaryUse === '輸送與推送');

  return {
    id: entry.id,
    name: entry.name,
    kind: entry.kind,
    primaryUse: entry.primaryUse,
    gripKind: entry.gripKind ?? null,
    score,
    exactMatch,
    requirementMismatch,
    fitReasons,
    mismatchReasons,
    joinVerdict,
    slotCost: inferSlotCost(entry, joinVerdict),
    mountRoles: clone(entry.mountRoles || null),
    unverified: [...(entry.evidenceIndex?.unverified || ['實體製作與實物測試'])],
    catalogHint: entry.catalogHint,
    _relevant: relevant
  };
}

/**
 * Suggest accepted built-in modules matching a goal without fabricating fit or ignoring slot limits.
 */
export function suggestModules(goal = {}, { work = null, limit = 5 } = {}) {
  const catalog = listStandardModules();
  const parsedGoal = effectiveTaskGoal(goal || {});
  const scored = catalog.entries.map(entry => scoreCatalogEntry(entry, { work, ...parsedGoal }));

  const filtered = scored.filter(c => c._relevant);
  filtered.sort((a, b) => {
    if (a.exactMatch !== b.exactMatch) return a.exactMatch ? -1 : 1;
    if (a.requirementMismatch !== b.requirementMismatch) return a.requirementMismatch ? 1 : -1;
    if (b.score !== a.score) return b.score - a.score;
    const aCost = a.slotCost ?? 99;
    const bCost = b.slotCost ?? 99;
    return aCost - bCost;
  });

  const maxItems = Number.isInteger(limit) && limit >= 0 ? limit : 5;
  const candidates = filtered.slice(0, maxItems).map(({ _relevant, ...rest }) => rest);
  const matched = filtered.some(c => c.exactMatch);

  const gaps = [];
  if (!matched) {
    if (parsedGoal.gripKind === '單側') {
      gaps.push('已驗收積木模組中沒有單側夾爪（僅提供雙側與平行夾爪；舊模組另有 single-servo-claw）');
    } else if (parsedGoal.task?.kind === 'ball-transfer') {
      const anyPayloadFit = filtered.some(c => !c.requirementMismatch && c.fitReasons.some(r => r.includes('球體')));
      gaps.push(
        anyPayloadFit
          ? '符合球徑與升程規格的輸送模組因作品設計名額或相容條件不足而無法加入'
          : '現有已驗收模組沒有符合指定球徑／垂直升程規格的輸送機構（不以不符尺寸充當匹配）'
      );
    } else if (parsedGoal.task?.liftHeightMm !== undefined) {
      gaps.push(`缺少可驗證 ${parsedGoal.task.liftHeightMm} mm 升程的資料，請核對輸出端的垂直行程`);
    } else if (parsedGoal.keywords.length && !filtered.length) {
      gaps.push(`找不到包含關鍵字「${parsedGoal.keywords.join('、')}」的已驗收模組`);
    } else if (work && filtered.length && filtered.every(c => c.joinVerdict?.status === VERDICT.INCOMPATIBLE)) {
      gaps.push('符合條件的模組皆超過目前作品剩餘設計名額上限');
    } else {
      gaps.push('目前沒有完全符合全部需求條件的已驗收模組');
    }
  }

  const caveats = ['所有目錄模組皆標示為未經實體試切、承載與負載測試（physicalTested: false）'];
  if (parsedGoal.task?.kind === 'ball-transfer') {
    caveats.push('實體運球接觸、鏈條張力、JGA25-370 負載與裝車後之車頭方向仍須後續核對');
  }
  if (work && candidates.some(c => c.joinVerdict?.status === VERDICT.NEEDS_CHECK)) {
    caveats.push('部分複合模組範本尚未載入，實際所需設計名額於載入後才會確認');
  }

  return {
    ok: true,
    matched,
    goal: clone(goal || {}),
    candidates,
    gaps,
    caveats
  };
}

function usedMotorIdsOf(work) {
  const used = new Set();
  JSON.stringify(work?.comps || [], (k, v) => {
    if (k === 'physicalMotor' && v !== undefined && v !== null && v !== '') used.add(String(v));
    return v;
  });
  return used;
}

function existingTokensOf(work, params) {
  const tokens = new Set();
  for (const c of work?.comps || []) {
    if (c.id) tokens.add(c.id);
    for (const k of pointKeysFor(c)) {
      if (c[k]?.id) tokens.add(c[k].id);
    }
    for (const h of c.holes || []) {
      if (h?.id) tokens.add(h.id);
    }
    for (const h of c.standardBlank?.mountHoles || []) {
      if (h?.id) tokens.add(h.id);
    }
  }
  for (const m of work?.modules || []) {
    if (m?.id) tokens.add(m.id);
  }
  Object.keys(params || {}).forEach(k => tokens.add(k));
  return tokens;
}

function mergeTemplateFabrication(baseWork, template, addedComps) {
  const hasBaseFab = Boolean(baseWork?.fabrication);
  const fabrication = clone(baseWork?.fabrication || FABRICATION_DEFAULTS);
  if (!template?.fabrication) return hasBaseFab ? fabrication : null;
  const used = new Set(deriveMotorMounts(baseWork?.comps || []).map(m => m.kind));
  for (const kind of new Set(deriveMotorMounts(addedComps).map(m => m.kind))) {
    const key = `${kind}Mount`;
    const settings = template.fabrication[key];
    if (!settings || used.has(kind)) continue;
    fabrication[key] = clone(settings);
  }
  return fabrication;
}

async function resolveBuiltinIfNeeded(moduleId) {
  if (typeof moduleId !== 'string') return;
  const entry = BUILTIN_MODULES.find(m => m.id === moduleId);
  if (!entry || builtinTemplate(moduleId)) return;
  if (entry.blocks) await loadModuleTemplates();
  if (!builtinTemplate(moduleId)) {
    try { await loadUnitStarts(entry.source); } catch {}
  }
}

async function collectExistingHostPlates(baseWork) {
  const baseMods = Array.isArray(baseWork?.modules) ? baseWork.modules : [];
  const visited = new Set();
  const ordered = [
    ...baseMods.filter(m => m && !m.mount),
    ...baseMods.filter(m => m && m.mount)
  ];
  const plates = [];
  for (const m of ordered) {
    if (!m || visited.has(m.id)) continue;
    const b = resolveModuleBoundary(baseWork, m.id);
    if (b.ok) b.memberIds.forEach(id => visited.add(id));
    else visited.add(m.id);

    const ins = await inspectModuleInstance(baseWork, m.id, { includeGeometry: false });
    if (!ins.ok) continue;
    for (const h of ins.interfaces?.hostForOthers || []) {
      if (h.canBeFixedBase && !h.movable) plates.push(h);
    }
  }
  return plates;
}

async function resolveHostSelection(baseWork, draft, request, baseRevision, joinVerdict) {
  const stockMm = Number(draft.stockMm || draft.fabrication?.cnc?.stockThicknessMm || FABRICATION_DEFAULTS.cnc.stockThicknessMm);
  const surfaceArgs = moduleId => ({
    comps: draft.comps,
    modules: draft.modules,
    params: draft.params,
    moduleId,
    exportSettings: draft.exportSettings || draft.fabrication?.export || {},
    fabrication: draft.fabrication,
    thicknessMm: stockMm,
    drilling: true
  });

  if (request.hostModuleId) {
    const baseMods = Array.isArray(baseWork?.modules) ? baseWork.modules : [];
    if (!baseMods.some(m => m && m.id === request.hostModuleId)) {
      return {
        ok: false,
        error: {
          ok: false,
          canApply: false,
          code: 'host_not_found',
          reason: `找不到指定的承接模組 ${request.hostModuleId}`,
          baseRevision,
          joinVerdict
        }
      };
    }
    const surfaces = selectableMountSurfaces(surfaceArgs(request.hostModuleId)).filter(s => !s.blockedReason);
    if (!surfaces.length) {
      return {
        ok: false,
        error: {
          ok: false,
          canApply: false,
          code: 'no_host_surface',
          reason: `承接模組 ${request.hostModuleId} 沒有可用的承接板面`,
          baseRevision,
          joinVerdict
        }
      };
    }
    if (request.hostPartId) {
      const hit = surfaces.find(s => (s.kind === 'frame' ? 'frame' : s.compId) === request.hostPartId);
      if (!hit) {
        return {
          ok: false,
          error: {
            ok: false,
            canApply: false,
            code: 'host_part_not_found',
            reason: `承接模組 ${request.hostModuleId} 沒有可用的承接板件 ${request.hostPartId}`,
            baseRevision,
            joinVerdict
          }
        };
      }
      return { ok: true, hostModuleId: request.hostModuleId, hostPartId: request.hostPartId, hostSurface: hit };
    }
    const fixed = surfaces.filter(s => s.kind === 'frame' || isFixedMountPart(draft.comps.find(c => c.id === s.compId)));
    const pool = fixed.length ? fixed : surfaces;
    if (pool.length > 1) {
      return {
        ok: false,
        error: {
          ok: false,
          canApply: false,
          code: 'ambiguous_host',
          reason: `承接模組 ${request.hostModuleId} 有多片可用板面，請明確指定 hostPartId`,
          choices: pool.map(s => ({ moduleId: request.hostModuleId, partId: s.kind === 'frame' ? 'frame' : s.compId, partName: s.name })),
          baseRevision
        }
      };
    }
    const picked = pool[0];
    return { ok: true, hostModuleId: request.hostModuleId, hostPartId: picked.kind === 'frame' ? 'frame' : picked.compId, hostSurface: picked };
  }

  const hostPlates = await collectExistingHostPlates(baseWork);
  if (!hostPlates.length) {
    return {
      ok: false,
      error: {
        ok: false,
        canApply: false,
        code: 'no_host',
        reason: '作品中沒有可用的固定承接板件',
        baseRevision,
        joinVerdict
      }
    };
  }

  let chosen = null;
  if (hostPlates.length === 1) {
    chosen = hostPlates[0];
  } else {
    const upperDecks = hostPlates.filter(h => {
      if (h.isRoot) return false;
      try {
        const ax = placedModuleAxes({ comps: draft.comps, modules: draft.modules, params: draft.params }, h.moduleId);
        return Math.abs(ax[2][2]) > 0.9;
      } catch {
        return false;
      }
    });
    if (upperDecks.length === 1) chosen = upperDecks[0];
  }

  if (!chosen) {
    return {
      ok: false,
      error: {
        ok: false,
        canApply: false,
        code: 'ambiguous_host',
        reason: '作品中有多個可承接板件，請明確指定 hostModuleId／hostPartId',
        choices: hostPlates.map(h => ({
          moduleId: h.moduleId,
          moduleName: h.moduleName,
          partId: h.partId,
          partName: h.partName,
          isRoot: h.isRoot,
          mountStatus: h.mountStatus
        })),
        baseRevision
      }
    };
  }

  const surfaces = selectableMountSurfaces(surfaceArgs(chosen.moduleId)).filter(s => !s.blockedReason);
  const hostSurface = surfaces.find(s => (s.kind === 'frame' ? 'frame' : s.compId) === chosen.partId) || null;
  return { ok: true, hostModuleId: chosen.moduleId, hostPartId: chosen.partId, hostSurface };
}

function inferChildContactFace(work, childId, surface, hostFace) {
  if (!BROAD_FACES.has(hostFace)) return 'bottom';
  const pts = Object.values(pointCoords((work.comps || []).filter(c => c.moduleId === childId)));
  if (!pts.length || !surface?.box) return 'back';
  const center = {
    x: (surface.box.min.x + surface.box.max.x) / 2,
    y: (surface.box.min.y + surface.box.max.y) / 2,
    z: 0
  };
  const g = {
    x: pts.reduce((s, p) => s + p.x, 0) / pts.length,
    y: pts.reduce((s, p) => s + p.y, 0) / pts.length,
    z: 0
  };
  return boxFaces(surface.box)
    .filter(f => !BROAD_FACES.has(f.id))
    .map(f => [f.id, f.n.x * (g.x - center.x) + f.n.y * (g.y - center.y)])
    .sort((a, b) => a[1] - b[1])[0][0];
}

function stripFasteners(selection) {
  const s = clone(selection || {});
  delete s.fastener;
  delete s.brackets;
  return s;
}

function collectUnverifiedAndWarnings(compatibility, moduleSourceId, mounted, fastenerApplied) {
  const unverified = new Set(moduleSpecMeta(moduleSourceId)?.evidenceIndex?.unverified || []);
  const dims = compatibility?.dimensions || {};
  for (const u of dims.drive?.details?.unverified || []) unverified.add(u);
  if (dims.fabrication?.details?.physicalTest?.reason) unverified.add(dims.fabrication.details.physicalTest.reason);
  if (dims.task?.details?.physicalHandling?.reason) unverified.add(dims.task.details.physicalHandling.reason);
  if (!unverified.size) unverified.add('實體製作與實物測試');

  const warnings = [];
  if (mounted && !fastenerApplied && dims.mount?.status === VERDICT.NEEDS_CHECK) {
    warnings.push(dims.mount.reason);
  }
  if (dims.drive?.status === VERDICT.NEEDS_CHECK) warnings.push(dims.drive.reason);
  if (dims.task?.status === VERDICT.NEEDS_CHECK) warnings.push(dims.task.reason);
  for (const w of dims.fabrication?.details?.holeAndFastenerWarnings?.warnings || []) {
    warnings.push(w);
  }
  return {
    unverified: [...unverified],
    warnings: [...new Set(warnings.filter(Boolean))]
  };
}

/**
 * Propose adding and optionally mounting a module onto `work` inside an isolated draft.
 * Strictly read-only on `work` and global `S`; never silently edits holes or moves parts.
 */
export async function proposeModuleComposition(work, request = {}) {
  const baseRevision = workRevision(work);
  const pose = request?.pose || { theta: 0 };

  await resolveBuiltinIfNeeded(request?.moduleId);
  const target = request?.template || request?.moduleId;
  const joinVerdict = checkModuleJoin(work, target);
  if (joinVerdict.status === VERDICT.INCOMPATIBLE || joinVerdict.status === VERDICT.NEEDS_CHECK) {
    return {
      ok: false,
      canApply: false,
      code: 'join_blocked',
      reason: joinVerdict.reason,
      baseRevision,
      joinVerdict
    };
  }

  const template = request?.template ? clone(request.template) : builtinTemplate(request?.moduleId);
  if (!template) {
    return {
      ok: false,
      canApply: false,
      code: 'template_missing',
      reason: '找不到可用的模組範本',
      baseRevision,
      joinVerdict
    };
  }

  const baseWork = clone(work || { kind: 'blocks', v: 1, comps: [], modules: [], params: {}, counter: 0 });
  const baseComps = Array.isArray(baseWork.comps) ? baseWork.comps : [];
  const baseModules = Array.isArray(baseWork.modules) ? baseWork.modules : [];
  const baseParams = clone(baseWork.topo?.params || baseWork.params || {});
  const usedMotorIds = [...usedMotorIdsOf(baseWork)];
  const existingTokens = existingTokensOf(baseWork, baseParams);

  let addedComps;
  let addedModules;
  let addedParams;
  let nextCounter;

  if (template.kind === 'blocks-composite') {
    const inst = instantiateComposite(template, {
      counter: baseWork.counter ?? 0,
      usedMotorIds,
      existingTokens,
      place: { x: 0, y: 0 }
    });
    addedComps = inst.comps;
    addedModules = inst.modules;
    addedParams = inst.params;
    nextCounter = inst.counter;
  } else {
    const inst = instantiateTemplate(template, {
      counter: baseWork.counter ?? 0,
      usedMotorIds,
      existingTokens,
      place: { x: 0, y: 0 }
    });
    addedComps = inst.comps;
    addedModules = [inst.module];
    addedParams = inst.params;
    nextCounter = inst.counter;
  }

  const addedRootMod = addedModules.find(m => !m.mount) || addedModules[0];
  const addedModuleId = addedRootMod.id;
  const addedMemberIds = addedModules.map(m => m.id);
  const moduleSourceId = typeof request?.moduleId === 'string'
    ? request.moduleId
    : (template.source || addedRootMod.source || null);

  const combinedParams = { ...baseParams, ...addedParams };
  const off = insertOffset(
    compsInPlane(baseComps, baseModules, null),
    compsInPlane(addedComps, addedModules, null),
    80,
    combinedParams,
    { sideBySide: true }
  );
  if (off.dx !== 0 || off.dy !== 0) {
    if (template.kind === 'blocks-composite') {
      const moved = translateComposite(addedComps, addedModules, off.dx, off.dy);
      addedComps = moved.comps;
      addedModules = moved.modules;
    } else {
      addedComps = translateModule(addedComps, addedModuleId, off.dx, off.dy);
    }
  }

  const nextFabrication = mergeTemplateFabrication(baseWork, template, addedComps);
  const holePlan = planActuatorPlateHoles({
    comps: addedComps,
    params: combinedParams,
    modules: addedModules,
    fabrication: nextFabrication || FABRICATION_DEFAULTS
  });
  if (!holePlan.ok) {
    return {
      ok: false,
      canApply: false,
      code: 'hole_plan_failed',
      reason: holePlan.message || '標準板孔位規劃失敗',
      baseRevision,
      joinVerdict
    };
  }
  addedComps = holePlan.comps;

  const mergedModules = [...baseModules, ...addedModules];
  const prevMembers = Array.isArray(baseWork.topo?.assemblyMembers)
    ? baseWork.topo.assemblyMembers
    : (Array.isArray(baseWork.assemblyMembers) ? baseWork.assemblyMembers : null);
  const nextMembers = prevMembers ? [...new Set([...prevMembers, ...addedMemberIds])] : null;

  const draft = syncTopoParams({
    ...baseWork,
    kind: baseWork.kind || 'blocks',
    v: baseWork.v || 1,
    comps: [...baseComps, ...addedComps],
    modules: mergedModules,
    counter: nextCounter,
    ...(nextFabrication ? { fabrication: nextFabrication } : {}),
    ...(nextMembers && Array.isArray(baseWork.assemblyMembers) ? { assemblyMembers: nextMembers } : {}),
    topo: {
      ...(baseWork.topo || {}),
      params: combinedParams,
      ...(nextMembers ? { assemblyMembers: nextMembers } : {})
    }
  });

  if (draft.modules.some(m => m.mount?.face?.selection?.pin || m.mount?.face?.selection?.axles)) {
    await loadAssemblyPinScene();
  }
  await prepareMotorParts(draft);

  const shouldMount = request?.mount !== false && (Boolean(request?.hostModuleId) || baseModules.length > 0);
  if (!shouldMount) {
    const compatibility = await checkModuleCompatibility(draft, addedModuleId, {
      mount: false,
      drive: true,
      task: request?.task,
      chassisId: request?.chassisId,
      chassisForward: request?.chassisForward,
      chassisUp: request?.chassisUp,
      fabrication: true,
      pose
    });
    const taskVerdict = compatibility.dimensions.task;
    const taskFailed = Boolean(request?.task) && (
      taskVerdict.status === VERDICT.INCOMPATIBLE ||
      (request?.strictTask === true && taskVerdict.status === VERDICT.NEEDS_CHECK)
    );
    const canApply = !taskFailed;
    const code = canApply ? 'ok' : (taskVerdict.status === VERDICT.INCOMPATIBLE ? 'task_incompatible' : 'task_needs_check');
    const { unverified, warnings } = collectUnverifiedAndWarnings(compatibility, moduleSourceId, false, null);
    return {
      ok: canApply,
      canApply,
      code,
      ...(taskFailed ? { reason: taskVerdict.reason } : {}),
      baseRevision,
      mounted: false,
      addedModuleId,
      addedMemberIds,
      moduleSourceId,
      hostTarget: null,
      selection: null,
      fastenerApplied: null,
      candidateWork: clone(draft),
      compatibility,
      warnings,
      unverified,
      joinVerdict,
      summary: `${addedRootMod.name || addedModuleId} 已加入獨立候選（未安裝至承接面）`
    };
  }

  const hostRes = await resolveHostSelection(baseWork, draft, request, baseRevision, joinVerdict);
  if (!hostRes.ok) return hostRes.error;
  const { hostModuleId, hostPartId, hostSurface } = hostRes;
  const hostFace = request?.hostFace || 'top';

  const stockMm = Number(draft.stockMm || draft.fabrication?.cnc?.stockThicknessMm || FABRICATION_DEFAULTS.cnc.stockThicknessMm);
  const childSurfaces = selectableMountSurfaces({
    comps: draft.comps,
    modules: draft.modules,
    params: draft.params,
    moduleId: addedModuleId,
    exportSettings: draft.exportSettings || draft.fabrication?.export || {},
    fabrication: draft.fabrication,
    thicknessMm: stockMm,
    drilling: true
  }).filter(s => !s.blockedReason);

  let childPart = request?.childPart;
  let childSurface = null;
  if (childPart) {
    childSurface = childSurfaces.find(s => (s.kind === 'frame' ? 'frame' : s.compId) === childPart) || null;
    if (!childSurface) {
      return {
        ok: false,
        canApply: false,
        code: 'child_part_not_found',
        reason: `加入的模組 ${addedModuleId} 沒有可用的固定板件 ${childPart}`,
        baseRevision,
        joinVerdict
      };
    }
  } else {
    const childDrop = dropChildPlate(draft, addedModuleId);
    if (!childDrop.ok) {
      return {
        ok: false,
        canApply: false,
        code: childDrop.code || 'no_fixed_plate',
        reason: childDrop.reason,
        ...(childDrop.choices ? { choices: childDrop.choices } : {}),
        baseRevision,
        joinVerdict
      };
    }
    childSurface = childDrop.surface;
    childPart = childSurface.kind === 'frame' ? 'frame' : childSurface.compId;
  }

  const childFace = request?.childFace
    ? request.childFace
    : (moduleSourceId === 'roller-frame' && hostFace === 'top'
        ? 'left'
        : inferChildContactFace(draft, addedModuleId, childSurface, hostFace));

  let quarterTurns;
  if (Number.isInteger(request?.quarterTurns)) {
    quarterTurns = request.quarterTurns;
  } else {
    const hostAxes = placedModuleAxes({ comps: draft.comps, modules: draft.modules, params: draft.params }, hostModuleId);
    const addedMod = draft.modules.find(m => m.id === addedModuleId);
    const childAxesInput = addedMod?.placementPlane
      ? placedModuleAxes({ comps: draft.comps, modules: draft.modules, params: draft.params }, addedModuleId)
      : 'xz';
    quarterTurns = placedFaceSelection(hostAxes, childAxesInput, hostFace, childFace)?.quarterTurns ?? 0;
  }

  const offsetU = request?.offsetU ?? 0;
  const offsetV = request?.offsetV ?? 0;
  const posSel = {
    hostFace,
    childFace,
    alignU: 0,
    alignV: 0,
    gap: 0,
    offsetU,
    offsetV,
    quarterTurns
  };

  const hostEndpoint = hostPartId === 'frame'
    ? { moduleId: hostModuleId, frame: { edge: request?.frameEdge ?? hostSurface?.edges?.[0]?.edge ?? 0 } }
    : { moduleId: hostModuleId, partId: hostPartId };
  const childEndpoint = { partId: childPart };

  const posCand = buildFaceCandidate(draft, {
    childId: addedModuleId,
    hostEndpoint,
    childEndpoint,
    selection: posSel
  });
  if (!posCand.ok) {
    return {
      ok: false,
      canApply: false,
      code: 'mount_position_failed',
      reason: posCand.reason || '無法建立選面定位候選',
      baseRevision,
      joinVerdict,
      collisions: []
    };
  }
  if ((offsetU !== 0 || offsetV !== 0) && !overHost(posCand, posSel)) {
    return {
      ok: false,
      canApply: false,
      code: 'mount_position_failed',
      reason: '這個偏移位置會讓組件離開承接板面',
      baseRevision,
      joinVerdict,
      collisions: []
    };
  }

  const vPos = await validateFaceCandidate(posCand, pose);
  const posCollisions = movedCollisions(vPos, addedModuleId);
  if (!vPos.saveable || vPos.validation?.status === 'fail' || posCollisions.length > 0) {
    return {
      ok: false,
      canApply: false,
      code: 'mount_position_failed',
      reason: vPos.reason || (posCollisions.length ? '接合位置與現有零件發生干涉' : '定位姿態驗證失敗'),
      baseRevision,
      joinVerdict,
      collisions: posCollisions
    };
  }

  let candidateWork;
  let fastenerApplied = null;
  const reqFastener = request?.fastenerKind;

  if (reqFastener && reqFastener !== 'none') {
    const positionedMod = vPos.work.modules.find(m => m.id === addedModuleId);
    let fsel;
    try {
      fsel = faceFastenerSelection(stripFasteners(positionedMod.mount.face.selection), reqFastener, {
        offsets: request?.offsets || {},
        childPart,
        tabNut: request?.tabNut || { ...TAB_NUT_DEFAULTS, contactMode: 'actual' }
      });
    } catch (err) {
      return {
        ok: false,
        canApply: false,
        code: 'fastener_conflict',
        reason: err.message,
        baseRevision,
        positionedOk: true,
        fastenerConflict: true,
        positionedWork: syncTopoParams(clone(vPos.work)),
        addedModuleId,
        addedMemberIds,
        joinVerdict
      };
    }

    const fcFast = buildFaceCandidate(vPos.work, {
      childId: addedModuleId,
      reselect: true,
      hostEndpoint: { ...positionedMod.mount.to, moduleId: positionedMod.mount.to.module },
      childEndpoint: { partId: childPart },
      selection: fsel
    });
    if (!fcFast.ok) {
      const reason = fcFast.reason || fcFast.tabNut?.reason || fcFast.bracket?.reason || '固定方式與目前位置或孔位衝突';
      return {
        ok: false,
        canApply: false,
        code: 'fastener_conflict',
        reason,
        baseRevision,
        positionedOk: true,
        fastenerConflict: true,
        positionedWork: syncTopoParams(clone(vPos.work)),
        addedModuleId,
        addedMemberIds,
        joinVerdict
      };
    }

    const vFast = await validateFaceCandidate(fcFast, pose);
    const fastCollisions = movedCollisions(vFast, addedModuleId);
    if (!vFast.saveable || vFast.validation?.status === 'fail' || fastCollisions.length > 0) {
      const reason = vFast.reason
        || vFast.validation?.checks?.find(c => c.status === 'fail' && c.reason)?.reason
        || (fastCollisions.length ? '固定件與周邊板件發生干涉' : '固定候選驗證失敗');
      return {
        ok: false,
        canApply: false,
        code: 'fastener_conflict',
        reason,
        baseRevision,
        positionedOk: true,
        fastenerConflict: true,
        positionedWork: syncTopoParams(clone(vPos.work)),
        collisions: fastCollisions,
        addedModuleId,
        addedMemberIds,
        joinVerdict
      };
    }

    candidateWork = syncTopoParams(clone(vFast.work));
    fastenerApplied = reqFastener;
  } else {
    candidateWork = syncTopoParams(clone(vPos.work));
  }

  const compatibility = await checkModuleCompatibility(candidateWork, addedModuleId, {
    mount: true,
    drive: true,
    task: request?.task,
    chassisId: request?.chassisId,
    chassisForward: request?.chassisForward,
    chassisUp: request?.chassisUp,
    fabrication: true,
    pose
  });

  const taskVerdict = compatibility.dimensions.task;
  const taskFailed = Boolean(request?.task) && (
    taskVerdict.status === VERDICT.INCOMPATIBLE ||
    (request?.strictTask === true && taskVerdict.status === VERDICT.NEEDS_CHECK)
  );
  const canApply = !taskFailed;
  const code = canApply ? 'ok' : (taskVerdict.status === VERDICT.INCOMPATIBLE ? 'task_incompatible' : 'task_needs_check');
  const { unverified, warnings } = collectUnverifiedAndWarnings(compatibility, moduleSourceId, true, fastenerApplied);

  const lockLabel = fastenerApplied === 'tab-nut'
    ? '榫槽＋M3 候選通過'
    : (fastenerApplied === 'bracket' ? '角碼候選通過' : '已定位、尚未固定');
  const summary = `${addedRootMod.name || addedModuleId} 接合至 ${hostModuleId}.${hostPartId}（${hostFace}↔${childFace}，${lockLabel}）`;

  return {
    ok: canApply,
    canApply,
    code,
    ...(taskFailed ? { reason: taskVerdict.reason } : {}),
    baseRevision,
    mounted: true,
    addedModuleId,
    addedMemberIds,
    moduleSourceId,
    hostTarget: { moduleId: hostModuleId, partId: hostPartId, face: hostFace },
    selection: { ...posSel, childPart },
    fastenerApplied,
    candidateWork,
    compatibility,
    warnings,
    unverified,
    joinVerdict,
    summary
  };
}

/**
 * Commit a verified proposal onto `work` only if its baseRevision still matches.
 */
export function applyModuleComposition(work, proposal, { undoStack = null } = {}) {
  if (!proposal?.canApply || !proposal?.candidateWork) {
    return {
      ok: false,
      code: 'proposal_not_applicable',
      reason: proposal?.reason || '此候選方案目前不可套用'
    };
  }
  if (workRevision(work) !== proposal.baseRevision) {
    return {
      ok: false,
      code: 'stale_proposal',
      reason: '作品在預覽後已變更，請重新產生候選再套用'
    };
  }
  const undoEntry = clone(work);
  const nextWork = syncTopoParams(clone(proposal.candidateWork));
  if (Array.isArray(undoStack)) {
    undoStack.push({ before: clone(undoEntry), appliedRevision: workRevision(nextWork) });
  }
  return {
    ok: true,
    work: nextWork,
    addedModuleId: proposal.addedModuleId,
    addedMemberIds: [...(proposal.addedMemberIds || [])],
    undoEntry
  };
}

/**
 * Restore only when no later change would be erased. Keep rejected entries.
 */
export function undoModuleComposition(undoStack, currentWork) {
  if (!Array.isArray(undoStack) || !undoStack.length) {
    return {
      ok: false,
      code: 'empty_undo',
      reason: '沒有可復原的紀錄'
    };
  }
  const entry = undoStack.at(-1);
  if (!currentWork || entry.appliedRevision !== workRevision(currentWork)) {
    return {
      ok: false,
      code: 'stale_undo',
      reason: '套用後作品已有其他變更，已保留目前作品。若只想移除模組，請從組立拆下。'
    };
  }
  const restored = clone(entry.before);
  if (restored?.topo?.params && restored.params) restored.params = restored.topo.params;
  undoStack.pop();
  return {
    ok: true,
    work: restored,
    remainingUndo: undoStack.length
  };
}

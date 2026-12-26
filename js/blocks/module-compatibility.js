/**
 * Pure read-only compatibility checks for module assembly (SDD-MODULE-TO-MACHINE Stage M2).
 * Every check returns { status, reason, objects, nextStep, details } using VERDICT,
 * keeping each dimension independent without mutating input `work` or global `S`.
 */
import {slotCount,PART_LIMIT} from './module-slots.js';
import { BUILTIN_MODULES } from './builtin-module-list.js';
import { MODULE_SOURCES, isAcceptedModule } from './module-sources.js';
import { builtinTemplate } from './builtin-templates.js';
import { moduleSpecMeta } from './module-spec-meta.js';
import { COMPOSITE_MAX_MODULES } from './module-operations.js';
import { resolveModuleBoundary, inspectModuleInstance } from './module-standard.js';
import { buildFaceCandidate, validateFaceCandidate, faceCandidateModel } from './face-candidate.js';
import { inferDropMount, movedCollisions, overHost } from './drop-mount.js';
import { faceFastenerSelection } from './fastener-choice.js';
import { TAB_NUT_DEFAULTS } from './tab-nut-geometry.js';
import { loadAssemblyPinScene } from '../blocks3d/assembly-pin-runtime.js';
import { deriveMotorMounts } from './build-plan-core.js';
import { FABRICATION_DEFAULTS } from './fabrication-profile.js';
import { selectableMountSurfaces } from './mount-surfaces.js';
import { isFixedMountPart } from './part-types.js';
import { placedModuleAxes } from './face-placement-direction.js';

export function ballTaskTolerances(task) {
  return {
    tolDia: Number.isFinite(task.diameterTolMm) ? task.diameterTolMm : 0.5,
    tolLift: Number.isFinite(task.liftTolMm) ? task.liftTolMm : 1
  };
}

export const VERDICT = Object.freeze({
  PASS: '通過',
  INCOMPATIBLE: '不相容',
  NEEDS_CHECK: '待核對',
  NOT_APPLICABLE: '不適用'
});

const clone = v => JSON.parse(JSON.stringify(v));

function verdict(status, reason, objects = [], nextStep = null, details = {}) {
  return {
    status,
    reason,
    objects: Array.isArray(objects) ? [...new Set(objects.filter(Boolean))] : [],
    nextStep: nextStep ?? null,
    details
  };
}

function workWithTopo(work) {
  const copy = clone(work || {});
  const params = clone(copy.topo?.params || copy.params || {});
  copy.topo = { ...(copy.topo || {}), params };
  copy.params = copy.topo.params;
  return copy;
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

function stripFasteners(selection) {
  const s = clone(selection || {});
  delete s.fastener;
  delete s.brackets;
  return s;
}

function compositeStructureOk(tpl) {
  const mods = Array.isArray(tpl?.modules) ? tpl.modules : [];
  if (!mods.length) return { ok: false, reason: '組合積木範本缺少模組清單' };
  const ids = new Set(mods.map(m => m?.id).filter(Boolean));
  if (ids.size !== mods.length) return { ok: false, reason: '組合積木範本內有重複或無效的模組編號' };
  const roots = mods.filter(m => !m.mount);
  if (!roots.length) return { ok: false, reason: '組合積木範本找不到未安裝的根模組' };
  for (const m of mods) {
    if (m.mount?.to?.module && !ids.has(m.mount.to.module)) {
      return { ok: false, reason: `組合積木內部模組 ${m.id} 的接合目標超出範本邊界` };
    }
  }
  return { ok: true };
}

function checkMotorFabricationConflict(work, tplComps, tplFab) {
  if (!tplFab || !work?.fabrication) return null;
  const workComps = Array.isArray(work.comps) ? work.comps : [];
  const used = new Set(deriveMotorMounts(workComps).map(m => m.kind));
  for (const kind of new Set(deriveMotorMounts(tplComps || []).map(m => m.kind))) {
    const key = `${kind}Mount`;
    const nextCfg = tplFab[key];
    const curCfg = work.fabrication[key];
    if (nextCfg && used.has(kind) && curCfg && JSON.stringify(curCfg) !== JSON.stringify(nextCfg)) {
      return kind;
    }
  }
  return null;
}

/**
 * Check whether a built-in module ID or template object can safely join `work`.
 */
export function checkModuleJoin(work, moduleIdOrTemplate) {
  const workMods = Array.isArray(work?.modules) ? work.modules : [];
  const currentSlots = slotCount(work?.comps, workMods);
  const maxSlots = COMPOSITE_MAX_MODULES;
  const remainingSlots = Math.max(0, maxSlots - currentSlots);

  let neededSlots = 0;
  let sourceKind = 'unknown';
  let accepted = false;
  let targetLabel = null;
  let tpl = null;

  if (typeof moduleIdOrTemplate === 'string') {
    const id = moduleIdOrTemplate;
    targetLabel = id;
    const entry = BUILTIN_MODULES.find(m => m.id === id);
    const rawSource = MODULE_SOURCES[id] || (entry ? MODULE_SOURCES[entry.source] : null);

    if (!entry) {
      if (rawSource?.kind === 'open') {
        return verdict(
          VERDICT.INCOMPATIBLE,
          rawSource.note || '此來源為僅供開啟的整機，不可直接加入現有作品',
          [id],
          '請改為開啟整機，或選擇其已登記的子組件加入',
          { currentSlots, neededSlots: 0, maxSlots, remainingSlots, sourceKind: 'open-only', accepted: false }
        );
      }
      return verdict(
        VERDICT.INCOMPATIBLE,
        '找不到指定的內建模組項目',
        [id],
        '請從現有模組目錄選擇或匯入合法範本',
        { currentSlots, neededSlots: 0, maxSlots, remainingSlots, sourceKind: 'unknown', accepted: false }
      );
    }

    accepted = isAcceptedModule(entry);
    const sourceMeta = rawSource?.parts?.[entry.id] || (rawSource?.module === entry.id ? rawSource : null);
    sourceKind = accepted
      ? (sourceMeta?.kind === 'composite' ? 'accepted-composite' : 'accepted-single')
      : 'legacy-builtin';

    tpl = builtinTemplate(entry.id);
    if (!tpl) {
      if (currentSlots >= maxSlots) {
        return verdict(
          VERDICT.INCOMPATIBLE,
          `目前已達模組上限 ${maxSlots} 個（剩餘 0 個），無法再加入「${entry.name}」`,
          [id],
          '請先刪除不用的設計，再載入並加入此模組',
          { currentSlots, neededSlots: 1, maxSlots, remainingSlots, sourceKind, accepted }
        );
      }
      return verdict(
        VERDICT.NEEDS_CHECK,
        `「${entry.name}」的範本尚未載入，無法確認所需設計數與邊界`,
        [id],
        '請先載入該模組的來源範例後再核對',
        { currentSlots, neededSlots: null, maxSlots, remainingSlots, sourceKind, accepted }
      );
    }

    neededSlots = tpl.kind === 'blocks-composite' && Array.isArray(tpl.modules)
      ? slotCount(tpl.comps, tpl.modules)
      : 1;
  } else if (moduleIdOrTemplate && typeof moduleIdOrTemplate === 'object') {
    tpl = moduleIdOrTemplate;
    targetLabel = tpl.name || tpl.source || 'template';
    const entry = typeof tpl.source === 'string'
      ? BUILTIN_MODULES.find(m => m.id === tpl.source || m.source === tpl.source)
      : null;
    accepted = entry ? isAcceptedModule(entry) : false;

    if (tpl.kind === 'blocks-composite') {
      const struct = compositeStructureOk(tpl);
      if (!struct.ok) {
        return verdict(
          VERDICT.INCOMPATIBLE,
          struct.reason,
          [targetLabel],
          '請檢查組合積木範本的模組結構與根節點',
          { currentSlots, neededSlots: 0, maxSlots, remainingSlots, sourceKind: 'invalid-template', accepted }
        );
      }
      neededSlots = slotCount(tpl.comps, tpl.modules);
      sourceKind = accepted ? 'accepted-composite' : 'local-composite';
    } else if (tpl.kind === 'blocks-module' || (Array.isArray(tpl.comps) && tpl.kind !== 'blocks')) {
      if (!Array.isArray(tpl.comps) || !tpl.comps.length) {
        return verdict(
          VERDICT.INCOMPATIBLE,
          '模組範本沒有零件，無法加入作品',
          [targetLabel],
          '請確認範本內至少有一個有效零件',
          { currentSlots, neededSlots: 0, maxSlots, remainingSlots, sourceKind: 'invalid-template', accepted }
        );
      }
      neededSlots = 1;
      sourceKind = accepted ? 'accepted-single' : (tpl.kind === 'blocks-module' ? 'local-single' : 'legacy-template');
    } else {
      return verdict(
        VERDICT.INCOMPATIBLE,
        '不支援的範本格式（僅支援單一模組或組合積木範本）',
        [targetLabel],
        '請改用 blocks-module 或 blocks-composite 範本加入',
        { currentSlots, neededSlots: 0, maxSlots, remainingSlots, sourceKind: 'invalid-template', accepted: false }
      );
    }
  } else {
    return verdict(
      VERDICT.INCOMPATIBLE,
      '未提供有效的模組識別碼或範本',
      [],
      '請指定要加入的模組',
      { currentSlots, neededSlots: 0, maxSlots, remainingSlots, sourceKind: 'unknown', accepted: false }
    );
  }

  if (tpl.kind === 'blocks-composite') {
    const struct = compositeStructureOk(tpl);
    if (!struct.ok) {
      return verdict(
        VERDICT.INCOMPATIBLE,
        struct.reason,
        [targetLabel],
        '請檢查組合積木範本的模組邊界',
        { currentSlots, neededSlots, maxSlots, remainingSlots, sourceKind, accepted }
      );
    }
  }

  if (currentSlots + neededSlots > maxSlots) {
    const overBy = currentSlots + neededSlots - maxSlots;
    return verdict(
      VERDICT.INCOMPATIBLE,
      `加入「${targetLabel}」需要 ${neededSlots} 個設計名額，目前已有 ${currentSlots} 個，合計 ${currentSlots + neededSlots} 個超過上限 ${maxSlots} 個（僅剩 ${remainingSlots} 個名額）`,
      [targetLabel],
      `請先移除至少 ${overBy} 個不用的設計，或改選所需名額不超過 ${remainingSlots} 個的模組`,
      { currentSlots, neededSlots, maxSlots, remainingSlots, sourceKind, accepted }
    );
  }

  const neededParts = tpl.kind === 'blocks-composite' ? tpl.modules.length : 1;
  if (workMods.length + neededParts > PART_LIMIT) {
    return verdict(
      VERDICT.INCOMPATIBLE,
      `加入「${targetLabel}」需要 ${neededParts} 片，目前已有 ${workMods.length} 片，超過上限 ${PART_LIMIT} 片`,
      [targetLabel],
      '請先移除不用的設計',
      { currentSlots, neededSlots, maxSlots, remainingSlots, sourceKind, accepted }
    );
  }

  const fabConflict = checkMotorFabricationConflict(work, tpl.comps, tpl.fabrication);
  if (fabConflict) {
    return verdict(
      VERDICT.INCOMPATIBLE,
      `此模組的 ${fabConflict} 馬達加工規格與目前作品不同，不可直接覆寫`,
      [targetLabel],
      '請先核對作品與模組的馬達加工設定後再加入',
      { currentSlots, neededSlots, maxSlots, remainingSlots, sourceKind, accepted, motorFabricationConflict: fabConflict }
    );
  }

  const reason = accepted
    ? `來源資格、設計名額（${currentSlots} + ${neededSlots} / ${maxSlots}，剩餘 ${remainingSlots - neededSlots}）與實例邊界安全皆通過`
    : `可安全加入（${currentSlots} + ${neededSlots} / ${maxSlots}，剩餘 ${remainingSlots - neededSlots}）；此來源無標準化目錄認證，加入後將依實際幾何核對`;

  return verdict(
    VERDICT.PASS,
    reason,
    [targetLabel],
    null,
    { currentSlots, neededSlots, maxSlots, remainingSlots, sourceKind, accepted }
  );
}

async function ensurePinSceneLoaded(work) {
  if (work?.modules?.some(m => m.mount?.face?.selection?.pin || m.mount?.face?.selection?.axles)) {
    await loadAssemblyPinScene();
  }
}

async function evaluateFastenerCandidate(workCopy, childId, to, face, fastenerKind, options, pose, positionedOk) {
  if (!fastenerKind || fastenerKind === 'none') {
    return verdict(
      VERDICT.NEEDS_CHECK,
      '已定位，尚未固定',
      [childId, to.module, face.childPart],
      '請選擇固定方式（如榫槽＋M3 或金屬角碼）',
      { mounted: true, positionedOk, locked: false, fastenerKind: null }
    );
  }

  let fsel;
  try {
    fsel = faceFastenerSelection(stripFasteners(face.selection), fastenerKind, {
      offsets: options.offsets || {},
      childPart: face.childPart,
      tabNut: options.tabNut || { ...TAB_NUT_DEFAULTS, contactMode: 'actual' }
    });
  } catch (err) {
    return verdict(
      VERDICT.INCOMPATIBLE,
      err.message,
      [childId, to.module, face.childPart],
      '保留目前定位，請改選此接合支援的固定方式',
      { mounted: true, positionedOk, locked: false, fastenerConflict: true, fastenerKind, reason: err.message }
    );
  }

  const fc = buildFaceCandidate(workCopy, {
    childId,
    reselect: true,
    hostEndpoint: { ...to, moduleId: to.module },
    childEndpoint: { partId: face.childPart },
    selection: fsel
  });

  if (!fc.ok) {
    const conflictReason = fc.reason || fc.tabNut?.reason || fc.bracket?.reason || '固定方式與目前位置或孔位衝突';
    return verdict(
      VERDICT.INCOMPATIBLE,
      conflictReason,
      [childId, to.module, face.childPart],
      '保留目前定位，請改選其他固定方式或調整偏移位置',
      { mounted: true, positionedOk, locked: false, fastenerConflict: true, fastenerKind, reason: conflictReason }
    );
  }

  const vf = await validateFaceCandidate(fc, pose);
  const collisions = movedCollisions(vf, childId);
  if (!vf.saveable || vf.validation?.status === 'fail' || collisions.length > 0) {
    const conflictReason = vf.reason
      || vf.validation?.checks?.find(c => c.status === 'fail' && c.reason)?.reason
      || (collisions.length ? '固定件與周邊板件發生干涉' : '固定候選驗證失敗');
    return verdict(
      VERDICT.INCOMPATIBLE,
      conflictReason,
      [childId, to.module, face.childPart],
      '保留目前定位，請改選固定方式或調整偏移避開干涉',
      {
        mounted: true,
        positionedOk,
        locked: false,
        fastenerConflict: true,
        fastenerKind,
        reason: conflictReason,
        collisions
      }
    );
  }

  return verdict(
    VERDICT.PASS,
    `位置與${fastenerKind === 'tab-nut' ? '榫槽＋M3' : '金屬角碼'}固定候選皆通過核對`,
    [childId, to.module, face.childPart],
    '可確認套用此固定方式',
    {
      mounted: true,
      positionedOk,
      locked: false,
      candidateLocked: true,
      fastenerConflict: false,
      fastenerKind,
      validationStatus: vf.validation?.status
    }
  );
}

/**
 * Inspect an existing mount on `childId` or test a candidate mount to `{ hostId / hit, ... }`.
 * Strictly read-only; never mutates `work`.
 */
export async function checkModuleMount(work, childId, options = {}) {
  const pose = options.pose || { theta: 0 };
  const workCopy = workWithTopo(work);
  const childMod = (workCopy.modules || []).find(m => m && m.id === childId);
  if (!childMod) {
    return verdict(
      VERDICT.INCOMPATIBLE,
      '找不到指定的子模組實例',
      [childId],
      '請確認模組已加入作品',
      { mounted: false, positionedOk: false, locked: false }
    );
  }

  await ensurePinSceneLoaded(workCopy);

  const isCandidateMode = Boolean(options.hostId || options.hit);

  // ---------- Mode (a): Inspect existing mount ----------
  if (!isCandidateMode) {
    const mount = childMod.mount;
    if (!mount) {
      return verdict(
        VERDICT.NEEDS_CHECK,
        '模組尚未安裝到任何承接面',
        [childId],
        '請在組立中將此模組放到承接板面上並確認定位',
        { mounted: false, positionedOk: false, locked: false }
      );
    }

    if (!mount.face) {
      const locked = isLockedMount(mount);
      const fastenerKind = mountFastenerKind(mount);
      if (options.fastenerKind) {
        return verdict(
          VERDICT.NOT_APPLICABLE,
          '此接合為平面或直角軸邊接合，不適用六面接合固定件檢查',
          [childId, mount.to?.module],
          null,
          { mounted: true, positionedOk: true, locked, fastenerKind }
        );
      }
      if (locked) {
        return verdict(
          VERDICT.PASS,
          '已完成直角接合與轉接件設定',
          [childId, mount.to?.module],
          null,
          { mounted: true, positionedOk: true, locked: true, fastenerKind, mountKind: 'orthogonal' }
        );
      }
      return verdict(
        VERDICT.NEEDS_CHECK,
        '已平面定位，尚未設定固定件或選面鎖固',
        [childId, mount.to?.module],
        '請確認是否需要改用選面接合並鎖固',
        { mounted: true, positionedOk: true, locked: false, fastenerKind: null, mountKind: 'planar' }
      );
    }

    const { to, face } = mount;
    const locked = isLockedMount(mount);
    const fastenerKind = mountFastenerKind(mount);

    // First verify positioning itself (with existing fasteners stripped when testing a candidate fastener)
    if (options.fastenerKind) {
      let positionedOk = true;
      const posCand = buildFaceCandidate(workCopy, {
        childId,
        reselect: true,
        hostEndpoint: { ...to, moduleId: to.module },
        childEndpoint: { partId: face.childPart },
        selection: stripFasteners(face.selection)
      });
      if (!posCand.ok) {
        positionedOk = false;
      } else {
        const vPos = await validateFaceCandidate(posCand, pose);
        if (!vPos.saveable || vPos.validation?.status === 'fail' || movedCollisions(vPos, childId).length > 0) {
          positionedOk = false;
        }
      }

      if (!positionedOk) {
        return verdict(
          VERDICT.INCOMPATIBLE,
          '目前定位本身已無解或發生板件干涉，無法套用固定件',
          [childId, to.module, face.childPart],
          '請先調整定位方向或偏移位置',
          { mounted: true, positionedOk: false, locked: false, fastenerConflict: false, fastenerKind: options.fastenerKind }
        );
      }

      return evaluateFastenerCandidate(workCopy, childId, to, face, options.fastenerKind, options, pose, true);
    }

    // Validate the existing mount as-is without rebuilding away pins/axles
    const existingCandidate = {
      ok: true,
      work: workCopy,
      sourceRevision: 'existing',
      selectionRevision: 'existing',
      validation: {
        checks: [
          { status: 'pass', code: 'placement_valid' },
          { status: locked ? 'pass' : 'not_checked', code: locked ? 'fastener_valid' : 'fastener_not_requested' }
        ]
      }
    };
    const scene = faceCandidateModel(existingCandidate, pose);
    if (!scene?.solveValidity?.valid) {
      return verdict(
        VERDICT.INCOMPATIBLE,
        scene?.solveValidity?.reason || '目前接合姿態幾何求解失敗',
        [childId, to.module, face.childPart],
        '請檢查幾何約束與接合方向',
        { mounted: true, positionedOk: false, locked: false, fastenerKind }
      );
    }

    const boundary = resolveModuleBoundary(workCopy, childId);
    const memberSet = new Set(boundary.ok ? boundary.memberIds : [childId]);
    const diagFail = scene.catalog?.extras?.diagnostics?.find(
      d => d.status === 'fail' && (!d.moduleId || memberSet.has(d.moduleId))
    );
    if (diagFail) {
      return verdict(
        VERDICT.INCOMPATIBLE,
        diagFail.reason || '固定件幾何診斷失敗',
        [childId, to.module, face.childPart],
        '請修改固定方式或調整偏移位置',
        {
          mounted: true,
          positionedOk: true,
          locked: false,
          fastenerConflict: true,
          fastenerKind,
          reason: diagFail.reason
        }
      );
    }

    const vf = await validateFaceCandidate(existingCandidate, pose, undefined, scene);
    const collisions = movedCollisions(vf, childId);
    if (!vf.saveable || vf.validation?.status === 'fail' || collisions.length > 0) {
      const failReason = vf.reason
        || (collisions.length ? '接合位置與現有零件發生干涉' : '目前接合無法通過驗證');
      return verdict(
        VERDICT.INCOMPATIBLE,
        failReason,
        [childId, to.module, face.childPart],
        '請調整偏移、轉向或更換承接面',
        {
          mounted: true,
          positionedOk: false,
          locked: false,
          fastenerKind,
          collisions,
          validationStatus: vf.validation?.status
        }
      );
    }

    if (!locked) {
      return verdict(
        VERDICT.NEEDS_CHECK,
        '已定位，尚未固定',
        [childId, to.module, face.childPart],
        '請選擇固定方式（如榫槽＋M3 或金屬角碼）',
        {
          mounted: true,
          positionedOk: true,
          locked: false,
          fastenerKind: null,
          validationStatus: vf.validation?.status
        }
      );
    }

    return verdict(
      VERDICT.PASS,
      '已完成定位與固定核對',
      [childId, to.module, face.childPart],
      null,
      {
        mounted: true,
        positionedOk: true,
        locked: true,
        fastenerKind,
        validationStatus: vf.validation?.status
      }
    );
  }

  // ---------- Mode (b): Test candidate mount ----------
  if (options.hit) {
    // Ensure childId is unmounted in candidate source if testing drop-mount on an existing module
    const dropSource = childMod.mount
      ? { ...workCopy, modules: workCopy.modules.map(m => (m.id === childId ? { ...m, mount: null } : m)) }
      : workCopy;
    const drop = inferDropMount(dropSource, {
      id: childId,
      hit: options.hit,
      pose,
      keep: options.keep || {}
    });
    if (!drop.ok) {
      return verdict(
        VERDICT.INCOMPATIBLE,
        drop.reason || '落點定位失敗',
        [childId, drop.hostId].filter(Boolean),
        '請將模組放到有效的承接板面上',
        { mounted: false, positionedOk: false, locked: false, code: drop.code }
      );
    }
    const vPos = await validateFaceCandidate(drop.candidate, pose);
    const collisions = movedCollisions(vPos, childId);
    if (!vPos.saveable || vPos.validation?.status === 'fail' || collisions.length > 0) {
      return verdict(
        VERDICT.INCOMPATIBLE,
        vPos.reason || (collisions.length ? '落點位置與現有零件發生干涉' : '落點候選無法驗證'),
        [childId, drop.hostId, drop.hostPart, drop.childPart].filter(Boolean),
        '請改放其他承接面或調整偏移位置',
        {
          mounted: false,
          positionedOk: false,
          locked: false,
          hostId: drop.hostId,
          hostPart: drop.hostPart,
          childPart: drop.childPart,
          collisions
        }
      );
    }

    if (options.fastenerKind && options.fastenerKind !== 'none') {
      const mountedMod = vPos.work.modules.find(m => m.id === childId);
      return evaluateFastenerCandidate(
        vPos.work,
        childId,
        mountedMod.mount.to,
        mountedMod.mount.face,
        options.fastenerKind,
        options,
        pose,
        true
      );
    }

    return verdict(
      VERDICT.NEEDS_CHECK,
      '已定位，尚未固定',
      [childId, drop.hostId, drop.hostPart, drop.childPart].filter(Boolean),
      '請選擇固定方式（如榫槽＋M3 或金屬角碼）',
      {
        mounted: true,
        positionedOk: true,
        locked: false,
        hostId: drop.hostId,
        hostPart: drop.hostPart,
        childPart: drop.childPart,
        selection: drop.selection
      }
    );
  }

  // Candidate mount via hostId
  const hostId = options.hostId;
  if (hostId === childId) {
    return verdict(
      VERDICT.INCOMPATIBLE,
      '不能將模組安裝到自己身上',
      [childId],
      '請選擇其他承接模組',
      { mounted: false, positionedOk: false, locked: false }
    );
  }
  const hostMod = (workCopy.modules || []).find(m => m && m.id === hostId);
  if (!hostMod) {
    return verdict(
      VERDICT.INCOMPATIBLE,
      '找不到指定的承接模組',
      [childId, hostId],
      '請確認目標承接模組存在於作品中',
      { mounted: false, positionedOk: false, locked: false }
    );
  }

  const stockMm = Number(workCopy.stockMm || workCopy.fabrication?.cnc?.stockThicknessMm || FABRICATION_DEFAULTS.cnc.stockThicknessMm);
  const surfaceArgs = moduleId => ({
    comps: workCopy.comps,
    modules: workCopy.modules,
    params: workCopy.params,
    moduleId,
    exportSettings: workCopy.exportSettings || workCopy.fabrication?.export || {},
    fabrication: workCopy.fabrication,
    thicknessMm: stockMm,
    drilling: true
  });

  let hostPart = options.hostPart;
  if (!hostPart) {
    const hostSurfaces = selectableMountSurfaces(surfaceArgs(hostId)).filter(s => !s.blockedReason);
    if (!hostSurfaces.length) {
      return verdict(
        VERDICT.INCOMPATIBLE,
        '目標模組沒有可用的承接板面',
        [childId, hostId],
        '請改選具有固定承接板面的模組',
        { mounted: false, positionedOk: false, locked: false }
      );
    }
    if (hostSurfaces.length > 1) {
      return verdict(
        VERDICT.NEEDS_CHECK,
        '承接模組有多片可用板面，請指定 hostPart',
        [childId, hostId],
        '請明確指定要承接的板件編號',
        { mounted: false, positionedOk: false, locked: false, hostChoices: hostSurfaces.map(s => s.compId || 'frame') }
      );
    }
    hostPart = hostSurfaces[0].kind === 'frame' ? 'frame' : hostSurfaces[0].compId;
  }

  let childPart = options.childPart;
  if (!childPart) {
    const childSurfaces = selectableMountSurfaces(surfaceArgs(childId)).filter(
      s => !s.blockedReason && (s.kind === 'frame' || isFixedMountPart(workCopy.comps.find(c => c.id === s.compId)))
    );
    if (!childSurfaces.length) {
      return verdict(
        VERDICT.INCOMPATIBLE,
        '子模組沒有可固定的座板',
        [childId, hostId],
        '請先在設計中指定固定座板',
        { mounted: false, positionedOk: false, locked: false }
      );
    }
    if (childSurfaces.length > 1) {
      return verdict(
        VERDICT.NEEDS_CHECK,
        '子模組有多片固定板，請指定 childPart',
        [childId, hostId],
        '請明確指定要固定的子模組座板',
        { mounted: false, positionedOk: false, locked: false, childChoices: childSurfaces.map(s => s.compId || 'frame') }
      );
    }
    childPart = childSurfaces[0].kind === 'frame' ? 'frame' : childSurfaces[0].compId;
  }

  const posSel = {
    hostFace: options.hostFace || 'top',
    childFace: options.childFace || 'bottom',
    alignU: options.alignU ?? 0,
    alignV: options.alignV ?? 0,
    offsetU: options.offsetU ?? 0,
    offsetV: options.offsetV ?? 0,
    gap: options.gap ?? 0,
    quarterTurns: options.quarterTurns ?? 0
  };
  const hostEndpoint = hostPart === 'frame'
    ? { moduleId: hostId, frame: { edge: options.frameEdge ?? 0 } }
    : { moduleId: hostId, partId: hostPart };
  const childEndpoint = { partId: childPart };

  const posCand = buildFaceCandidate(workCopy, {
    childId,
    reselect: true,
    hostEndpoint,
    childEndpoint,
    selection: posSel
  });

  if (!posCand.ok) {
    return verdict(
      VERDICT.INCOMPATIBLE,
      posCand.reason || '無法建立選面定位候選',
      [childId, hostId, hostPart, childPart],
      '請改選承接面、接觸面或旋轉方向',
      { mounted: false, positionedOk: false, locked: false, hostId, hostPart, childPart }
    );
  }

  if ((posSel.offsetU !== 0 || posSel.offsetV !== 0) && !overHost(posCand, posSel)) {
    return verdict(
      VERDICT.INCOMPATIBLE,
      '這個偏移位置會讓組件離開承接板面',
      [childId, hostId, hostPart, childPart],
      '請縮小偏移量使接觸面中心保持在承接板範圍內',
      { mounted: false, positionedOk: false, locked: false, hostId, hostPart, childPart }
    );
  }

  const vPos = await validateFaceCandidate(posCand, pose);
  const collisions = movedCollisions(vPos, childId);
  if (!vPos.saveable || vPos.validation?.status === 'fail' || collisions.length > 0) {
    return verdict(
      VERDICT.INCOMPATIBLE,
      vPos.reason || (collisions.length ? '接合位置與現有零件發生干涉' : '定位姿態驗證失敗'),
      [childId, hostId, hostPart, childPart],
      '請調整方向、接觸面或偏移以避開干涉',
      {
        mounted: false,
        positionedOk: false,
        locked: false,
        hostId,
        hostPart,
        childPart,
        collisions,
        validationStatus: vPos.validation?.status
      }
    );
  }

  if (options.fastenerKind && options.fastenerKind !== 'none') {
    const mountedMod = vPos.work.modules.find(m => m.id === childId);
    return evaluateFastenerCandidate(
      vPos.work,
      childId,
      mountedMod.mount.to,
      mountedMod.mount.face,
      options.fastenerKind,
      options,
      pose,
      true
    );
  }

  return verdict(
    VERDICT.NEEDS_CHECK,
    '已定位，尚未固定',
    [childId, hostId, hostPart, childPart],
    '請選擇固定方式（如榫槽＋M3 或金屬角碼）',
    {
      mounted: true,
      positionedOk: true,
      locked: false,
      hostId,
      hostPart,
      childPart,
      selection: posSel,
      validationStatus: vPos.validation?.status
    }
  );
}

/**
 * Inspect EVERY drive channel individually inside `rootModuleId`.
 */
export async function checkModuleDrive(work, rootModuleId, { pose = { theta: 0 } } = {}) {
  const ins = await inspectModuleInstance(work, rootModuleId, {
    includeGeometry: true,
    includeEnvelope: true,
    pose
  });
  if (!ins.ok) {
    return verdict(
      VERDICT.INCOMPATIBLE,
      ins.reason || '找不到指定的模組實例',
      [rootModuleId],
      '請確認模組存在於作品中',
      { channels: [], passiveInputs: [], unverified: [] }
    );
  }

  const channels = ins.drive?.channels || [];
  const passiveInputs = ins.drive?.passiveInputs || [];
  const validAll = ins.envelope?.motionSampled?.validAll;
  const unverified = ins.evidence?.unverified || [];

  if (!channels.length) {
    if (passiveInputs.length > 0) {
      return verdict(
        VERDICT.NEEDS_CHECK,
        '模組僅含被動滑軌或手動連桿，無獨立動力通道',
        [rootModuleId, ...passiveInputs.map(p => p.compId)],
        '須連接外部連桿或手動輸入才能運動',
        { channels: [], passiveInputs, validAll, unverified }
      );
    }
    const hasMovable = (ins.interfaces?.motionOutputs || []).length > 0;
    return verdict(
      hasMovable ? VERDICT.NEEDS_CHECK : VERDICT.NOT_APPLICABLE,
      hasMovable ? '模組未配置馬達或致動器，須外部輸入帶動' : '此模組為靜態結構或無動力通道',
      [rootModuleId],
      hasMovable ? '請確認外部動力接點或連桿輸入' : null,
      { channels: [], passiveInputs: [], validAll, unverified }
    );
  }

  const channelReports = [];
  const failReasons = [];
  const failObjects = [rootModuleId];

  for (const ch of channels) {
    const chIssues = [];
    if (ch.kind === 'jga25-370') {
      if (ch.shaftMask !== 15) {
        chIssues.push(`輸送架四軸未全部裝入（liftAxes=${ch.shaftMask}，須為 15）`);
      }
      if (ch.driveStage < 2) {
        chIssues.push(`輸送架上置馬達與鏈傳動尚未裝妥（liftDrive=${ch.driveStage}，須 >= 2）`);
      }
      if (ins.transfer?.worldPoseStatus === '不相容') {
        chIssues.push(ins.transfer.reason || '輸送架軸孔或空間姿態無效');
      }
    } else if (ch.connected === false) {
      chIssues.push(`致動器 ${ch.motorId} 尚未完整連接機架與輸出連桿`);
    }

    const chStatus = chIssues.length ? VERDICT.INCOMPATIBLE : VERDICT.PASS;
    if (chStatus === VERDICT.INCOMPATIBLE) {
      failReasons.push(...chIssues);
      failObjects.push(ch.compId, ch.channelId, ch.motorId ? `motor:${ch.motorId}` : null);
    }
    channelReports.push({
      channelId: ch.channelId,
      motorId: ch.motorId,
      kind: ch.kind,
      compId: ch.compId,
      moduleId: ch.moduleId,
      rangeDeg: ch.rangeDeg ? [...ch.rangeDeg] : null,
      connected: ch.connected,
      ...(ch.shaftMask !== undefined ? { shaftMask: ch.shaftMask, driveStage: ch.driveStage } : {}),
      status: chStatus,
      reason: chIssues.length ? chIssues.join('；') : '動力通道已連接',
      limits: ch.limits
    });
  }

  if (validAll === false) {
    failReasons.push('動力行程內部分取樣角度無法求解');
  }

  if (failReasons.length > 0) {
    return verdict(
      VERDICT.INCOMPATIBLE,
      `動力檢查未通過：${failReasons.join('；')}`,
      failObjects,
      '請補齊缺漏軸組／傳動、重新連接馬達或縮減無解的擺角範圍',
      {
        channels: channelReports,
        passiveInputs,
        validAll: validAll ?? false,
        samplePoseCount: ins.envelope?.motionSampled?.poseCount ?? 0,
        unverified
      }
    );
  }

  return verdict(
    VERDICT.PASS,
    `共 ${channelReports.length} 路獨立動力通道已連接且離散取樣姿態皆可求解（扭矩與負載尚未實測）`,
    [rootModuleId, ...channelReports.map(c => c.compId)],
    null,
    {
      channels: channelReports,
      passiveInputs,
      validAll: true,
      samplePoseCount: ins.envelope?.motionSampled?.poseCount ?? 0,
      kinematicOnly: true,
      unverified
    }
  );
}

const vecNorm = v => {
  if (!v || !Number.isFinite(v.x) || !Number.isFinite(v.y) || !Number.isFinite(v.z)) return null;
  const len = Math.hypot(v.x, v.y, v.z);
  if (len < 1e-9) return null;
  return { x: v.x / len, y: v.y / len, z: v.z / len };
};
const vecDot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
const vecSub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });

function resolveChassisForwardWorld(work, rootModuleId, chassisId, chassisForward) {
  if (chassisForward) return vecNorm(chassisForward);

  const modules = Array.isArray(work?.modules) ? work.modules : [];
  let targetId = chassisId || null;
  if (!targetId) {
    // Walk mount chain upward to see if mounted on a chassis module
    let cur = modules.find(m => m.id === rootModuleId);
    const seen = new Set();
    while (cur?.mount?.to?.module && !seen.has(cur.id)) {
      seen.add(cur.id);
      const parent = modules.find(m => m.id === cur.mount.to.module);
      if (!parent) break;
      const b = resolveModuleBoundary(work, parent.id);
      const meta = moduleSpecMeta(b.sourceId);
      if (meta?.primaryUse === '移動' || parent.forwardAxis) {
        targetId = parent.id;
        break;
      }
      cur = parent;
    }
  }
  if (!targetId) return null;

  const mod = modules.find(m => m.id === targetId);
  const boundary = resolveModuleBoundary(work, targetId);
  const meta = moduleSpecMeta(boundary.sourceId);
  const localAxis = mod?.forwardAxis?.axis || (Number.isFinite(mod?.forwardAxis?.x) ? mod.forwardAxis : null) || meta?.forwardAxis?.axis || null;
  if (!localAxis) return null;

  try {
    const params = work?.topo?.params || work?.params || {};
    const ax = placedModuleAxes({ comps: work.comps || [], modules, params }, targetId);
    return vecNorm({
      x: localAxis.x * ax[0][0] + localAxis.y * ax[1][0] + localAxis.z * ax[2][0],
      y: localAxis.x * ax[0][1] + localAxis.y * ax[1][1] + localAxis.z * ax[2][1],
      z: localAxis.x * ax[0][2] + localAxis.y * ax[1][2] + localAxis.z * ax[2][2]
    });
  } catch {
    return null;
  }
}

/**
 * Evaluate task-specific requirements (e.g. 'ball-transfer', 'support-check').
 */
export async function checkModuleTask(
  work,
  rootModuleId,
  task,
  { chassisId, chassisForward, chassisUp = { x: 0, y: 0, z: 1 }, pose = { theta: 0 } } = {}
) {
  if (!task) {
    return verdict(VERDICT.NOT_APPLICABLE, '未指定任務需求', [rootModuleId], null, {});
  }

  if ((!task.kind || task.kind === 'lift') && task.liftHeightMm !== undefined) {
    return verdict(
      VERDICT.NEEDS_CHECK,
      `升程 ${task.liftHeightMm} mm 待核對，未量測輸出端的垂直行程`,
      [rootModuleId],
      '請核對升降輸出端在最低與最高位置的垂直高度差',
      { targetLiftMm: task.liftHeightMm, actualLiftMm: null }
    );
  }

  if (task.kind === 'support-check') {
    const ins = await inspectModuleInstance(work, rootModuleId, { includeGeometry: false, pose });
    if (!ins.ok) {
      return verdict(VERDICT.INCOMPATIBLE, ins.reason || '找不到指定的模組實例', [rootModuleId], '請確認模組存在於作品中', {});
    }
    const secondSupports = ins.interfaces?.secondSupports || [];
    const isDual = secondSupports.length > 0;
    if (task.requireDualSupport && !isDual) {
      return verdict(
        VERDICT.INCOMPATIBLE,
        '目前僅單側支承，尚未建立獨立第二支點',
        [rootModuleId],
        '請在組立中加入獨立第二支點並以轉軸插銷連接',
        { supportKind: 'single-sided', secondSupportCount: 0, secondSupports }
      );
    }
    if (isDual) {
      return verdict(
        VERDICT.PASS,
        `已建立 ${secondSupports.length} 處獨立第二支點`,
        [rootModuleId, ...secondSupports.map(s => s.pinModuleId)],
        null,
        { supportKind: 'dual-supported', secondSupportCount: secondSupports.length, secondSupports }
      );
    }
    return verdict(
      VERDICT.NEEDS_CHECK,
      '目前為單側支承，尚未建立獨立第二支點',
      [rootModuleId],
      '若需承受懸臂負載，請加入獨立第二支點',
      { supportKind: 'single-sided', secondSupportCount: 0, secondSupports }
    );
  }

  if (task.kind === 'ball-transfer') {
    const ins = await inspectModuleInstance(work, rootModuleId, { includeGeometry: true, pose });
    if (!ins.ok) {
      return verdict(VERDICT.INCOMPATIBLE, ins.reason || '找不到指定的模組實例', [rootModuleId], '請確認模組存在於作品中', {});
    }
    const tr = ins.transfer;
    if (!tr || tr.status === '不適用') {
      return verdict(
        VERDICT.NOT_APPLICABLE,
        tr?.reason || '此模組沒有物件輸送路徑',
        [rootModuleId],
        '請選用具備輸送路徑的模組',
        { transfer: tr }
      );
    }
    const guideId = tr.guideCompId || rootModuleId;
    const targetDia = Number.isFinite(task.ballDiameterMm) ? task.ballDiameterMm : 42;
    const { tolDia, tolLift } = ballTaskTolerances(task);
    const diameterCheck = !Number.isFinite(tr.diameterMm)
      ? { status: VERDICT.NEEDS_CHECK, reason: '球徑尚未定義', actualMm: null, targetMm: targetDia }
      : Math.abs(tr.diameterMm - targetDia) <= tolDia
        ? { status: VERDICT.PASS, reason: `球徑 ${tr.diameterMm} mm 符合需求 ${targetDia} mm`, actualMm: tr.diameterMm, targetMm: targetDia }
        : { status: VERDICT.INCOMPATIBLE, reason: `球徑 ${tr.diameterMm} mm 與需求 ${targetDia} mm 不符（容差 ±${tolDia} mm）`, actualMm: tr.diameterMm, targetMm: targetDia };

    const conveyorCh = (ins.drive?.channels || []).find(c => c.kind === 'jga25-370' || c.compId === guideId);
    const driveIssues = [];
    if (!conveyorCh) driveIssues.push('缺少輸送架傳動狀態');
    else {
      if (conveyorCh.shaftMask !== 15) driveIssues.push(`缺少滾筒軸（liftAxes=${conveyorCh.shaftMask}，須為 15）`);
      if (conveyorCh.driveStage < 2) driveIssues.push(`上置馬達與鏈傳動尚未裝妥（liftDrive=${conveyorCh.driveStage}，須 >= 2）`);
    }
    const driveCheck = driveIssues.length
      ? { status: VERDICT.INCOMPATIBLE, reason: driveIssues.join('；'), shaftMask: conveyorCh?.shaftMask ?? 0, driveStage: conveyorCh?.driveStage ?? 0 }
      : { status: VERDICT.PASS, reason: '四軸與上置鏈傳動已就位', shaftMask: conveyorCh.shaftMask, driveStage: conveyorCh.driveStage };

    const physicalHandling = {
      status: VERDICT.NEEDS_CHECK,
      reason: '實體運球、球體接觸、鏈條張力與接球機構尚未實測'
    };

    const targetLift = Number.isFinite(task.liftHeightMm) ? task.liftHeightMm : 250;
    if (tr.worldPoseStatus === '不相容' || tr.status === '不相容') {
      const geoReason = tr.reason || '輸送架 3D 空間姿態或軸孔無效';
      const liftCheck = {
        status: VERDICT.INCOMPATIBLE,
        reason: geoReason,
        actualMm: null,
        targetMm: targetLift
      };
      const exitDirectionCheck = {
        status: VERDICT.NEEDS_CHECK,
        reason: '輸送架空間姿態無效，出口方向待核對',
        dot: null,
        actualDirection: null,
        expectedDirection: null
      };
      const failReasons = [...new Set([
        ...(driveCheck.status === VERDICT.INCOMPATIBLE ? [driveCheck.reason] : []),
        ...(diameterCheck.status === VERDICT.INCOMPATIBLE ? [diameterCheck.reason] : []),
        geoReason
      ])];
      return verdict(
        VERDICT.INCOMPATIBLE,
        failReasons.join('；'),
        [rootModuleId, guideId],
        '請補齊缺漏軸組／傳動或核對導引背板、左右側板軸孔狀態',
        {
          diameterCheck,
          liftCheck,
          driveCheck,
          exitDirectionCheck,
          physicalHandling,
          transfer: tr
        }
      );
    }

    const upUnit = vecNorm(chassisUp) || { x: 0, y: 0, z: 1 };
    const actualVerticalLift = tr.inlet && tr.peak
      ? +vecDot(vecSub(tr.peak, tr.inlet), upUnit).toFixed(4)
      : null;
    const liftCheck = actualVerticalLift === null
      ? { status: VERDICT.NEEDS_CHECK, reason: '無法量測世界座標垂直升程', actualMm: null, targetMm: targetLift }
      : Math.abs(actualVerticalLift - targetLift) <= tolLift
        ? { status: VERDICT.PASS, reason: `世界座標垂直升程 ${actualVerticalLift} mm 符合需求 ${targetLift} mm`, actualMm: actualVerticalLift, targetMm: targetLift }
        : { status: VERDICT.INCOMPATIBLE, reason: `世界座標垂直升程 ${actualVerticalLift} mm 與需求 ${targetLift} mm 不符（請確認是否直立安裝，勿以側板長度替代）`, actualMm: actualVerticalLift, targetMm: targetLift };

    const forwardWorld = resolveChassisForwardWorld(work, rootModuleId, chassisId, chassisForward);
    let exitDirectionCheck;
    if (!forwardWorld) {
      exitDirectionCheck = {
        status: VERDICT.NEEDS_CHECK,
        reason: '車頭方向未定，後送出口方向待核對',
        dot: null,
        actualDirection: tr.exitDirection || null,
        expectedDirection: null
      };
    } else {
      const desired = task.exitDirection || 'rear';
      const targetVec = desired === 'rear'
        ? { x: -forwardWorld.x, y: -forwardWorld.y, z: -forwardWorld.z }
        : desired === 'front'
          ? forwardWorld
          : vecNorm(desired);
      const actualDir = vecNorm(tr.exitDirection);
      if (!targetVec || !actualDir) {
        exitDirectionCheck = {
          status: VERDICT.NEEDS_CHECK,
          reason: '無法計算後送出口與目標方向向量',
          dot: null,
          actualDirection: tr.exitDirection || null,
          expectedDirection: targetVec
        };
      } else {
        const d = +vecDot(actualDir, targetVec).toFixed(4);
        if (d < -0.5) {
          exitDirectionCheck = {
            status: VERDICT.INCOMPATIBLE,
            reason: '出口方向相反（反向出口）',
            dot: d,
            actualDirection: actualDir,
            expectedDirection: targetVec
          };
        } else if (d < 0.7) {
          exitDirectionCheck = {
            status: VERDICT.INCOMPATIBLE,
            reason: '出口方向未對齊需求方向',
            dot: d,
            actualDirection: actualDir,
            expectedDirection: targetVec
          };
        } else {
          exitDirectionCheck = {
            status: VERDICT.PASS,
            reason: '出口方向對齊任務要求',
            dot: d,
            actualDirection: actualDir,
            expectedDirection: targetVec
          };
        }
      }
    }

    const hardChecks = [diameterCheck, liftCheck, driveCheck, exitDirectionCheck];
    const hardFails = hardChecks.filter(c => c.status === VERDICT.INCOMPATIBLE);
    const needsChecks = hardChecks.filter(c => c.status === VERDICT.NEEDS_CHECK);

    let overallStatus = VERDICT.PASS;
    let overallReason = '幾何球徑、垂直升程、傳動配置與出口方向皆符合需求；實體運球與鏈條張力仍待實測';
    let nextStep = '實體試組後確認運球接觸、鏈條張力與接球機構';

    if (hardFails.length > 0) {
      overallStatus = VERDICT.INCOMPATIBLE;
      overallReason = hardFails.map(c => c.reason).join('；');
      nextStep = '請依不合格項目調整安裝方向（如直立與朝向）或補齊軸組／傳動';
    } else if (needsChecks.length > 0) {
      overallStatus = VERDICT.NEEDS_CHECK;
      overallReason = `${needsChecks.map(c => c.reason).join('；')}；實體運球尚未實測`;
      nextStep = '請在底盤或任務設定中指定車頭方向，並進行實體運球測試';
    }

    return verdict(
      overallStatus,
      overallReason,
      [rootModuleId, guideId],
      nextStep,
      {
        diameterCheck,
        liftCheck,
        driveCheck,
        exitDirectionCheck,
        physicalHandling,
        transfer: tr
      }
    );
  }

  return verdict(
    VERDICT.NOT_APPLICABLE,
    `未定義任務類型「${task.kind}」的自動核對`,
    [rootModuleId],
    null,
    { task }
  );
}

/**
 * Check fabrication readiness while keeping 2D plate export, hole/fastener warnings,
 * and physical testing strictly separate.
 */
export async function checkModuleFabrication(work, rootModuleId, { pose = { theta: 0 } } = {}) {
  const ins = await inspectModuleInstance(work, rootModuleId, { includeFabrication: true, pose });
  if (!ins.ok) {
    return verdict(
      VERDICT.INCOMPATIBLE,
      ins.reason || '找不到指定的模組實例',
      [rootModuleId],
      '請確認模組存在於作品中',
      {}
    );
  }

  const fab = ins.fabrication || {};
  const plates = fab.plates || [];
  const dxfOk = fab.exportSupport?.dxf === '已檢查' && fab.status === '已檢查';

  const platesExport = dxfOk
    ? {
        status: VERDICT.PASS,
        reason: `可輸出 ${fab.exportSupport.dxfFileCount} 件 DXF 板材檔`,
        fileCount: fab.exportSupport.dxfFileCount,
        files: fab.exportSupport.dxfFiles || []
      }
    : plates.length === 0
      ? {
          status: VERDICT.NOT_APPLICABLE,
          reason: '此模組沒有可輸出 2D 板材',
          fileCount: 0,
          files: []
        }
      : {
          status: VERDICT.INCOMPATIBLE,
          reason: fab.exportSupport?.error || fab.reason || 'DXF 板材輸出檢查失敗',
          fileCount: 0,
          files: []
        };

  const warnings = [...new Set([
    ...(fab.exportSupport?.warnings || []),
    ...(fab.exportSupport?.cncWarnings || [])
  ])];
  const unlockedHostPlates = (ins.interfaces?.hostForOthers || []).filter(h => h.mountStatus === 'positioned-only');
  if (unlockedHostPlates.length) {
    warnings.push(...unlockedHostPlates.map(h => `${h.partName || h.partId} 已定位但尚未鎖固`));
  }
  if (ins.interfaces?.externalMounts?.selfMount && !ins.interfaces.externalMounts.selfMount.locked) {
    warnings.push('本模組與宿主間尚未確認固定件鎖固');
  }

  const holeAndFastenerWarnings = warnings.length > 0
    ? {
        status: VERDICT.NEEDS_CHECK,
        reason: warnings.join('；'),
        warnings
      }
    : {
        status: VERDICT.PASS,
        reason: '無幾何開孔或固定件警告（雷射切縫補償仍須依機台實測）',
        warnings: []
      };

  const physicalTest = {
    status: VERDICT.NEEDS_CHECK,
    reason: '實體加工試切、切縫補償、五金裝配與承載測試尚未實測',
    physicalTested: false
  };

  let status = VERDICT.PASS;
  let reason = `${platesExport.reason}；${holeAndFastenerWarnings.reason}；實體試切待核對`;
  let nextStep = '匯出 DXF 進行試切與五金實物核對';

  if (platesExport.status === VERDICT.INCOMPATIBLE) {
    status = VERDICT.INCOMPATIBLE;
    reason = platesExport.reason;
    nextStep = '請先修正造成 DXF 匯出失敗的幾何或孔槽問題';
  } else if (holeAndFastenerWarnings.status === VERDICT.NEEDS_CHECK) {
    status = VERDICT.NEEDS_CHECK;
    reason = `${platesExport.reason}；尚有加工或固定警示：${holeAndFastenerWarnings.reason}`;
    nextStep = '請檢視開孔／固定警示並於加工前核對實物配合';
  }

  return verdict(
    status,
    reason,
    [rootModuleId],
    nextStep,
    {
      platesExport,
      holeAndFastenerWarnings,
      physicalTest,
      plates,
      otherParts: fab.otherParts || [],
      fasteners: fab.fasteners || [],
      purchasedParts: fab.purchasedParts || []
    }
  );
}

/**
 * Run requested compatibility dimensions independently without collapsing them
 * into a single blanket pass badge.
 */
export async function checkModuleCompatibility(work, rootModuleId, context = {}) {
  const pose = context.pose || { theta: 0 };
  const hasExplicitFlags = ['join', 'mount', 'drive', 'task', 'fabrication'].some(k => k in context);
  const want = {
    join: Boolean(context.join),
    mount: hasExplicitFlags ? Boolean(context.mount) : true,
    drive: hasExplicitFlags ? Boolean(context.drive) : true,
    task: hasExplicitFlags ? Boolean(context.task) : Boolean(context.task),
    fabrication: hasExplicitFlags ? Boolean(context.fabrication) : true
  };

  const dimensions = {
    join: want.join
      ? checkModuleJoin(work, typeof context.join === 'string' || (context.join && typeof context.join === 'object') ? context.join : rootModuleId)
      : verdict(VERDICT.NOT_APPLICABLE, '未要求加入資格核對', [rootModuleId], null, {}),
    mount: want.mount
      ? await checkModuleMount(work, rootModuleId, { pose, ...(typeof context.mount === 'object' ? context.mount : {}) })
      : verdict(VERDICT.NOT_APPLICABLE, '未要求組立接合核對', [rootModuleId], null, {}),
    drive: want.drive
      ? await checkModuleDrive(work, rootModuleId, { pose, ...(typeof context.drive === 'object' ? context.drive : {}) })
      : verdict(VERDICT.NOT_APPLICABLE, '未要求動力核對', [rootModuleId], null, {}),
    task: want.task
      ? await checkModuleTask(work, rootModuleId, context.task, {
          chassisId: context.chassisId,
          chassisForward: context.chassisForward,
          chassisUp: context.chassisUp,
          pose
        })
      : verdict(VERDICT.NOT_APPLICABLE, '未指定任務需求', [rootModuleId], null, {}),
    fabrication: want.fabrication
      ? await checkModuleFabrication(work, rootModuleId, { pose, ...(typeof context.fabrication === 'object' ? context.fabrication : {}) })
      : verdict(VERDICT.NOT_APPLICABLE, '未要求製作核對', [rootModuleId], null, {})
  };

  return {
    ok: true,
    rootId: rootModuleId,
    dimensions
  };
}

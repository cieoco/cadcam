import { icon } from './icons.js';
import {slotCount,slotProblem} from './module-slots.js';
import {deriveMotorMounts} from './build-plan-core.js';
import {planActuatorPlateHoles} from './actuator-plate-holes.js';
import {editableNumber} from './numeric-input.js';
/**
 * blocks / module-editor
 *
 * 模組面板與模組庫控制器（M1c 刀 2，SDD-ASSEMBLY-MODULES §4.3、D8）。所有資料操作都呼叫
 * ./module-ops.js 的純函式，這裡只做選取判讀、面板狀態組裝與 DOM 呈現。
 */
import { S } from './state.js';
import { BUILTIN_MODULES } from './builtin-module-list.js';
import { isAcceptedModule } from './module-sources.js';
import { moduleSpecMeta } from './module-spec-meta.js';
import { prepareMotorParts } from './project-envelope.js';
import '../plugins/box-maker/panel-cuts.js'; // parseLibrary is synchronous
import { FABRICATION_DEFAULTS } from './fabrication-profile.js';
import { pointKeysFor } from './part-types.js';
import { selectionModule, compsInPlane } from './assembly.js';
import { mountPortName, moduleLabels } from './bench.js';
import {
  createModule, addOutput, inferOutput, outputBodies, mountModule, mountOrthogonal, unmountModule, dissolveModule, setMountFlip,
  moduleToTemplate, normalizeTemplate, instantiateTemplate, insertOffset, translateModule,
  compositeToTemplate, instantiateComposite, translateComposite, LIBRARY_MAX,
  parseLibrary, serializeLibrary
} from './module-operations.js';

// 操作失敗時的提示文字（module-ops 回傳的 reason code → 繁中訊息）。
const REASON_MESSAGES = {
  'not-found': '找不到可存成模組的零件。',
  'no-module': '找不到目標模組。',
  'invalid-output-body': '請選擇輸出端跟隨的零件。',
  'already-mounted': '這個模組已經裝好了。',
  'no-base': '模組沒有固定點，無法安裝。',
  'no-target': '請先選擇安裝目標。',
  'cycle': '不能裝到自己或子模組上。',
  'no-host': '找不到要安裝的宿主模組。',
  'no-output': '宿主沒有這個輸出端。',
  'unsolved': '目前姿態無法求解，先移動到能求解的角度再試。',
  'no-position': '算不出安裝位置。',
  'no-ref-pose': '算不出輸出端姿態。',
  'not-orthogonal': '這個輸出端不能直角安裝。',
  'not-mounted': '這個模組還沒安裝。',
  'host-invalid': '宿主目前解不出來，無法拆下。',
  'mounted': '請先拆下再解散。',
  'has-children': '還有模組裝在它上面，無法解散。'
};
function reasonMessage(reason) { return REASON_MESSAGES[reason] || (/。$/.test(reason)?reason:'操作失敗。'); }

// candidateId 是否為 ancestorId 的子孫（沿 mount 鏈往上走）——只給候選清單排除用，不影響 mountModule 本身的檢查。
function isDescendant(modules, candidateId, ancestorId) {
  const byId = new Map(modules.map(m => [m.id, m]));
  let cur = byId.get(candidateId);
  const seen = new Set();
  while (cur && cur.mount) {
    if (seen.has(cur.id)) break;
    seen.add(cur.id);
    const nextId = cur.mount.to.module;
    if (nextId === ancestorId) return true;
    cur = byId.get(nextId);
  }
  return false;
}

// 「加入模組」由上而下的分組；收合狀態只在本次使用中記住，不寫進作品。
const LIBRARY_GROUPS = [
  { id: 'blocks', label: '積木模組', open: true, empty: '目前沒有已驗收的積木模組。' },
  { id: 'local', label: '我的模組', open: true, empty: '還沒有收藏；選零件後展開「收藏／匯出此設計」即可存入。' },
  { id: 'legacy', label: '舊模組', open: false, empty: '目前沒有舊模組。' },
  { id: 'plugin', label: '外掛：盒櫃與收納', open: false, empty: '' }
];

const fileSafeName = (name, fallback) => {
  const cleaned = String(name || '').replace(/[\\/:*?"<>|\s]/g, '');
  return cleaned || fallback;
};

export function createModuleEditor(deps) {
  const {
    pushUndo, rebuild, draw, transient, downloadJson,
    viewCenter, loadLibraryText, saveLibraryText
  } = deps;
  // 切換視圖平面（id＝直角安裝模組；null＝主視圖）；由 app.js 注入，這裡不碰繪圖內部。
  const setViewPlane = deps.setViewPlane || (() => {});
  // H1：設計模式一次只看一個設計。插入／存成模組後把焦點切到新模組（先 focusModule 指定、rebuild/draw 之後再 fitToFocus 置中）。
  const focusModule = deps.focusModule || (() => {});
  const fitToFocus = deps.fitToFocus || (() => {});

  // 依零件 type 設定選取欄位（沒有注入 deps.select 時的預設行為）。
  function defaultSelect(comp) {
    S.selectedLinkId = null;
    S.selectedTriangleId = null;
    S.selectedGearId = null;
    S.selectedSliderId = null;
    S.selectedNodeId = null;
    if (comp.type === 'bar') S.selectedLinkId = comp.id;
    else if (comp.type === 'triangle') S.selectedTriangleId = comp.id;
    else if (comp.type === 'gear') S.selectedGearId = comp.id;
    else if (comp.type === 'slider') S.selectedSliderId = comp.id;
  }
  const select = deps.select || defaultSelect;

  // 目前選取（連桿／三點桿／滑塊／齒輪／節點，依優先序，同 selectionModule）所屬的模組 id；根／沒選 → null。
  function currentModuleId() {
    return selectionModule(S.comps, {
      linkId: S.selectedLinkId, triangleId: S.selectedTriangleId, sliderId: S.selectedSliderId,
      gearId: S.selectedGearId, nodeId: S.selectedNodeId
    });
  }
  // 目前選取要拿去操作的零件 id：優先取已選的零件本身；只選了節點時取引用它的第一個零件。
  function selectedCompId() {
    if (S.selectedLinkId) return S.selectedLinkId;
    if (S.selectedTriangleId) return S.selectedTriangleId;
    if (S.selectedSliderId) return S.selectedSliderId;
    if (S.selectedGearId) return S.selectedGearId;
    if (S.selectedNodeId) {
      const c = S.comps.find(comp =>
        pointKeysFor(comp).some(k => comp[k] && comp[k].id === S.selectedNodeId) ||
        (Array.isArray(comp.holes) && comp.holes.some(h => h && h.id === S.selectedNodeId)));
      return c ? c.id : null;
    }
    return null;
  }
  function motorState() {
    return { activeMotor: String(S.activeMotor), theta: S.theta, motorAngles: S.motorAngles };
  }

  // module-ops 回傳的 { ok, comps?, modules?, reason }：成功才 pushUndo + 套用 + rebuild/draw；失敗只提示。
  function applyResult(r) {
    if (!r || !r.ok) { transient(reasonMessage(r && r.reason)); return false; }
    pushUndo();
    if (r.comps) S.comps = r.comps;
    if (r.modules) S.modules = r.modules;
    rebuild(); draw();
    return true;
  }

  function outputNameOf(mod, outputId) {
    const o = (mod.outputs || []).find(x => x.id === outputId);
    return o ? o.name : outputId;
  }
  function buildMountLabel(mod) {
    const host = S.modules.find(m => m.id === mod.mount.to.module);
    const labels = moduleLabels(S.modules);
    const hostName = host ? labels.get(host.id) : mod.mount.to.module;
    if (mod.mount.face) return `六面接合 · ${hostName}（${mod.mount.face.selection.fastener ? '榫槽鎖固・試作' : '轉接件待設計'}）`;
    const hostEdgeName = mod.mount.to.frame || mod.mount.to.edge !== undefined ? mountPortName(S.comps, S.modules, mod.mount, S.topo.params) : null;   // C1：板／機架的邊
    const outName = hostEdgeName ? hostEdgeName : mod.mount.to.frame ? '機架' : mod.mount.to.body
      ? ((host && (host.outputs || []).find(o => o.body && o.body.id === mod.mount.to.body) || {}).name || mod.mount.to.body)
      : (host ? outputNameOf(host, mod.mount.to.output) : mod.mount.to.output);
    const flip = (mod.mount.flip ? '（翻面）' : '') + (mod.mount.orient && mod.mount.orient.tiltDeg ? ` 傾斜 ${mod.mount.orient.tiltDeg}°` : '');   // D4：傾斜角
    if (mod.mount.orient && mod.mount.orient.edge === 'child') return `⟂ 立在 ${hostName}・${outName}（${mod.mount.orient.face === -1 ? '下面' : '上面'}）${flip}`;   // D3
    if (mod.mount.orient) return `⟂ 直角裝在 ${hostName}・${outName}${flip}`;
    return `裝在 ${hostName}・${outName}${flip}`;
  }
  // 安裝候選：其他模組的每個輸出端，排除自己與自己的子孫；已安裝的模組不需要再列候選。
  function candidatesFor(mod) {
    if (mod.mount) return [];
    const list = [];
    const labels = moduleLabels(S.modules);
    S.modules.forEach(m => {
      if (m.id === mod.id || isDescendant(S.modules, m.id, mod.id)) return;
      (m.outputs || []).forEach(o => {
        const item = { module: m.id, output: o.id, label: `${labels.get(m.id)}・${o.name}` };
        if (o.orthogonal && (o.orthogonal.side === 1 || o.orthogonal.side === -1)) item.orthogonal = true;
        list.push(item);
      });
    });
    return list;
  }

  function library() {
    const builtins = BUILTIN_MODULES.map(m => {
      const accepted = isAcceptedModule(m), meta = accepted ? moduleSpecMeta(m.id) : null;
      const useTag = meta ? `${meta.primaryUse}${meta.gripKind ? `・${meta.gripKind}` : ''}` : '';
      return {
        kind: 'builtin', id: m.id, name: m.name,
        description: meta ? `${useTag}｜${meta.catalogHint || m.description}` : m.description,
        primaryUse: meta?.primaryUse || null,
        group: meta?.primaryUse === '收納' ? 'plugin' : accepted ? 'blocks' : 'legacy'
      };
    });
    const locals = parseLibrary(loadLibraryText()).map((t, index) => {
      const item = { kind: 'local', index, name: t.name, group: 'local' };
      if (t.kind === 'blocks-composite') { item.composite = true; item.moduleCount = t.modules.length; }
      return item;
    });
    return [...builtins, ...locals];
  }

  function panelState() {
    const hasSelection = !!(S.selectedLinkId || S.selectedTriangleId || S.selectedSliderId || S.selectedGearId || S.selectedNodeId);
    if (!hasSelection) return { visible: false };
    const modId = currentModuleId();
    if (modId == null) return { visible: true, kind: 'root' };
    const mod = S.modules.find(m => m.id === modId);
    if (!mod) return { visible: false };
    const mounted = !!mod.mount;
    const canSetOutput = !!S.selectedNodeId && inferOutput(S.comps, mod, S.selectedNodeId).ok;
    const hasChildren = S.modules.some(m => m.mount && m.mount.to.module === mod.id);
    const canDissolve = !mounted && !S.modules.some(m => m.mount && m.mount.to.module === mod.id);
    return {
      visible: true, kind: 'module', moduleId: mod.id, name: mod.name, mounted,
      mountLabel: mounted ? buildMountLabel(mod) : '未安裝',
      flipped: mounted && !!mod.mount.flip,
      orthogonal: mounted && !!mod.mount.orient,
      viewing: S.viewPlane === mod.id,
      candidates: candidatesFor(mod),
      canSetOutput, outputBodies: canSetOutput ? outputBodies(S.comps, mod, S.selectedNodeId) : [],
      canUnmount: mounted, canDissolve, hasChildren
    };
  }

  // ---- 插入模組實例（內建／本機模組庫）：ctx 依作品目前狀態計算，避免 token／馬達編號撞名 ----
  function usedMotorIdsOfWork() {
    const s = new Set();
    JSON.stringify(S.comps, (k, v) => { if (k === 'physicalMotor') s.add(String(v)); return v; });
    return s;
  }
  function existingTokensOfWork() {
    const s = new Set();
    S.comps.forEach(c => {
      if (c.id) s.add(c.id);
      pointKeysFor(c).forEach(k => { const p = c[k]; if (p && p.id) s.add(p.id); });
      if (Array.isArray(c.holes)) c.holes.forEach(h => { if (h && h.id) s.add(h.id); });
      for(const h of c.standardBlank?.mountHoles || [])if(h.id)s.add(h.id);
    });
    Object.keys(S.topo.params || {}).forEach(k => s.add(k));
    return s;
  }
  // 加入前先算加入後的設計數；超過時讀檔會捨棄多出的設計，所以在這裡就擋下。
  function roomFor(slots, name, parts = slots) {
    const full = slotProblem(S, slots, parts);
    if (!full) return true;
    transient(`「${name}」尚未加入：${full}`);
    return false;
  }
  // 新設計可帶入作品還沒用到的馬達型號規格；作品已在用的型號規格不同時不暗改，回 null。
  function fabricationFor(template, comps) {
    const fabrication = structuredClone(S.fabrication || FABRICATION_DEFAULTS);
    if (!template.fabrication) return fabrication;
    const used = new Set(deriveMotorMounts(S.comps).map(m => m.kind));
    for (const kind of new Set(deriveMotorMounts(comps).map(m => m.kind))) {
      const key = kind + 'Mount', settings = template.fabrication[key];
      if (!settings) continue;
      if (used.has(kind) && JSON.stringify(fabrication[key]) !== JSON.stringify(settings)) { transient('此設計的馬達加工規格與目前作品不同，尚未加入；請先核對加工設定。'); return null; }
      fabrication[key] = structuredClone(settings);
    }
    return fabrication;
  }
  // 只替加入的零件重算孔位占用；新零件不與原作品共用任何孔，原作品的孔、尺寸與待修項目都不動。
  function plannedParts(comps, params, modules, fabrication) {
    const plan = planActuatorPlateHoles({ comps, params: { ...S.topo.params, ...params }, modules, fabrication });
    if (!plan.ok) { transient(plan.message); return null; }
    return plan.comps;
  }
  // B7：插入組合積木——整組改名、整組挪開（只動主視圖零件），一次 pushUndo，選到根模組的第一個零件。
  function insertComposite(template) {
    if (!template) return false;
    if (!roomFor(slotCount(template.comps, template.modules), template.name, (template.modules || []).length)) return false;
    const existingTokens = existingTokensOfWork();
    S.modules.forEach(m => existingTokens.add(m.id));
    const r = instantiateComposite(template, {
      counter: S.counter,
      usedMotorIds: [...usedMotorIdsOfWork()],
      existingTokens,
      place: viewCenter()
    });
    const off = insertOffset(compsInPlane(S.comps, S.modules, null), compsInPlane(r.comps, r.modules, null), 80, { ...S.topo.params, ...r.params }, { sideBySide: true });
    if (off.dx !== 0 || off.dy !== 0) { const moved = translateComposite(r.comps, r.modules, off.dx, off.dy); r.comps = moved.comps; r.modules = moved.modules; }
    const fabrication = fabricationFor(template, r.comps);
    const added = fabrication && plannedParts(r.comps, r.params, r.modules, fabrication);
    if (!added) return false;
    pushUndo();
    S.comps = [...S.comps, ...added];
    S.fabrication = fabrication;
    Object.keys(r.params).forEach(k => { S.topo.params[k] = r.params[k]; });
    S.modules = [...S.modules, ...r.modules];
    S.counter = r.counter;
    const root = r.modules.find(m => !m.mount) || r.modules[0];
    const target = root && added.find(c => c.moduleId === root.id && (c.type === 'bar' || c.type === 'triangle' || c.type === 'gear' || c.type === 'slider'));
    if (root) focusModule(root.id);   // H1：先切到新積木的分頁，上一個設計就從畫面消失
    if (target) select(target);
    rebuild(); draw();
    if (root) fitToFocus();
    transient(`已加入組合積木「${template.name}」`);
    return true;
  }
  function insertTemplate(template) {
    if (!template) return false;
    if (template.kind === 'blocks-composite') return insertComposite(template);
    if (!roomFor(1, template.name)) return false;
    const ctx = {
      counter: S.counter,
      usedMotorIds: [...usedMotorIdsOfWork()],
      existingTokens: existingTokensOfWork(),
      place: viewCenter()
    };
    const r = instantiateTemplate(template, ctx);
    const fabrication = fabricationFor(template, r.comps);
    if (!fabrication) return false;

    const off = insertOffset(compsInPlane(S.comps, S.modules, null), r.comps, 80, { ...S.topo.params, ...r.params }, { sideBySide: true });
    if (off.dx !== 0 || off.dy !== 0) r.comps = translateModule(r.comps, r.module.id, off.dx, off.dy);
    const added = plannedParts(r.comps, r.params, [r.module], fabrication);
    if (!added) return false;
    pushUndo();
    S.comps = [...S.comps, ...added];
    S.fabrication=fabrication;
    Object.keys(r.params).forEach(k => { S.topo.params[k] = r.params[k]; });
    S.modules = [...S.modules, r.module];
    S.counter = r.counter;
    const target = added.find(c => c.type === 'bar' || c.type === 'triangle' || c.type === 'gear' || c.type === 'slider');
    focusModule(r.module.id);   // H1：先切到新模組的分頁，上一個設計就從畫面消失
    if (target) select(target);
    rebuild(); draw();
    fitToFocus();
    transient(`已加入新設計「${r.module.name}」；原作品保留，可到組立加入與接合。`);
    return true;
  }
  let inserting = false;
  async function insertBuiltin(id) {
    const entry = BUILTIN_MODULES.find(m => m.id === id);
    if (!entry || inserting) return false;
    inserting = true;
    const work = S.comps;
    const previousUndo = S.undoStack?.at(-1);
    try {
      const templates = await import('./builtin-templates.js');
      let template = templates.builtinTemplate(id);
      if (!template) {
        const examples = await import('./examples.js');
        await Promise.all([examples.loadUnitStarts(entry.source), entry.blocks && templates.loadModuleTemplates()]);
        template = templates.builtinTemplate(id);
      }
      if (!template) { transient(`找不到「${entry.name}」的來源範例，尚未加入；請重新整理後再試。`); return false; }
      await prepareMotorParts(template);   // 共用設計與插銷的處理程式按需載入，重建前要備妥
      if (work !== S.comps || previousUndo !== S.undoStack?.at(-1)) { transient(`載入「${entry.name}」期間作品已變更，尚未加入；請再點一次。`); return false; }
      return insertTemplate(template);
    } catch (error) {
      transient('加入模組失敗：' + error.message);
      return false;
    } finally {
      inserting = false;
    }
  }
  // 含共用設計或插銷接合的組合積木先載入處理程式；其他直接加入。
  function insertLocal(index) {
    const template = parseLibrary(loadLibraryText())[index] || null;
    if (!template?.modules?.some(m => m.designInstance || m.mount?.face?.selection?.pin || m.mount?.face?.selection?.axles)) return insertTemplate(template);
    if (inserting) return false;
    inserting = true;
    const work = S.comps, previousUndo = S.undoStack?.at(-1);
    return prepareMotorParts(template).then(() => {
      if (work === S.comps && previousUndo === S.undoStack?.at(-1)) return insertTemplate(template);
      transient(`載入「${template.name}」期間作品已變更，尚未加入；請再點一次。`); return false;
    }).catch(error => { transient('加入模組失敗：' + error.message); return false; }).finally(() => { inserting = false; });
  }

  // ---- 存成模組／改名 ----
  function saveAsModule() {
    const compId = selectedCompId();
    if (!compId) return;
    const name = `模組 ${S.modules.length + 1}`;
    const before = new Set(S.modules.map(m => m.id));
    if (applyResult(createModule(S.comps, S.modules, compId, name))) {
      const made = S.modules.find(m => !before.has(m.id));
      if (made) { focusModule(made.id); fitToFocus(); }   // H1：存成模組後切到它的分頁
    }
  }
  function rename(name) {
    const modId = currentModuleId();
    if (!modId) return;
    const clean = typeof name === 'string' ? name.replace(/[<>"'`]/g, '').slice(0, 40) : '';
    if (!clean) return;
    pushUndo();
    S.modules = S.modules.map(m => m.id === modId ? { ...m, name: clean } : m);
    rebuild(); draw();
  }

  // ---- 安裝／拆下／輸出端／解散 ----
  function mountTo(moduleId, outputId) {
    const selId = currentModuleId();
    if (!selId) { transient('請先選取要安裝的模組。'); return; }
    applyResult(mountModule(S.comps, S.modules, selId, { module: moduleId, output: outputId }, S.topo.params, motorState()));
  }
  // 直角安裝：同 mountTo，走 applyResult（一筆 undo）。
  function mountOrthogonalTo(moduleId, outputId) {
    const selId = currentModuleId();
    if (!selId) { transient('請先選取要安裝的模組。'); return; }
    applyResult(mountOrthogonal(S.comps, S.modules, selId, { module: moduleId, output: outputId }, S.topo.params, motorState(), { joint: (S.fabrication?.joint || FABRICATION_DEFAULTS.joint).defaultKind }));   // F1：接合件用作品的預設（fabrication.joint.defaultKind）
  }
  function unmount() {
    const modId = currentModuleId();
    if (!modId) return;
    applyResult(unmountModule(S.comps, S.modules, modId, S.topo.params, motorState()));
  }
  // 翻面／翻回：只改疊層順序（底板移到最外層），同 mountTo 走 applyResult（一筆 undo）。
  function toggleFlip() {
    const modId = currentModuleId();
    if (!modId) { transient('請先選取要翻面的模組。'); return; }
    const mod = S.modules.find(m => m.id === modId);
    applyResult(setMountFlip(S.comps, S.modules, modId, !(mod && mod.mount && mod.mount.flip)));
  }
  function setOutput(preferredBodyId) {
    const modId = currentModuleId();
    if (!modId || !S.selectedNodeId) { transient('請先選取模組內要設為輸出端的接點。'); return; }
    const mod = S.modules.find(m => m.id === modId);
    if (preferredBodyId === undefined && outputBodies(S.comps, mod, S.selectedNodeId).length > 1) {
      transient('請選擇輸出端跟隨的零件。'); return;
    }
    applyResult(addOutput(S.comps, S.modules, modId, S.selectedNodeId, undefined, preferredBodyId));
  }
  function dissolve() {
    const modId = currentModuleId();
    if (!modId) return;
    applyResult(dissolveModule(S.comps, S.modules, modId));
  }

  // ---- 我的模組庫：儲存 / 匯出 / 匯入 / 移除 ----
  // 收藏帶著用到的馬達加工規格，放進別的作品才不會換成另一組孔槽。
  function withFabrication(template) {
    return template && S.fabrication && deriveMotorMounts(template.comps).length ? { ...template, fabrication: structuredClone(S.fabrication) } : template;
  }
  // 寫入後讀回核對；瀏覽器空間不足或格式讀不回來時保留原模組庫，不可顯示已存入。
  function addToLibrary(templates) {
    const before = loadLibraryText(), lib = parseLibrary(before);
    const wanted = lib.length + templates.length;
    saveLibraryText(serializeLibrary([...lib, ...templates]));
    if (parseLibrary(loadLibraryText()).length === wanted) return true;
    if (loadLibraryText() !== before) saveLibraryText(before || '[]');
    transient(wanted > LIBRARY_MAX ? `我的模組最多 ${LIBRARY_MAX} 個，尚未存入；請先移除不用的模組。` : '這個瀏覽器無法保存這個模組，尚未存入；請改用匯出存成檔案。');
    return false;
  }
  function saveToLibrary() {
    const modId = currentModuleId();
    if (!modId) return;
    const template = withFabrication(moduleToTemplate(S.comps, S.modules, S.topo.params, modId));
    if (addToLibrary([template])) transient(`已存入我的模組庫「${template.name}」。`);
  }
  // B7：把選到的模組（含所有裝在它上面的模組）存成組合積木，進同一個本機模組庫。
  function saveCompositeToLibrary(moduleId) {
    let note = '';
    const template = withFabrication(compositeToTemplate(S.comps, S.modules, S.topo.params, moduleId, n => { note = `；有 ${n} 處接合接到組外零件，未一併收藏`; }));
    if (!template) { transient('找不到要存成組合積木的模組。'); return null; }
    if (!addToLibrary([template])) return null;
    renderLibrary();
    transient(`已存成組合積木「${template.name}」${note}`);
    return template;
  }
  // 組合積木匯出成 JSON 檔（可用「匯入模組」讀回，分享給別人）。
  function exportComposite(moduleId) {
    let note = '';
    const template = withFabrication(compositeToTemplate(S.comps, S.modules, S.topo.params, moduleId, n => { note = `；有 ${n} 處接合接到組外零件，未一併收藏`; }));
    if (!template) { transient('找不到要匯出的組合積木。'); return null; }
    downloadJson(template, `${fileSafeName(template.name, moduleId)}.blocks-composite.json`);
    transient(`已匯出組合積木「${template.name}」${note}`);
    return template;
  }
  function exportTemplate() {
    const modId = currentModuleId();
    if (!modId) return;
    const mod = S.modules.find(m => m.id === modId);
    const template = withFabrication(moduleToTemplate(S.comps, S.modules, S.topo.params, modId));
    downloadJson(template, `${fileSafeName(template.name, mod.id)}.blocks-module.json`);
  }
  function importLibraryText(text) {
    let data;
    try { data = JSON.parse(text); } catch { transient('模組檔案格式錯誤，未匯入。'); return; }
    const items = Array.isArray(data) ? data : [data];
    const added = items.map(normalizeTemplate).filter(r => r.ok).map(r => r.template);
    if (!added.length) { transient('沒有可匯入的模組。'); return; }
    if (addToLibrary(added)) transient(`已匯入 ${added.length} 個模組。`);
  }
  function removeFromLibrary(index) {
    const lib = parseLibrary(loadLibraryText());
    if (index < 0 || index >= lib.length) return;
    lib.splice(index, 1);
    saveLibraryText(serializeLibrary(lib));
  }

  // ---- DOM 呈現：零件盤的模組庫 + 檢查器旁的模組列 ----
  const groupOpen = {};
  function clearEl(el) { while (el.firstChild) el.removeChild(el.firstChild); }

  function buildLibraryBlock(item) {
    const div = document.createElement('div');
    div.setAttribute('class', 'block module-block');
    div.setAttribute('role', 'button');
    div.setAttribute('tabindex', '0');
    div.setAttribute('aria-label', `加入${item.name}（保留現有作品）`);
    div.setAttribute('title', `${item.description || item.name} 加入新模組，保留現有作品。`);
    if (item.primaryUse) div.dataset.primaryUse = item.primaryUse;
    const ico = document.createElement('span');
    ico.setAttribute('class', 'ico');
    ico.innerHTML = icon(item.composite ? 'stack' : 'module');
    const name = document.createElement('span');
    name.setAttribute('class', 'name');
    name.textContent = item.name;
    const role = document.createElement('span');
    role.setAttribute('class', 'role');
    role.textContent = item.kind === 'builtin' ? (item.group !== 'legacy' ? item.description : '內建模組') : (item.composite ? `組合積木（${item.moduleCount} 個模組）` : '我的模組');
    div.appendChild(ico); div.appendChild(name); div.appendChild(role);
    div.addEventListener('click', () => {
      if (item.kind === 'builtin') insertBuiltin(item.id);
      else insertLocal(item.index);
    });
    div.addEventListener('keydown', event => {
      if (event.target !== div || !['Enter', ' '].includes(event.key)) return;
      event.preventDefault();
      if (item.kind === 'builtin') return insertBuiltin(item.id);
      else insertLocal(item.index);
    });
    if (item.kind === 'local') {
      const rm = document.createElement('button');
      rm.setAttribute('class', 'module-remove');
      rm.setAttribute('title', '從我的模組庫移除');
      rm.textContent = '×';
      rm.addEventListener('click', (e) => {
        if (e && typeof e.stopPropagation === 'function') e.stopPropagation();
        removeFromLibrary(item.index);
        renderLibrary();
      });
      div.appendChild(rm);
    }
    return div;
  }
  function buildImportBlock() {
    const div = document.createElement('div');
    div.setAttribute('class', 'block module-block');
    const ico = document.createElement('span');
    ico.setAttribute('class', 'ico');
    ico.innerHTML = icon('load');
    const name = document.createElement('span');
    name.setAttribute('class', 'name');
    name.textContent = '匯入模組';
    const role = document.createElement('span');
    role.setAttribute('class', 'role');
    role.textContent = '從 .json 讀入';
    div.appendChild(ico); div.appendChild(name); div.appendChild(role);
    div.addEventListener('click', () => {
      const input = document.createElement('input');
      input.setAttribute('type', 'file');
      input.setAttribute('accept', '.json');
      input.addEventListener('change', async () => {
        const file = input.files && input.files[0];
        if (!file) return;
        let text = '';
        if (typeof file.text === 'function') text = await file.text();
        else if (typeof FileReader !== 'undefined') {
          text = await new Promise(resolve => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result || ''));
            reader.onerror = () => resolve('');
            reader.readAsText(file);
          });
        }
        importLibraryText(text);
        renderLibrary();
      });
      if (typeof input.click === 'function') input.click();
    });
    return div;
  }
  function renderLibrary() {
    const container = document.getElementById('moduleLibrary');
    if (!container) return;
    clearEl(container);
    const items = library();
    for (const group of LIBRARY_GROUPS) {
      const own = items.filter(item => item.group === group.id);
      const details = document.createElement('details'), summary = document.createElement('summary');
      details.setAttribute('class', 'module-group'); details.dataset.moduleGroup = group.id;
      details.open = groupOpen[group.id] ?? group.open;
      details.addEventListener('toggle', () => { groupOpen[group.id] = details.open; });
      summary.textContent = `${group.label}（${own.length}）`;
      details.appendChild(summary);
      own.forEach(item => details.appendChild(buildLibraryBlock(item)));
      if (!own.length) addTextSpan(details, 'module-group-empty', group.empty);
      if (group.id === 'local') details.appendChild(buildImportBlock());
      container.appendChild(details);
    }
  }

  function findHostPanel() {
    for (const id of ['lenEditor', 'gearEditor', 'roleEditor']) {
      const el = document.getElementById(id);
      if (el && el.style.display !== 'none') return el.querySelector('#memberOperations') || el.querySelector('.editor-more') || el;
    }
    return null;
  }
  function addTextSpan(parent, cls, text) {
    const span = document.createElement('span');
    if (cls) span.setAttribute('class', cls);
    span.textContent = text;
    parent.appendChild(span);
    return span;
  }
  function addButton(parent, text, onClick) {
    const btn = document.createElement('button');
    btn.textContent = text;
    btn.addEventListener('click', onClick);
    parent.appendChild(btn);
    return btn;
  }
  function renderEditor() {
    const el = document.getElementById('moduleEditor');
    if (!el) return;
    clearEl(el);
    const ps = panelState();
    if (!ps.visible) { el.style.display = 'none'; return; }
    if(S.mode==='design'){
      // Designing and assembling do not require library/export operations.
      if(ps.kind!=='module'){el.style.display='none';return;}
      const details=document.createElement('details'),summary=document.createElement('summary');summary.textContent='收藏／匯出此設計';details.appendChild(summary);
      addButton(details,'收藏到零件庫',()=>{saveToLibrary();renderLibrary();});
      addButton(details,'匯出此設計',()=>exportTemplate());el.appendChild(details);
      const host=findHostPanel();if(host)host.appendChild(el);el.style.display=host?'flex':'none';return;
    }
    if (ps.kind === 'root') {
      addButton(el, '存成模組', () => saveAsModule());
    } else if (ps.kind === 'module') {
      addTextSpan(el, null, '');
      const nameInput = document.createElement('input');
      nameInput.value = ps.name;
      nameInput.addEventListener('change', () => rename(nameInput.value));
      el.appendChild(nameInput);
      addTextSpan(el, 'module-status', ps.mounted ? ps.mountLabel : '未安裝');
      const mod=S.modules.find(m=>m.id===ps.moduleId),base=S.comps.flatMap(c=>pointKeysFor(c).map(k=>c[k])).find(p=>p?.id===mod?.base);
      if(!ps.mounted&&base&&el.nodeType===1){
        const position=document.createElement('div');position.innerHTML='<label>模組基準 X <span data-x></span></label><label>Y <span data-y></span></label>';el.append(position);
        for(const key of ['x','y'])editableNumber(position.querySelector(`[data-${key}]`),base[key],v=>{const delta=v-base[key];if(!delta)return;pushUndo();S.comps=translateModule(S.comps,mod.id,key==='x'?delta:0,key==='y'?delta:0);rebuild();draw();},{label:`模組基準 ${key.toUpperCase()}（mm）`});
      }

      if (ps.candidates.length) {
        const sel = document.createElement('select');
        const optDefault = document.createElement('option');
        optDefault.textContent = '安裝到…';
        optDefault.setAttribute('value', '');
        sel.appendChild(optDefault);
        ps.candidates.forEach(c => {
          const opt = document.createElement('option');
          opt.textContent = c.label;
          opt.setAttribute('value', `${c.module}::${c.output}`);
          sel.appendChild(opt);
          if (c.orthogonal) {
            const orthoOpt = document.createElement('option');
            orthoOpt.textContent = `⟂ 直角安裝到 ${c.label}`;
            orthoOpt.setAttribute('value', `ortho::${c.module}::${c.output}`);
            sel.appendChild(orthoOpt);
          }
        });
        sel.addEventListener('change', () => {
          const v = sel.value;
          if (!v) return;
          if (v.startsWith('ortho::')) {
            const rest = v.slice('ortho::'.length);
            const at = rest.indexOf('::');
            mountOrthogonalTo(rest.slice(0, at), rest.slice(at + 2));
            return;
          }
          const idx = v.indexOf('::');
          mountTo(v.slice(0, idx), v.slice(idx + 2));
        });
        el.appendChild(sel);
      }
      if (ps.canUnmount) addButton(el, '拆下', () => unmount());
      if (ps.mounted && !S.modules.find(m => m.id === ps.moduleId)?.mount?.face) addButton(el, ps.flipped ? '翻回' : '翻面', () => toggleFlip());
      if (ps.orthogonal) {
        if (ps.viewing) addButton(el, '↩ 回主視圖', () => setViewPlane(null));
        else addButton(el, '編輯此模組（正視）', () => setViewPlane(ps.moduleId));
      }
      if (ps.canSetOutput) {
        if (ps.outputBodies.length > 1) {
          const sel = document.createElement('select');
          sel.setAttribute('aria-label', '輸出端跟隨哪個零件');
          const placeholder = document.createElement('option');
          placeholder.textContent = '輸出端跟隨哪個零件…';
          placeholder.setAttribute('value', '');
          sel.appendChild(placeholder);
          const names = { bar: '連桿', triangle: '三點桿', rack: '齒條', slider: '滑塊' };
          ps.outputBodies.forEach(body => {
            const opt = document.createElement('option');
            opt.textContent = `${names[body.kind]} ${body.id}`;
            opt.setAttribute('value', body.id);
            sel.appendChild(opt);
          });
          el.appendChild(sel);
          const btn = addButton(el, '設為輸出端', () => setOutput(sel.value));
          btn.disabled = true;
          sel.addEventListener('change', () => { btn.disabled = !sel.value; });
        } else addButton(el, '設為輸出端', () => setOutput());
      }
      addButton(el, '存到我的模組庫', () => { saveToLibrary(); renderLibrary(); });
      if (ps.hasChildren) addButton(el, '存成組合積木', () => saveCompositeToLibrary(ps.moduleId));
      if (ps.hasChildren) addButton(el, '⬇ 匯出組合積木', () => exportComposite(ps.moduleId));
      addButton(el, '⬇ 匯出模組', () => exportTemplate());
      if (ps.canDissolve) addButton(el, '解散模組', () => dissolve());
    }
    el.style.display = 'flex';
    const host = findHostPanel();
    if (host) host.appendChild(el);
    else el.style.display = 'none';
  }
  function sync() {
    renderLibrary();
    renderEditor();
  }

  return {
    library, panelState, sync,
    insertBuiltin, insertLocal, insertComposite, insertTemplate,
    saveAsModule, rename,
    mountTo, mountOrthogonalTo, unmount, toggleFlip, setOutput, dissolve,
    saveToLibrary, saveCompositeToLibrary, exportComposite, exportTemplate, importLibraryText, removeFromLibrary
  };
}

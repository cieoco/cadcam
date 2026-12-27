/**
 * Blocks 積木核心操作的 Node 入口：實作在 js/blocks/work-builder.js（與瀏覽器共用），這裡補上檔案存取、板件作品與本機畫布（提案）工具。
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { setFileAccess, internals, loadWork, checkWork, TOOL_HANDLERS as CORE_HANDLERS } from '../js/blocks/work-builder.js';
import { pointKeysFor } from '../js/blocks/part-types.js';
import { normalizeSnapshot } from '../js/blocks/schema.js';
import { prepareMotorParts, storedProject } from '../js/blocks/project-envelope.js';
import { toMotorParts } from '../js/blocks/motor-part.js';
import { partDisplayName } from '../js/blocks/display-labels.js';
import { diffWorks, workKey } from '../js/blocks/work-diff.js';
import { PRODUCTS, productAt, planProductChange } from '../js/plugins/panel-products/products.js';
import { drawerState, setDrawerOpen } from '../js/plugins/panel-products/joins.js';
import { planBoxChange } from '../js/plugins/box-maker/box-operations.js';
import { BOX_DEFAULTS, FINGER_BOX_DEFAULTS, BOX_BOUNDS } from '../js/plugins/box-maker/box-config.js';
import { createLiveBridge, NOT_CONNECTED } from './blocks-live.mjs';

setFileAccess({
  read: path => readFileSync(resolve(path), 'utf8'),
  readExample: path => readFileSync(new URL('../' + path, import.meta.url), 'utf8'),
  write(path, text) {
    const abs = resolve(path);
    mkdirSync(dirname(abs), { recursive: true });
    writeFileSync(abs, text, 'utf8');
    return abs;
  }
});
export * from '../js/blocks/work-builder.js';

const { sessions, getSession, fail, syncTopo, reindexSession, buildSnapshotObject } = internals;
const clone = v => structuredClone(v);

// ============================================================================
// 板件作品（整理盒／堆疊盒／抽屜櫃／工具架）
// ============================================================================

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
  const extra = Object.fromEntries(['dimensions', 'loads', 'gravity', 'sizeLimit', 'lessonSequence', 'hydraulicSequence'].filter(k => base?.[k] !== undefined).map(k => [k, base[k]]));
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
  ...CORE_HANDLERS
};

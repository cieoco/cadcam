/**
 * blocks / work-diff
 *
 * AI 提案用的純函式（不碰 DOM、不改輸入）：
 *   workKey(snapshot)        作品內容指紋。播放角度、目前馬達、編號計數、作品名稱不算內容。
 *   diffWorks(before, after) 兩份「已正規化」作品的新增／移除／修改，用名稱與尺寸描述（不露內部 id）。
 *   changedMembers(a, b)     有變動的設計（模組 id 或 '#root'），預覽時要看得到。
 */
import {moduleLabels} from './bench.js';
import {prepareRootDesign} from './module-operations.js';
import {pointKeysFor} from './part-types.js';
import {boxPanelSize} from '../plugins/box-maker/box-contract.js';
import {PRODUCTS} from '../plugins/panel-products/products.js';
import {drawerState} from '../plugins/panel-products/joins.js';

const round = v => typeof v === 'number' ? Math.round(v * 1e3) / 1e3 : v;
const stable = v => Array.isArray(v) ? v.map(stable) : v && typeof v === 'object'
  ? Object.fromEntries(Object.keys(v).sort().filter(k => v[k] !== undefined).map(k => [k, stable(v[k])])) : round(v);
const same = (a, b) => JSON.stringify(stable(a)) === JSON.stringify(stable(b));

// 「組立」模式會把主設計的零件自動收成一個設計；那不是使用者改了作品，比較前先做同樣的整理。
function canonical(snapshot = {}) {
  const r = prepareRootDesign(snapshot.comps || [], snapshot.modules || [], snapshot);
  return r.ok ? { ...snapshot, comps: r.comps, modules: r.modules, assemblyMembers: r.topo.assemblyMembers } : snapshot;
}
// 作品名稱也不算（會自動跟著唯一的設計改名；套用時保留使用者的名稱）。
export function workKey(snapshot) {
  const { activeMotor, motorAngles, counter, projectName, rootDesignName, params = {}, assemblyMembers, ...rest } = canonical(snapshot || {});
  const { theta, ...lengths } = params;
  return JSON.stringify(stable({ ...rest, params: lengths, assemblyMembers: assemblyMembers && [...assemblyMembers].sort() }));
}

const PRODUCT_NAMES = { stack: '堆疊收納盒', cabinet: '抽屜櫃', rack: '工具架', napkin: '餐巾架', tote: '雙耳提籃', bin: '斜口零件盒' };
const TYPE_NAMES = { bar: '連桿', triangle: '板件', gear: '齒輪', rack: '齒條', slider: '滑軌', syringe: '針筒', motor: '馬達', anchor: '固定點', pulley: '皮帶輪', belt: '皮帶', cam: '凸輪' };
const BOX_LABELS = { lengthMm: '內長', widthMm: '內寬', heightMm: '內高', thicknessMm: '板厚', clearanceMm: '配合間隙', jointKind: '接合方式', divider: '十字隔板', panels: '組成板件', flangeMm: '耳緣', tabWidthMm: '榫寬', tabPitchMm: '榫距', screwLengthMm: '螺絲長', jointsPerEdge: '每邊接合數', maxJointSpacingMm: '最大接合間距', jointEndMarginMm: '端距' };
const FLAG_LABELS = { drawers: '抽屜', drawer1: '第 1 層抽屜', drawer2: '第 2 層抽屜', upper: '上盒', locators: '定位板', box: '架上整理盒', tray: '工具托板', boxAt: '整理盒位置', trayAt: '托板位置' };
const dist = (a, b) => a && b ? Math.hypot(b.x - a.x, b.y - a.y) : null;
const value = v => v === undefined ? '無' : typeof v === 'number' ? String(Math.round(v * 100) / 100) : typeof v === 'boolean' ? (v ? '有' : '無') : typeof v === 'string' ? v : '已設定';

function view(work) {
  const comps = work?.comps || [], modules = work?.modules || [];
  const byId = new Map(comps.map(c => [c.id, c])), mods = new Map(modules.map(m => [m.id, m]));
  const names = moduleLabels(modules), inModule = new Map();
  for (const c of comps) {
    const key = mods.has(c.moduleId) ? c.moduleId : '#root';
    if (!inModule.has(key)) inModule.set(key, []);
    inModule.get(key).push(c);
  }
  const moduleName = id => names.get(id) || work?.rootDesignName || '主設計';
  const label = c => {
    if (c.name) return c.name;
    const list = inModule.get(mods.has(c.moduleId) ? c.moduleId : '#root') || [c];
    if (list.length === 1 && mods.has(c.moduleId)) return moduleName(c.moduleId);
    const type = c.standardBlank?.kind === 'plate' ? '板件' : c.shape === 'disk' ? '圓盤' : TYPE_NAMES[c.type] || '零件';
    const peers = list.filter(o => o.type === c.type && !o.name);
    return `${mods.has(c.moduleId) ? moduleName(c.moduleId) + '的' : ''}${type} ${peers.indexOf(c) + 1}`;
  };
  // 整組作品（含掛在它上面的板件）或一個盒子，差異合併成一項。
  const rootOf = new Map(comps.filter(c => c.boxPanel?.product).map(c => [c.moduleId, c]));
  const groupOf = c => {
    if (!c.boxPanel) return null;
    for (let id = c.moduleId, seen = new Set(); id && !seen.has(id); id = mods.get(id)?.mount?.to?.module) {
      seen.add(id);
      if (rootOf.has(id)) return rootOf.get(id).id;
    }
    return c.boxPanel.rootPart || null;
  };
  const groupName = id => {
    const root = byId.get(id), kind = root?.boxPanel?.product?.kind;
    return kind ? PRODUCT_NAMES[kind] || '作品' : '整理盒';
  };
  return { work, comps, modules, byId, mods, moduleName, label, groupOf, groupName };
}

// 零件尺寸（顯示名稱 → 值）。
function dimsOf(c) {
  const out = {};
  if (c.boxPanel) {
    const { length, width } = boxPanelSize(c.boxPanel);
    out['長'] = length; out['寬'] = width; out['板厚'] = c.stock?.thicknessMm;
    return out;
  }
  if (c.shape === 'disk') out['直徑'] = c.diameterMm;
  else if (c.type === 'bar') out['長'] = dist(c.p1, c.p2);
  else if (c.type === 'triangle') { out['寬'] = dist(c.p1, c.p2); out['高'] = dist(c.p1, c.p3); }
  else if (c.type === 'slider') out['長'] = dist(c.p1, c.p2);
  if (c.type === 'gear') { out['齒數'] = c.teeth; out['模數'] = c.module; }
  if (c.wheelWidthMm !== undefined) out['輪寬'] = c.wheelWidthMm;
  if (c.stock?.thicknessMm !== undefined) out['板厚'] = c.stock.thicknessMm;
  if (c.stock?.widthMm !== undefined && c.type === 'bar') out['板寬'] = c.stock.widthMm;
  return out;
}
const unit = key => key === '齒數' || key === '模數' ? '' : ' mm';

function motorsOf(v) {
  const out = new Map();
  for (const c of v.comps) {
    if (!c.motorType) continue;
    const key = String(c.physicalMotor || c.p1?.physicalMotor || c.motor || c.id);
    const m = out.get(key) || {};
    m.type = c.motorType;
    if (c.servoStart !== undefined) m.start = c.servoStart;
    if (c.servoEnd !== undefined) m.end = c.servoEnd;
    out.set(key, m);
  }
  return out;
}
const points = c => [...pointKeysFor(c).map(k => c[k]), ...(c.holes || [])].filter(Boolean);
function linksOf(v, c) {
  const own = new Set(points(c).map(p => p.id));
  return v.comps.filter(o => o !== c && points(o).some(p => own.has(p.id))).map(o => o.id).sort();
}

function partChanges(a, b, ca, cb, grouped) {
  const out = [], da = dimsOf(ca), db = dimsOf(cb);
  for (const key of new Set([...Object.keys(da), ...Object.keys(db)])) {
    if (!same(da[key] ?? null, db[key] ?? null)) out.push(`${key} ${value(da[key])} → ${value(db[key])}${unit(key)}`);
  }
  if (grouped) return out;
  if (!same(linksOf(a, ca), linksOf(b, cb)) || !same(ca.pinLocks || [], cb.pinLocks || [])) out.push('接合改變');
  const at = c => points(c).map(p => [p.x, p.y, p.type]);
  if (!out.length && !same(at(ca), at(cb))) out.push('位置改變');
  const strip = ({ p1, p2, p3, holes, name, moduleId, lenParam, motorType, servoStart, servoEnd, ...rest }) => ({ ...rest, holes: holes?.length || 0 });
  if (!out.length && !same(strip(ca), strip(cb))) out.push('設定改變（開孔、疊放或安裝）');
  return out;
}

function settingChanges(before, after, labels) {
  const out = [];
  for (const key of new Set([...Object.keys(before || {}), ...Object.keys(after || {})])) {
    const x = before?.[key], y = after?.[key];
    if (key === 'fingerSegments' || same(x ?? null, y ?? null)) continue;
    const [name, mm] = labels[key] || [key, false];
    out.push(`${name} ${value(x)} → ${value(y)}${mm ? ' mm' : ''}`);
  }
  return out;
}
function productChanges(a, b, id) {
  const x = a.byId.get(id), y = b.byId.get(id), kind = y?.boxPanel?.product?.kind;
  if (!x || !y) return [];
  if (kind) {
    const fields = PRODUCTS.find(p => p.kind === kind)?.fields || [];
    const labels = Object.fromEntries([...Object.entries(FLAG_LABELS).map(([k, v]) => [k, [v, false]]),
      ...fields.map(f => [f.key, [f.label, f.key !== 'toolCount']])]);
    return settingChanges(x.boxPanel.product?.settings, y.boxPanel.product.settings, labels);
  }
  return settingChanges(x.boxPanel.settings, y.boxPanel.settings, Object.fromEntries(Object.entries(BOX_LABELS).map(([k, v]) => [k, [v, k.endsWith('Mm')]])));
}
function drawerOf(v, c) {
  if (c.boxPanel?.role !== 'base') return null;
  try { return drawerState({ comps: v.comps, modules: v.modules, params: v.work.params || {} }, c.id); } catch { return null; }
}

export function diffWorks(before, after) {
  const a = view(before), b = view(after), items = [], groups = new Map();
  const group = (v, id) => {
    if (!groups.has(id)) groups.set(id, { name: v.groupName(id), added: 0, removed: 0, changed: 0, notes: [] });
    return groups.get(id);
  };
  const total = (v, id) => v.comps.filter(c => v.groupOf(c) === id).length;
  const touched = new Set();   // 已有零件級說明的設計
  for (const c of b.comps) {
    const id = b.groupOf(c), prior = a.byId.get(c.id);
    if (!prior) {
      touched.add(c.moduleId);
      if (id) group(b, id).added++;
      else items.push(`新增 ${b.label(c)}`);
      continue;
    }
    const changes = partChanges(a, b, prior, c, !!id);
    if (id) {
      const drawer = drawerOf(b, c), was = drawer && drawerOf(a, prior);
      if (was && !same(was.open, drawer.open)) group(b, id).notes.push(`第 ${drawer.level} 層抽屜拉出 ${value(was.open)} → ${value(drawer.open)} mm`);
      if (changes.length) group(b, id).changed++;
    } else if (changes.length) { touched.add(c.moduleId); items.push(`${b.label(c)} ${changes.join('、')}`); }
  }
  for (const c of a.comps) {
    if (b.byId.has(c.id)) continue;
    const id = a.groupOf(c);
    touched.add(c.moduleId);
    if (id) group(a, id).removed++;
    else items.push(`移除 ${a.label(c)}`);
  }
  for (const [id, g] of groups) {
    if (!a.byId.has(id)) { items.push(`新增 ${g.name}（${total(b, id)} 片）`); continue; }
    if (!b.byId.has(id)) { items.push(`移除 ${g.name}（${total(a, id)} 片）`); continue; }
    const notes = [...productChanges(a, b, id), ...g.notes];
    const count = [g.added && `新增 ${g.added} 片`, g.removed && `移除 ${g.removed} 片`, g.changed && `${g.changed} 片尺寸或切口改變`].filter(Boolean).join('、');
    if (notes.length || count) items.push(`${g.name}：${notes.join('、')}${count ? notes.length ? `（${count}）` : count : ''}`);
  }
  const ma = motorsOf(a), mb = motorsOf(b), many = Math.max(ma.size, mb.size) > 1;
  for (const key of new Set([...ma.keys(), ...mb.keys()])) {
    const x = ma.get(key), y = mb.get(key), name = many ? `馬達 M${key}` : '馬達';
    if (!x) items.push(`新增 ${name}（${y.type.toUpperCase()}）`);
    else if (!y) items.push(`移除 ${name}（${x.type.toUpperCase()}）`);
    else {
      if (x.type !== y.type) items.push(`${name} 型號 ${x.type.toUpperCase()} → ${y.type.toUpperCase()}`);
      if (!same(x.start ?? null, y.start ?? null)) items.push(`${name} 起角 ${value(x.start)}° → ${value(y.start)}°`);
      if (!same(x.end ?? null, y.end ?? null)) items.push(`${name} 終角 ${value(x.end)}° → ${value(y.end)}°`);
    }
  }
  const members = w => w.assemblyMembers && new Set(w.assemblyMembers);
  const was = members(a.work || {}), now = members(b.work || {});
  for (const m of b.modules) {
    const old = a.mods.get(m.id), inGroup = b.comps.some(c => c.moduleId === m.id && b.groupOf(c));
    if (!old) { if (!b.comps.some(c => c.moduleId === m.id)) items.push(`新增設計 ${b.moduleName(m.id)}`); continue; }
    if (old.name !== m.name) items.push(`${a.moduleName(m.id)} 改名為 ${b.moduleName(m.id)}`);
    if (!inGroup && !touched.has(m.id) && (!same(old.mount ?? null, m.mount ?? null) || old.placementPlane !== m.placementPlane)) items.push(`${b.moduleName(m.id)} 接合位置改變`);
    if (was && now && was.has(m.id) !== now.has(m.id)) items.push(`${now.has(m.id) ? '放入組立' : '移出組立'} ${b.moduleName(m.id)}`);
  }
  for (const m of a.modules) if (!b.mods.has(m.id) && !a.comps.some(c => c.moduleId === m.id)) items.push(`移除設計 ${a.moduleName(m.id)}`);
  if (!same(before?.fabrication ?? null, after?.fabrication ?? null)) items.push('加工設定改變');
  if (!items.length && workKey(before) !== workKey(after)) items.push('其他作品設定改變');
  return items;
}

export function changedMembers(before, after) {
  const a = view(before), b = view(after), ids = new Set();
  const member = (v, c) => v.mods.has(c.moduleId) ? c.moduleId : '#root';
  for (const c of b.comps) if (!a.byId.has(c.id) || !same(a.byId.get(c.id), c)) ids.add(member(b, c));
  return [...ids];
}

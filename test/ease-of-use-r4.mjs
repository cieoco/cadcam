// 易用化第 4 輪（3a / 3b）：已安裝設計再拖出時提示將新增共用尺寸副本；設計模式插銷「精確選孔」只列目前設計並帶設計名稱。
import { readFileSync } from 'node:fs';
import { check, report } from './_harness.mjs';

class FakeEl {
  constructor(tag = 'div') {
    this.tagName = tag;
    this.children = [];
    this.style = {};
    this.dataset = {};
    this.attrs = {};
    this.classList = { toggle() {}, add() {} };
    this.textContent = '';
    this.value = '';
    this.hidden = false;
    this.parentElement = null;
  }
  get childNodes() { return this.children; }
  append(...nodes) { for (const n of nodes) { if (n && typeof n === 'object') n.parentElement = this; this.children.push(n); } }
  prepend(...nodes) { for (const n of nodes.reverse()) { if (n && typeof n === 'object') n.parentElement = this; this.children.unshift(n); } }
  replaceChildren(...nodes) { this.children = []; this.append(...nodes); }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  removeAttribute(k) { delete this.attrs[k]; }
  getAttribute(k) { return this.attrs[k] ?? null; }
  querySelector() { return null; }
  querySelectorAll() { return []; }
  addEventListener() {}
  contains() { return false; }
}

const byId = new Map();
const getEl = id => {
  if (id === 'pinEditor') return byId.get('pinEditor') || null;
  if (!byId.has(id)) {
    const el = new FakeEl();
    el.id = id;
    if (id === 'stageSvg') el.parentElement = new FakeEl();
    byId.set(id, el);
  }
  return byId.get(id);
};
globalThis.document = {
  getElementById: getEl,
  createElement: tag => {
    const el = new FakeEl(tag);
    return new Proxy(el, {
      set(target, prop, value) {
        target[prop] = value;
        if (prop === 'id' && value === 'pinEditor') byId.set('pinEditor', target);
        return true;
      }
    });
  },
  head: new FakeEl('head'),
  addEventListener() {}
};
globalThis.window = globalThis;
globalThis.location = { origin: 'http://localhost', pathname: '/blocks.html' };
globalThis.matchMedia = () => ({ matches: false, addEventListener() {} });

const { S } = await import('../js/blocks/state.js');
const { inferDropMount } = await import('../js/blocks/drop-mount.js');
const { dropHoverText } = await import('../js/blocks/drop-hover.js');
const pinUi = await import('../js/blocks/pin-ui.js');
const Tools = await import('../js/blocks/tools.js');
Tools.init({ svg: getEl('stageSvg'), clearBanner() {} });
await (await import('../js/blocks3d/assembly-pin-runtime.js')).loadAssemblyPinScene();

// ---------- 1. 3a: 已安裝設計再拖出 → repeated: true 且懸停文案提示新增共用尺寸副本 ----------
const fx = JSON.parse(readFileSync(new URL('./fixtures/claw-arm-bracket.json', import.meta.url), 'utf8'));
const HOST = 'Blank140';
const mountedSrc = {
  comps: structuredClone(fx.comps),
  modules: structuredClone(fx.modules),
  topo: { params: structuredClone(fx.params), assemblyMembers: ['Mod3', 'Mod4'] },
  counter: 900,
  fabrication: structuredClone(fx.fabrication)
};
const detachedMods = structuredClone(fx.modules);
detachedMods.find(m => m.id === 'Mod4').mount = null;
const detachedSrc = { ...mountedSrc, modules: detachedMods };
const hit = { partId: HOST, worldNormal: { x: 0, y: 0, z: 1 } };

const rDup = inferDropMount(mountedSrc, { id: 'Mod4', hit, pose: { theta: 0 } });
check('已安裝設計再拖出：reused=false 且 repeated=true（仍保留建立共用副本行為）',
  rDup.ok && rDup.reused === false && rDup.repeated === true,
  JSON.stringify([rDup.ok, rDup.reused, rDup.repeated, rDup.reason]));

const tDup = dropHoverText(rDup, id => id === 'Mod3' ? '升降臂' : id);
check('已安裝設計再拖出懸停文案明確提示「新增共用尺寸副本」',
  typeof tDup === 'string' && tDup.includes('新增共用尺寸副本'),
  tDup);

const rReuse = inferDropMount(detachedSrc, { id: 'Mod4', hit, pose: { theta: 0 } });
check('已拆下原件再拖回：reused=true 且 repeated=false',
  rReuse.ok && rReuse.reused === true && rReuse.repeated === false,
  JSON.stringify([rReuse.ok, rReuse.reused, rReuse.repeated, rReuse.reason]));

const tReuse = dropHoverText(rReuse, id => id === 'Mod3' ? '升降臂' : id);
check('重用未安裝原件時不誤報「新增共用尺寸副本」',
  typeof tReuse === 'string' && !tReuse.includes('新增共用尺寸副本'),
  tReuse);

// ---------- 2. 3b: 設計模式插銷「精確選孔」只列目前設計且含設計名稱 ----------
S.comps = [
  { id: 'P1', moduleId: 'M1', type: 'triangle', name: '矩形板材', standardBlank: { kind: 'plate' }, p1: { id: 'A1', x: 0, y: 0 }, p2: { id: 'B1', x: 16, y: 0 }, p3: { id: 'C1', x: 0, y: 16 } },
  { id: 'P2', moduleId: 'M2', type: 'triangle', name: '矩形板材', standardBlank: { kind: 'plate' }, p1: { id: 'A2', x: 0, y: 0 }, p2: { id: 'B2', x: 16, y: 0 }, p3: { id: 'C2', x: 0, y: 16 } },
  { id: 'P3', moduleId: 'M3', type: 'triangle', name: '矩形板材', standardBlank: { kind: 'plate' }, p1: { id: 'A3', x: 0, y: 0 }, p2: { id: 'B3', x: 16, y: 0 }, p3: { id: 'C3', x: 0, y: 16 } },
  { id: 'L3a', moduleId: 'M3', type: 'bar', name: '彎桿', p1: { id: 'L3a1', x: 0, y: 0 }, p2: { id: 'L3a2', x: 24, y: 0 } },
  { id: 'L3b', moduleId: 'M3', type: 'bar', name: '彎桿', p1: { id: 'L3b1', x: 0, y: 0 }, p2: { id: 'L3b2', x: 24, y: 0 } }
];
S.modules = [
  { id: 'M1', name: '底板' },
  { id: 'M2', name: '側板' },
  { id: 'M3', name: '一體齒輪夾爪' }
];
S.topo = { params: {} };
S.designFocus = 'M3';
S.selectedNodeId = null;

pinUi.init({
  svg: getEl('stageSvg'),
  cancelMotor() {},
  pause() {},
  open() {},
  fit() {},
  banner() {},
  clear() {},
  draw() {},
  transient() {},
  points: () => ({}),
  save() {}
});
pinUi.startPin();

const pinEditor = getEl('pinEditor');
const details = pinEditor.children.find(c => c.tagName === 'details');
const bodySelect = details?.children.find(c => c.tagName === 'select');
const optionLabels = (bodySelect?.children || []).map(o => o.textContent);
const optionValues = (bodySelect?.children || []).map(o => o.value);

check('精確選孔只列出目前焦點設計（M3）的零件，不混入底板與側板',
  JSON.stringify(optionValues) === JSON.stringify(['P3', 'L3a', 'L3b']),
  JSON.stringify(optionValues));
check('精確選孔項目帶設計名稱且僅在同設計內編號（不出現矩形板材 3）',
  JSON.stringify(optionLabels) === JSON.stringify(['一體齒輪夾爪 · 矩形板材', '一體齒輪夾爪 · 彎桿 1', '一體齒輪夾爪 · 彎桿 2']),
  JSON.stringify(optionLabels));

// 切換設計分頁時自動重繪，只列出新分頁零件
S.designFocus = 'M1';
pinUi.renderPanel();
const m1Labels = (getEl('pinEditor').children.find(c => c.tagName === 'details')?.children.find(c => c.tagName === 'select')?.children || []).map(o => o.textContent);
check('切換到 M1 分頁後只列底板零件',
  JSON.stringify(m1Labels) === JSON.stringify(['底板 · 矩形板材']),
  JSON.stringify(m1Labels));

// 空白起手或「＋ 新設計」的 #root 分頁（c.moduleId 未設）也能列出本頁零件
S.comps.push({ id: 'R1', type: 'triangle', name: '矩形板材', standardBlank: { kind: 'plate' }, p1: { id: 'AR', x: 0, y: 0 }, p2: { id: 'BR', x: 16, y: 0 }, p3: { id: 'CR', x: 0, y: 16 } });
S.topo.rootDesignName = '雙支架減速升降臂';
S.designFocus = '#root';
pinUi.renderPanel();
const rootLabels = (getEl('pinEditor').children.find(c => c.tagName === 'details')?.children.find(c => c.tagName === 'select')?.children || []).map(o => o.textContent);
check('#root 分頁精確選孔列出未歸屬模組的本頁零件並帶分頁名稱',
  JSON.stringify(rootLabels) === JSON.stringify(['雙支架減速升降臂 · 矩形板材']),
  JSON.stringify(rootLabels));

pinUi.cancelPin();
report('ease-of-use-r4');

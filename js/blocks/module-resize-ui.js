/** 「改尺寸」：在卡片裡改幾個有意義的數字，3D 先看新樣子，按「套用」才改（docs/SDD-MODULE-RESIZE.md）。計算在 module-resize.js。 */
import { S, motorAnglesNow } from './state.js';
import { knobsOf, preview, valuesOf } from './module-resize.js';

const el = (tag, cls = '', text = '') => { const n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; };
/** 度數緊貼數字，其他單位空一格。 */
const unit = f => f.unit === '°' ? '°' : ` ${f.unit || 'mm'}`;
const work = () => ({ comps: S.comps, modules: S.modules, params: S.topo.params, fabrication: S.fabrication, counter: S.counter, assemblyMembers: S.topo.assemblyMembers });
export const readKnobs = group => knobsOf(work(), S.topo.robot, group);
export const tellChanged = info => info.changed.map(f => `${f.label} ${f.was} → ${f.value}${unit(f)}`).join('、');
/** hooks：{ api, ink() 顏色, apply(values, told), close(), parts() 逐件修改, changed() 按鈕狀態變了 } */
export function createSizer(hooks) {
  let info = null, group = null, mm = {}, node = null, timer = 0, turn = 0, busy = false, now = null;
  const same = () => !info || info.fields.every(f => mm[f.id] === f.value), wipe = () => hooks.api.viewer()?.glow?.ghostSolids?.(null);
  const button = (text, run, key, cls = '') => { const b = el('button', cls, text); b.type = 'button'; b.dataset.size = key; b.onclick = run; return b; };
  function close() { clearTimeout(timer); turn++; info = group = node = now = null; busy = false; wipe(); }
  async function show() {
    const mine = ++turn, was = info, values = valuesOf(info.id, mm), facts = node.querySelector('.sz-facts'); if (!values) { wipe(); return; }
    busy = true; hooks.changed(); const motor = S.comps.find(c => group.ids.includes(c.moduleId) && c.motorMount)?.motorMount.motor, next = await preview(was.id, values, motorAnglesNow()[motor] ?? 0); if (mine !== turn) return; const first = now || await preview(was.id, was.values, 0); if (mine !== turn) return; now = first;
    busy = false; const deep = v => v < 0 ? `安裝面下 ${-v}` : `安裝面上 ${v}`;
    facts.replaceChildren(el('p', '', next.facts.map((f, i) => `${f.label} ${now.facts[i].value === f.value ? f.value : `${now.facts[i].value} → ${f.value}`} mm`).join('・')), ...(next.low === undefined ? [] : [el('p', '', now.low === next.low ? `最低到${deep(next.low)} mm` : `最低到${deep(now.low)} → ${deep(next.low)} mm`)]), ...(Math.abs(next.lift - now.lift) > .005 ? [el('p', next.lift < now.lift ? 'warn' : '', `同一顆舵機，${info.power}約變成 ${Math.round(next.lift / now.lift * 100)}%（未實測）。`)] : []), el('p', '', info.keeps));
    wipe(); const old = hooks.api.model()?.materialParts?.find(p => p.partId === root()?.id)?.pose.matrix; if (!same() && old && next.from) hooks.api.viewer().glow.ghostSolids(next.solids, times(old, invert(next.from)), hooks.ink());
    hooks.changed();
  }
  const root = () => { const own = S.modules.filter(m => group.ids.includes(m.id)), base = own.filter(m => S.comps.some(c => c.moduleId === m.id && c.name === '固定底座')), ids = (base.length ? base : own.filter(m => m.source === info?.id)).map(m => m.id); return S.comps.find(c => ids.includes(c.moduleId) && c.standardBlank?.kind === 'plate'); };
  const later = () => { clearTimeout(timer); timer = setTimeout(show, 160); };
  function build() {
    node = el('div', 'sg-size'); node.append(el('b', '', '改尺寸'));
    if (info.broken) node.append(el('p', 'warn', info.broken));
    if (info.edited) { node.append(el('p', '', '這個機構已逐件改過，不能再整組改，以免蓋掉您的修改。想整組改，請按「換一個」重新引用。'), row(button('逐件修改…', () => hooks.parts(), 'parts'), button('關閉', () => hooks.close(), 'cancel'))); return; }
    const facts = el('div', 'sz-facts'); facts.setAttribute('role', 'status'); facts.append(el('p', '', '正在算…')); node.append(facts);
    for (const f of info.fields) {
      const l = el('label', 'sz-field'), head = el('span', '', f.label), n = Object.assign(el('input'), { type: 'number', min: f.min, max: f.max, step: f.step, value: mm[f.id], inputMode: 'numeric' }), r = Object.assign(el('input'), { type: 'range', min: f.min, max: f.max, step: f.step, value: mm[f.id] }), hint = el('small', '', `${f.hint}。可調 ${f.min}–${f.max}，原範例 ${f.was}${unit(f)}`); n.dataset.key = `size/${f.id}`; r.dataset.key = `size/${f.id}/bar`; r.setAttribute('aria-label', `${f.label}滑桿`); n.setAttribute('aria-label', `${f.label}（${f.unit}）`);
      const set = v => { mm[f.id] = v; n.value = r.value = v; later(); hooks.changed(); }; r.oninput = () => set(Number(r.value)); n.onchange = () => set(Math.min(f.max, Math.max(f.min, f.min + Math.round((Number(n.value) - f.min) / f.step) * f.step || f.min))); const line = el('div', 'sz-line'); line.append(r, n); l.append(head, line, hint); node.append(l);
    }
    const back = button('回到原尺寸', () => { for (const f of info.fields) mm[f.id] = f.was; for (const f of info.fields) { node.querySelector(`[data-key="size/${f.id}"]`).value = f.was; node.querySelector(`[data-key="size/${f.id}/bar"]`).value = f.was; } later(); hooks.changed(); }, 'base');
    node.append(row(button('套用', apply, 'apply', 'primary'), back, button('取消', () => hooks.close(), 'cancel')), button('逐件修改…（進設計頁）', () => hooks.parts(), 'parts', 'sg-dash'));
  }
  const row = (...n) => { const d = el('div', 'sz-acts'); d.append(...n); return d; };
  function apply() { if (!ready()) return; const values = valuesOf(info.id, mm), told = `尺寸已改：${info.fields.filter(f => f.value !== mm[f.id]).map(f => `${f.label} ${f.value} → ${mm[f.id]}${unit(f)}`).join('、')}。`, g = group, id = info.id; wipe(); hooks.apply(g, id, values, told); }
  const ready = () => !!info && !info.edited && !same();
  return {
    async open(g) { close(); const mine = ++turn; group = g; const got = await readKnobs(g); if (mine !== turn) return; info = got; if (!info) { close(); return; } mm = Object.fromEntries(info.fields.map(f => [f.id, f.value])); build(); hooks.changed(); if (!info.edited) show(); },
    close, apply, ready, node: () => node, root: () => group?.root || '', /** 按鈕能不能按。 */ sync() { const b = node?.querySelector('[data-size=apply]'); if (b) b.disabled = !ready(); const c = node?.querySelector('[data-size=base]'); if (c) c.disabled = !info || info.fields.every(f => mm[f.id] === f.was); }
  };
}
/** 4×4 欄優先矩陣：相乘與剛體反轉。 */
const times = (a, b) => Array.from({ length: 16 }, (_, i) => [0, 1, 2, 3].reduce((n, k) => n + a[i % 4 + 4 * k] * b[(i - i % 4) + k], 0));
const invert = m => { const r = [m[0], m[4], m[8], 0, m[1], m[5], m[9], 0, m[2], m[6], m[10], 0], t = [m[12], m[13], m[14]]; return [...r, ...[0, 1, 2].map(i => -(m[4 * i] * t[0] + m[4 * i + 1] * t[1] + m[4 * i + 2] * t[2])), 1]; };

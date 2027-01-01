/** 組立畫面的整車資訊列：一行長寬高、重量、重心；點開看上視重心、估計項目與最大外形。用到才載入。 */
import { S } from './state.js';
import { summarizeMachine, overLimit } from './machine-summary.js';
import { boardInfo } from './electronics.js';

const CSS = `.machine-summary{position:absolute;right:10px;top:10px;z-index:3;max-width:min(300px,calc(100% - 96px));background:var(--s1);border:1px solid var(--l1);border-radius:var(--r);color:var(--t2);font-size:13px;line-height:1.5}
.machine-summary>summary{min-height:44px;box-sizing:border-box;padding:8px 14px;min-width:190px;cursor:pointer;display:flex;flex-direction:column;justify-content:center;list-style:none}.machine-summary>summary::-webkit-details-marker{display:none}
.machine-summary b{font:500 16px var(--num);color:var(--t1);min-width:52px;text-align:right}.ms-row{display:flex;align-items:center;gap:10px;color:var(--t2)}.ms-row>i{flex:1;min-width:52px;height:4px;background:var(--l1)}.ms-row>i>i{display:block;height:100%;background:var(--ac)}.ms-row small{font:13px var(--num);margin-left:auto}.ms-row.over b{color:var(--bd)}.ms-row.over>i>i{background:var(--bd)}.machine-summary .over{color:var(--bd);font-weight:700}.machine-summary>div{padding:0 12px 10px;max-height:46vh;overflow:auto}.machine-summary svg{display:block;width:100%;height:130px;background:var(--s2);border-radius:var(--r)}
.machine-summary ul{margin:4px 0;padding-left:18px}.machine-summary fieldset{border:1px solid var(--l1);border-radius:var(--r);margin:8px 0 0;padding:6px 8px;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px}
.machine-summary input{box-sizing:border-box;width:100%;min-height:44px;font-size:16px;border:1px solid var(--l2);border-radius:var(--r);padding:4px 6px}.machine-summary[hidden]{display:none}
@media(max-width:700px),(max-width:1099px) and (max-height:500px){.machine-summary>summary{padding:4px 8px;font-size:12px}.machine-summary b{font-size:13px}.ms-row>i{display:none!important}.machine-summary>div{max-height:26vh;padding:0 8px 8px}}`;
const f = v => Number(v.toFixed(1)), KEYS = [['lengthMm', '長'], ['widthMm', '寬'], ['heightMm', '高']];
let loose = false, box = null, timer = 0, last = '', data = null, host = null;
const el = (tag, text, cls) => Object.assign(document.createElement(tag), { textContent: text || '', className: cls || '' });
let tipLine, tipCache, work, workKey;
const playing = () => host?.isPlaying?.() || document.getElementById('playBtn')?.classList.contains('playing');

async function showTip() {
  if (!box.open || box.hidden || !data || timer || playing()) return;
  const line = tipLine, key = workKey;
  line.className = '';
  if (data.missing.length) {
    line.textContent = '無法檢查翻車，缺少重量資料：' + data.missing.join('、');
    return;
  }
  try {
    if (tipCache?.key !== key) {
      line.textContent = '正在檢查翻車…';
      const { worstTip } = await import('./tip-check.js');
      if (key !== workKey || line !== tipLine || !box.open || box.hidden || timer || playing()) return;
      tipCache = { key, result: worstTip(work) };
    }
    const { marginMm: mm, direction, reason } = tipCache.result;
    const n = mm && Math.abs(mm) < 0.05 ? '不到 0.1' : f(Math.abs(mm));
    line.textContent = reason ? '無法檢查翻車，' + reason : mm < 0
      ? `會往${direction}翻，超出 ${n} mm`
      : `機構動到最遠時，重心離輪子外緣還有 ${n} mm${mm < 10 ? '，很接近，容易翻' : ''}`;
    line.classList.toggle('over', mm < 0);
  } catch (e) {
    console.error(e);
    line.textContent = '無法完成翻車檢查';
  }
}

function build(root) {
  box = el('details', '', 'machine-summary'); box.append(el('summary'), el('div'));
  box.ontoggle = showTip;
  document.head.append(el('style', CSS)); root.append(box);
}
function topView() {
  const NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg'), { lengthMm: w, widthMm: h } = data.size, pad = Math.max(w, h) * 0.06, r = Math.max(w, h) * 0.022;
  svg.setAttribute('viewBox', `${-w / 2 - pad} ${-h / 2 - pad} ${w + 2 * pad} ${h + 2 * pad}`); svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', '上視重心位置');
  const add = (tag, attrs) => { const n = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v); svg.append(n); };
  // 每件只畫投影的外接範圍，足以看出重心在哪一側。
  for (const ring of data.outline) {
    const xs = ring.map(p => p.x), ys = ring.map(p => p.y), x = Math.min(...xs), y = Math.min(...ys);
    add('rect', { x, y: -Math.max(...ys), width: Math.max(...xs) - x, height: Math.max(...ys) - y, fill: '#d7b17b', 'fill-opacity': .25, stroke: '#7b8fa3', 'stroke-width': r * .15 });
  }
  add('path', { d: `M${-r * 2},0H${r * 2}M0,${-r * 2}V${r * 2}`, stroke: '#24496e', 'stroke-width': r * .3 });
  add('circle', { cx: data.cg.lengthMm, cy: -data.cg.widthMm, r, fill: '#d6453d' });
  return svg;
}
function paint() {
  if (!data) { box.hidden = true; return; }
  box.hidden = false;
  const { size, massG, cg, missing, assumed } = data, limit = S.topo.sizeLimit, over = overLimit(size, limit), [head, body] = box.children;
  const note = el('span', `${missing.length ? '至少' : '約'} ${Math.round(massG)} g${cg ? `　重心高 ${f(cg.heightMm)} mm` : ''}`);
  head.replaceChildren(...KEYS.map(([k, name]) => {
    const v = size[k], m = limit?.[k], bad = m > 0 && v > m + 0.05, row = el('span', '', 'ms-row'), bar = el('i');
    bar.append(el('i')); bar.firstChild.style.width = `${m > 0 ? Math.min(100, v / m * 100) : 0}%`; row.classList.toggle('over', bad);
    row.append(el('span', name), el('b', f(v)), bar, el('small', m > 0 ? String(f(m)) : 'mm')); bar.hidden = !(m > 0); return row;
  }), note);
  if (loose) head.append(el('span', `含還沒接上的機構${limit ? '，接好後再比對最大外形' : ''}`));
  else if (over.length) head.append(el('span', over.join('、'), 'over'));
  if (body.contains(document.activeElement) && document.activeElement.tagName === 'INPUT') { showTip(); return; }   // 正在輸入時不重建欄位
  body.replaceChildren();
  tipLine = el('div');
  body.append(tipLine);
  if (cg) body.append(topView(), el('div', `上視：紅點是重心，十字是外形中心。離中心長向 ${f(Math.abs(cg.lengthMm))} mm、寬向 ${f(Math.abs(cg.widthMm))} mm。`));
  const list = el('ul');
  if (missing.length) list.append(el('li', `沒有重量資料：${missing.join('、')}`));
  list.append(...assumed.map(t => el('li', t)), el('li', data.boards ? '電線沒有計入；重心不含電控板與電池。' : '電池、控制板與電線不在作品裡，沒有計入。'), el('li', '全部是估計值，請以實物秤重為準。'));
  const set = el('fieldset'); set.append(el('legend', '最大外形（mm，留白＝不限制）'));
  for (const [k, name] of KEYS) {
    const label = el('label', name), input = Object.assign(el('input'), { type: 'number', min: 1, step: 'any', inputMode: 'decimal', value: limit?.[k] ?? '' });
    input.setAttribute('aria-label', `最大${name}度（mm）`); input.dataset.limit = k;
    input.onchange = () => {
      const v = Number(input.value), next = { ...S.topo.sizeLimit };
      if (input.value.trim() !== '' && !(v > 0 && v <= 10000)) { input.value = S.topo.sizeLimit?.[k] ?? ''; return; }
      if (v > 0) next[k] = v; else delete next[k];
      host.pushUndo(); S.topo.sizeLimit = Object.keys(next).length ? next : undefined; host.scheduleAutosave(); input.blur(); paint(); host.draw();
    };
    label.append(input); set.append(label);
  }
  body.append(list, set);
  showTip();
}
/** 我的機器人選的控制板與電池：秤過的加進重量，沒秤過的列出來，不當成 0。重心只含畫面上的零件。 */
function addBoards(d) {
  const r = S.topo.robot, ids = r?.space?.built ? Object.keys(r.space.place || {}).filter(k => k.startsWith('board-')).map(k => k.slice(6)) : []; if (!d || !ids.length) return d;
  const list = ids.map(id => boardInfo(id, r.electronics)).filter(Boolean), known = list.filter(b => b.massG > 0);
  return { ...d, massG: d.massG + known.reduce((s, b) => s + b.massG, 0), missing: [...d.missing, ...list.filter(b => !(b.massG > 0)).map(b => b.name)], boards: true };
}
/** 每幀都會呼叫：姿態停下 250 ms 後才重算，播放中保留上一次的數值。 */
export function showSummary(model, api) {
  host = api;
  const root = document.getElementById('view3d'); if (!root) return;
  if (!box) build(root);
  if (S.mode !== 'bench' || !model) { box.hidden = true; return; }
  const params = { ...S.topo.params, theta: 0 }, assemblyMembers = S.modules.length ? S.topo.assemblyMembers : undefined;
  const ids = new Set(assemblyMembers);
  const comps = S.comps.filter(c => !assemblyMembers || !c.moduleId || ids.has(c.moduleId));
  const next = { comps, modules: S.modules, params, topo: { params, assemblyMembers }, fabrication: S.fabrication, robot: S.topo.robot };
  const nextKey = JSON.stringify({ ...next, robot: S.topo.robot?.slots });
  const key = JSON.stringify([model.geometryKey, model.materialParts?.map(p => [p.partId, p.pose.matrix]), S.topo.sizeLimit, S.topo.robot?.electronics, S.topo.robot?.space?.built, S.topo.robot?.space?.place]);
  if (key === last && nextKey === workKey) {
    box.hidden = !data;
    if (box.open && !timer && !data?.missing.length && tipCache?.key !== workKey) showTip();
    return;
  }
  work = next; workKey = nextKey;
  last = key; clearTimeout(timer);
  timer = setTimeout(() => {
    timer = 0;
    if (playing() || S.mode !== 'bench') { last = ''; return; }
    loose = S.modules.filter(m => ids.has(m.id) && !m.mount).length > 1;
    try { data = addBoards(summarizeMachine(model, comps, S.fabrication)); } catch (e) { console.error(e); data = null; }
    paint(); tell();
  }, 250);
}
const tell = () => window.dispatchEvent(new CustomEvent('machine-size', { detail: data?.size || null }));
export const hideSummary = () => { if (box) box.hidden = true; };

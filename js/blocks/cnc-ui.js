/** 「CNC 加工」視窗：選機台與刀 → 看切不切得了 → 在板材上看刀路 → 下載 G-code 與加工單。計算都在 cnc-job.js。按下才載入。 */
import { prepareScopedExport } from './export-scope.js';
import { downloadText } from './exporters.js';
import { FABRICATION_DEFAULTS } from './fabrication-profile.js';
import { nestBaseName } from './dxf-nest.js';
import { CNC_DEFAULTS, buildCncJob, suggestSmallTool, workSheetText } from './cnc-job.js';

const KEY = 'cadcam-cnc-v1', CSS = `
#cncDialog{width:min(1240px,calc(100vw - 24px));height:min(860px,calc(100dvh - 24px));max-width:none;max-height:none;padding:0;border:1px solid var(--l2);background:var(--s1);color:var(--t1);overflow:hidden}
#cncDialog .cn{display:grid;grid-template-columns:360px minmax(0,1fr);height:100%}#cncDialog .cn-side{overflow-y:auto;padding:16px 18px;border-right:1px solid var(--l1);display:flex;flex-direction:column;gap:12px}#cncDialog .cn-side>*{flex:none}
#cncDialog h2{margin:0;font-size:19px}#cncDialog h3{margin:4px 0 0;font-size:15px}#cncDialog .cn-g{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}#cncDialog label{font-size:13px;color:var(--t2);min-width:0}
#cncDialog :is(input[type=number],select){display:block;box-sizing:border-box;width:100%;min-height:44px;margin-top:2px;padding:4px 10px;border:1px solid var(--l2);background:var(--s2);color:var(--t1);font:inherit;font-size:16px}
#cncDialog button{min-height:44px;padding:6px 12px;border:1px solid var(--l2);background:var(--s2);color:var(--t1);font:inherit;cursor:pointer}#cncDialog button:disabled{opacity:.5;cursor:default}#cncDialog button[aria-pressed=true]{border-color:var(--ac);border-width:2px}
#cncDialog .cn-go{background:var(--ac);border-color:var(--ac);color:var(--on);font-weight:700;text-align:left}#cncDialog .cn-go small{display:block;font-weight:400}#cncDialog summary{min-height:44px;display:flex;align-items:center;cursor:pointer;font-size:14px}#cncDialog summary::before{content:'▸';margin-right:8px;color:var(--a2)}#cncDialog [open]>summary::before{content:'▾'}
#cncDialog .cn-box{border:1px solid var(--l2);padding:8px 12px;font-size:14px;line-height:1.55;overflow-wrap:anywhere}#cncDialog .cn-box p{margin:0 0 4px}#cncDialog .bad{background:var(--bdb);color:var(--bd)}#cncDialog .warn{background:var(--wnb);color:var(--wn)}#cncDialog .ok{background:var(--okb);color:var(--ok)}
#cncDialog .cn-part{display:flex;align-items:center;gap:8px;min-height:40px;font-size:14px;color:var(--t1)}#cncDialog .cn-part input{width:20px;height:20px;flex:none}
#cncDialog .cn-view{display:flex;flex-direction:column;min-width:0;min-height:0}#cncDialog .cn-bar{display:flex;flex-wrap:wrap;gap:8px;align-items:center;padding:10px 14px;border-bottom:1px solid var(--l1)}#cncDialog .cn-bar .x{margin-left:auto}
#cncDialog svg{flex:1;min-height:0;width:100%;background:var(--s2)}#cncDialog .cn-key{display:flex;flex-wrap:wrap;gap:4px 16px;padding:8px 14px;font-size:13px;color:var(--t2);border-top:1px solid var(--l1)}#cncDialog .cn-key i{display:inline-block;width:18px;height:6px;margin-right:6px;vertical-align:middle}
@media(max-width:899px){#cncDialog{width:100vw;height:100dvh;max-width:100vw;max-height:100dvh;margin:0;border:0}#cncDialog .cn{grid-template-columns:minmax(0,1fr);grid-template-rows:42% minmax(0,1fr)}#cncDialog .cn-view{order:-1;border-bottom:1px solid var(--l1)}#cncDialog .cn-side{border-right:0}#cncDialog .cn-key{padding:4px 10px}}
@media(max-width:899px) and (max-height:500px){#cncDialog .cn{grid-template-columns:repeat(2,minmax(0,1fr));grid-template-rows:minmax(0,1fr)}}`;
const COLORS = { small: '#c77dff', cut: '#2f9bff', tab: '#ff9f1c', mark: '#ff4d6d' };
const el = (tag, cls = '', text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
const svg = (tag, a) => { const e = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const [k, v] of Object.entries(a)) e.setAttribute(k, v); return e; };
const btn = (text, run, cls) => { const b = el('button', cls, text); b.type = 'button'; b.onclick = run; return b; };

export function openCnc({ readSource, readOptions, notify }) {
  const source = structuredClone(readSource()), options = readOptions(), cnc = source.fabrication?.cnc || FABRICATION_DEFAULTS.cnc, title = nestBaseName(source, { scope: options.mode === 'design' ? 'design' : 'assembly', focus: options.focus });
  let prepared, failed = ''; try { prepared = prepareScopedExport(source, { ...options, scope: options.mode === 'design' ? 'design' : 'assembly' }, 'dxf'); } catch (e) { failed = e.message; }
  let kept = {}; try { kept = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { /* 讀不到就用預設 */ }
  const o = { ...CNC_DEFAULTS, toolD: cnc.toolDiameterMm }; for (const k of Object.keys(o)) if (typeof kept[k] === typeof o[k] && (typeof o[k] === 'string' || Number.isFinite(kept[k]))) o[k] = kept[k];
  const files = prepared?.files || [], key = f => f.name.replace(/\.dxf$/i, ''), called = f => source.comps.find(c => f.sourceIds?.includes(c.id) && c.name)?.name || f.label || '', seen = new Map(); for (const f of files) seen.set(called(f), (seen.get(called(f)) || 0) + 1);
  const names = Object.fromEntries(files.map(f => [key(f), !called(f) ? key(f) : seen.get(called(f)) > 1 ? `${called(f)}（${key(f)}）` : called(f)])), off = new Set(), extra = { names, title, defaultThicknessMm: cnc.stockThicknessMm };
  let job = null, sheet = 0, tool = -1, timer = 0;

  const d = el('dialog'); d.id = 'cncDialog'; d.setAttribute('aria-label', 'CNC 加工'); const style = el('style'); style.textContent = CSS;
  const wrap = el('div', 'cn'), side = el('div', 'cn-side'), view = el('div', 'cn-view'), bar = el('div', 'cn-bar'), keyBox = el('div', 'cn-key'), pic = svg('svg', { role: 'img', 'aria-label': '板材上的刀路' }), out = el('div'); out.setAttribute('aria-live', 'polite'); out.style.cssText = 'display:flex;flex-direction:column;gap:10px';
  const close = () => { clearTimeout(timer); d.close(); d.remove(); }; d.addEventListener('cancel', e => { e.preventDefault(); close(); });
  const inputs = {}, soon = () => { clearTimeout(timer); lock(); timer = setTimeout(run, 300); };
  const num = (k, label, step) => { const l = el('label', '', label), i = el('input'); i.type = 'number'; i.step = step; i.min = 0; i.inputMode = 'decimal'; i.value = o[k]; i.setAttribute('aria-label', label); i.oninput = () => { o[k] = i.value.trim() === '' ? NaN : Number(i.value); soon(); }; l.append(i); inputs[k] = i; return l; };
  const grid = (...x) => { const g = el('div', 'cn-g'); g.append(...x); return g; }, fold = (text, ...x) => { const f = el('details'), s = el('summary', '', text); f.append(s, ...x); return f; };
  const post = el('label', '', '控制器'), sel = el('select'); sel.setAttribute('aria-label', '控制器'); for (const [v, t] of [['grbl', 'GRBL'], ['mach3', 'Mach3']]) { const q = el('option', '', t); q.value = v; sel.append(q); } sel.value = o.postProcessor; sel.onchange = () => { o.postProcessor = sel.value; soon(); }; post.append(sel);
  const list = el('div'); for (const f of files) { const l = el('label', 'cn-part'), i = el('input'); i.type = 'checkbox'; i.checked = true; i.setAttribute('aria-label', `切 ${names[key(f)]}`); i.onchange = () => { i.checked ? off.delete(f) : off.add(f); soon(); }; l.append(i, el('span', '', names[key(f)])); list.append(l); }
  side.append(el('h2', '', 'CNC 加工'), el('h3', '', '1　機台與板材'), post, grid(num('sheetW', '板材長（mm）', 1), num('sheetH', '板材寬（mm）', 1)),
    el('h3', '', '2　刀'), grid(num('toolD', '主刀刀徑（mm）', .001), num('smallD', '小刀刀徑（0＝不用）', .1)),
    fold('進給、深度、固定橋…', grid(num('stepdown', '每層深度（mm）', .1), num('overcut', '切穿量（mm）', .1), num('feedXY', 'XY 進給（mm/min）', 50), num('feedZ', 'Z 進給（mm/min）', 50), num('spindle', '主軸轉速（rpm）', 500), num('safeZ', '安全高度（mm）', 1), num('tabCount', '固定橋（每片幾個）', 1), num('tabWidth', '橋寬（mm）', .5), num('tabThickness', '橋厚（mm）', .1))),
    fold(`要切的零件（${files.length}）`, list), el('h3', '', '3　檢查與下載'), out);
  const lock = () => out.querySelectorAll('button').forEach(b => { b.disabled = true; }), box = (cls, lines) => { const b = el('div', `cn-box ${cls}`); for (const t of lines) b.append(el('p', '', t)); return b; };

  function run() {
    try { localStorage.setItem(KEY, JSON.stringify(o)); } catch { /* 不能存就只用這一次 */ }
    try { job = failed ? null : buildCncJob(files.filter(f => !off.has(f)), o, extra); } catch (e) { job = null; out.replaceChildren(box('bad', [`算不出刀路：${e.message}`])); draw(); return; }
    if (!job) { out.replaceChildren(box('bad', [failed])); draw(); return; }
    sheet = Math.min(sheet, Math.max(0, job.sheets.length - 1)); tool = -1; report(); draw();
  }
  function report() {
    out.replaceChildren();
    if (!job.ok) {
      out.append(box('bad', ['還不能下載：', ...job.errors.slice(0, 8), ...(job.errors.length > 8 ? [`…還有 ${job.errors.length - 8} 項`] : [])]));
      if (!o.smallD && job.errors.some(t => /小刀|刀切不進去|小一點的刀/.test(t))) out.append(btn('幫我找合適的小刀', () => { const s = suggestSmallTool(files.filter(f => !off.has(f)), o, extra); if (!s) { out.append(box('warn', ['只加小刀還不夠；請換較小的主刀，或在「要切的零件」取消切不了的那片。'])); return; } o.smallD = s; inputs.smallD.value = s; run(); }));
    } else out.append(box('ok', [`${job.sheets.length} 張板，${job.sheets.reduce((n, s) => n + s.parts.length, 0)} 片零件，都切得到。`]));
    if (job.marks.length) out.append(box('warn', ['比刀小的孔只點中心，要自己鑽：', ...job.marks]));
    if (job.ok) {
      for (const p of job.programs) { const b = btn('', () => { downloadText(p.text, p.name, 'text/plain'); notify?.(`已下載 ${p.name}`); }, 'cn-go'); b.append(document.createTextNode(`下載 ${p.name}`), el('small', '', `第 ${p.sheet + 1} 張・第 ${p.order} 支・${p.toolD} mm 刀・約 ${Math.max(1, Math.round(p.run.minutes))} 分鐘`)); out.append(b); }
      out.append(btn('下載加工單（零點、換刀順序、零件位置）', () => downloadText(workSheetText(job, title), 'CNC加工單.txt', 'text/plain')));
      out.append(box('warn', ['只在電腦上檢查過，還沒上機切過。先抬高 Z 空跑，再用廢料試切。']));
    }
    if (job.notes.length) { const f = fold(`要注意的地方（${job.notes.length}）`, box('', job.notes)); out.append(f); }
  }
  function draw() {
    bar.replaceChildren(); pic.replaceChildren(); keyBox.replaceChildren();
    const s = job?.sheets[sheet], runs = (job?.programs || []).filter(p => p.sheet === sheet), pick = (text, on, go) => { const b = btn(text, go); b.setAttribute('aria-pressed', String(on)); bar.append(b); };
    if (job?.sheets.length > 1) job.sheets.forEach((q, i) => pick(`第 ${i + 1} 張・${q.mm} mm`, i === sheet, () => { sheet = i; tool = -1; draw(); }));
    if (runs.length > 1) { pick('全部', tool < 0, () => { tool = -1; draw(); }); runs.forEach((p, i) => pick(`${p.order}. ${p.toolD} mm`, tool === i, () => { tool = i; draw(); })); }
    bar.append(btn('關閉', close, 'x')); if (!s) return;
    const W = job.options?.sheetW ?? o.sheetW, H = job.options?.sheetH ?? o.sheetH; pic.setAttribute('viewBox', `${-W * .02} ${-H * .02} ${W * 1.04} ${H * 1.04}`);
    const g = svg('g', { transform: `translate(0 ${H}) scale(1 -1)`, fill: 'none' }), line = (pts, shut) => `M${pts.map(p => `${p.x.toFixed(2)} ${p.y.toFixed(2)}`).join('L')}${shut ? 'Z' : ''}`, thin = { 'vector-effect': 'non-scaling-stroke' };
    g.append(svg('rect', { x: 0, y: 0, width: W, height: H, stroke: 'var(--t2)', fill: 'var(--s1)', ...thin }));
    g.append(svg('path', { d: s.parts.flatMap(p => [...p.outer.map(r => line(r, true)), ...p.inner.map(e => e.type === 'CIRCLE' ? `M${e.x - e.r} ${e.y}a${e.r} ${e.r} 0 1 0 ${2 * e.r} 0a${e.r} ${e.r} 0 1 0 ${-2 * e.r} 0Z` : line(e.points, true))]).join(''), stroke: 'var(--t1)', 'stroke-width': 1, fill: 'var(--s3)', 'fill-rule': 'evenodd', ...thin }));
    runs.forEach((p, i) => {
      if (tool >= 0 && tool !== i) return; const low = p.run.deep, at = { cut: '', tab: '', mark: '', fast: '' }, tabZ = -(s.mm - o.tabThickness);
      for (const m of p.run.moves) { const flat = Math.hypot(m.pts[0].x - m.pts.at(-1).x, m.pts[0].y - m.pts.at(-1).y) < 1e-6 && m.pts.length === 2, q = flat ? `M${m.pts[0].x} ${m.pts[0].y}h0.001` : line(m.pts); if (!m.k) at.fast += q; else if (Math.abs(m.z - low) < 1e-3) at.cut += q; else if (!flat && Math.abs(m.z - tabZ) < 1e-3 && o.tabCount) at.tab += q; else if (flat && Math.abs(m.z + Math.min(.5, s.mm / 2)) < 1e-3) at.mark += `M${m.pts[0].x - 2} ${m.pts[0].y}h4M${m.pts[0].x} ${m.pts[0].y - 2}v4`; }
      const wide = { 'stroke-width': p.toolD, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' };
      g.append(svg('path', { d: at.fast || 'M0 0', stroke: 'var(--t2)', 'stroke-width': .8, 'stroke-dasharray': '3 4', opacity: .55, ...thin }), svg('path', { d: at.cut || 'M0 0', stroke: p.toolD < job.options.toolD ? COLORS.small : COLORS.cut, opacity: .75, ...wide }), svg('path', { d: at.tab || 'M0 0', stroke: COLORS.tab, ...wide, 'stroke-linecap': 'butt' }), svg('path', { d: at.mark || 'M0 0', stroke: COLORS.mark, 'stroke-width': 2, ...thin }));
    });
    g.append(svg('path', { d: `M0 ${H * .05}V0H${H * .05}`, stroke: COLORS.mark, 'stroke-width': 4, ...thin })); pic.append(g);
    for (const [c, t] of [[COLORS.mark, '左下角＝零點'], ...(runs.length ? [[COLORS.cut, '主刀切過的寬度'], ...(runs.some(p => p.toolD < job.options.toolD) ? [[COLORS.small, '小刀']] : []), ...(o.tabCount ? [[COLORS.tab, '固定橋（沒切斷）']] : [])] : [])]) { const k = el('span'), i = el('i'); i.style.background = c; k.append(i, document.createTextNode(t)); keyBox.append(k); }
  }
  view.append(bar, pic, keyBox); wrap.append(side, view); d.append(style, wrap); document.body.append(d); d.showModal(); run();
}

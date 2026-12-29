/** CNC 加工：匯出的零件 → 排板 → 刀心路徑 → G-code。每片各自切、都留固定橋；切不了的先擋下。
 *  切削指令由 js/vendor/svg2gcode（作者自己的 CAM 專案）產生；這裡管哪條線用什麼切、先後與檢查。純計算、不碰 DOM。 */
import { packRects, partFromDxf, placePt } from './dxf-nest.js';
import { boxOf, offsetLoops, restPaths } from './cnc-path.js';
import { drillOps, gcodeFooter, gcodeHeader, profileCircleOps, profilePathOps } from '../vendor/svg2gcode/cam/operations.js';
import { validateMachiningInputs } from '../vendor/svg2gcode/cam/validation.js';
import { gcomment } from '../vendor/svg2gcode/utils.js';

export const CNC_DEFAULTS = Object.freeze({ postProcessor: 'grbl', sheetW: 600, sheetH: 400, toolD: 3.175, smallD: 0, stepdown: 1.5, feedXY: 1000, feedZ: 300, spindle: 10000, safeZ: 10, overcut: .2, tabCount: 4, tabWidth: 4, tabThickness: 1 });
const narrow = d => d * .21 + .08;   // 直角內角本來就會留 0.41 倍刀半徑，超過才算切不到的窄縫
const OVER = .05, MARK = .5, f2 = v => String(Math.round(v * 100) / 100), f3 = v => String(Math.round(v * 1000) / 1000);
/** 小刀比較容易斷：每層不超過半個刀徑，進給照刀徑比例放慢。 */
export const toolPace = (o, d) => d < o.toolD ? { stepdown: Math.min(o.stepdown, d / 2), feedXY: Math.round(o.feedXY * d / o.toolD), feedZ: Math.round(o.feedZ * d / o.toolD) } : { stepdown: o.stepdown, feedXY: o.feedXY, feedZ: o.feedZ };
const FIELDS = { sheetW: ['板材長', 20, 5000], sheetH: ['板材寬', 20, 5000], toolD: ['刀徑', .3, 20], smallD: ['小刀刀徑', 0, 20], stepdown: ['每層深度', .05, 20], feedXY: ['XY 進給', 1, 20000], feedZ: ['Z 進給', 1, 10000], spindle: ['主軸轉速', 0, 60000], safeZ: ['安全高度', 1, 100], overcut: ['切穿量', 0, 3], tabCount: ['固定橋數量', 0, 20], tabWidth: ['橋寬', .5, 30], tabThickness: ['橋厚', .1, 20] };

/** 一個開口或孔用哪把刀怎麼切。回傳 null＝這把刀切不了。 */
function cutOpening(e, D) {
  if (e.type === 'CIRCLE') {
    const gap = 2 * e.r - D; if (gap < -OVER) return null;
    return gap <= OVER ? { drill: { x: e.x, y: e.y }, size: D } : { circle: { x: e.x, y: e.y, d: gap }, size: 2 * e.r };
  }
  // 槽寬和刀徑只差一點點：沿中線切，槽寬＝刀徑，並說明會大多少。
  for (let less = 0; less <= OVER / 2 + 1e-9; less += .0025) {
    const o = offsetLoops(e.points, D / 2 - less, 'inside'); if (o.loops.length && !o.broken) return { loops: o.loops, left: o.left, over: 2 * less };
  }
  return null;
}
const nameLayer = l => ({ HOLE: '孔', TAB_NUT_SLOT: '榫槽', TAB_NUT_BOLT: '螺絲孔', MG995_SLOT: '舵機開口', MG995_SCREW: '舵機螺絲孔', MG995_HORN_SCREW: '舵盤螺絲孔', MG995_HORN_CENTER: '舵盤中心孔', TT_HUB_SCREW: '輪轂螺絲孔', TT_SHAFT_FLAT: 'TT 扁軸孔', INNER_CUT: '內圈', ADAPTER_HOLE: '轉接孔', MOUNT_HOLE: '安裝孔', CENTER_HOLE: '中心孔' })[l] || '開口';

/** files：prepareScopedExport 的逐件 DXF。names：檔名（去副檔名）→ 給人看的名稱。 */
export function buildCncJob(files, options = {}, { names = {}, title = 'cadcam', defaultThicknessMm = 3 } = {}) {
  const o = { ...CNC_DEFAULTS, ...options }, errors = [], notes = [], marks = [];
  for (const [k, [label, lo, hi]] of Object.entries(FIELDS)) if (!Number.isFinite(o[k]) || o[k] < lo || o[k] > hi) errors.push(`${label}請填 ${lo}～${hi}。`);
  if (!['grbl', 'mach3'].includes(o.postProcessor)) errors.push('控制器請選 GRBL 或 Mach3。');
  if (o.smallD && o.smallD >= o.toolD) errors.push('小刀的刀徑要比主刀小；不用小刀請填 0。');
  const bad = () => ({ ok: false, errors: [...new Set(errors)], notes: [...new Set(notes)], marks, sheets: [], programs: [] });
  if (errors.length) return bad();
  if (o.stepdown > o.toolD) notes.push(`每層 ${f2(o.stepdown)} mm 比刀徑還深，容易斷刀；一般不超過刀徑的一半。`);
  const parts = [], D = o.toolD;
  for (const f of files) {
    const p = partFromDxf(f), who = names[p.name] || f.label || p.name;
    const bx = f.boxPanel; if (bx && (bx.role !== 'sheet' || bx.shape || bx.cuts || bx.openings || bx.settings?.lap)) { errors.push(`${who}：盒櫃板件要做榫接避空，請改用「合併一份（CNC 銑削）」的 DXF。`); continue; }
    const mm = p.thicknessMm ?? f.thicknessMm ?? defaultThicknessMm, cuts = [], small = [];
    if (o.tabCount && o.tabThickness >= mm) errors.push(`${who}：橋厚 ${f2(o.tabThickness)} mm 要比板厚 ${f2(mm)} mm 薄。`);
    const count = new Map(), tell = (key, text) => { const c = count.get(key) || { n: 0, text }; c.n++; count.set(key, c); };
    for (const e of p.inner) {
      if (e.type === 'TEXT') continue;
      if (e.type !== 'CIRCLE' && !(e.type === 'LWPOLYLINE' && e.closed)) { errors.push(`${who}：有一條沒封閉的線（${nameLayer(e.layer)}），不知道怎麼切。`); continue; }
      const kind = nameLayer(e.layer), b = e.type === 'CIRCLE' ? null : boxOf(e.points), size = b ? `${f2(b.x1 - b.x0)}×${f2(b.y1 - b.y0)}` : `⌀${f2(2 * e.r)}`, whole = cutOpening(e, D), main = whole && !(whole.left > narrow(D) && o.smallD) ? whole : null, alt = !main && o.smallD ? cutOpening(e, o.smallD) : null, c = main || alt;
      if (!c) {
        if (e.type !== 'CIRCLE') { tell(`e${kind}${size}`, n => errors.push(`${who}：${kind} ${size} mm${n > 1 ? `（${n} 個）` : ''}比刀窄，${f2(o.smallD || D)} mm 的刀切不進去。`)); continue; }
        cuts.push({ mark: { x: e.x, y: e.y } }); tell(`m${kind}${size}`, n => marks.push(`${who}：${kind} ${size}，${n} 個`)); continue;
      }
      if (c.over > .001) tell(`o${kind}${size}`, n => notes.push(`${who}：${kind} ${size} mm${n > 1 ? `（${n} 個）` : ''}會切成約 ${f3(main ? D : o.smallD)} mm 寬。`));
      const r = (main ? D : o.smallD) / 2; if (c.left > narrow(2 * r)) tell(`l${kind}${size}`, () => errors.push(`${who}：${kind} ${size} mm 有 ${f2(c.left)} mm 深的窄縫切不到，請換小一點的刀。`));
      else if (c.left > .15) tell(`c${kind}`, n => notes.push(`${who}：${kind}${n > 1 ? `（${n} 個）` : ''}的方角會留 R${f2(r)} 圓角，要用銼刀修方。`));
      (main ? cuts : small).push(c);
    }
    for (const c of count.values()) c.text(c.n);
    const rings = [];
    for (const ring of p.outer) {
      const c = offsetLoops(ring, D / 2, 'outside'); if (!c.loops.length || c.broken) { errors.push(`${who}：外形算不出刀路，請換小一點的刀。`); continue; }
      const fine = c.left > narrow(D) && o.smallD ? offsetLoops(ring, o.smallD / 2, 'outside') : null;
      if (fine?.loops.length && !fine.broken && fine.left <= narrow(o.smallD)) { small.push({ open: restPaths(fine.loops, c.loops, o.smallD, D) }); notes.push(`${who}：外形的窄縫由 ${f2(o.smallD)} mm 小刀先清。`); }
      else if (c.left > narrow(D)) { const gear = /GEAR_CUT/.test(f.text); (gear ? notes : errors).push(gear ? `${who}：齒根比刀窄，會留 ${f2(c.left)} mm 的料，咬合前要修；或加一支小刀。` : `${who}：外形有 ${f2(c.left)} mm 深的窄縫切不到（例如螺母槽），要加一支小刀。`); }
      else if (c.left > .15) notes.push(`${who}：外形的凹角會留 R${f2(D / 2)} 圓角。`);
      rings.push(c.loops[0]);
    }
    const bb = boxOf(p.outer.flat());
    for (let k = 0; k < p.quantity; k++) parts.push({ name: p.name, who: p.quantity > 1 ? `${who}（${k + 1}／${p.quantity}）` : who, mm, material: p.material, outer: p.outer, inner: p.inner, cuts, small, rings, bb });
  }
  if (!parts.length) { errors.push('沒有可以切的零件。'); return bad(); }
  const margin = Math.max(10, D + 3), gap = 2 * D + 2, sheets = [], groups = new Map(); for (const p of parts) { const k = `${p.mm}|${p.material}`; groups.set(k, [...(groups.get(k) || []), p]); }
  for (const list of [...groups.values()].sort((a, b) => a[0].mm - b[0].mm)) {
    let packed; try { packed = packRects(list.map(p => ({ name: p.who, w: p.bb.x1 - p.bb.x0, h: p.bb.y1 - p.bb.y0 })), { sheetW: o.sheetW, sheetH: o.sheetH, marginMm: margin, gapMm: gap }); } catch (e) { errors.push(e.message); continue; }
    const base = sheets.length; for (let i = 0; i < packed.sheetCount; i++) sheets.push({ mm: list[0].mm, material: list[0].material, parts: [] });
    list.forEach((p, i) => { const pl = packed.placements[i], t = placePt.bind(null), turn = boxOf(p.outer.flat().map(q => t(q, { rot: pl.rot, dx: 0, dy: 0 }))), at = { rot: pl.rot, dx: pl.x - turn.x0, dy: pl.y - turn.y0 }, put = q => ({ ...q, ...placePt(q, at) }), ring = r => r.map(put);
      const cut = c => c.mark ? { mark: put(c.mark) } : c.drill ? { ...c, drill: put(c.drill) } : c.circle ? { ...c, circle: put(c.circle) } : c.open ? { open: c.open.map(ring) } : { ...c, loops: c.loops.map(ring) };
      sheets[base + pl.sheet].parts.push({ name: p.name, who: p.who, outer: p.outer.map(ring), inner: p.inner.filter(e => e.type !== 'TEXT').map(e => e.type === 'CIRCLE' ? put(e) : { ...e, points: ring(e.points || []) }), cuts: p.cuts.map(cut), small: p.small.map(cut), rings: p.rings.map(ring), w: pl.w, h: pl.h, x: pl.x, y: pl.y }); });
  }
  for (const s of sheets) errors.push(...validateMachiningInputs([{ toolpathMode: 'outside' }], { ...o, thickness: s.mm, stockTopZ: 0 }).errors);
  if (errors.length) return { ...bad(), sheets };
  const programs = [];
  sheets.forEach((s, i) => {
    const tools = []; if (s.parts.some(p => p.small.length)) tools.push([o.smallD, 'small']); tools.push([D, 'cuts']);   // 小刀先跑：外形還沒切開，零件不會動
    tools.forEach(([d, key], k) => {
      const text = program(s, o, d, key, `${title} SHEET ${i + 1}/${sheets.length} PROGRAM ${k + 1}/${tools.length}`), run = readProgram(text, { ...o, mm: s.mm, d });
      errors.push(...run.errors.map(e => `第 ${i + 1} 張：${e}`)); programs.push({ sheet: i, order: k + 1, toolD: d, name: `sheet${i + 1}-${k + 1}-T${f3(d)}mm.nc`, text, run });
    });
  });
  return { ok: !errors.length, errors: [...new Set(errors)], notes: [...new Set(notes)], marks: [...new Set(marks)], options: o, sheets, programs: errors.length ? [] : programs, margin, gap };
}

function program(s, o, d, key, title) {
  const z = { safeZ: o.safeZ, topZ: 0, cutDepth: -(s.mm + o.overcut), ...toolPace(o, d) }, tabZ = -(s.mm - o.tabThickness), lines = [], mill = { ...o, spindleDir: 'cw' };
  // 刀有寬度：刀心抬起的長度要多一個刀徑，留下的橋才有設定的寬。
  const tabs = (len, n) => { const w = o.tabWidth + d, k = Math.min(n, Math.floor(len / (2 * w))); return k > 0 ? { tabWidth: w, tabCount: k, tabZ } : { tabWidth: 0, tabCount: 0, tabZ: NaN }; };
  const len = r => r.reduce((t, a, i) => { const b = r[(i + 1) % r.length]; return t + Math.hypot(a.x - b.x, a.y - b.y); }, 0), loop = (r, n) => profilePathOps({ ...z, points: [...r, r[0]], ...tabs(len(r), n) });
  let at = { x: 0, y: 0 }; const near = (list, pos) => { const rest = [...list], out = []; while (rest.length) { let b = 0, m = Infinity; rest.forEach((c, i) => { const p = pos(c), e = Math.hypot(p.x - at.x, p.y - at.y); if (e < m) { m = e; b = i; } }); const [c] = rest.splice(b, 1); at = pos(c); out.push(c); } return out; };
  const first = c => c.mark || c.drill || c.circle || (c.open || c.loops)[0][0], all = s.parts.flatMap(p => p[key]).filter(c => !c.open || c.open.length), dot = near(all.filter(c => c.mark), first), holes = near(all.filter(c => c.drill), first), open = near(all.filter(c => c.circle || c.loops || c.open?.length), first);
  if (dot.length) lines.push(gcomment(`CENTER MARKS ${MARK} MM DEEP, DRILL BY HAND`), ...drillOps({ holes: dot.map(c => c.mark), safeZ: o.safeZ, drillZ: -Math.min(MARK, s.mm / 2), feedZ: z.feedZ }));
  if (holes.length) lines.push(...drillOps({ holes: holes.map(c => c.drill), safeZ: o.safeZ, drillZ: z.cutDepth, feedZ: z.feedZ, peckStep: z.stepdown }));
  for (const c of open) {
    // 開口中間會掉一塊料：夠大就留兩個橋，免得鬆掉打到刀。
    if (c.open) for (const r of c.open) lines.push(...profilePathOps({ ...z, points: r, tabWidth: 0, tabCount: 0, tabZ: NaN }));
    else if (c.circle) lines.push(...profileCircleOps({ ...z, cx: c.circle.x, cy: c.circle.y, diameter: c.circle.d, ...(c.circle.d - d > 3 ? tabs(Math.PI * c.circle.d, Math.min(2, o.tabCount)) : {}) }));
    else for (const r of c.loops) { const b = boxOf(r); lines.push(...loop(r, Math.min(b.x1 - b.x0, b.y1 - b.y0) - d > 3 ? Math.min(2, o.tabCount) : 0)); }
  }
  if (key === 'cuts') for (const p of near(s.parts, q => q.rings[0][0])) { lines.push(gcomment(`OUTLINE ${p.name}`)); for (const r of p.rings) lines.push(...loop(r, o.tabCount)); }
  return [gcomment(title), gcomment(`TOOL ${f3(d)} MM  STOCK X${f2(o.sheetW)} Y${f2(o.sheetH)} Z${f2(s.mm)}  ZERO AT BOTTOM LEFT, TOP FACE`), ...gcodeHeader(mill), ...lines, ...gcodeFooter(mill)].filter(Boolean).join('\r\n') + '\r\n';
}

/** 把做好的程式讀回來走一遍：畫面預覽、時間與安全檢查都看實際的 G-code，不看計畫。 */
export function readProgram(text, { sheetW, sheetH, safeZ, overcut, mm, d }) {
  let x = 0, y = 0, z = safeZ, feed = 0, cutMm = 0, minutes = 0, deep = 0; const errors = new Set(), moves = [];
  if (/NaN|Infinity|undefined/.test(text)) errors.add('程式裡有算不出來的座標。');
  for (const line of text.split(/\r?\n/)) {
    const g = /^G0*([0123])\b/.exec(line); if (!g) continue;
    const v = k => { const m = new RegExp(`${k}(-?[\\d.]+)`).exec(line); return m ? +m[1] : null; }, nx = v('X') ?? x, ny = v('Y') ?? y, nz = v('Z') ?? z, k = +g[1]; feed = v('F') ?? feed;
    let pts = [{ x, y }, { x: nx, y: ny }];
    if (k > 1) { const cx = x + (v('I') || 0), cy = y + (v('J') || 0), r = Math.hypot(x - cx, y - cy), a = Math.atan2(y - cy, x - cx); let w = Math.atan2(ny - cy, nx - cx) - a; if (k === 3 && w <= 1e-9) w += 2 * Math.PI; if (k === 2 && w >= -1e-9) w -= 2 * Math.PI; const n = Math.max(2, Math.ceil(Math.abs(w) / .2)); pts = Array.from({ length: n + 1 }, (_, i) => ({ x: cx + r * Math.cos(a + w * i / n), y: cy + r * Math.sin(a + w * i / n) })); }
    const l = pts.slice(1).reduce((t, p, i) => t + Math.hypot(p.x - pts[i].x, p.y - pts[i].y), 0), far = Math.hypot(l, nz - z);
    if (!k) { if (l > 1e-6 && Math.min(z, nz) < safeZ - 1e-6) errors.add('有一段快速移動沒有先抬刀。'); minutes += far / 3000; }
    else { cutMm += l; if (feed > 0) minutes += far / feed; else errors.add('有一段切削沒有進給速度。'); }
    deep = Math.min(deep, nz);
    if (pts.some(p => k && (p.x < d / 2 - .01 || p.y < d / 2 - .01 || p.x > sheetW - d / 2 + .01 || p.y > sheetH - d / 2 + .01) || p.x < -.01 || p.y < -.01 || p.x > sheetW + .01 || p.y > sheetH + .01)) errors.add('刀路超出板材。');
    if (l > 1e-6 || k && nz < z) moves.push({ k, z: nz, pts }); [x, y, z] = [nx, ny, nz];
  }
  if (deep < -(mm + overcut) - 1e-6) errors.add('切得比設定還深。');
  return { errors: [...errors], moves, cutMm, minutes, deep };
}

export function workSheetText(job, title) {
  const o = job.options, out = [`CNC 加工單：${title}`, '', `控制器：${o.postProcessor === 'mach3' ? 'Mach3' : 'GRBL'}`, `板材：${f2(o.sheetW)} × ${f2(o.sheetH)} mm，共 ${job.sheets.length} 張`, '零點：板材左下角、板子上表面（X0 Y0 Z0）', `切穿 ${f2(o.overcut)} mm（板子下面要墊一塊不要的板），主軸 ${f2(o.spindle)} rpm，安全高度 ${f2(o.safeZ)} mm`, o.tabCount ? `固定橋：每片最多 ${o.tabCount} 個，寬 ${f2(o.tabWidth)}、厚 ${f2(o.tabThickness)} mm；切完用鋸或刀切斷再磨平` : '沒有固定橋：每一片都要自己壓住或黏住', ''];
  job.sheets.forEach((s, i) => {
    out.push(`【第 ${i + 1} 張】板厚 ${f2(s.mm)} mm${s.material && s.material !== 'unspecified' ? `，${s.material}` : ''}`); for (const p of job.programs.filter(q => q.sheet === i)) out.push(`  ${p.order}. ${p.name}：${f3(p.toolD)} mm 刀，每層 ${f2(toolPace(o, p.toolD).stepdown)}、XY 進給 ${toolPace(o, p.toolD).feedXY}、Z 進給 ${toolPace(o, p.toolD).feedZ}，約 ${Math.max(1, Math.round(p.run.minutes))} 分鐘`);
    if (job.programs.filter(q => q.sheet === i).length > 1) out.push('     換刀後只重新對 Z，X、Y 零點不要動。'); out.push('  零件（左下角位置）：'); for (const p of s.parts) out.push(`    ${p.who}：X${f2(p.x)} Y${f2(p.y)}，${f2(p.w)} × ${f2(p.h)} mm`); out.push('');
  });
  if (job.marks.length) out.push('只點中心、要自己鑽的孔：', ...job.marks.map(t => `  ${t}`), ''); if (job.notes.length) out.push('注意：', ...job.notes.map(t => `  ${t}`), '');
  out.push('開始前：這些程式只在電腦上檢查過，沒有在您的機台上切過。', '先把 Z 零點設高 20 mm 空跑一次，看範圍和夾具，再用廢料試切；轉速、進給依您的刀和材料調整。', '時間是用進給速度算的，沒有算加減速。'); return out.join('\r\n') + '\r\n';
}

/** 只差一支小刀就能切時，建議最粗的那一支。 */
export function suggestSmallTool(files, options, extra) {
  for (const smallD of [3, 2.5, 2, 1.5, 1]) if (smallD < (options.toolD ?? CNC_DEFAULTS.toolD)) { const j = buildCncJob(files, { ...options, smallD }, extra); if (j.ok && !j.marks.length) return smallD; }
  return 0;
}

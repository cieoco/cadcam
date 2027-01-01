// 機構描述語言：8 mm 長軸、608ZZ、聯軸器、法蘭座、長滾輪，以及 JGA25／蝸輪馬達（docs/SDD-MECH-LANG.md「8 mm 長軸」）。這是規格，只能增加、不能放寬。
import { check, report } from './_harness.mjs';
import { solidsAt } from '../js/blocks/seat-rule.js';
import { describe } from '../js/blocks/mech-lang/read.js';
import { format, parse } from '../js/blocks/mech-lang/text.js';
import { build } from '../js/blocks/mech-lang/build.js';
import { verify } from '../js/blocks/mech-lang/verify.js';
const make = async t => { const p = parse(t); return p.ok ? { ...(await build(p.model)), model: p.model } : { ok: false, reason: p.reason }; };
const text = ({ motor = 'JGA25', outer = '(6,4)', hub = '', rider = '下滾輪 滾輪 輪徑50 長90 抬高2', name = '下滾輪' } = {}) => `【左側板組】
左側板 板 11×15
${rider}
【右側板組】
右側板 板 11×15
【馬達座板組】
馬達座板 板 11×11
M1 馬達 ${motor} 裝在 馬達座板${outer} 聯軸器帶動 ${name}
${name} 長軸穿過 左側板(6,4) 右側板(6,4)${hub}
右側板 螺絲鎖在 左側板 隔柱110 貼下面到上面 貼合下到上距110 置中左右到左右距0 置中前後到前後距0 對孔(2,14)(2,14) 對孔(10,14)(10,14) 對孔(2,2)(2,2) 對孔(10,2)(10,2)
馬達座板 螺絲鎖在 左側板 隔柱45 貼上面到下面 貼合上到下距45 齊邊左到左距0 齊邊後到後距0 對孔(2,2)(2,2) 對孔(10,2)(10,2) 對孔(2,10)(2,10) 對孔(10,10)(10,10)
`;
// 世界座標：沿軸（z）的範圍，以及孔中心離軸多遠
const pts = p => p.geometry.outlines.flat().flatMap(q => [0, p.geometry.thicknessMm].map(z => [0, 1, 2].map(i => p.pose.matrix[i] * q.x + p.pose.matrix[4 + i] * q.y + p.pose.matrix[8 + i] * z + p.pose.matrix[12 + i])));
const span = (list, i) => { const v = list.flatMap(pts).map(q => q[i]); return v.length ? Math.max(...v) - Math.min(...v) : 0; };
const near = (a, b, e = 0.05) => Math.abs(a - b) <= e;
const world = (p, h) => [0, 1, 2].map(i => p.pose.matrix[i] * h.x + p.pose.matrix[4 + i] * h.y + p.pose.matrix[12 + i]);
const at = (p, axis, far, r, e = 0.05) => (p.geometry.holes || []).filter(h => { const w = world(p, h); return near(Math.hypot(w[0] - axis[0], w[1] - axis[1]), far, 0.1) && near(h.r, r, e); });
const id = (w, n) => describe(w).parts.find(p => p.name === n)?.id, AXIS = [40, 24];
{ const r = await make(text()); check('JGA25＋聯軸器＋長軸＋長滾輪做得出來', r.ok, r.reason);
  if (r.ok) {
    const s = solidsAt(r.work, { 1: 0 }).solids, kind = re => s.filter(p => re.test(String(p.partId))), by = n => s.find(p => p.partId === id(r.work, n)), [L, R, M] = ['左側板', '右側板', '馬達座板'].map(by);
    check('左右側板各有一個 Ø22 軸承孔，和軸同心', [L, R].every(p => at(p, AXIS, 0, 11, 0.2).length === 1)); check('馬達座板：兩個 M3 孔，孔距 17 mm', at(M, AXIS, 8.5, 1.6, 0.15).length === 2); check('馬達座板：中間讓開 Ø7 凸台', (M.geometry.holes || []).some(h => near(Math.hypot(world(M, h)[0] - 40, world(M, h)[1] - 24), 0, 0.1) && h.r >= 3.5 && h.r < 7));
    const axle = kind(/axle.*shaft/), bearing = kind(/axle.*608/), coupler = kind(/coupler/), body = kind(/motor-body/);
    check('一根 Ø8 長軸，長到兩片側板外', axle.length === 1 && near(span(axle, 0), 8, 0.2) && span(axle, 2) >= 110 + 6, axle.map(p => span([p], 2)).join()); check('兩顆 608ZZ：Ø22、厚 7', bearing.length === 2 && bearing.every(p => near(span([p], 0), 22, 0.3) && near(span([p], 2), 7, 0.1)), String(bearing.length)); check('一個聯軸器，預設 Ø19×25', coupler.length === 1 && near(span(coupler, 0), 19, 0.3) && near(span(coupler, 2), 25, 0.1)); check('JGA25 馬達本體 Ø25', body.length > 0 && Math.min(span(body, 0), span(body, 1)) >= 24.5);
    const rid = id(r.work, '下滾輪'), roll = s.filter(p => String(p.partId).startsWith(rid)); check('滾輪真的有 90 mm 長、Ø50', near(span(roll, 2), 90, 0.5) && near(span(roll, 0), 50, 0.5), `${span(roll, 2).toFixed(1)} / ${span(roll, 0).toFixed(1)}`);
    const turn = a => { const m = solidsAt(r.work, { 1: a }).solids.find(p => String(p.partId).startsWith(rid)).pose.matrix; return Math.atan2(m[1], m[0]) * 180 / Math.PI; }; check('馬達轉 30 度，滾輪轉 30 度', near(Math.abs(turn(30) - turn(0)), 30, 0.5));
    const g = verify(r.work, { model: r.model, needs: [] }); check('驗算沒有不過', g.every(q => q.state !== 'fail'), JSON.stringify(g.filter(q => q.state === 'fail')));
    const t = format(describe(r.work)), again = await make(t); check('寫成文字有長軸與聯軸器', /長軸穿過 左側板\(6,4\) 右側板\(6,4\)/.test(t) && /馬達 JGA25 裝在 馬達座板\(6,4\) 聯軸器帶動 下滾輪/.test(t), t); check('文字再做一次也做得出來', again.ok, again.reason);
  } }
{ const r = await make(text({ motor: '蝸輪' })); check('蝸輪馬達做得出來', r.ok, r.reason); if (r.ok) { const M = solidsAt(r.work, { 1: 0 }).solids.find(p => p.partId === id(r.work, '馬達座板')); const h = (M.geometry.holes || []).filter(q => near(q.r, 1.6, 0.15)).map(q => world(M, q)).filter(w => Math.hypot(w[0] - 40, w[1] - 24) < 30); const d = h.map(w => Math.hypot(w[0] - 40, w[1] - 24).toFixed(1)).sort(); check('蝸輪馬達：4 個 M3，孔距 18×33，軸離近側兩孔 9 mm', JSON.stringify(d) === JSON.stringify(['12.7', '12.7', '25.6', '25.6']), d.join()); } }
{ const r = await make(text({ outer: '(6,5)' })); check('馬達和長軸不同心：說出差多少 mm', r.ok === false && /8(\.0+)? ?mm/.test(r.reason) && /同心|對齊/.test(r.reason), r.reason); }
{ const r = await make(text().replace('右側板(6,4)', '右側板(6,5)')); check('兩片側板的孔不同心：說出差多少 mm', r.ok === false && /8(\.0+)? ?mm/.test(r.reason), r.reason); }
{ const r = await make(text().replace('隔柱45', '隔柱20').replace('下距45', '下距20')); check('側板和馬達座板之間放不下聯軸器：說出至少要多少 mm', r.ok === false && /聯軸器/.test(r.reason) && /\d ?mm/.test(r.reason), r.reason); }
{ const r = await make(text().replace('聯軸器帶動', '帶動')); check('JGA25 不能直接鎖板件：說要用聯軸器', r.ok === false && /聯軸器/.test(r.reason), r.reason); }
{ const r = await make(text({ hub: ' 法蘭座', rider: '投球臂 桿 20孔 抬高2', name: '投球臂' })); check('法蘭座把臂鎖在長軸上', r.ok, r.reason); if (r.ok) { const s = solidsAt(r.work, { 1: 0 }).solids, A = s.find(p => p.partId === id(r.work, '投球臂')), axis = AXIS; check('臂：Ø8 過孔與 4 個 M4 孔，對角 24 mm', (A.geometry.holes || []).some(h => near(Math.hypot(world(A, h)[0] - axis[0], world(A, h)[1] - axis[1]), 0, 0.1) && h.r >= 4 && h.r <= 4.3) && at(A, axis, 12, 2.15, 0.15).length === 4); check('法蘭座有實體：Ø32、總高 13', near(span(s.filter(p => /flange/.test(String(p.partId))), 0), 32, 0.3) && near(span(s.filter(p => /flange/.test(String(p.partId))), 2), 13, 0.1)); } }
report('mech-axle');

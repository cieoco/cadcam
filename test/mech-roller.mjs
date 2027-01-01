// 長滾輪是真的有長度的實體（docs/SDD-MECH-LANG.md「8 mm 長軸」）。這是規格，只能增加、不能放寬。
import { check, report } from './_harness.mjs';
import { solidsAt } from '../js/blocks/seat-rule.js';
import { describe } from '../js/blocks/mech-lang/read.js';
import { format, parse } from '../js/blocks/mech-lang/text.js';
import { build } from '../js/blocks/mech-lang/build.js';
import { verify } from '../js/blocks/mech-lang/verify.js';
const text = (long, gap) => `【左側板組】
左側板 板 11×15
下輪 齒輪 16齒
下滾輪 滾輪 輪徑50 長${long} 抬高2
【右側板組】
右側板 板 11×15
M1 馬達 TT 裝在 左側板(6,4) 帶動 下輪
下輪 共孔鎖在 下滾輪 對孔(-2,0)(-16mm,0mm) 對孔(2,0)(16mm,0mm)
右側板 螺絲鎖在 左側板 隔柱${gap} 貼下面到上面 貼合下到上距${gap} 置中左右到左右距0 置中前後到前後距0 對孔(2,14)(2,14) 對孔(10,14)(10,14) 對孔(2,2)(2,2) 對孔(10,2)(10,2)
`, make = async (...a) => { const p = parse(text(...a)); return p.ok ? { ...(await build(p.model)), model: p.model } : p; };
const pts = p => p.geometry.outlines.flat().flatMap(q => [0, p.geometry.thicknessMm].map(z => [0, 1, 2].map(i => p.pose.matrix[i] * q.x + p.pose.matrix[4 + i] * q.y + p.pose.matrix[8 + i] * z + p.pose.matrix[12 + i])));
const span = (list, i) => { const v = list.flatMap(pts).map(q => q[i]); return v.length ? Math.max(...v) - Math.min(...v) : 0; };
for (const long of [3, 40, 90]) {
  const r = await make(long, 110); check(`長 ${long}：做得出來`, r.ok, r.reason); if (!r.ok) continue;
  const id = describe(r.work).parts.find(p => p.name === '下滾輪').id, roll = solidsAt(r.work, { 1: 0 }).solids.filter(p => String(p.partId).startsWith(id));
  check(`長 ${long}：實體沿軸 ${long} mm、直徑 50`, Math.abs(span(roll, 2) - long) < 0.5 && Math.abs(span(roll, 0) - 50) < 0.5, `${span(roll, 2).toFixed(1)} / ${span(roll, 0).toFixed(1)}`);
  check(`長 ${long}：讀回長度不變`, new RegExp(`下滾輪 滾輪 .*長${long}( |$)`, 'm').test(format(describe(r.work))));
  const g = verify(r.work, { model: r.model, needs: [] }); check(`長 ${long}：放得進兩片側板`, g.every(q => q.state !== 'fail'), JSON.stringify(g.filter(q => q.state === 'fail')));
}
{ const r = await make(90, 60), g = r.ok && verify(r.work, { model: r.model, needs: [] }); check('滾輪比側板間距長：驗算抓得到，並說出零件名稱', g && g.some(q => q.gate === 5 && q.state === 'fail' && /下滾輪|右側板/.test(q.text)), JSON.stringify(g?.[4] || r.reason)); }
report('mech-roller');

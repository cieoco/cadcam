// 特定角度的角碼：板子只切直角的孔，斜度由列印角碼決定，整數度（docs/SDD-MECH-LANG.md「特定角度角碼」）。這是規格，只能增加、不能放寬。
import { check, report } from './_harness.mjs';
import { solidsAt } from '../js/blocks/seat-rule.js';
import { describe } from '../js/blocks/mech-lang/read.js';
import { format, parse } from '../js/blocks/mech-lang/text.js';
import { build } from '../js/blocks/mech-lang/build.js';
import { verify } from '../js/blocks/mech-lang/verify.js';
import { normalizeSnapshot, toSnapshot } from '../js/blocks/schema.js';
const text = a => `【背板組】\n背板 板 13×13\n【斜槽組】\n斜槽 板 10×10\n斜槽 螺絲鎖在 背板 角碼 ${a ? `夾角${a}度 ` : ''}靠邊 貼後面到上面 貼合後到上距0 置中上下到前後距20 置中左右到左右距0\n`;
const make = async t => { const p = parse(t); return p.ok ? { ...(await build(p.model)), model: p.model } : { ok: false, reason: p.reason }; };
const look = w => { const parts = describe(w).parts, s = solidsAt(w, {}).solids, of = n => s.find(q => q.partId === parts.find(p => p.name === n).id), c = of('斜槽'), m = c.pose.matrix, pts = c.geometry.outlines.flat().flatMap(q => [0, c.geometry.thicknessMm].map(z => [0, 1, 2].map(i => m[i] * q.x + m[4 + i] * q.y + m[8 + i] * z + m[12 + i]))); return { m, s, child: c, host: of('背板'), low: Math.min(...pts.map(p => p[2])) }; };
const flat = await make(text()); check('沒寫夾角就是 90 度，照舊', flat.ok, flat.reason);
const base = look(flat.work), col = (m, k) => [0, 1, 2].map(i => m[4 * k + i]), k = Math.abs(col(base.m, 0)[2]) > 0.9 ? 0 : 1, sign = Math.sign(col(base.m, k)[2]), under = col(base.m, 2).map(v => -v), face = base.low;
{ const q = await make(text(90)); check('夾角90度和沒寫相同', q.ok && JSON.stringify(look(q.work).m) === JSON.stringify(base.m), q.reason); }
for (const a of [60, 75, 80, 105, 135]) {
  const r = await make(text(a)); check(`夾角 ${a} 度做得出來`, r.ok, r.reason); if (!r.ok) continue; const v = look(r.work), out = col(v.m, k).map(q => q * sign), got = Math.acos(Math.max(-1, Math.min(1, out.reduce((s, q, i) => s + q * under[i], 0)))) * 180 / Math.PI;
  check(`${a} 度：從子板下面那一側量，夾角真的是 ${a} 度`, Math.abs(got - a) < 0.05, got.toFixed(2)); check(`${a} 度：板邊剛好碰到母面，不插進去也不懸空`, Math.abs(v.low - face) < 0.05, (v.low - face).toFixed(3));
  const b = v.s.filter(p => /^connection:.*wing/.test(p.partId)); check(`${a} 度：角碼有實體，放在子板下面那一側`, b.length >= 2);
  const g = verify(r.work, { model: r.model, needs: [] }); check(`${a} 度：角碼、螺絲、兩片板不互撞`, g.every(q => q.state !== 'fail'), JSON.stringify(g.filter(q => q.state === 'fail')));
  for (const [n, p] of [['背板', v.host], ['斜槽', v.child]]) check(`${a} 度：${n}只開直角的 M3 孔，沒有槽`, (p.geometry.holes || []).filter(h => Math.abs(h.r - 1.6) < 0.2).length >= 2 && !(p.geometry.cutouts || []).length);
  const t = format(describe(r.work)); check(`${a} 度：讀回夾角`, t.includes(`夾角${a}度`), t); const again = await make(t); check(`${a} 度：再做一次相同`, again.ok && look(again.work).m.every((q, i) => Math.abs(q - v.m[i]) < 1e-3), again.reason);
  const s = normalizeSnapshot(JSON.parse(JSON.stringify(toSnapshot(r.work.comps, { params: r.work.params, assemblyMembers: r.work.modules.map(m => m.id) }, r.work.counter, { modules: r.work.modules })))); check(`${a} 度：存檔重開不變`, look({ comps: s.comps, modules: s.modules, params: s.topo?.params || s.params || {} }).m.every((q, i) => Math.abs(q - v.m[i]) < 1e-3));
}
for (const a of [72.5, 15]) { const r = await make(text(a)); check(`夾角 ${a} 度做不出來：說出可用範圍`, r.ok === false && /30/.test(r.reason) && /150/.test(r.reason), r.reason); }
{ const r = await make(text(75).replace('【斜槽組】', '【擋邊組】\n擋邊 板 7×4\n【斜槽組】') + '擋邊 榫槽鎖在 斜槽 榫槽1組 貼後面到上面 貼合後到上距0 置中上下到左右距-37 置中左右到前後距0\n'); check('斜板上再接一片板，角碼的螺絲仍對得上孔', r.ok && verify(r.work, { model: r.model, needs: [] }).every(q => q.state !== 'fail'), r.reason || JSON.stringify(verify(r.work, { model: r.model, needs: [] }).filter(q => q.state === 'fail'))); }
report('angle-bracket');

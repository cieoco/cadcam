// 斜插榫槽：榫接可以轉任意角度，不只 90 度（docs/SDD-MECH-LANG.md「斜插榫槽」）。這是規格，只能增加、不能放寬。
import { check, report } from './_harness.mjs';
import { solidsAt } from '../js/blocks/seat-rule.js';
import { describe } from '../js/blocks/mech-lang/read.js';
import { format, parse } from '../js/blocks/mech-lang/text.js';
import { build } from '../js/blocks/mech-lang/build.js';
import { verify } from '../js/blocks/mech-lang/verify.js';
import { normalizeSnapshot, toSnapshot } from '../js/blocks/schema.js';
const text = (deg, n = 1) => `【立板組】\n立板 板 15×17\n【斜板組】\n斜板 板 ${n === 2 ? 13 : 10}×10\n斜板 榫槽鎖在 立板 轉向${deg}度 榫槽${n}組 貼後面到上面 貼合後到上距0 置中上下到前後距20 置中左右到左右距0\n`;
const make = async t => { const p = parse(t); return p.ok ? { ...(await build(p.model)), model: p.model } : { ok: false, reason: p.reason }; };
const look = w => { const id = describe(w).parts.find(p => p.name === '斜板').id, host = describe(w).parts.find(p => p.name === '立板').id, s = solidsAt(w, {}).solids, p = s.find(q => q.partId === id), m = p.pose.matrix, o = p.geometry.outlines[0], lo = k => Math.min(...o.map(q => q[k])), hi = k => Math.max(...o.map(q => q[k])), cx = (lo('x') + hi('x')) / 2, cy = (lo('y') + hi('y')) / 2, z = p.geometry.thicknessMm / 2; return { angle: ((Math.atan2(m[1], m[0]) * 180 / Math.PI) % 180 + 180) % 180, centre: [0, 1].map(i => m[i] * cx + m[4 + i] * cy + m[8 + i] * z + m[12 + i]), host: s.find(q => q.partId === host) }; };
const flat = await make(text(90)); check('90 度照舊', flat.ok, flat.reason); const base = look(flat.work);
{ const s = normalizeSnapshot(JSON.parse(JSON.stringify(toSnapshot(flat.work.comps, { params: flat.work.params, assemblyMembers: flat.work.modules.map(m => m.id) }, flat.work.counter, { modules: flat.work.modules })))); check('90 度存檔重開照舊', Math.abs(look({ comps: s.comps, modules: s.modules, params: s.topo?.params || s.params || {} }).angle - base.angle) < 0.05); }
for (const d of [10, -10, 30, 7.5]) {
  const r = await make(text(90 + d)); check(`轉向 ${90 + d} 度做得出來`, r.ok, r.reason); if (!r.ok) continue; const v = look(r.work), turn = ((v.angle - base.angle + 90) % 180 + 180) % 180 - 90;
  check(`${d} 度：斜板真的斜 ${d} 度（母面正面看，逆時針為正）`, Math.abs(turn - d) < 0.05, turn.toFixed(2)); check(`${d} 度：繞斜板中心轉，中心不動`, Math.hypot(v.centre[0] - base.centre[0], v.centre[1] - base.centre[1]) < 0.1, v.centre.join());
  const slot = v.host.geometry.cutouts || v.host.geometry.slots || []; check(`${d} 度：立板開了斜槽孔`, JSON.stringify(slot) !== JSON.stringify(base.host.geometry.cutouts || base.host.geometry.slots || []) || JSON.stringify(v.host.geometry.holes) !== JSON.stringify(base.host.geometry.holes));
  const g = verify(r.work, { model: r.model, needs: [] }); check(`${d} 度：榫頭、螺絲與槽孔不互撞`, g.every(q => q.state !== 'fail'), JSON.stringify(g.filter(q => q.state === 'fail')));
  const t = format(describe(r.work)); check(`${d} 度：讀回角度`, new RegExp(`轉向${String(90 + d).replace('.', '\\.')}度`).test(t), t); const again = await make(t); check(`${d} 度：再做一次角度相同`, again.ok && Math.abs(look(again.work).angle - v.angle) < 0.05);
  const snap = normalizeSnapshot(JSON.parse(JSON.stringify(toSnapshot(r.work.comps, { params: r.work.params, assemblyMembers: r.work.modules.map(m => m.id) }, r.work.counter, { modules: r.work.modules }))));
  check(`${d} 度：存檔重開角度不變`, !!snap && Math.abs(look({ comps: snap.comps, modules: snap.modules, params: snap.topo?.params || snap.params || {} }).angle - v.angle) < 0.05);
}
{ const r = await make(text(100, 2)); check('兩組榫槽也能斜', r.ok && verify(r.work, { model: r.model, needs: [] }).every(q => q.state !== 'fail'), r.reason); }
{ const r = await make(text(100).replace('前後距20', '前後距66')); check('斜過頭超出板邊：說出原因', r.ok === false && /超出|板邊|太近/.test(r.reason), r.reason); }
report('face-tilt');

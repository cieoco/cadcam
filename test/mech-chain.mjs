// 機構描述語言：鏈輪與鏈條（docs/SDD-MECH-LANG.md「鏈條」）。這是規格，只能增加、不能放寬。
import fs from 'node:fs';
import { check, report } from './_harness.mjs';
import { placeChainDrive } from '../js/blocks/chain-tools.js';
import { centerForLinks } from '../js/core/chain-drive.js';
import { solidsAt } from '../js/blocks/seat-rule.js';
import { describe } from '../js/blocks/mech-lang/read.js';
import { format, parse } from '../js/blocks/mech-lang/text.js';
import { build } from '../js/blocks/mech-lang/build.js';
import { verify } from '../js/blocks/mech-lang/verify.js';
const make = async t => { const p = parse(t); return p.ok ? { ...(await build(p.model)), model: p.model } : { ok: false, reason: p.reason }; };
// 工具裡既有的鏈條讀得出來
{ const r = placeChainDrive([], {}, { x: 0, y: 0 }, { x: 102, y: 0 }, { teeth1: 12, teeth2: 24 }), m = describe({ comps: r.comps, params: r.params, modules: [] }), t = format(m);
  check('讀得出兩顆鏈輪與齒數', JSON.stringify(m.parts.filter(p => p.kind === 'sprocket').map(p => p.teeth).sort()) === '[12,24]');
  check('鏈條是一條關係，記得節數', m.relations.some(q => q.kind === 'chain' && q.links === r.comps.find(c => c.kind === 'chain').links)); check('沒有說不出來的零件', !m.unknown.length, JSON.stringify(m.unknown)); check('寫成文字', /鏈輪 12齒/.test(t) && /鏈條接 .*\d+節/.test(t), t); }
const at = (n, t1, t2) => +(centerForLinks(n, t1, t2)).toFixed(3);
const two = (t1, t2, n, gap = at(n, t1, t2)) => `【鏈條組】
側板 板 21×9
主動鏈輪 鏈輪 ${t1}齒
從動鏈輪 鏈輪 ${t2}齒
M1 馬達 TT 裝在 側板(5,5) 帶動 主動鏈輪
側板(${+(32 + gap).toFixed(3)}mm,32mm) 轉軸在 從動鏈輪(0,0)
從動鏈輪 鏈條接 主動鏈輪 ${n}節
`;
const spin = (w, name) => { const id = describe(w).parts.find(p => p.name === name).id, deg = a => { const m = solidsAt(w, { 1: a }).solids.find(p => p.partId === id).pose.matrix; return Math.atan2(m[1], m[0]) * 180 / Math.PI; }; return (((deg(40) - deg(0)) % 360) + 540) % 360 - 180; };
for (const [t1, t2, n] of [[12, 12, 44], [12, 24, 50]]) {
  const r = await make(two(t1, t2, n)); check(`${t1}：${t2} 齒 ${n} 節做得出來`, r.ok, r.reason); if (!r.ok) continue;
  check(`${t1}：${t2} 同方向、轉速照齒數比`, Math.abs(spin(r.work, '從動鏈輪') / spin(r.work, '主動鏈輪') - t1 / t2) < 0.02);
  const gates = verify(r.work, { model: r.model, needs: [] }); check(`${t1}：${t2} 驗算沒有不過`, gates.every(g => g.state !== 'fail'), JSON.stringify(gates.filter(g => g.state === 'fail')));
  const again = await make(format(describe(r.work))); check(`${t1}：${t2} 寫成文字再做一次，轉速比相同`, again.ok && Math.abs(spin(again.work, '從動鏈輪') / spin(again.work, '主動鏈輪') - t1 / t2) < 0.02, again.reason);
}
{ const r = await make(two(12, 12, 44, 108)); check('中心距和節數不合：說出應該多少 mm 或幾節', r.ok === false && /101\.6 ?mm|4[68] ?節/.test(r.reason) && !/Sprocket|Chain\d/.test(r.reason), r.reason); }
{ const r = await make(two(12, 12, 44).replace('44節', '45節')); check('奇數節：說要用偶數節', r.ok === false && /偶數/.test(r.reason), r.reason); }
{ const r = await make(two(12, 12, 44).replace('從動鏈輪 鏈輪 12齒', '從動鏈輪 齒輪 12齒')); check('鏈條不能接在齒輪上', r.ok === false && /鏈輪/.test(r.reason), r.reason); }
{ const r = await make(two(12, 12, 44).replace(/12齒/g, '5齒')); check('齒數太少：說出範圍', r.ok === false && /齒/.test(r.reason) && /9/.test(r.reason), r.reason); }
// 一顆馬達帶三根軸：中間的鏈輪同時接兩條鏈條（改給 42 mm 球的三滾輪進料草稿）
{ const t = fs.readFileSync('library/drafts/everybot-three-roller-intake.mech.txt', 'utf8'), r = await make(t); check('三根軸兩條鏈條做得出來', r.ok, r.reason);
  if (r.ok) { check('三根軸同方向、同轉速', Math.abs(spin(r.work, '上鏈輪') / spin(r.work, '下鏈輪') - 1) < 0.02); const g = verify(r.work, { model: r.model, needs: r.model.needs }); check('兩條鏈條錯開一層，不互撞', g.every(q => q.state !== 'fail'), JSON.stringify(g.filter(q => q.state === 'fail'))); } }
report('mech-chain');

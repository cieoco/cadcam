// 同一根長軸兩端各一顆馬達（docs/SDD-MECH-LANG.md「雙馬達長軸」）。這是規格，只能增加、不能放寬。
import fs from 'node:fs';
import { check, report } from './_harness.mjs';
import { motorRanges, solidsAt } from '../js/blocks/seat-rule.js';
import { axlePurchases } from '../js/blocks/axle-set.js';
import { describe } from '../js/blocks/mech-lang/read.js';
import { format, parse } from '../js/blocks/mech-lang/text.js';
import { build } from '../js/blocks/mech-lang/build.js';
import { verify } from '../js/blocks/mech-lang/verify.js';
import { compositeToTemplate } from '../js/blocks/module-operations.js';
import { insert } from '../js/blocks/robot-assemble.js';
const make = async t => { const p = parse(t); return p.ok ? { ...(await build(p.model)), model: p.model } : { ok: false, reason: p.reason }; };
const one = fs.readFileSync('library/drafts/everybot-catapult.mech.txt', 'utf8').replaceAll('\r\n', '\n'), right = '投球右馬達座板 螺絲鎖在 投球右側板 隔柱45 貼下面到上面 貼合下到上距45 齊邊左到左距0 齊邊前到前距0 對孔(2,2)(2,6) 對孔(10,2)(10,6) 對孔(2,10)(2,14) 對孔(10,10)(10,14)\n';
const two = one.replace(/^M1 .*$/m, '【投球右馬達座板組】\n投球右馬達座板 板 11×11\nM1 馬達 JGA25 0~100度 裝在 投球馬達座板(6,7) 投球右馬達座板(6,7) 聯軸器帶動 投球臂').replace(/^需求 /m, right + '需求 ');
const r = await make(two); check('兩側各一顆做得出來', r.ok, r.reason);
if (r.ok) {
  const n = re => axlePurchases(r.work).filter(x => re.test(x.name)).reduce((s, x) => s + x.qty, 0); check('採購：馬達 2、聯軸器 2、軸 1、608ZZ 2', n(/JGA25/) === 2 && n(/聯軸器/) === 2 && n(/8 mm 軸/) === 1 && n(/608ZZ/) === 2, JSON.stringify(axlePurchases(r.work)));
  check('仍是一個馬達軸，範圍 0～100', JSON.stringify([...motorRanges(r.work.comps)]) === '[["1",[0,100]]]', JSON.stringify([...motorRanges(r.work.comps)]));
  const s = solidsAt(r.work, { 1: 0 }).solids, at = n => s.find(p => p.partId === describe(r.work).parts.find(q => q.name === n).id); for (const q of ['投球馬達座板', '投球右馬達座板']) check(`${q}：兩個 M3 孔`, (at(q).geometry.holes || []).filter(h => Math.abs(h.r - 1.6) < 0.16).length >= 2);
  check('兩個聯軸器、兩顆馬達本體在軸的兩端', s.filter(p => /coupler/.test(p.partId)).length === 2);
  const g = verify(r.work, { model: r.model, needs: r.model.needs }); check('六關沒有不過', g.every(q => q.state !== 'fail'), JSON.stringify(g.filter(q => q.state === 'fail')));
  const t = format(describe(r.work)); check('寫回文字有兩片座板', /裝在 投球馬達座板\(6,7\) 投球右馬達座板\(6,7\) 聯軸器帶動 投球臂/.test(t), t); check('再做一次也可以', (await make(t)).ok);
  const tpl = compositeToTemplate(r.work.comps, r.work.modules, r.work.params, r.work.modules.find(m => !m.mount).id), w = insert({ comps: [], modules: [], params: {}, counter: 50 }, tpl).work; check('插入別的作品後兩顆都在', axlePurchases(w).filter(x => /JGA25/.test(x.name)).reduce((a, x) => a + x.qty, 0) === 2);
}
{ const q = await make(two.replace('投球右馬達座板(6,7) 聯軸器', '投球右馬達座板(6,6) 聯軸器')); check('第二顆不同心：說出差多少 mm', q.ok === false && /8(\.0+)? ?mm/.test(q.reason), q.reason); }
{ const q = await make(one); check('單顆馬達照舊', q.ok && axlePurchases(q.work).filter(x => /JGA25/.test(x.name)).reduce((a, x) => a + x.qty, 0) === 1, q.reason); }
report('mech-twin-motor');

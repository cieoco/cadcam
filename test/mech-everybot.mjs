// 118 Everybot 板件版：進料與投球臂各自做得出來、六關沒有不過（docs/SDD-MECH-LANG.md「重現 118 Everybot」）。這是規格，只能增加、不能放寬。
import fs from 'node:fs';
import { check, report } from './_harness.mjs';
import { parse } from '../js/blocks/mech-lang/text.js';
import { build } from '../js/blocks/mech-lang/build.js';
import { verify } from '../js/blocks/mech-lang/verify.js';
import { describe } from '../js/blocks/mech-lang/read.js';
import { format } from '../js/blocks/mech-lang/text.js';
import { motorRanges, solidsAt } from '../js/blocks/seat-rule.js';
import { axlePurchases } from '../js/blocks/axle-set.js';
import { compositeToTemplate } from '../js/blocks/module-operations.js';
import { insert } from '../js/blocks/robot-assemble.js';
const load = async n => { const p = parse(fs.readFileSync(`library/drafts/${n}.mech.txt`, 'utf8').replaceAll('\r\n', '\n')); return { ...(p.ok ? await build(p.model) : p), model: p.model }; };
for (const [n, axles, range] of [['everybot-three-roller-intake', 3, [0, 360]], ['everybot-catapult', 1, [0, 100]]]) {
  const r = await load(n); check(`${n}：做得出來`, r.ok, r.reason); if (!r.ok) continue;
  const g = verify(r.work, { model: r.model, needs: r.model.needs }); check(`${n}：六關沒有不過`, g.every(q => q.state !== 'fail'), JSON.stringify(g.filter(q => q.state === 'fail'))); check(`${n}：自由度 1，和馬達數相同`, /＝1，與馬達數 1 相同/.test(g[1].text), g[1].text);
  check(`${n}：${axles} 根長軸`, axlePurchases(r.work).filter(x => /8 mm 軸/.test(x.name)).length === axles); check(`${n}：馬達範圍 ${range}`, JSON.stringify([...motorRanges(r.work.comps).values()]) === JSON.stringify([range]));
  check(`${n}：不多長出底板`, !solidsAt(r.work, { 1: 0 }).solids.some(p => p.partId === 'frame')); const again = parse(format(describe(r.work))); check(`${n}：寫成文字再做一次`, again.ok && (await build(again.model)).ok);
  // 插入另一件作品：零件改名、馬達換號，長軸仍指向自己的座板
  const t = compositeToTemplate(r.work.comps, r.work.modules, r.work.params, r.work.modules.find(m => !m.mount).id), w = insert({ comps: [], modules: [], params: {}, counter: 50 }, t).work, m = w.comps.find(c => c.axleSet?.motor)?.axleSet.motor; check(`${n}：插入後長軸馬達的型別與座板還在`, m?.type === 'jga25' && /^M\d+$/.test(m.id) && w.comps.some(c => c.id === m.part), JSON.stringify(m));
}
report('mech-everybot');

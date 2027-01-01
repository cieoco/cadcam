// 機構描述語言：驗算的漏洞（2027-01-02 用「對開閘門」試出來的）。這是規格，只能增加、不能放寬。
import fs from 'node:fs';
import { check, report } from './_harness.mjs';
import { describe } from '../js/blocks/mech-lang/read.js';
import { format, parse } from '../js/blocks/mech-lang/text.js';
import { build } from '../js/blocks/mech-lang/build.js';
import { verify } from '../js/blocks/mech-lang/verify.js';
import { SINGLE, exampleWorks } from './_mech-works.mjs';
const good = fs.readFileSync('library/twin-gate.mech.txt', 'utf8').replaceAll('\r\n', '\n'), run = async t => { const p = parse(t); if (!p.ok) return p; const b = await build(p.model); return b.ok ? { ok: true, rows: await verify(b.work, { model: p.model, needs: p.model.needs }) } : b; };
const fails = r => r.rows.filter(g => g.state === 'fail').map(g => g.gate), say = r => r.ok ? r.rows.map(g => g.text).join('\n') : r.reason;
const a = await run(good); check('好的對開閘門：沒有不過的關', a.ok && !fails(a).length, say(a)); check('自由度提示算對：同一支軸穿過鎖在一起的兩件只算一次，M＝1', /＝1(，|,| )/.test(a.rows[1].text), a.rows[1].text);
check('運動與實作真的查過行程，不再永遠「未確認」', a.rows[2].state === 'pass' && a.rows[4].state === 'pass', JSON.stringify([a.rows[2], a.rows[4]]));
const far = await run(good.replaceAll('(16,7)', '(15,7)')); check('齒輪中心距少一格：不過，並說出兩個齒輪、應該多少、現在多少', far.ok ? fails(far).some(g => g <= 3) && /96/.test(say(far)) && /88/.test(say(far)) && /主動齒輪/.test(say(far)) : /96/.test(far.reason) && /88/.test(far.reason), say(far));
const long = await run(good.replaceAll('桿 8孔', '桿 10孔')); check('兩片門太長，關上時相撞：第 5 關不過，說出左門、右門和角度', long.ok && fails(long).includes(5) && /左門/.test(long.rows[4].text) && /右門/.test(long.rows[4].text) && /\d+ ?度/.test(long.rows[4].text), say(long));
const shaft = await run(good.replace('閘門座板(16,7) 轉軸在 右門(3)\n', '')); check('門蓋住轉軸：不過，並用零件名稱說明', shaft.ok && fails(shaft).includes(5) && /右門/.test(shaft.rows[4].text), say(shaft));
for (const r of [a, far, long, shaft]) check('說明裡沒有程式代號', !/Blank\d|Gear\d|Mod\d|pivot::|undefined/.test(say(r)), say(r).match(/\S*(Blank\d|Gear\d|Mod\d|pivot::)\S*/)?.[0]);
const works = new Map(exampleWorks()); for (const n of SINGLE) { const r = await run(format(describe(works.get(n)))); check(`${n}：現有的好範例不誤報`, r.ok && !fails(r).length, say(r)); }
report('mech-gates');

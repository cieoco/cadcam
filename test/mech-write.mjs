// 機構描述語言：讓人和 AI 好寫。只寫關係也做得出來，程式補角度（docs/SDD-MECH-LANG.md 第 3 階段）。這是規格，只能增加、不能放寬。
import fs from 'node:fs';
import { check, report } from './_harness.mjs';
import { describe } from '../js/blocks/mech-lang/read.js';
import { format, parse } from '../js/blocks/mech-lang/text.js';
import { build } from '../js/blocks/mech-lang/build.js';
import { exampleWorks, sameMachine } from './_mech-works.mjs';
const works = new Map(exampleWorks()), make = async t => { const p = parse(t); return p.ok ? build(p.model) : p; };
for (const n of ['vex-v5-dual-jaw-claw', 'scissor-lift', 'compact-parallel-claw', 'vex-iq-linq-scoop-lift', 'crank-slider-pusher']) {
  const text = format(describe(works.get(n))); check(`${n}：文字裡的角度最多一位小數`, !/\d\.\d\d+度/.test(text), text.match(/\S*\d\.\d\d+度/)?.[0]);
  const r = await make(text); check(`${n}：四捨五入後由程式接回去，動作相同`, r.ok && !(await sameMachine(works.get(n), r.work)), r.reason);
}
{ const text = format(describe(works.get('vex-v5-dual-jaw-claw'))), lines = text.split('\n'), i = lines.findIndex(l => /左側傳動連桿 桿/.test(l)), j = lines.findIndex(l => /左側彎臂夾指 板/.test(l)); const t = lines.map((l, k) => k === i ? l.replace(/朝[\d.-]+度/, '朝110度') : k === j ? l.replace(/朝[\d.-]+度/, '朝30度') : l).join('\n'), r = await make(t); check('角度只寫大概（差 4 度內）：程式算出接得上的角度，動作相同', r.ok && !(await sameMachine(works.get('vex-v5-dual-jaw-claw'), r.work)), r.reason); }
{ const t = format(describe(works.get('vex-v5-dual-jaw-claw'))).replace(/(左側傳動連桿 桿) 7孔/, '$1 3孔').replaceAll('左側傳動連桿(7)', '左側傳動連桿(3)'), r = await make(t); check('怎麼轉都接不上：說出哪幾個零件、差多少 mm', r.ok === false && /左側傳動連桿/.test(r.reason) && /\d mm/.test(r.reason), r.reason); }
for (const n of ['escapement-gate', 'flip-transfer', 'ball-indexer', 'dual-roller-intake', 'ball-intake-car']) { const w = works.get(n), r = await make(format(describe(w))); const d = r.ok ? await sameMachine(w, r.work) : r.reason; check(`${n}：馬達直接帶動的板子、滾輪也做得回來`, r.ok && !d, d); }
for (const f of fs.readdirSync('library').filter(f => f.endsWith('.mech.txt'))) { const t = fs.readFileSync('library/' + f, 'utf8'); check(`${f}：開頭有名稱、功能、原理、難度、來源`, ['名稱', '功能', '原理', '難度', '來源'].every(k => new RegExp(`^# ${k} \\S`, 'm').test(t))); check(`${f}：做得出來`, (await make(t)).ok); }
report('mech-write');

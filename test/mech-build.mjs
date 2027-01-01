// 機構描述語言：從文字做回單一機構，動作和外形都要和原範例相同（docs/SDD-MECH-LANG.md 第 2 階段）。這是規格，只能增加、不能放寬。
import { check, report } from './_harness.mjs';
import { describe } from '../js/blocks/mech-lang/read.js';
import { format, parse } from '../js/blocks/mech-lang/text.js';
import { build } from '../js/blocks/mech-lang/build.js';
import { exampleWorks, sameMachine } from './_mech-works.mjs';
const works = new Map(exampleWorks()), make = async text => { const p = parse(text); return p.ok ? build(p.model) : p; };
export const SINGLE = ['block-servo-sweeper', 'compact-crab-claw', 'compact-parallel-claw', 'rack-parallel-gripper', 'scissor-lift', 'vex-iq-fling-catapult-arm', 'vex-iq-linq-scoop-lift', 'vex-v5-dual-jaw-claw', 'crank-slider-pusher'];
for (const name of SINGLE) {
  const w = works.get(name), m = describe(w), text = format(m), r = await make(text), lines = text.trim().split('\n').length;
  check(`${name}：從文字做回來，動作和外形相同`, r.ok && await sameMachine(w, r.work).then(t => { if (t) r.reason = t; return !t; }), r.reason);
  check(`${name}：文字沒有藏資料`, !/[{}[\]]|base64|Blank\d|Gear\d|Mod\d/.test(text) && text.length < 70 * lines && lines <= m.parts.length + m.motors.length + m.relations.length + 12, `${text.length} 字 ${lines} 行`);
}
// 改文字就改得到機構：桿子加長兩孔，那根桿子真的變長
{ const text = format(describe(works.get('scissor-lift'))), line = text.split('\n').find(l => /桿 \d+孔/.test(l)), n = Number(/桿 (\d+)孔/.exec(line)[1]), r = await make(text.replaceAll(`桿 ${n}孔`, `桿 ${n - 1}孔`)); check('孔數改掉：做得出來就真的變短，做不出來就說原因', r.ok ? describe(r.work).parts.some(p => p.kind === 'bar' && p.holes === n - 1) : /[\u4e00-\u9fff]/.test(r.reason), r.reason); }
// 做不出來要說是哪個零件
{ const m = describe(works.get('compact-parallel-claw')), part = m.parts.find(p => p.kind === 'bar'), r = await build({ ...m, parts: m.parts.map(p => p === part ? { ...p, kind: 'custom' } : p) }); check('有自訂外形：拒絕並說出零件', r.ok === false && r.reason.includes(part.name) && r.part === part.id, JSON.stringify(r).slice(0, 200)); }
{ const m = describe(works.get('compact-parallel-claw')), raw = JSON.stringify(m); await build(m); check('不改輸入', JSON.stringify(m) === raw); }
report('mech-build');

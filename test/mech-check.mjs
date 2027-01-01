// 機構描述語言：只看關係就能發現的問題，像電路的 ERC（docs/SDD-MECH-LANG.md）。這是規格，只能增加、不能放寬。
import { check, report } from './_harness.mjs';
import { describe } from '../js/blocks/mech-lang/read.js';
import { relationIssues } from '../js/blocks/mech-lang/check.js';
import { gripperCar } from './_mech-works.mjs';
const rig = await gripperCar(), m = describe(rig.work), p = t => m.parts.find(q => q.name.includes(t)), cut = f => ({ ...m, relations: m.relations.filter(r => !f(r)) }), touch = (r, q) => [r.a, r.b].includes(q.id), kinds = x => relationIssues(x).map(i => i.kind);
check('好的車沒有問題', relationIssues(m).length === 0, JSON.stringify(relationIssues(m)).slice(0, 300));
const end = p('末端座板'), jaw = p('平行夾爪座板'), loose = relationIssues(cut(r => touch(r, end) && touch(r, jaw)));
check('夾爪沒鎖在手臂上：說出哪一個沒固定', loose.some(i => i.kind === 'loose' && i.text.includes(jaw.name) && /沒有/.test(i.text) && i.parts.includes(jaw.id)), JSON.stringify(loose).slice(0, 300));
const small = p('12 齒'), big = p('24 齒從動');
check('齒輪沒咬合：M5 帶不動手臂', kinds(cut(r => r.kind === 'mesh' && touch(r, small) && touch(r, big))).includes('idle-motor'));
check('馬達沒有裝在板子上', relationIssues({ ...m, motors: m.motors.map(q => q.id === 'M5' ? { ...q, on: null } : q) }).some(i => i.kind === 'motor-mount' && i.text.includes('M5')));
check('每個問題都有中文說明和對應的零件，沒有程式代號', loose.every(i => i.text && Array.isArray(i.parts) && !/Blank\d|Gear\d|Mod\d/.test(i.text)));
check('不改輸入', JSON.stringify(describe(rig.work)) === JSON.stringify(m));
report('mech-check');

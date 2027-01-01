// 機構描述語言：模型寫成中文、再讀回來（docs/SDD-MECH-LANG.md）。這是規格，只能增加、不能放寬。
import { check, report } from './_harness.mjs';
import { describe } from '../js/blocks/mech-lang/read.js';
import { format, parse } from '../js/blocks/mech-lang/text.js';
import { exampleWorks, gripperCar, noIds } from './_mech-works.mjs';
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b), rig = await gripperCar(), m = describe(rig.work), text = format(m);
check('寫得出主要的句子', ['板 19×18', 'M5 舵機 -60~60度', '裝在', '(5,12)', '轉軸在', '(14,12)', '榫槽鎖在', '咬合', '帶動'].every(t => text.includes(t)), text.slice(0, 600));
check('學生看得懂：沒有程式代號', !/Blank\d|Gear\d|Mod\d|undefined|null|NaN|\bid\b/.test(text), text.match(/.*(Blank\d|Gear\d|Mod\d|undefined|null|NaN).*/)?.[0]);
check('夠短：不超過 70 行', text.trim().split('\n').length <= 70, String(text.trim().split('\n').length));
check('名稱短：不帶尺寸、齒數和括號，最長 10 個字', m.parts.every(q => q.name.length <= 10 && !/[（(×Ø]/.test(q.name)), m.parts.filter(q => q.name.length > 10 || /[（(×Ø]/.test(q.name)).map(q => q.name).join('、'));
check('段首是看得懂的名稱；沒有「輪軸鎖在」', !/模組群\d/.test(text) && !text.includes('輪軸鎖在'));
const back = parse(text); check('讀回來一樣', back.ok && same(noIds(back.model), noIds(m)), back.reason);
check('# 說明、空行和多的空白不影響意思', same(noIds(parse('# 說明\n\n' + text.replace(/ /g, '  ')).model ?? { parts: [], motors: [], relations: [], unknown: [] }), noIds(m)));
const lines = text.split('\n'), i = lines.findIndex(l => l.includes('咬合')), wrong = [...lines]; wrong[i] = wrong[i].replace('咬合', '黏到'); const bad = parse(wrong.join('\n'));
check('不認得的詞：說出第幾行，不猜', bad.ok === false && bad.line === i + 1 && /黏到/.test(bad.reason), JSON.stringify(bad).slice(0, 200));
const ghost = [...lines]; ghost[i] = ghost[i].replace(/咬合\s+\S+/, '咬合 不存在的齒輪'); const none = parse(ghost.join('\n')); check('提到不存在的零件：說出名字和行數', none.ok === false && none.line === i + 1 && /不存在的齒輪/.test(none.reason), JSON.stringify(none).slice(0, 200));
for (const [name, w] of exampleWorks()) { const q = describe(w), r = parse(format(q)); check(`${name}：寫出再讀回相同`, r.ok && same(noIds(r.model), noIds(q)), r.reason); }
report('mech-text');

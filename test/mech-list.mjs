// 範例庫 → 學生的功能選單（docs/SDD-MECH-LANG.md「範例庫進選單」）。這是規格，只能增加、不能放寬。
import fs from 'node:fs';
import { check, report } from './_harness.mjs';
import { FUNCTIONS } from '../js/blocks/my-robot.js';
import { LIBRARY, libraryFor } from '../js/blocks/mech-lang/library-list.js';
const files = fs.readdirSync('library').filter(f => f.endsWith('.mech.txt')).sort(), read = f => fs.readFileSync('library/' + f, 'utf8').replaceAll('\r\n', '\n');
const head = (t, k) => new RegExp(`^# ${k} (.+)$`, 'm').exec(t)?.[1].trim(), ok = files.filter(f => head(read(f), '老師') === '可以教');
check('老師說可以教的才進清單，一個不多一個不少', JSON.stringify(LIBRARY.map(e => e.file).sort()) === JSON.stringify(ok), LIBRARY.map(e => e.file).join());
check('目前有五個', LIBRARY.length >= 5, String(LIBRARY.length));
for (const e of LIBRARY) {
  const t = read(e.file); check(`${e.file}：名稱、原理、難度和檔案相同`, e.name === head(t, '名稱') && e.principle === head(t, '原理') && e.level === Number(head(t, '難度')));
  check(`${e.file}：有對應的機器人功能`, FUNCTIONS.find(f => f.id === e.fn)?.label === head(t, '功能'));
}
for (const f of FUNCTIONS) check(`${f.label}：依難度由低到高`, libraryFor(f.id).every((e, i, a) => e.fn === f.id && (!i || a[i - 1].level <= e.level)));
check('沒有範例的功能回空清單', libraryFor('chassis').length === 0 && libraryFor('沒有').length === 0);
report('mech-list');

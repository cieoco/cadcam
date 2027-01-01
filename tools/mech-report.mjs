import { writeFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { exampleWorks, noIds } from '../test/_mech-works.mjs';
import { describe } from '../js/blocks/mech-lang/read.js';
import { format, parse } from '../js/blocks/mech-lang/text.js';

function comparable(model) {
  const groups = new Map(), names = new Map(model.parts.map(p => [p.id,p.name]));
  return {
    ...noIds(model),
    groups:model.parts.map(({group}) => {
      if (group == null) return null;
      if (!groups.has(group)) groups.set(group,groups.size);
      return groups.get(group);
    }),
    unknown:model.unknown.map(u => [names.get(u.id),u.why])
  };
}

const works = exampleWorks();
const lines = [
  '# 機構描述語言成績單', '',
  '由 node tools/mech-report.mjs 產生。零件與關係分別按 parts、relations 計數，馬達另列。自訂只計 custom 零件，未辨識按 unknown 筆數計。讀回比對以名稱和分組取代內部編號。', '',
  '| 範例 | 零件 | 馬達 | 關係 | 自訂 | 未辨識 | 讀回相同 | 未完整原因 |',
  '|---|---:|---:|---:|---:|---:|:---:|---|'
];
let complete = 0;
for (const [name,work] of works) {
  const m = describe(work), back = parse(format(m));
  const same = back.ok && isDeepStrictEqual(comparable(m),comparable(back.model));
  const custom = m.parts.filter(p => p.kind === 'custom');
  const reasons = [...new Set(m.unknown.map(u => u.why))];
  if (custom.length) reasons.push(custom.map(p => p.name).join('、') + ' 只能列為自訂');
  if (!same) reasons.push(back.ok ? '讀回模型有差異' : '第' + back.line + '行' + back.reason);
  if (!m.unknown.length && !custom.length && same) complete++;
  const row = [name,m.parts.length,m.motors.length,m.relations.length,custom.length,m.unknown.length,
    same ? '是' : '否', reasons.length ? reasons.join('，') + '。' : '—'];
  lines.push('| ' + row.map(v => String(v).replaceAll('|','\\|').replace(/\r?\n/g,' ')).join(' | ') + ' |');
}
lines.push('', '完整描述需讀回相同、沒有自訂零件且沒有未辨識項目。', '',
  '**完整描述 ' + complete + ' / ' + works.length + '（' + (100*complete/works.length).toFixed(1) + '%）**', '');
writeFileSync(new URL('../docs/MECH-LANG-REPORT.md',import.meta.url),lines.join('\n'));

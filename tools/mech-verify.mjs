import { readFile } from 'node:fs/promises';
import { parse } from '../js/blocks/mech-lang/text.js';
import { build } from '../js/blocks/mech-lang/build.js';
import { verify } from '../js/blocks/mech-lang/verify.js';

try {
  if (process.argv.length!==3) throw Error('用法：node tools/mech-verify.mjs <文字檔>');
  const parsed = parse(await readFile(process.argv[2],'utf8'));
  if (!parsed.ok) throw Error(`第 ${parsed.line} 行：${parsed.reason}`);
  const {model} = parsed;
  const built = build(model);
  if (!built.ok) throw Error('無法建造 '+(built.part || '')+'：'+built.reason);
  const rows = verify(built.work,{model,needs:model.needs});
  const states = {pass:'通過',fail:'不通過',unknown:'未確認'};
  for (const r of rows) console.log(`第 ${r.gate} 關 ${r.name}【${states[r.state]}】${r.text}`);
  if (rows.some(r=>r.state==='fail')) process.exitCode = 1;
  else if (rows.some(r=>r.state==='unknown')) process.exitCode = 2;
} catch (e) {
  console.error('驗算中止：'+e.message);
  process.exitCode = 1;
}

import { readFileSync, writeFileSync } from 'node:fs';
import { BLOCK_EXAMPLES, loadUnitStarts } from '../js/blocks/examples.js';

const initialIds = new Set(BLOCK_EXAMPLES.map(e => e.id));
await loadUnitStarts();
const indexPath = new URL('../examples/index.json', import.meta.url);
const index = JSON.parse(readFileSync(indexPath, 'utf8'));
const native = BLOCK_EXAMPLES.filter(e => !initialIds.has(e.id)).map(({id,title,note,catalog,capability,task}) => ({id,title,note,catalog,capability,...(task?{task}:{})}));
if(process.argv.includes('--check')) {
  if(JSON.stringify(index.native) !== JSON.stringify(JSON.parse(JSON.stringify(native)))) throw Error('範例名稱索引已過期：node tools/update-example-index.mjs');
} else {
  index.native = native;
  writeFileSync(indexPath, JSON.stringify(index,null,2)+'\n');
}
console.log(`原生按需範例索引 ${native.length} 筆`);

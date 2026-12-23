import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { BLOCK_EXAMPLES, getExample, loadUnitStarts } from '../js/blocks/examples.js';
import { listExampleNames, readExampleIndex } from '../js/blocks/example-index.js';

execFileSync(process.execPath,['tools/update-example-index.mjs','--check']);
const manifest=JSON.parse(readFileSync('examples/index.json','utf8'));
const namesBefore=BLOCK_EXAMPLES.length;
const requested=[];
const originalFetch=globalThis.fetch;

globalThis.fetch=async url=>{
  const relative=new URL(url).pathname.split('/examples/').at(-1);
  requested.push(relative);
  return new Response(readFileSync('examples/'+relative),{status:200});
};
try {
  globalThis.window={};
  assert.deepEqual(await readExampleIndex(),{examples:[],native:[]});
  assert.deepEqual(requested,[],'DOM 夾具不發出 file: 網路請求');
  delete globalThis.window;
  await readExampleIndex(globalThis.fetch);
  const names=await listExampleNames(BLOCK_EXAMPLES);
  assert.deepEqual(requested,['index.json']);
  assert.equal(BLOCK_EXAMPLES.length,namesBefore);
  assert.equal(names.length,new Set(names.map(e=>e.id)).size);
  const brand=/\bvex\b|\biq\b|\bv5\b|clawbot|armbot|v-?rex|fling|linq/i;
  for (const item of names) assert.ok(!brand.test(item.title),item.id);
  for (const item of manifest.examples) {
    assert.ok(names.some(e=>e.id===item.id),item.id);
    assert.ok(!brand.test(JSON.stringify([item.title,item.note,item.lesson])),item.id+' visible descriptions');
    assert.equal(getExample(item.id),null,item.id+' metadata only');
  }
  const selected=manifest.examples.find(e=>e.id==='block-servo-sweeper');
  await Promise.all([loadUnitStarts(selected.id),loadUnitStarts(selected.id)]);
  assert.deepEqual(requested,['index.json',selected.file.split('/').at(-1)]);
  assert.ok(getExample(selected.id).snapshot.comps.length>0);
  assert.equal(BLOCK_EXAMPLES.length,namesBefore+1);
  assert.equal(getExample('roller-frame'),null);
  await loadUnitStarts(selected.id);
  assert.equal(requested.length,2,'repeat selection uses hydrated snapshot');
  await loadUnitStarts('unit5-start');
  assert.equal(requested.length,2,'native lesson does not load JSON works');
  assert.ok(getExample('unit5-start').snapshot);
  console.log('PASS 範例清單只讀名稱索引、選取單檔、合併重複請求、原生範例及通用名稱');
} finally {globalThis.fetch=originalFetch;delete globalThis.window;}

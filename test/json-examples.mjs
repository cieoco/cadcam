/**
 * Data-driven acceptance audit for pure-JSON examples under examples/index.json.
 * Adding a new JSON example requires zero edits to this test or legacy example tests.
 * 依索引奇偶分成兩支（json-examples-2.mjs 跑另一半），避免大型整機讓單支測試超過時限。
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { check, report } from './_harness.mjs';
import { loadWork, checkWork } from '../tools/blocks-agent-api.mjs';
import { prepareMotorParts } from '../js/blocks/project-envelope.js';
import { registerJsonEntry } from '../js/blocks/json-examples.js';

const manifest = JSON.parse(readFileSync(resolve('examples/index.json'), 'utf8'));
check('examples/index.json 格式有效且至少含一個試點範例', manifest.version === 1 && Array.isArray(manifest.examples) && manifest.examples.length >= 1);

const half = globalThis.JSON_EXAMPLES_HALF ?? 0;
const ids = new Set();
const registeredExamples = [];
const registeredLessons = {};

for (const [index, entry] of manifest.examples.entries()) {
  assert.ok(entry.id && !ids.has(entry.id), `duplicate or missing id: ${entry.id}`);
  ids.add(entry.id);
  if (index % 2 !== half) continue;
  const abs = resolve(entry.file);
  const raw = JSON.parse(readFileSync(abs, 'utf8'));
  await prepareMotorParts(raw);
  const okReg = registerJsonEntry(entry, raw, registeredExamples, registeredLessons);
  check(`${entry.id} 可正確登記為積木範例目錄項目`, okReg && registeredExamples.some(e => e.id === entry.id && e.catalog === 'blocks') && !!registeredLessons[entry.id]?.use);

  const loaded = await loadWork({ path: abs });
  check(`${entry.id} 可經標準流程載入`, loaded.ok);
  const rep = await checkWork({ workId: loaded.workId });
  if (entry.checkMode === 'practice') {
    check(`${entry.id} 練習檔通過分享與封裝往返`, rep.shareRoundtrip);
  } else {
    check(`${entry.id} 通過全行程、加工、材料干涉與 SVG/DXF 健檢`,
      rep.ok && rep.shareRoundtrip && rep.motion.initialValid && rep.machining.ok && rep.material.status === 'pass' && rep.export.svg.ok && rep.export.dxf.ok);
  }
}

report(half ? 'json-examples-2' : 'json-examples');

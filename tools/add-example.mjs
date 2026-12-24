#!/usr/bin/env node
/**
 * One-command ingestion tool for pure-JSON examples (examples/index.json + examples/<id>.json).
 *
 * Usage:
 *   node tools/add-example.mjs <work.json> --id <id> --title <名稱> \
 *     [--capability 可試動] [--mode motion|static|practice] [--task collect|grip|...] \
 *     [--use "..."] [--learn "..."] [--try "步驟1"] [--try "步驟2"]
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadWork, checkWork, saveWork } from './blocks-agent-api.mjs';
import { TASK_GROUPS } from '../js/blocks/example-catalog.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const INDEX_PATH = resolve(ROOT, 'examples/index.json');

function parseArgs(argv) {
  const out = { tries: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--') && !out.input) { out.input = a; continue; }
    if (a === '--id') out.id = argv[++i];
    else if (a === '--title') out.title = argv[++i];
    else if (a === '--capability') out.capability = argv[++i];
    else if (a === '--mode') out.mode = argv[++i];
    else if (a === '--catalog') out.catalog = argv[++i];
    else if (a === '--task') out.task = argv[++i];
    else if (a === '--note') out.note = argv[++i];
    else if (a === '--use') out.use = argv[++i];
    else if (a === '--learn') out.learn = argv[++i];
    else if (a === '--try') out.tries.push(argv[++i]);
    else if (a === '--allow-material-warn') out.allowMaterialWarn = true;
  }
  return out;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.input || !args.id || !args.title) {
    console.error('用法：node tools/add-example.mjs <work.json> --id <id> --title <名稱> [--capability 可試動] [--mode motion|static|practice] [--task 流程] [--use ...] [--learn ...] [--try ...]');
    process.exit(1);
  }
  if (!/^[a-z0-9][a-z0-9-]*$/.test(args.id)) {
    console.error(`範例 id 須為小寫英數與連字號：${args.id}`);
    process.exit(1);
  }
  const mode = args.mode || 'motion';
  if (!['motion', 'static', 'practice'].includes(mode)) {
    console.error(`不支援的驗證模式：${mode}`);
    process.exit(1);
  }

  if (args.task && !TASK_GROUPS.some(g => g.id === args.task)) {
    console.error(`不支援的流程分組：${args.task}（可用 ${TASK_GROUPS.map(g => g.id).join(' / ')}）`);
    process.exit(1);
  }

  const loaded = await loadWork({ path: args.input });
  if (!loaded.ok) {
    console.error('讀取失敗：', loaded.message);
    process.exit(1);
  }
  const report = await checkWork({ workId: loaded.workId });
  const blocking = report.issues.filter(i => i.severity === 'error' && !(mode === 'practice' && i.area === 'motion') && !(args.allowMaterialWarn && i.area === 'material'));
  if (blocking.length) {
    console.error('健檢未通過，未寫入範例：');
    for (const issue of blocking) console.error(` - [${issue.area}] ${issue.message}`);
    process.exit(1);
  }

  const relFile = `examples/${args.id}.json`;
  const targetFile = resolve(ROOT, relFile);
  mkdirSync(dirname(targetFile), { recursive: true });
  const saved = saveWork({ workId: loaded.workId, outPath: targetFile });
  if (!saved.ok) {
    console.error('寫出 JSON 失敗：', saved.message);
    process.exit(1);
  }

  const manifest = existsSync(INDEX_PATH)
    ? JSON.parse(readFileSync(INDEX_PATH, 'utf8'))
    : { version: 1, examples: [] };
  const previousTask = manifest.examples.find(e => e.id === args.id)?.task;
  const entry = {
    id: args.id,
    task: args.task || previousTask || 'other',
    title: args.title,
    file: relFile,
    catalog: args.catalog || 'blocks',
    capability: args.capability || (mode === 'static' ? '固定組立' : mode === 'practice' ? '待完成練習' : '可試動'),
    checkMode: mode,
    note: args.note || args.use || '',
    lesson: {
      group: 'challenge',
      level: '積木範例',
      use: args.use || args.note || `${args.title}（標準 8 mm 積木範例）。`,
      learn: args.learn || '以標準 8 mm 孔格積木與插銷建立可修改機構。',
      try: args.tries.length ? args.tries : ['播放觀察動作範圍。', '修改連桿或板材孔數，比較動作變化並存檔重開。']
    }
  };
  const idx = manifest.examples.findIndex(e => e.id === entry.id);
  if (idx >= 0) manifest.examples[idx] = entry;
  else manifest.examples.push(entry);
  writeFileSync(INDEX_PATH, JSON.stringify(manifest, null, 2) + '\n', 'utf8');

  console.log(`OK: 已收錄範例 ${entry.id} -> ${relFile}（${saved.bytes} bytes）`);
  console.log(`    DOF=${report.dof.mobility}, motion=${report.motion.initialValid}, machining=${report.machining.ok}, material=${report.material.status}, svg=${report.export.svg?.fileCount || 0}, dxf=${report.export.dxf?.fileCount || 0}`);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});

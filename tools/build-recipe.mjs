#!/usr/bin/env node
/**
 * CLI runner for 8 mm block recipes.
 * Usage:
 *   node tools/build-recipe.mjs <recipe.mjs|recipe.json> [--out output.json]
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { buildRecipe } from './blocks-agent-api.mjs';

const args = process.argv.slice(2);
let input = null, outPath = null;
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--out') outPath = args[++i];
  else if (!args[i].startsWith('--') && !input) input = args[i];
}
if (!input) {
  console.error('用法：node tools/build-recipe.mjs <recipe.mjs|recipe.json> [--out output.json]');
  process.exit(1);
}
const abs = resolve(input);
const recipe = abs.endsWith('.json')
  ? JSON.parse(readFileSync(abs, 'utf8'))
  : (await import(pathToFileURL(abs).href)).default;

const result = await buildRecipe({ recipe, outPath, check: true });
console.log(JSON.stringify({
  ok: result.ok,
  workId: result.workId,
  step: result.step || null,
  message: result.message || null,
  summary: result.summary,
  check: result.check,
  saved: result.saved
}, null, 2));
if (!result.ok) process.exit(1);

#!/usr/bin/env node
/**
 * One-command recipe audit for manual-to-blocks-example:
 *   1. Runs tools/blocks-agent-api.mjs buildRecipe (DOF, motion sweep, machining, share, export)
 *   2. Checks 3D Z-layer separation (flags any two parts sharing a primary/local joint on the same layer)
 *   3. Checks sequential + cold-start branch stability across the servo/motor range
 *   4. Optionally writes the verified blocks-envelope JSON via --out <path>
 *
 * Usage:
 *   node .agents/skills/manual-to-blocks-example/scripts/audit_recipe.mjs recipes/<id>.mjs [--out <raw.json>]
 */
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { buildRecipe, saveWork } from '../../../../tools/blocks-agent-api.mjs';
import { prepareMotorParts, readStoredProject } from '../../../../js/blocks/project-envelope.js';
import { normalizeSnapshot } from '../../../../js/blocks/schema.js';
import { compileAssembly, solveAssembly } from '../../../../js/blocks/assembly.js';
import { faceCandidateModel } from '../../../../js/blocks/face-candidate.js';
import { FABRICATION_DEFAULTS } from '../../../../js/blocks/fabrication-profile.js';

function parseArgs(argv) {
  const out = { recipePath: null, outPath: null };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--out') out.outPath = argv[++i];
    else if (!argv[i].startsWith('--') && !out.recipePath) out.recipePath = argv[i];
  }
  return out;
}

const args = parseArgs(process.argv.slice(2));
if (!args.recipePath) {
  console.error('Usage: node audit_recipe.mjs <recipes/name.mjs> [--out <out.json>]');
  process.exit(1);
}

const recipeMod = await import(pathToFileURL(resolve(args.recipePath)).href);
const recipe = recipeMod.default || recipeMod.recipe;
if (!recipe) {
  console.error('Recipe module must export default (or named `recipe`).');
  process.exit(1);
}

const built = await buildRecipe({ recipe, outPath: args.outPath || undefined, check: true });
if (!built.ok) {
  console.error('BUILD / CHECK FAILED:');
  console.error(JSON.stringify(built.check?.issues || built, null, 2));
  process.exit(1);
}

const saved = saveWork({ workId: built.workId });
await prepareMotorParts(saved.payload);
const snap = normalizeSnapshot(readStoredProject(saved.payload));
const work = {
  comps: snap.comps,
  modules: snap.modules,
  topo: { params: snap.params, assemblyMembers: snap.assemblyMembers },
  params: snap.params,
  fabrication: snap.fabrication || FABRICATION_DEFAULTS,
  exportSettings: (snap.fabrication || FABRICATION_DEFAULTS).export,
  stockMm: Number((snap.fabrication || FABRICATION_DEFAULTS).cnc?.stockThicknessMm) || 3,
  joint: (snap.fabrication || FABRICATION_DEFAULTS).joint
};

// 1. 3D layer separation audit (same-module shared-joint coplanar check)
const scene0 = faceCandidateModel({ work }, { theta: 0, motorAngles: {} });
const model = scene0.model;
const bodyEntries = [
  ...(model.sticks || []).map(x => ({ kind: 'stick', id: x.id, layer: x.layer, z: x.z, thickness: x.thickness })),
  ...(model.plates || []).map(x => ({ kind: 'plate', id: x.id, layer: x.layer, z: x.z, thickness: x.thickness }))
];
const compById = new Map(snap.comps.map(c => [c.id, c]));
const jointsOf = id => {
  const c = compById.get(id);
  if (!c) return [];
  return [c.p1, c.p2, c.p3, ...(c.holes || [])].map(p => p?.id).filter(Boolean);
};

const layerClashes = [];
for (let i = 0; i < bodyEntries.length; i++) {
  const a = bodyEntries[i];
  const ja = new Set(jointsOf(a.id));
  for (let j = i + 1; j < bodyEntries.length; j++) {
    const b = bodyEntries[j];
    if (a.layer !== b.layer) continue;
    const shared = jointsOf(b.id).filter(id => ja.has(id));
    if (shared.length) layerClashes.push({ a: a.id, b: b.id, layer: a.layer, z: a.z, shared });
  }
}

// 2. Sweep + cold-start branch stability check
const asm = compileAssembly(snap.comps, snap.modules, { params: snap.params });
const angles = (recipe.sampleAngles && recipe.sampleAngles.length) ? recipe.sampleAngles : [0];
let prev = null;
const invalidAngles = [];
for (const ang of angles) {
  const seq = solveAssembly(asm, { thetaDeg: ang, motorAngles: { '1': ang }, _prevPoints: prev });
  if (seq.isValid === false) invalidAngles.push({ mode: 'seq', ang });
  prev = seq.points;
  const cold = solveAssembly(asm, { thetaDeg: ang, motorAngles: { '1': ang } });
  if (cold.isValid === false) invalidAngles.push({ mode: 'cold', ang });
}

console.log(`RECIPE: ${recipe.name || args.recipePath}`);
console.log(`  DOF=${built.check.dof.mobility} share=${built.check.shareRoundtrip} machining=${built.check.machining.ok} material=${built.check.material.status} svg=${built.check.export.svg.fileCount} dxf=${built.check.export.dxf.fileCount}`);
console.log('  3D LAYERS:');
for (const b of bodyEntries.sort((x, y) => x.z - y.z)) {
  const name = compById.get(b.id)?.name || b.id;
  console.log(`    layer ${b.layer} (z=${b.z}..${b.z + b.thickness} mm) [${b.kind}] ${b.id} (${name})`);
}
if (built.saved) console.log(`  WRITTEN: ${built.saved.outPath} (${built.saved.bytes} bytes)`);

if (layerClashes.length) {
  console.error('FAIL: Coplanar 3D layer clashes detected between shared-joint parts:');
  console.error(JSON.stringify(layerClashes, null, 2));
  process.exit(1);
}
if (invalidAngles.length) {
  console.error('FAIL: Invalid solve poses detected:', JSON.stringify(invalidAngles));
  process.exit(1);
}
console.log('AUDIT PASS: 0 coplanar shared-joint clashes, all sampled & cold-start poses valid.');

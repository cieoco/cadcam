#!/usr/bin/env node
/**
 * One-command recipe audit for manual-to-blocks-example:
 *   1. Runs tools/blocks-agent-api.mjs buildRecipe (DOF, motion sweep, machining, share, export)
 *   2. Checks 3D Z-layer separation (flags any two parts sharing a primary/local joint on the same layer)
 *   3. Checks sequential + cold-start branch stability across the servo/motor range
 *   4. Optionally writes the verified blocks-envelope JSON via --out <path>
 *
 * Usage:
 *   node .agents/skills/manual-to-blocks-example/scripts/audit_recipe.mjs recipes/<id>.mjs [--out <raw.json>] [--report <audit.json>] [--strict] [--dof N] [--parts N]
 */
import { checkMaterialInterference } from '../../../../js/blocks/material-interference.js';
import { writeFileSync } from 'node:fs';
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
    if (['--out','--report','--dof','--parts'].includes(argv[i])) {
      const flag = argv[i].slice(2), value = argv[++i];
      if (!value || value.startsWith('--')) throw Error('Missing value for --'+flag);
      out[flag==='out'?'outPath':flag] = value;
    }
    else if (argv[i] === '--strict') out.strict = true;
    else if (!argv[i].startsWith('--') && !out.recipePath) out.recipePath = argv[i];
    else throw Error('Unexpected argument: '+argv[i]);
  }
  return out;
}

const args = parseArgs(process.argv.slice(2));
if (!args.recipePath) {
  console.error('Usage: node audit_recipe.mjs <recipes/name.mjs> [--out <out.json>]');
  process.exit(1);
}

const paths = [args.recipePath,args.outPath,args.report].filter(Boolean).map(p=>resolve(p).toLowerCase());
if (new Set(paths).size !== paths.length) throw Error('Use distinct recipe, report and output paths');
const recipeMod = await import(pathToFileURL(resolve(args.recipePath)).href);
const recipe = recipeMod.default || recipeMod.recipe;
if (!recipe) {
  console.error('Recipe module must export default (or named `recipe`).');
  process.exit(1);
}

const built = await buildRecipe({ recipe, check: true });
if (!built.ok) {
  console.error('BUILD / CHECK FAILED:');
  console.error(JSON.stringify(built.check?.issues || built, null, 2));
  process.exit(1);
}

const check = built.check;
const counts = [check.export.svg, check.export.dxf].map(x=>x.fileCount);
if (args.dof !== undefined && Number(args.dof)!==check.dof.mobility) throw Error('Unexpected DOF '+check.dof.mobility);
if (args.parts !== undefined && counts.some(n=>n!==Number(args.parts))) throw Error('Unexpected SVG/DXF counts '+counts);
if (!check.shareRoundtrip || !check.machining.ok || !check.motion.initialValid ||
    check.motion.motors.some(m=>!m.ok) || !check.export.svg.ok || !check.export.dxf.ok)
  throw Error('Motion, machining, export or share round trip failed');
const saved = saveWork({ workId: built.workId });
await prepareMotorParts(saved.payload);
const snap = normalizeSnapshot(readStoredProject(saved.payload));
const work = {
  comps: snap.comps,
  modules: snap.modules,
  // 單一設計沒有組立成員；帶空清單會把零件全部濾掉。
  topo: { params: snap.params, ...(snap.assemblyMembers?.length ? { assemblyMembers: snap.assemblyMembers } : {}) },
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
const motors = built.check.motion.motors || [];
const zero = Object.fromEntries(motors.map(m => [m.motor, 0]));
const invalidAngles = [];
const poses = new Map(), coverage = [];
// Optional check against the mounted MG995 body shown in blocks3d/viewer.js.
// Separate module ids also test each shell against the plates in its own design.
function servoBodies(model) {
  return model.orthogonal.flatMap(({ model: child, matrix }) => child.motors.map(m => {
    if (m.type !== 'mg995' || m.shaftDirection !== 1) throw Error('Expected back-mounted MG995');
    const axis = (x, y, z) => [0, 1, 2].map(i => matrix[i]*x + matrix[i+4]*y + matrix[i+8]*z);
    const origin = axis(m.x, m.y, m.mountZ-38).map((v, i) => v + matrix[12+i]);
    const { x, y } = m.dir;
    const id = 'servo:' + m.id;
    return {
      partId: id, moduleId: id, pickKey: id,
      pose: { matrix: [...axis(x,y,0),0, ...axis(-y,x,0),0, ...axis(0,0,1),0, ...origin,1] },
      geometry: { kind: 'servo-body', thicknessMm: 38, holes: [], cutouts: [],
        outlines: [[[-10,-10],[30,-10],[30,10],[-10,10]].map(([x,y]) => ({x,y}))] }
    };
  }));
}
function inspect(motorAngles) {
  const theta = motorAngles[1] ?? 0;
  const key = JSON.stringify(motorAngles);
  if (!poses.has(key)) {
    const scene = faceCandidateModel({ work }, { theta, motorAngles });
    if (!scene.model || scene.solveValidity?.valid === false) throw Error('No solved model at ' + key);
    const shells = scene.model.collisionParts ?? (recipeMod.auditServoCount ? servoBodies(scene.model) : []);
    // Also compare parts within the same module for recipes with through axles.
    const parts = [...scene.model.materialParts, ...shells];
    const materialParts = recipe.axles ? parts.map(p => ({...p, moduleId:p.partId})) : parts;
    const report = checkMaterialInterference({ ...scene.model, collisionParts: [], materialParts, poseRevision: key });
    if (shells.length !== (recipeMod.auditServoCount ?? 0) ||
        shells.some(p => !report.coverage.checkedPartIds.includes(p.partId))) throw Error('Missing MG995 body');
    if (report.findings.length) throw Error(key + ' material collision ' + JSON.stringify(report.findings.map(f => f.partIds)));
    // 樞軸插銷沒有實體外形可比對，屬已知限制並列在 coverage；其餘未涵蓋項目一律視為失敗。
    const gaps = report.coverage.notSupported.filter(n => n.kind !== 'pins');
    if (recipe.axles && (gaps.length || (recipeMod.auditPartCount && report.coverage.checkedPartIds.length !== recipeMod.auditPartCount)))
      throw Error(key + ' incomplete coverage ' + JSON.stringify(report.coverage));
    coverage.push({ motorAngles, status:report.status, checked:report.coverage.checkedPartIds.length,
      unsupported:report.coverage.notSupported });
    // Keep just the geometry and points used by auditMotion, not the full catalog per pose.
    poses.set(key, {points:scene.points, model:{materialParts:scene.model.materialParts}});
  }
  return poses.get(key);
}
for (const { motor, lo, hi } of motors.length ? motors : [{ motor: '1' }]) {
  const endpoints = [lo, 0, hi].filter(Number.isFinite);
  if (lo > hi) throw Error("Invalid motor limits");
  const samples = [...new Set([...endpoints,...(motors.length>1 ? [] : angles)])].sort((a,b)=>a-b);
  if (!samples.every(Number.isFinite)) throw Error('Invalid sample angle');
  // A long link can flip branch on a slow frame even though both solutions are valid.
  if (Number.isFinite(lo) && Number.isFinite(hi)) {
    for (const dir of [1, -1]) {
      let previous;
      for (let a = dir > 0 ? lo : hi; ; a += dir * Math.min(12, dir > 0 ? hi - a : a - lo)) {
        const motorAngles = { ...zero, [motor]: a };
        const input = { thetaDeg: motorAngles[1], motorAngles };
        const cold = solveAssembly(asm, input);
        const seq = solveAssembly(asm, { ...input, _prevPoints: previous });
        const flipped = Object.entries(cold.points).find(([id, p]) => {
          const q = seq.points[id];
          return !q || Math.hypot(p.x - q.x, p.y - q.y) > 0.01;
        });
        if (cold.isValid === false || seq.isValid === false || flipped) throw Error('M' + motor + ' unstable at ' + a + '° ' + (flipped?.[0] || ''));
        previous = seq.points;
        if (a === (dir > 0 ? hi : lo)) break;
      }
    }
  }
  let prev = null;
  for (const ang of samples) {
    const motorAngles = { ...zero, [motor]: ang };
    const input = { thetaDeg: motorAngles[1], motorAngles };
    const seq = solveAssembly(asm, { ...input, _prevPoints: prev });
    if (seq.isValid === false) invalidAngles.push({ mode: 'seq', motor, ang });
    prev = seq.points;
    if (solveAssembly(asm, input).isValid === false) invalidAngles.push({ mode: 'cold', motor, ang });
    inspect(motorAngles);
  }
}
recipeMod.auditMotion?.({ pose: angles => inspect({ ...zero, ...angles }), comps: snap.comps, checkMaterialInterference });

console.log(`RECIPE: ${recipe.name || args.recipePath}`);
console.log(`  DOF=${built.check.dof.mobility} share=${built.check.shareRoundtrip} machining=${built.check.machining.ok} material=${built.check.material.status} svg=${built.check.export.svg.fileCount} dxf=${built.check.export.dxf.fileCount}`);
console.log('  Root layer entries:', bodyEntries.length, 'world poses checked:', poses.size);
for (const b of bodyEntries.sort((x, y) => x.z - y.z)) {
  const name = compById.get(b.id)?.name || b.id;
  console.log(`    layer ${b.layer} (z=${b.z}..${b.z + b.thickness} mm) [${b.kind}] ${b.id} (${name})`);
}


if (layerClashes.length) {
  console.error('FAIL: Coplanar 3D layer clashes detected between shared-joint parts:');
  console.error(JSON.stringify(layerClashes, null, 2));
  process.exit(1);
}
if (invalidAngles.length) {
  console.error('FAIL: Invalid solve poses detected:', JSON.stringify(invalidAngles));
  process.exit(1);
}
const incomplete = coverage.filter(p=>p.status!=='pass'||p.unsupported.length||!p.checked);
const notices = [...check.export.svg.notices||[], ...check.export.dxf.notices||[]];
const gaps = [];
if (incomplete.length) gaps.push('incomplete material coverage at '+incomplete.length+' poses');
if (motors.length>1 && !coverage.some(p=>motors.filter(m=>Math.abs(p.motorAngles[m.motor] || 0)>1e-8).length>1))
  gaps.push('no combined-axis pose sampled');
if (check.material.status!=='pass') gaps.push('material check: '+check.material.status);
if (counts[0]!==counts[1]) gaps.push('SVG/DXF file counts differ');
if (notices.length) gaps.push('export notices: '+notices.length);
if (args.report) writeFileSync(args.report,JSON.stringify({recipe:recipe.name,dof:check.dof.mobility,
  motors,svg:counts[0],dxf:counts[1],notices,gaps,coverage},null,2)+'\n');
if (gaps.length) {
  console.warn('PARTIAL:',gaps.join(', '), JSON.stringify(incomplete[0]?.unsupported.slice(0,2)||[]));
  if (args.strict) process.exit(1);
}
if (args.outPath) console.log(saveWork({ workId: built.workId, outPath: args.outPath }));
console.log(gaps.length ? 'Sampled solves valid. See coverage limits above.' : 'AUDIT PASS: sampled sequential and cold-start solves valid.');

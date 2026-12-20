// 單一設計的製作包與 3D 預覽使用同一份樞軸五金：長度、隔套、圓頭與支數都要一致。
import { readFileSync } from 'node:fs';
import { check, report } from './_harness.mjs';
globalThis.document = { getElementById: () => null };
const { normalizeSnapshot } = await import('../js/blocks/schema.js');
const { readStoredProject, prepareMotorParts } = await import('../js/blocks/project-envelope.js');
const { faceCandidateModel } = await import('../js/blocks/face-candidate.js');
const { resolveSpacers } = await import('../js/blocks/interference.js');
const { hardwareList, buildPackHtml } = await import('../js/blocks/build-plan.js');
const { withPivotHardware } = await import('../js/blocks3d/pivot-hardware.js');
const { pivotPackBuild, pivotPackPoses, NOMINAL_PIVOT_NOTE } = await import('../js/blocks/pivot-pack.js');
const { BLOCK_EXAMPLES, loadUnitStarts } = await import('../js/blocks/examples.js');
await loadUnitStarts();
await (await import('../js/blocks3d/assembly-pin-runtime.js')).loadAssemblyPinScene();

const open = async (raw, ranges) => {
  await prepareMotorParts(raw);
  const s = normalizeSnapshot(readStoredProject(raw));
  const source = { ...s, topo: { params: s.params }, exportSettings: s.fabrication?.export || {} };
  const scene = faceCandidateModel({ ok: true, work: source, validation: { checks: [] } }, { theta: 0, motorAngles: {} });
  const build = { ...resolveSpacers({ ...s, exportSettings: { ...source.exportSettings, drive: s.fabrication?.drive }, cnc: s.fabrication?.cnc, mounts: scene.mounts, joint: s.fabrication?.joint, ranges }), ranges };
  return { source, build, hardware: withPivotHardware(scene.model).pivotHardware };
};
const file = (id, ranges) => open(JSON.parse(readFileSync(new URL(`../examples/${id}.json`, import.meta.url))), ranges);
const builtIn = (id, ranges) => open(structuredClone(BLOCK_EXAMPLES.find(e => e.id === id).snapshot), ranges);
const rows = out => new Map(hardwareList(out.plan).map(r => [r.spec, r.qty]));
const M3 = bom => [...bom].filter(([spec]) => /^M3×\d+/.test(spec)).map(([spec, n]) => `${spec}=${n}`);

check('取樣包含 0° 與每個馬達的行程兩端，其他馬達留在 0°',
  (p => p.length === 7 && p[1].motorAngles['1'] === -10 && p[3].theta === 50 && p[6].motorAngles['2'] === 8 && p[6].motorAngles['1'] === 0)(pivotPackPoses({ 1: { lo: -10, hi: 50 }, 2: { lo: 0, hi: 8 } }, 3)));

for (const [id, ranges] of [['block-servo-sweeper', { 1: { lo: 0, hi: 90 } }], ['vex-v5-dual-jaw-claw', { 1: { lo: 0, hi: 45 } }], ['vex-iq-vrex-walking-leg', { 1: { lo: -180, hi: 180 } }], ['vex-iq-fling-catapult-arm', { 1: { lo: -180, hi: 180 } }]]) {
  const { source, build, hardware } = await file(id, ranges), before = JSON.stringify([source, build]), out = pivotPackBuild(source, build);
  const bom = rows(out), old = build.plan.joints.filter(j => j.kind === 'pivot').length;
  check(`${id}：每一支 3D 樞軸都列入，規格相同`, out.plan.pivotHardware.joints.length === hardware.joints.length && hardware.joints.every(j => [...bom.keys()].some(spec => spec.startsWith(`M3×${j.screwLengthMm}`))), M3(bom).join('、'));
  check(`${id}：補上固定在座板孔、原清單漏掉的樞軸`, hardware.joints.length > old, `${old} → ${hardware.joints.length}`);
  check(`${id}：隔套長度與支數相同`, hardware.joints.flatMap(j => j.spacers).every(s => bom.has(`隔套 Ø5／Ø3.2 × ${s.mm} mm`)));
  check(`${id}：不再列名義樞軸，只留馬達等固定螺絲`, !out.plan.joints.some(j => j.kind === 'pivot') && !hardwareList(out.plan).some(r => /^樞軸 \d/.test(r.note)));
  check(`${id}：全行程沒有樞軸五金干涉，也不誤報高度已錯開的板片`, !out.interference.length, out.interference.map(x => x.message).join(' '));
  check(`${id}：不改動作品與原疊層`, JSON.stringify([source, build]) === before);
  const html = buildPackHtml(out.plan, { title: id, interference: out.interference }).replace('</body>', out.instructionsHtml + '</body>');
  check(`${id}：組裝說明逐支列出，沒有殘留名義樞軸步驟`, hardware.joints.every(j => html.includes(`<li>${j.id}：M3×${j.screwLengthMm}`)) && !html.includes('樞軸：防鬆螺帽鎖到'));
  if (/vrex|fling/.test(id)) check(`${id}：標明圓頭`, [...bom.keys()].some(spec => spec.includes('圓頭')) && out.instructionsHtml.includes('標準頭會碰到板件'));
}

{
  const { source, build, hardware } = await builtIn('competition-fourbar-lift', {});
  check('真的同一高度的重疊仍保留', (out => out.interference.length === 1)(pivotPackBuild(...(await (async () => { const { source: s, build: b } = await file('block-servo-sweeper', {}); return [s, { ...b, interference: [{ kind: 'same-layer', parts: ['Blank3', 'Blank3'], message: 'x' }] }]; })())))); 
  check('樞軸穿過自動機架板：保留原清單並註明', (out => out.plan === build.plan && out.warning === NOMINAL_PIVOT_NOTE && !out.instructionsHtml)(pivotPackBuild(source, build)), hardware.joints.length);
}
{ const { source, build } = await file('vex-iq-linq-scoop-lift', {}); const home = pivotPackBuild(source, build), swept = pivotPackBuild(source, { ...build, ranges: { 1: { lo: 0, hi: 330 } } }, { samples: 12 });
  const round = out => out.plan.pivotHardware.joints.filter(j => j.headMm < 3).length;
  check('只在部分角度需要圓頭時也列圓頭', round(swept) > round(home), `${round(home)} → ${round(swept)}`); }
{ const { source, build } = await file('scissor-lift', {}); const out = pivotPackBuild(source, build);
  check('改用實際隔套後，不再重複要求名義層間隔圈', build.plan.gaps.length > 0 && out.plan.gaps.length === 0 && !buildPackHtml(out.plan).includes('層間隔圈') && !out.interference.some(x => x.kind === 'hardware')); }
{ const { source, build } = await builtIn('parallel-gripper', { 1: { lo: -40, hi: 40 } }); const hit = pivotPackBuild(source, build).interference.filter(x => x.kind === 'pivot-hardware');
  check('3D 五金仍會碰到板件的作品，製作包要寫出來', hit.length > 0 && hit.every(x => /^樞軸 .+會碰到/.test(x.message)), hit.map(x => x.message).join(' ')); }
{ const { source, build } = await file('block-servo-sweeper', {}); const spare = pivotPackBuild(source, { ...build, plan: { ...build.plan, parts: build.plan.parts.filter(p => p.compId !== 'Blank5'), joints: [] } });
  check('不在製作包內的零件不列五金', spare.plan.pivotHardware.joints.every(j => !j.parts.includes('Blank5'))); }
{ const { source, build } = await builtIn('rack-pinion', {}); check('齒條導銷沒有 3D 五金：照原清單', pivotPackBuild(source, build).plan === build.plan); }
report('pivot-pack');

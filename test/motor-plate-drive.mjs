// Direct Motor-to-Plate Drive (馬達直驅標準板件，任意格孔當軸心) regression tests.
//   node test/motor-plate-drive.mjs
import { check as harnessCheck, report } from './_harness.mjs';
const check = (cond, label) => harnessCheck(label, Boolean(cond));
import { makeStandardBlank } from '../js/blocks/standard-blank.js';
import { planMotorInstallation, actuatorChoices } from '../js/blocks/actuator-installation.js';
import { planActuatorPlateHoles } from '../js/blocks/actuator-plate-holes.js';
import { planMotorRelease } from '../js/blocks/motor-release.js';
import { deriveMotorMounts } from '../js/blocks/build-plan.js';
import { inspectPlateExport } from '../js/blocks/exporters.js';
import { FABRICATION_DEFAULTS, actuatorMountSettings } from '../js/blocks/fabrication-profile.js';
import { analyzeDof } from '../js/blocks/dof.js';
import { validateSupports } from '../js/blocks/support-validation.js';
import { pointIdsOf } from '../js/blocks/design-focus.js';
import { motorInstallationScene } from '../js/blocks/actuator-install-scene.js';
import { checkWork } from '../js/blocks/integrity.js';
import { compileTopology } from '../js/core/topology.js';
import { solveTopology } from '../js/multilink/solver.js';
import { servoRange } from '../js/blocks/motor-tools.js';
import { toMotorParts, toLegacy } from '../js/blocks/motor-part.js';
import { normalizeSnapshot, toSnapshot } from '../js/blocks/schema.js';
import { toStoredShape, prepareMotorParts } from '../js/blocks/storage.js';
import { storedProject, readStoredProject } from '../js/blocks/project-envelope.js';
import { encodeSnapshot, decodeShareString } from '../js/share-codec.js';
import { buildRecipe } from '../tools/blocks-agent-api.mjs';

function makeBaseAndRotor(cols = 10, rows = 10, rotorCols = 10, rotorRows = 10) {
  const base = makeStandardBlank({ kind: 'plate', columns: cols, rows, n: 1, origin: { x: 0, y: 0 } });
  base.comp.name = '底座板';
  base.comp.p1.type = 'fixed';
  base.comp.p2.type = 'fixed';
  const rotor = makeStandardBlank({ kind: 'plate', columns: rotorCols, rows: rotorRows, n: 2, origin: { x: 120, y: 0 } });
  rotor.comp.name = '旋轉載台';
  return {
    comps: [base.comp, rotor.comp],
    params: { ...base.params, ...rotor.params },
    fabrication: structuredClone(FABRICATION_DEFAULTS),
    modules: [],
    counter: 3,
    baseId: base.comp.id,
    rotorId: rotor.comp.id
  };
}

function holeKey(comp, col, row) {
  const u = (col - 1) * 8, v = (row - 1) * 8;
  const h = [...(comp.holes || []), ...(comp.standardBlank?.mountHoles || [])].find(x => Math.abs(x.u - u) < 1e-6 && Math.abs(x.v - v) < 1e-6);
  if (h) return h.id;
  for (const k of ['p1', 'p2', 'p3']) {
    const p = comp[k];
    if (p && Math.abs((p.x - comp.p1.x) - u) < 1e-6 && Math.abs((p.y - comp.p1.y) - v) < 1e-6) return k;
  }
  return null;
}

// 1. MG995 directly driving 10x10 plate at interior center hole [5,5]
{
  const src = makeBaseAndRotor(10, 10, 10, 10);
  const choices = actuatorChoices(src.comps);
  check(choices.outputs.some(c => c.id === src.rotorId), 'actuatorChoices includes standard plate as output');

  const hostKey = holeKey(src.comps[0], 5, 5);
  const rotorKey = holeKey(src.comps[1], 5, 5);
  const plan = planMotorInstallation(src, {
    type: 'mg995',
    hostId: src.baseId,
    hostEnd: hostKey,
    outputId: src.rotorId,
    outputEnd: rotorKey,
    face: 'back',
    orientation: 'horizontal',
    reversed: false,
    start: -60,
    end: 60,
    angle: 0,
    motorId: '1'
  }, {}, {});

  check(plan.ok, `MG995 direct plate mount ok: ${plan.message || ''}`);
  if (!plan.ok) throw new Error('MG995 plan failed: ' + plan.message);
  check(plan.simulation?.ok, `MG995 direct plate simulation ok: ${plan.simulation?.message || ''}`);

  const dof = analyzeDof(plan.comps);
  check(dof.dof === 1 && dof.inputs === 1 && dof.classification === 'single',
    `MG995 direct plate DOF=1 single (got dof=${dof.dof}, inputs=${dof.inputs}, class=${dof.classification})`);

  const range = servoRange(plan.comps, '1');
  check(range && range.lo === -60 && range.hi === 60,
    `servoRange reads driven plate [-60, 60] (got ${JSON.stringify(range)})`);

  const issues = checkWork({ comps: plan.comps, params: plan.params, modules: [] })
    .filter(i => i.severity === 'contradiction' || i.severity === 'dangling');
  check(issues.length === 0,
    `checkWork zero contradictions/dangling (got ${issues.map(i => `${i.code}:${i.message}`).join('; ')})`);

  const sup = validateSupports({ comps: plan.comps, modules: [] });
  check(sup.ok, `validateSupports passes with zero errors (got ${sup.issues.filter(i => i.severity === 'error').map(i => i.message).join('; ')})`);

  check(pointIdsOf(plan.comps).has(plan.center), 'pointIdsOf includes parked motor shaft hole on driven plate');
  const scene3d = motorInstallationScene({ comps: plan.comps, params: plan.params, points: plan.points, fabrication: src.fabrication, modules: [] });
  check(scene3d.motors.some(m => m.id === plan.center && m.type === 'mg995'),
    `3D scene includes MG995 motor body for driven plate (got ${scene3d.motors.length} motors)`);

  // Kinematic accuracy sweep across -60..+60 deg
  const compiled = compileTopology(plan.comps, { params: plan.params }, new Set());
  const rotor = plan.comps.find(c => c.id === src.rotorId);
  const centerId = rotor.motorMount.center;
  const sol0 = solveTopology(compiled, { thetaDeg: 0, motorAngles: { '1': 0 } });
  check(sol0.isValid, 'MG995 direct plate solves at 0 deg');
  const c0 = sol0.points[centerId];
  check(c0 && Math.hypot(c0.x - 32, c0.y - 32) < 1e-5, `center stays at (32, 32), got (${c0?.x}, ${c0?.y})`);

  for (const deg of [-60, -30, 30, 60]) {
    const sol = solveTopology(compiled, { thetaDeg: deg, motorAngles: { '1': deg } });
    check(sol.isValid, `MG995 direct plate solves at ${deg} deg`);
    const cc = sol.points[centerId];
    check(Math.hypot(cc.x - 32, cc.y - 32) < 1e-5, `center fixed at ${deg} deg`);
    const p1 = sol.points[rotor.p1.id], p2 = sol.points[rotor.p2.id], p3 = sol.points[rotor.p3.id];
    const ang = Math.atan2(p2.y - p1.y, p2.x - p1.x) * 180 / Math.PI;
    check(Math.abs(ang - deg) < 1e-4, `plate rotates to ${deg} deg (got ${ang.toFixed(4)})`);
    check(Math.abs(Math.hypot(p2.x - p1.x, p2.y - p1.y) - 72) < 1e-4, `g edge length 72mm preserved at ${deg} deg`);
    check(Math.abs(Math.hypot(p3.x - p1.x, p3.y - p1.y) - 72) < 1e-4, `r1 edge length 72mm preserved at ${deg} deg`);
  }

  // Export & strict 1mm machining checks
  const strict = planActuatorPlateHoles({ comps: plan.comps, params: plan.params, fabrication: src.fabrication, modules: [] });
  check(strict.ok, `strict planActuatorPlateHoles passes: ${strict.message || ''}`);

  const rotorExp = inspectPlateExport(rotor, [rotor.p1, rotor.p2, rotor.p3], { ...src.fabrication.export, drive: src.fabrication.drive });
  const hornCenter = rotorExp.holes.filter(h => h.layer === 'MG995_HORN_CENTER');
  const hornScrews = rotorExp.holes.filter(h => h.layer === 'MG995_HORN_SCREW');
  check(hornCenter.length === 1 && Math.hypot(hornCenter[0].x - 32, hornCenter[0].y - 32) < 1e-4,
    'driven plate exports MG995_HORN_CENTER at center (32, 32)');
  check(hornScrews.length >= 2, `driven plate exports >=2 MG995_HORN_SCREW holes (got ${hornScrews.length})`);
  check((rotor.standardBlank.mountHoles || []).some(h => h.id === centerId),
    'overlapping center grid hole is parked in standardBlank.mountHoles');

  const mounts = deriveMotorMounts(plan.comps, src.fabrication);
  const host = plan.comps.find(c => c.id === src.baseId);
  const hostExp = inspectPlateExport(host, [host.p1, host.p2, host.p3], src.fabrication.export, mounts.filter(m => m.frameBody === host.id));
  check(hostExp.cutouts.some(c => c.layer === 'MG995_SLOT'), 'host plate still exports MG995_SLOT cutout');
  check(hostExp.holes.filter(h => h.layer === 'MG995_SCREW').length === 4, 'host plate exports 4 MG995_SCREW holes');

  // Roundtrip persistence: motor-part, storedProject, and share codec
  const snap = toSnapshot(plan.comps, { params: plan.params }, 3, { fabrication: src.fabrication });
  const asParts = toMotorParts({ comps: snap.comps, modules: snap.modules || [] });
  const backLegacy = toLegacy(asParts);
  const normBack = normalizeSnapshot({ ...snap, comps: backLegacy.comps });
  check(!!normBack, 'normalizeSnapshot accepts roundtripped driven plate');
  const rtRotor = normBack.comps.find(c => c.id === src.rotorId);
  check(rtRotor?.isInput === true && rtRotor.motorType === 'mg995' && rtRotor.motorMount?.center === centerId,
    'motor-part roundtrip preserves driven plate fields');

  const stored = storedProject(await toStoredShape(snap));
  await prepareMotorParts(stored);
  const normRead = normalizeSnapshot(readStoredProject(stored));
  const rtCompiled = compileTopology(normRead.comps, { params: normRead.params }, new Set());
  const solBefore = solveTopology(compiled, { thetaDeg: 45, motorAngles: { '1': 45 } });
  const solAfter = solveTopology(rtCompiled, { thetaDeg: 45, motorAngles: { '1': 45 } });
  check(solAfter.isValid && Math.hypot(solAfter.points[rotor.p2.id].x - solBefore.points[rotor.p2.id].x,
    solAfter.points[rotor.p2.id].y - solBefore.points[rotor.p2.id].y) < 1e-5,
    'storedProject roundtrip solves identically at 45 deg');

  const encoded = encodeSnapshot(stored);
  const rawShare = decodeShareString(encoded);
  await prepareMotorParts(rawShare);
  const normShare = normalizeSnapshot(readStoredProject(rawShare));
  check(normShare?.comps.find(c => c.id === src.rotorId)?.isInput === true,
    'share-codec roundtrip preserves driven plate');

  // Release via planMotorRelease AND via planMotorInstallation (unconnected)
  const rel1 = planMotorRelease({ comps: plan.comps, params: plan.params, fabrication: src.fabrication, modules: [] }, src.rotorId, sol0.points);
  check(rel1.ok, `planMotorRelease succeeds on driven plate: ${rel1.message || ''}`);
  const relRotor = rel1.comps.find(c => c.id === src.rotorId);
  check(!relRotor.isInput && !relRotor.motorMount && !relRotor.physicalMotor,
    'planMotorRelease clears all motor fields on driven plate');
  check(!relRotor.standardBlank?.mountHoles?.length,
    'planMotorRelease restores parked grid holes back into plate holes');
  check(rel1.comps.some(c => c.type === 'motor'), 'planMotorRelease preserves standalone motor on host');

  const rel2 = planMotorInstallation(
    { comps: plan.comps, params: plan.params, fabrication: src.fabrication, modules: [], counter: 4 },
    { type: 'mg995', existingId: src.rotorId, hostId: src.baseId, hostEnd: hostKey, outputId: '', face: 'back', orientation: 'horizontal', angleDeg: 0, start: -60, end: 60 },
    sol0.points, {}
  );
  check(rel2.ok && !rel2.comps.find(c => c.id === src.rotorId)?.isInput && rel2.comps.some(c => c.type === 'motor'),
    'planMotorInstallation release succeeds on driven plate');
}

// 2. TT motor (hub & shaft modes) directly driving a plate
{
  const src = makeBaseAndRotor(10, 10, 10, 10);
  const hostKey = holeKey(src.comps[0], 5, 5);
  const rotorKey = holeKey(src.comps[1], 5, 5);
  const plan = planMotorInstallation(src, {
    type: 'tt', hostId: src.baseId, hostEnd: hostKey, outputId: src.rotorId, outputEnd: rotorKey,
    face: 'back', orientation: 'horizontal', motorId: '1'
  }, {}, {});
  check(plan.ok && plan.simulation?.ok, `TT hub direct plate mount ok: ${plan.message || ''}`);
  const rotor = plan.comps.find(c => c.id === src.rotorId);
  const expHub = inspectPlateExport(rotor, [rotor.p1, rotor.p2, rotor.p3], { ...src.fabrication.export, drive: src.fabrication.drive });
  check(expHub.holes.filter(h => h.layer === 'TT_HUB_SCREW').length >= 2, 'TT hub mode drills TT_HUB_SCREW on driven plate');

  // Switch to direct flat shaft mode
  rotor.ttOutput = 'shaft';
  const shaftPlan = planActuatorPlateHoles({ comps: plan.comps, params: plan.params, fabrication: src.fabrication, modules: [] });
  check(shaftPlan.ok, `TT shaft direct plate strict check passes: ${shaftPlan.message || ''}`);
  const shaftRotor = shaftPlan.comps.find(c => c.id === src.rotorId);
  const expShaft = inspectPlateExport(shaftRotor, [shaftRotor.p1, shaftRotor.p2, shaftRotor.p3], { ...src.fabrication.export, drive: src.fabrication.drive });
  check(expShaft.cutouts.some(c => c.layer === 'TT_SHAFT_FLAT'), 'TT shaft mode cuts TT_SHAFT_FLAT on driven plate');

  const compiled = compileTopology(shaftPlan.comps, { params: plan.params }, new Set());
  for (const deg of [0, 90, 180, 270]) {
    const sol = solveTopology(compiled, { thetaDeg: deg, motorAngles: { '1': deg } });
    check(sol.isValid, `TT direct plate solves at ${deg} deg`);
  }
}

// 3. N20 motor (n20Spec=1) directly driving a plate
{
  const src = makeBaseAndRotor(10, 10, 8, 8);
  src.fabrication.drive.n20Spec = 1;
  const hostKey = holeKey(src.comps[0], 5, 5);
  const rotorKey = holeKey(src.comps[1], 4, 4);
  const plan = planMotorInstallation(src, {
    type: 'n20', hostId: src.baseId, hostEnd: hostKey, outputId: src.rotorId, outputEnd: rotorKey,
    face: 'back', orientation: 'horizontal', motorId: '1'
  }, {}, {});
  check(plan.ok && plan.simulation?.ok, `N20 direct plate mount ok: ${plan.message || ''}`);
  const rotor = plan.comps.find(c => c.id === src.rotorId);
  const exp = inspectPlateExport(rotor, [rotor.p1, rotor.p2, rotor.p3], { ...src.fabrication.export, drive: src.fabrication.drive });
  check(exp.holes.filter(h => h.layer === 'N20_HUB_SCREW').length >= 2, 'N20 direct plate exports N20_HUB_SCREW holes');
}

// 4. Negative cases: grounded plate rejected; corner hole failing 1mm web rejected
{
  const src = makeBaseAndRotor(10, 10, 10, 10);
  src.comps[1].p1.type = 'fixed';
  src.comps[1].p2.type = 'fixed';
  const res = planMotorInstallation(src, {
    type: 'mg995', hostId: src.baseId, hostEnd: holeKey(src.comps[0], 5, 5),
    outputId: src.rotorId, outputEnd: holeKey(src.comps[1], 5, 5),
    face: 'back', orientation: 'horizontal', start: -45, end: 45, motorId: '1'
  }, {}, {});
  check(!res.ok, 'grounded fixed plate cannot be driven as motor output');

  const srcCorner = makeBaseAndRotor(10, 10, 10, 10);
  const resCorner = planMotorInstallation(srcCorner, {
    type: 'mg995', hostId: srcCorner.baseId, hostEnd: holeKey(srcCorner.comps[0], 5, 5),
    outputId: srcCorner.rotorId, outputEnd: 'p1',
    face: 'back', orientation: 'horizontal', start: -45, end: 45, motorId: '1'
  }, {}, {});
  check(!resCorner.ok, 'corner hole where MG995 horn screws overflow plate edge is rejected');
}

// 5. Agent API buildRecipe directly driving a plate using [col, row] driveEnd
{
  const res = await buildRecipe({
    recipe: {
      name: 'Direct Plate API Test',
      thicknessMm: 3,
      sampleAngles: [-60, 0, 60],
      designs: {
        直驅旋轉台: {
          parts: [
            { id: '底座', kind: 'plate', cols: 10, rows: 10, ground: true, name: '底座板' },
            { id: '轉盤', kind: 'plate', cols: 10, rows: 10, name: '旋轉載台' }
          ],
          motors: [
            { id: 'M1', motorType: 'mg995', on: '底座', hole: [5, 5], face: 'back', angleDeg: 0, servo: [-60, 60], drives: '轉盤', driveEnd: [5, 5] }
          ]
        }
      }
    }
  });
  check(res.ok, `blocks-agent-api buildRecipe direct plate ok: ${JSON.stringify(res.check?.issues || res.message || '')}`);
  check(res.check?.export?.svg?.ok && res.check?.export?.dxf?.ok, 'direct plate SVG & DXF export ok');
  check(res.check?.material?.status === 'pass', `direct plate 3D material interference pass (got ${res.check?.material?.status})`);
}

// 6. Moving driven standard plate with orthogonal tab-nut child + negative cases
{
  const okRes = await buildRecipe({
    recipe: {
      name: 'Moving Plate Tab-Nut Test',
      thicknessMm: 3,
      sampleAngles: [-60, 0, 60],
      designs: {
        轉台: {
          parts: [
            { id: '底座', kind: 'plate', cols: 12, rows: 12, ground: true, name: '底座板' },
            { id: '轉盤', kind: 'plate', cols: 10, rows: 10, name: '旋轉載台' }
          ],
          motors: [
            { id: 'M1', motorType: 'mg995', on: '底座', hole: [6, 6], face: 'back', angleDeg: 0, servo: [-60, 60], drives: '轉盤', driveEnd: [5, 5] }
          ]
        },
        立板: {
          parts: [
            { id: '直板', kind: 'plate', cols: 10, rows: 8, ground: true, name: '直交立板' }
          ]
        }
      },
      assembly: [
        { place: '轉台', as: '主轉台', plane: 'xy' },
        { place: '立板', as: '直交立板組', plane: 'xz' },
        {
          mate: '直交立板組',
          to: '主轉台',
          hostPart: '旋轉載台',
          childPart: '直交立板',
          relations: [
            { kind: 'mate', host: 'top', child: 'back', offsetMm: 0 },
            { kind: 'flush', host: 'front', child: 'bottom', offsetMm: -10 },
            { kind: 'center', host: ['left', 'right'], child: ['left', 'right'], offsetMm: 0 }
          ],
          fastener: { kind: 'tab-nut', setCount: 1 }
        }
      ]
    }
  });
  check(okRes.ok, `moving standard plate tab-nut buildRecipe ok: ${JSON.stringify(okRes.check?.issues || okRes.message || '')}`);
  check(okRes.check?.material?.status === 'pass', `moving plate tab-nut 3D material interference pass across -60/0/+60 (got ${okRes.check?.material?.status})`);
  check(okRes.check?.export?.svg?.ok && okRes.check?.export?.dxf?.ok, 'moving plate tab-nut SVG & DXF export ok');

  // Standalone standard-plate corner reference points (p1/p2/p3) must not emit fake 3D pins
  {
    const { faceCandidateModel } = await import('../js/blocks/face-candidate.js');
    const { buildWorkFromRecipe } = await import('../tools/blocks-agent-api.mjs').catch(() => ({}));
    const { readFileSync } = await import('node:fs');
    const raw = JSON.parse(readFileSync(new URL('../examples/amb82-pan-tilt-gimbal.json', import.meta.url), 'utf8'));
    await prepareMotorParts(raw);
    const snap = normalizeSnapshot(readStoredProject(raw));
    const scene = faceCandidateModel({ work: { ...snap, topo: snap, fabrication: snap.fabrication || structuredClone(FABRICATION_DEFAULTS) } }, { theta: 0, motorAngles: {} });
    const allPins = [...(scene.model.pins || []), ...(scene.model.orthogonal || []).flatMap(o => o.model?.pins || [])];
    check(allPins.length === 0, `standard plates with no corner pin joints emit 0 fake 3D corner pins (got ${allPins.length})`);
  }

  // Negative case: placing tab-nut right over the center MG995 horn holes must be rejected
  const clashRes = await buildRecipe({
    recipe: {
      name: 'Moving Plate Tab-Nut Horn Clash',
      thicknessMm: 3,
      designs: {
        轉台: {
          parts: [
            { id: '底座', kind: 'plate', cols: 12, rows: 12, ground: true, name: '底座板' },
            { id: '轉盤', kind: 'plate', cols: 10, rows: 10, name: '旋轉載台' }
          ],
          motors: [
            { id: 'M1', motorType: 'mg995', on: '底座', hole: [6, 6], face: 'back', angleDeg: 0, servo: [-60, 60], drives: '轉盤', driveEnd: [5, 5] }
          ]
        },
        立板: {
          parts: [
            { id: '直板', kind: 'plate', cols: 10, rows: 8, ground: true, name: '直交立板' }
          ]
        }
      },
      assembly: [
        { place: '轉台', as: '主轉台', plane: 'xy' },
        { place: '立板', as: '直交立板組', plane: 'xz' },
        {
          mate: '直交立板組',
          to: '主轉台',
          hostPart: '旋轉載台',
          childPart: '直交立板',
          relations: [
            { kind: 'mate', host: 'top', child: 'back', offsetMm: 0 },
            { kind: 'center', host: ['front', 'back'], child: ['bottom', 'top'], offsetMm: 0 },
            { kind: 'center', host: ['left', 'right'], child: ['left', 'right'], offsetMm: 0 }
          ],
          fastener: { kind: 'tab-nut', setCount: 1 }
        }
      ]
    }
  });
  check(!clashRes.ok, 'tab-nut overlapping center MG995 horn holes on moving driven plate is rejected');
}

report('motor-plate-drive');

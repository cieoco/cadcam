// 手作齒輪夾爪：齒輪軸心正好落在機架板孔上，但兩者不是同一個接點。
// 舵機改裝在機架板上、惰輪軸用插銷接到板孔，都應把板孔改成齒輪軸心的接點（與 lifting-claw-car 的資料相同），零件不動。
import { readFileSync } from 'node:fs';
import { check, report } from './_harness.mjs';
import { planMotorInstallation, actuatorHostPoints } from '../js/blocks/actuator-installation.js';
import { planInsertPin } from '../js/blocks/pin-ops.js';
import { compileTopology } from '../js/core/topology.js';
import { solveTopology } from '../js/multilink/solver.js';

const fx = JSON.parse(readFileSync(new URL('./fixtures/hand-gear-gripper.json', import.meta.url), 'utf8'));
const clone = x => structuredClone(x);
const plate = c => c.find(x => x.id === 'Blank145');
const solve = comps => solveTopology(compileTopology(comps, { params: fx.params }, new Set()), { thetaDeg: 0, motorAngles: { 4: 30 } });
const holeAt = (c, u, v) => [...(c.holes || []), ...(c.standardBlank?.mountHoles || [])].find(h => h.u === u && h.v === v);
const before = solve(clone(fx.comps));
check('原設計可求解', before.isValid && !before.isUnderconstrained);

// 1. 舵機外殼改固定在機架板，軸心選與齒輪軸心重合的板孔
const host = plate(fx.comps), hole = holeAt(host, 16, 40);
const end = actuatorHostPoints(host).find(p => p.id === hole.id)?.key;
const req = { type: 'mg995', existingId: 'Gear141', outputId: 'Gear141', hostId: 'Blank145', hostEnd: end, face: 'back', orientation: 'follow-frame', angleDeg: 0, reversed: false, start: 0, end: 90, angle: 0 };
const r = planMotorInstallation({ comps: clone(fx.comps), params: fx.params, fabrication: undefined }, req, {}, {});
const gear = r.comps?.find(c => c.id === 'Gear141'), jaw = r.comps?.find(c => c.id === 'Blank143');
check('舵機裝到機架板：板孔改用齒輪軸心接點，模組基座不變', r.ok && r.simulation?.ok && gear.p1.id === 'GC141' && jaw.p1.id === 'GC141' && gear.motorMount.frameBody === 'Blank145' && plate(r.comps).motorMountPoint === 'GC141' && fx.modules[0].base === 'GC141', r.message || r.simulation?.message);
check('零件不動', gear.p1.x === fx.comps.find(c => c.id === 'Gear141').p1.x && gear.p1.y === fx.comps.find(c => c.id === 'Gear141').p1.y);
const far = planMotorInstallation({ comps: clone(fx.comps), params: fx.params }, { ...req, hostEnd: actuatorHostPoints(host).find(p => p.id === holeAt(host, 24, 40).id).key }, {}, {});
check('不重合的板孔仍要求先在畫布接好', !far.ok && /尚未共用接點/.test(far.message));

// 2. 惰輪軸心插銷到重合的固定板孔
const comps = r.comps, idle = holeAt(plate(comps), 56, 40);
const work = { comps, params: fx.params, modules: fx.modules };
const pin = planInsertPin(work, { ownerId: 'Blank145', otherId: 'Gear142', from: idle.id, to: 'GC142' });
check('惰輪軸心固定在板孔：板孔改為 GC142，零件不動', pin.ok && holeAt(plate(pin.comps), 56, 40).id === 'GC142' && pin.comps.find(c => c.id === 'Gear142').p1.x === comps.find(c => c.id === 'Gear142').p1.x, pin.message);
const rev = planInsertPin(work, { ownerId: 'Gear142', otherId: 'Blank145', from: 'GC142', to: idle.id });
check('先點齒輪再點板孔結果相同', rev.ok && holeAt(plate(rev.comps), 56, 40).id === 'GC142', rev.message);
const s = pin.ok && solve(pin.comps);
check('合併後仍可求解、夾爪跟著舵機轉', s && s.isValid && !s.isUnderconstrained);
const off = planInsertPin(work, { ownerId: 'Blank145', otherId: 'Gear142', from: holeAt(plate(comps), 48, 40).id, to: 'GC142' });
check('不重合的板孔不走這條路', !off.ok || holeAt(plate(off.comps), 48, 40)?.id !== 'GC142');

report('gear-frame-axis');

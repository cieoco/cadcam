// 機構描述語言：多個模組組成的機構與整台車，從文字做回來（docs/SDD-MECH-LANG.md 第 2 階段）。這是規格，只能增加、不能放寬。
import { check, report } from './_harness.mjs';
import { describe } from '../js/blocks/mech-lang/read.js';
import { format, parse } from '../js/blocks/mech-lang/text.js';
import { build } from '../js/blocks/mech-lang/build.js';
import { exampleWorks, gripperCar, sameMachine } from './_mech-works.mjs';
const works = new Map(exampleWorks()); works.set('組好的夾取車', (await gripperCar()).work);
for (const name of ['geared-dual-gripper', 'geared-lift-arm', 'swap-tool-arm', 'apriltag-rack-lift', 'four-wheel-box-chassis', 'four-wheel-claw-rover', '組好的夾取車']) {
  const w = works.get(name), p = parse(format(describe(w))), r = p.ok ? await build(p.model) : p, diff = r.ok ? await sameMachine(w, r.work) : r.reason;
  check(`${name}：從文字做回來，動作和外形相同`, r.ok && !diff, diff);
}
report('mech-cars');

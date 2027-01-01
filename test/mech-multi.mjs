// 有好幾片互相接起來的機構，也能從文字裝到車上（docs/SDD-MECH-LANG.md「重現 118 Everybot」缺口 3）。這是規格，只能增加、不能放寬。
import fs from 'node:fs';
import { check, report } from './_harness.mjs';
import { startRobot } from './_robot-rig.mjs';
import { motionIssue } from '../js/blocks/seat-rule.js';
import { describe } from '../js/blocks/mech-lang/read.js';
import { putLibrary } from '../js/blocks/mech-lang/library.js';
const text = fs.readFileSync('library/drafts/everybot-catapult.mech.txt', 'utf8').replaceAll('\r\n', '\n').replace(/^# 等待.*\n/m, '');
for (const chassis of ['mecanum-chassis', 'four-wheel-box-chassis']) {
  const rig = await startRobot({ chassis }), robot = { ...rig.robot, slots: { ...rig.robot.slots, shooter: [] } }, was = JSON.stringify([rig.work, robot]), r = await putLibrary(rig.work, robot, 'shooter', text);
  check(`${chassis}：不改輸入`, JSON.stringify([rig.work, robot]) === was);
  if (!r.ok) { check(`${chassis}：裝不上就說出原因`, chassis !== 'mecanum-chassis' && /[\u4e00-\u9fff]/.test(r.reason || ''), r.reason); continue; }
  const ids = r.robot.slots.shooter, names = describe(r.work).parts.map(p => p.name); check(`${chassis}：側板、臂、托架、托盤、擋片都在，屬於發射`, ids.length >= 3 && ['投球側板', '投球臂', '托架', '托盤', '擋片'].every(n => names.some(q => q.startsWith(n))), names.join('、'));
  check(`${chassis}：每一片都有接好`, ids.every(id => r.work.modules.find(m => m.id === id)?.mount)); check(`${chassis}：整段行程不互撞`, await motionIssue(r.work, new Set(ids)) === '');
}
report('mech-multi');

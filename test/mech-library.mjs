// 範例庫的機構裝到車上（docs/SDD-MECH-LANG.md 第 4 階段）。這是規格，只能增加、不能放寬。
import fs from 'node:fs';
import { check, report } from './_harness.mjs';
import { startRobot } from './_robot-rig.mjs';
import { motionIssue } from '../js/blocks/seat-rule.js';
import { describe } from '../js/blocks/mech-lang/read.js';
import { parse } from '../js/blocks/mech-lang/text.js';
import { putLibrary } from '../js/blocks/mech-lang/library.js';
const ROLE = { 進料: 'intake', 儲存與傳送: 'storage', 發射: 'shooter', 夾爪: 'gripper' }; let seated = 0;
for (const f of fs.readdirSync('library').filter(f => f.endsWith('.mech.txt')).sort()) {
  const text = fs.readFileSync('library/' + f, 'utf8'), fn = ROLE[/^# 功能 (\S+)/m.exec(text)[1]], rig = await startRobot({ chassis: 'four-wheel-box-chassis' }), robot = { ...rig.robot, slots: { ...rig.robot.slots, [fn]: [] } }, was = JSON.stringify([rig.work, robot]);
  const r = await putLibrary(rig.work, robot, fn, text); check(`${f}：不改輸入`, JSON.stringify([rig.work, robot]) === was);
  if (!r.ok) { check(`${f}：裝不上就說出原因`, /[\u4e00-\u9fff]/.test(r.reason || '') && !/Blank\d|Mod\d/.test(r.reason), r.reason); continue; }
  seated++; const id = r.robot.slots[fn][0], names = parse(text).model.parts.map(p => p.name), now = describe(r.work).parts.map(p => p.name);
  check(`${f}：裝在車上，零件都在`, !!id && r.work.modules.find(m => m.id === id)?.mount && names.every(n => now.some(q => q.startsWith(n))), names.filter(n => !now.some(q => q.startsWith(n))).join('、')); check(`${f}：整段行程不互撞`, await motionIssue(r.work, new Set([id])) === '');
}
check('至少四個裝得上', seated >= 4, String(seated));
report('mech-library');

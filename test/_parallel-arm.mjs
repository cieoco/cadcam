// 平行連桿舉臂裝到一種底盤上：七款夾爪、Blockly 板、地上的球。單支測試有時間上限，兩種底盤分開跑。
import { check } from './_harness.mjs';
import { startRobot } from './_robot-rig.mjs';
import { DECK_KIT } from '../js/blocks/electronics.js';
import { FUNCTIONS } from '../js/blocks/my-robot.js';
import { reachOf, judge, lowestOf } from '../js/blocks/prop-check.js';
import { motorRanges, solidsAt } from '../js/blocks/seat-rule.js';

/** 手臂放到最低時，夾爪舵機離地多高（地面＝車體最低點）。 */
function servoLow(r) {
  const ranges = motorRanges(r.work.comps), claw = new Set(r.group('gripper').ids), arm = [...motorRanges(r.work.comps.filter(c => r.group('arm').ids.includes(c.moduleId)))][0], own = new Set(r.work.comps.filter(c => claw.has(c.moduleId)).flatMap(c => [c.p1, c.p2, c.p3, ...(c.holes || [])].filter(Boolean).map(h => `motor:${h.id}`)));
  const s = solidsAt(r.work, { ...Object.fromEntries([...ranges].map(([m, [lo]]) => [m, lo])), [arm[0]]: arm[1][1] }), low = p => { const m = p.pose.matrix; return Math.min(...p.geometry.outlines.flat().flatMap(q => [0, p.geometry.thicknessMm].map(h => m[2] * q.x + m[6] * q.y + m[10] * h + m[14]))); }, chassis = new Set(r.group('chassis').ids);
  return Math.min(...s.solids.filter(p => own.has(p.moduleId)).map(low)) - Math.min(...s.solids.filter(p => chassis.has(p.moduleId)).map(low));
}

const claws = FUNCTIONS.find(f => f.id === 'gripper').modules;
export async function onChassis(chassis, list = claws) {
  const bad = [], low = [], pick = [];
  for (const gripper of list) {
    const r = await startRobot({ chassis, arm: 'parallel-arm', gripper }, { electronics: DECK_KIT }); r.robot.space = { place: { 'board-blockly': { zone: 'on', host: 'arm', auto: true } } }; const b = await r.build();
    if (b.failed.length || !b.plan.ok || r.robot.space.place['board-blockly'].zone !== 'on') bad.push(`${gripper}：${b.said.filter(t => /先放|改放/.test(t)).join('')}`);
    const reach = reachOf(r.work, r.robot, 42), root = r.work.modules.find(m => m.id === r.group('gripper').root), hung = root.mount.face.selection.hostFace === 'bottom', ball = lowestOf(reach, 21);
    // 平放的夾爪翻面裝在座板下面：球在地上時，舵機和夾指都不能低於地面
    if (gripper !== 'rack-parallel-gripper' && gripper !== 'geared-dual-gripper') pick.push([gripper, hung && Math.abs(ball.z - 21) < 5 && ball.low >= -0.5, `${hung} ${ball?.z.toFixed(1)} ${ball?.low.toFixed(1)}`]);
    if (gripper === 'fused-gear-gripper') {
      low.push(Math.min(...reach.rows.map(q => q.low))); check(`${chassis}：離地高度有算到夾爪的舵機`, servoLow(r) >= Math.min(...low) - 0.1, `${servoLow(r)} ${low}`);
      const said = judge({ ballMm: 42, rimMm: 120, openMm: 120 }, reach); check(`${chassis}：拿得到地上 42 mm 的球，放得進 120 mm 高的籃子`, ['grip', 'pick', 'drop'].every(k => said.find(q => q.kind === k)?.ok), said.map(q => q.text).join(''));
      check(`${chassis}：存檔重開不互撞`, await r.clash(r.reopen()) === '');
    }
  }
  check(`${chassis}：${list.length} 款夾爪都裝得上，Blockly 板也在手臂上`, claws.length === 7 && !bad.length, bad.join('；'));
  check(`${chassis}：平放的夾爪都翻面裝，夾得到地上的球，舵機不碰地`, pick.length > 0 && pick.every(p => p[1]), pick.map(p => `${p[0]} ${p[2]}`).join('；'));
  check(`${chassis}：用一體齒輪小夾爪，手臂放到底也不會碰到地面`, Math.min(...low) >= 0, low.map(v => v.toFixed(1)).join());
}

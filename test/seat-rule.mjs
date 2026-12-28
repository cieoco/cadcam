// 積木接合通則：手臂末端換夾爪，前四種。檢查內容在 _seat-grippers.mjs；底盤頂板與反例在 seat-rule-deck.mjs。
import { report } from './_harness.mjs';
import { swapGrippers } from './_seat-grippers.mjs';

await swapGrippers(['block-gear-gripper', 'fused-gear-gripper', 'geared-dual-gripper', 'vex-v5-dual-jaw-claw']);
report('seat-rule');

// 積木接合通則：手臂末端換夾爪，後四種（第四種重複，確認由它換到下一種）。檢查內容在 _seat-grippers.mjs；底盤頂板與反例在 seat-rule-deck.mjs。
import { report } from './_harness.mjs';
import { swapGrippers } from './_seat-grippers.mjs';

await swapGrippers(['vex-v5-dual-jaw-claw', 'compact-parallel-claw', 'compact-crab-claw', 'rack-parallel-gripper']);
report('seat-rule-more');

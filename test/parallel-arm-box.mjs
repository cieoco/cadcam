// 平行連桿舉臂裝在外包側板底盤：頂板比麥輪底盤高，手臂要伸得更低。
import { report } from './_harness.mjs';
import { onChassis } from './_parallel-arm.mjs';

// 每款都要重算底盤尺寸，比較慢；取最難裝的齒條夾爪與另外三款代表。七款全試過（2026-12-29）。
await onChassis('four-wheel-box-chassis', ['fused-gear-gripper', 'rack-parallel-gripper', 'block-gear-gripper', 'geared-dual-gripper']);
report('parallel-arm-box');

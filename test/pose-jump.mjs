// 畫面一次跳很大的角度（電腦慢、拖滑桿、選預設角度）時，連桿不能翻到另一個解；結果要和慢慢轉過去相同。
// 能轉整圈、會經過死點的機構（例如平行升降托斗）沒有唯一答案，不列入。
import { check, report } from './_harness.mjs';
import { startRobot } from './_robot-rig.mjs';
import { compileAssembly, solveAssembly } from '../js/blocks/assembly.js';
import { motorRanges } from '../js/blocks/seat-rule.js';

const N = 60, JUMPS = [[0, 60], [60, 0], [30, 0], [30, 60], [10, 55], [55, 10], [45, 5], [5, 45]];
for (const [fn, id, name] of [['arm', 'parallel-arm', '平行連桿舉臂'], ['arm', 'vex-iq-armbot-sixbar-arm', '六連桿力臂'], ['lift', 'vex-iq-linq-scoop-lift', '平行四連桿鏟斗'], ['intake', 'linkage-roller-intake', '收放滾輪進料'], ['gripper', 'compact-parallel-claw', '平行內折夾爪'], ['gripper', 'vex-v5-dual-jaw-claw', '連桿雙側夾爪'], ['storage', 'barrier-gate', '升降柵欄']]) {
  const { work } = await startRobot({ [fn]: id }), asm = compileAssembly(work.comps, work.modules, { params: work.params }), ranges = [...motorRanges(work.comps)];
  const at = (i, prev) => solveAssembly(asm, { thetaDeg: 0, motorAngles: Object.fromEntries(ranges.map(([m, [lo, hi]]) => [m, lo + (hi - lo) * i / N])), ...(prev ? { _prevPoints: prev.points } : {}) }), slow = [];
  slow[N / 2] = at(N / 2); for (let i = N / 2 + 1; i <= N; i++) slow[i] = at(i, slow[i - 1]); for (let i = N / 2 - 1; i >= 0; i--) slow[i] = at(i, slow[i + 1]);
  const off = JUMPS.map(([a, b]) => { const s = at(b, slow[a]).points; return Math.max(...Object.keys(s).map(k => slow[b].points[k] ? Math.hypot(s[k].x - slow[b].points[k].x, s[k].y - slow[b].points[k].y) : 0)); });
  check(`${name}：一次跳大角度，和慢慢轉過去的位置相同`, Math.max(...off) < 0.01, off.map(v => v.toFixed(1)).join());
}
report('pose-jump');

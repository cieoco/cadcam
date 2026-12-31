// 速度包 S1：快取開著和關著，編譯、求解、干涉結果要一模一樣；沒動到的模組不重算。
import { check, report } from './_harness.mjs';
import { startRobot } from './_robot-rig.mjs';
import { compileAssembly, solveAssembly } from '../js/blocks/assembly.js';
import { setUnitCache, unitCacheStats } from '../js/blocks/unit-cache.js';
import { resolveSpacers } from '../js/blocks/interference.js';
import { motorRanges } from '../js/blocks/seat-rule.js';

const rig = await startRobot({ chassis: 'four-wheel-box-chassis', arm: 'parallel-arm', gripper: 'rack-parallel-gripper' }), w = rig.work;
const ids = [...motorRanges(w.comps).keys()], ranges = Object.fromEntries([...motorRanges(w.comps)].map(([k, [lo, hi]]) => [k, { lo, hi }]));
const walk = (work = w) => {
  const asm = compileAssembly(work.comps, work.modules, { params: work.params }), out = [JSON.stringify(asm.units.map(u => u.compiled)), JSON.stringify(asm.params)]; let sol = null;
  for (const id of ids) { sol = null; for (let a = 0; a <= 40; a += 5) { sol = solveAssembly(asm, { ...work.params, thetaDeg: a, motorAngles: { ...Object.fromEntries(ids.map(k => [k, 0])), [id]: a }, ...(sol ? { _prevPoints: sol.points } : {}) }); out.push(JSON.stringify(sol)); } }
  for (let a = 0; a <= 30; a += 5) out.push(JSON.stringify(solveAssembly(asm, { thetaDeg: a })), JSON.stringify(solveAssembly(asm, { theta: a, motorAngles: {} })));
  return out;
};
const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
setUnitCache(false); const plain = walk(); setUnitCache(true); const first = walk(), again = walk();
check(`三個模組、${ids.length} 顆馬達：開關快取的編譯與求解一字不差`, same(plain, first) && same(plain, again), plain.findIndex((x, i) => x !== first[i]) + '/' + plain.findIndex((x, i) => x !== again[i]));

const spacers = () => JSON.stringify(resolveSpacers({ comps: w.comps, modules: w.modules, params: w.params, ranges }));
setUnitCache(false); let t = performance.now(); const p1 = spacers(), slow = performance.now() - t; setUnitCache(true); t = performance.now(); const p2 = spacers(), fast = performance.now() - t;
check('隔圈與全行程干涉結果相同', p1 === p2);
console.log(`  隔圈與干涉：關 ${Math.round(slow)} ms，開 ${Math.round(fast)} ms`);

const longer = structuredClone(w), key = Object.keys(longer.params).find(k => longer.comps.some(c => c.moduleId && c.lenParam === k && c.type === 'bar' && !c.standardBlank)) || longer.comps.find(c => c.lenParam).lenParam;
longer.params[key] = Number(longer.params[key]) + 8;
walk(); const s0 = unitCacheStats(); const changed = walk(longer), s1 = unitCacheStats(); setUnitCache(false); const truth = walk(longer); setUnitCache(true);
check('改一個長度後用新的結果，不拿舊的', same(changed, truth) && !same(changed, plain), key);
check('改一個長度只重編一個模組', s1.compileMiss - s0.compileMiss === 1, JSON.stringify([s0, s1]));
const asm = compileAssembly(w.comps, w.modules, { params: w.params }); asm.units.find(u => u.compiled).compiled.params.zz = 1;
check('呼叫端改參數不會弄髒快取', compileAssembly(w.comps, w.modules, { params: w.params }).units.every(u => !u.compiled || !('zz' in u.compiled.params)));
report('unit-cache');

// 整車資訊列（SDD-ROBOT-FIRST B 包）：尺寸、重量、重心、最大外形與保存。
import fs from 'node:fs';
import { check, report } from './_harness.mjs';
import { summarizeMachine, overLimit, BOUGHT_G } from '../js/blocks/machine-summary.js';
import { normalizeSnapshot, toSnapshot } from '../js/blocks/schema.js';
import { readStoredProject, prepareMotorParts } from '../js/blocks/project-envelope.js';
import { faceCandidateModel } from '../js/blocks/face-candidate.js';
import { supportOf, tipOf, worstTip } from '../js/blocks/tip-check.js';

const near = (a, b, e = 0.01) => Math.abs(a - b) <= e;
const I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const rect = (w, h) => [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: h }, { x: 0, y: h }];
const plate = (id, w, h, t, at = [0, 0, 0], extra = {}) => ({ partId: id, geometry: { kind: 'triangle', thicknessMm: t, outlines: [rect(w, h)], holes: [], cutouts: [], ...extra }, pose: { matrix: [...I.slice(0, 12), ...at, 1] } });
const comp = (id, material = 'plywood') => ({ id, type: 'triangle', stock: { widthMm: 13, thicknessMm: 3, material } });
const model = (...parts) => ({ viewUp: 'z', materialParts: parts, orthogonal: [] });

// 單片已知板：100 × 50 × 3 mm 夾板 = 15,000 mm³ × 700 kg/m³ = 10.5 g
let s = summarizeMachine(model(plate('A', 100, 50, 3)), [comp('A')]);
check('單片板的重量與手算相同（10.5 g）', near(s.massG, 10.5), s.massG);
check('單片板的長寬高', near(s.size.lengthMm, 100) && near(s.size.widthMm, 50) && near(s.size.heightMm, 3));
check('單片板的重心在中心、高 1.5 mm', near(s.cg.lengthMm, 0) && near(s.cg.widthMm, 0) && near(s.cg.heightMm, 1.5));
check('有指定材料就不列為假設', s.assumed.length === 0);
s = summarizeMachine(model(plate('A', 100, 50, 3)), [comp('A', 'unspecified')]);
check('未指定材料時以夾板計並標明', near(s.massG, 10.5) && s.assumed.some(t => t.includes('夾板')));
s = summarizeMachine(model(plate('A', 100, 50, 3, [0, 0, 0], { holes: [{ x: 90, y: 25, r: 5 }] })), [comp('A')]);
check('開孔減重，重心往另一側移', near(s.massG, 10.5 - Math.PI * 25 * 3 * 7e-4) && s.cg.lengthMm < 0);
const two = x => summarizeMachine(model(plate('A', 100, 50, 3), plate('B', 20, 50, 30, [x, 0, 3])), [comp('A'), comp('B')]);
check('對稱擺放時重心無偏移；移動零件，重心往同一方向改變', near(two(40).cg.lengthMm, 0) && two(60).cg.lengthMm > 1 && two(20).cg.lengthMm < -1);
check('長取水平較長邊，直放橫放相同', (q => near(q.size.lengthMm, 100) && near(q.size.widthMm, 50))(summarizeMachine(model(plate('A', 50, 100, 3)), [comp('A')])));
s = summarizeMachine(model(plate('A', 100, 50, 3)), [comp('A'), { id: 'S', type: 'syringe' }]);
check('有沒重量資料的零件：列名稱且不給重心', s.missing.join() === '針筒' && s.cg === null);
check('空作品沒有資訊', summarizeMachine(model(), []) === null);

// 輪心前後 ±50、左右 ±45，輪寬 10，支撐外緣為 100 × 100。
const wheels = [], parts = [];
for (const x of [-50, 50]) for (const y of [-45, 45]) {
  const id = 'W' + wheels.length;
  wheels.push({ id, wheelWidthMm: 10, diameterMm: 20 });
  parts.push({ partId: id, geometry: { outlines: [[{ x: -10, y: 0 }, { x: 0, y: -10 }, { x: 10, y: 0 }, { x: 0, y: 10 }]] },
    pose: { matrix: [1, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0, 0, x, y + 5, 10, 1] } });
}
const square = supportOf(model(...parts), wheels);
check('方形輪距含輪寬兩端', square.length === 4 && near(tipOf(square, { x: 0, y: 0 }).marginMm, 50));
for (const [x, y, mm, direction] of [[32, 7, 18, '車頭'], [55, 0, -5, '車頭'], [-53, 2, -3, '車尾'], [0, 50, 0, '左邊'], [3, -58, -8, '右邊']]) {
  const tip = tipOf(square, { x, y });
  check(`偏心重心 (${x}, ${y}) 往${direction}餘量 ${mm} mm`, near(tip?.marginMm, mm) && tip.direction === direction);
}
for (const p of parts.slice(2)) p.pose.matrix[14] += 5;
check('一軸離地，剩餘接點共線不能判斷', tipOf(supportOf(model(...parts), wheels), { x: 0, y: 0 }) === null);
check('沒有輪子不給結論', worstTip({ comps: [] }).marginMm === null);

// 真作品：撿球車
const raw = JSON.parse(fs.readFileSync(new URL('../examples/ball-intake-car.json', import.meta.url))); await prepareMotorParts(raw);
const w = normalizeSnapshot(readStoredProject(raw));
const scene = faceCandidateModel({ work: { comps: w.comps, modules: w.modules, topo: { params: w.params, assemblyMembers: w.assemblyMembers }, params: w.params, fabrication: w.fabrication } }, { theta: 0, motorAngles: {} });
const car = summarizeMachine(scene.model, w.comps, w.fabrication);
const carTip = worstTip(w);
check('撿球車有翻車餘量與姿勢', Number.isFinite(carTip.marginMm) && !!carTip.angles, JSON.stringify(carTip));
const unknownCar = structuredClone(w);
unknownCar.comps.find(c => c.wheelWidthMm).diameterMm = 72;
const unknownTip = worstTip(unknownCar);
check('輪子重量不明時不給結論', unknownTip.marginMm === null && unknownTip.reason.includes('重量'), JSON.stringify(unknownTip));
console.log('撿球車', JSON.stringify({ size: car.size, g: car.massG, cg: car.cg, assumed: car.assumed, missing: car.missing }));
check('撿球車外形與設計值相同（324.5 × 205 × 74 mm）', near(car.size.lengthMm, 324.5, 0.6) && near(car.size.widthMm, 205, 0.6) && near(car.size.heightMm, 74, 0.6), JSON.stringify(car.size));
check('撿球車左右重心幾乎置中', Math.abs(car.cg.widthMm) < 5, car.cg.widthMm);
check('撿球車重量至少包含五顆馬達與四個輪子', car.massG > 5 * BOUGHT_G.tt + 4 * BOUGHT_G.wheel && car.massG < 1500, car.massG);

// 最大外形
const size = { lengthMm: 324.5, widthMm: 205, heightMm: 74 };
check('未設定或剛好符合：不提醒', !overLimit(size, null).length && !overLimit(size, size).length);
check('超出時寫方向與差值', overLimit(size, { lengthMm: 312.5, heightMm: 80 }).join() === '長度超出 12 mm');
check('長寬填反也能放進去（可轉 90 度）', !overLimit(size, { lengthMm: 205, widthMm: 330 }).length);

// 保存
const kept = normalizeSnapshot({ ...w, sizeLimit: { lengthMm: 330, widthMm: -1, heightMm: 'x', foo: 3 } });
check('最大外形只保存有效的正數', JSON.stringify(kept.sizeLimit) === '{"lengthMm":330}');
check('沒設定時存檔不多欄位', !('sizeLimit' in normalizeSnapshot(w)) && !('sizeLimit' in toSnapshot(w.comps, { params: w.params }, w.counter)));
check('存檔寫入最大外形', toSnapshot(w.comps, { params: w.params, sizeLimit: kept.sizeLimit }, w.counter).sizeLimit.lengthMm === 330);
// 頂板反著放的底盤：手臂朝車頭，就要說往車頭
{
  const { startRobot } = await import('./_robot-rig.mjs'), { worstTip } = await import('../js/blocks/tip-check.js');
  for (const chassis of ['four-wheel-box-chassis', 'four-wheel-chassis']) { const rig = await startRobot({ chassis, arm: 'swap-tool-arm', gripper: 'fused-gear-gripper' }); await rig.build(); const t = worstTip({ ...rig.work, topo: { params: rig.work.params, assemblyMembers: rig.work.assemblyMembers }, robot: rig.robot }); check(`${chassis}：朝車頭的手臂，最接近翻的方向是車頭`, t.direction === '車頭' && t.marginMm > 0, JSON.stringify(t)); }
}
report('machine-summary');

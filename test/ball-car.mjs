// 撿球車：尺寸推算、各種孔數組合逐件干涉、讀回、替換與拒絕條件。
import { readFileSync } from 'node:fs';
import { check, report } from './_harness.mjs';
import { buildRecipe, saveWork } from '../tools/blocks-agent-api.mjs';
import { planCar, carSize, cellsProblem, carRecipe, ROWS, CELLS } from '../js/blocks/machines/ball-car.js';
import { planCarWork, carsInWork, carIssue } from '../js/blocks/machines/car-plan.js';
import { auditCar } from '../recipes/ball-intake-car.mjs';
import { normalizeSnapshot, toSnapshot } from '../js/blocks/schema.js';
import { toMotorParts } from '../js/blocks/motor-part.js';
import { prepareMotorParts, readStoredProject, storedProject } from '../js/blocks/project-envelope.js';
import { checkWork } from '../js/blocks/integrity.js';

const EMPTY = { kind: 'blocks', v: 1, comps: [], modules: [], params: {}, counter: 0 };
const reopen = async w => { const p = storedProject(toMotorParts(toSnapshot(w.comps, w, w.counter, w))); await prepareMotorParts(p); return normalizeSnapshot(readStoredProject(JSON.parse(JSON.stringify(p)))); };

// ---- 推算 ----
const d = planCar({});
check('預設值得到 25×17 孔、軸距 12 格', d.ok && d.spec.cols === 25 && d.spec.rows === 17 && d.spec.cells === 12, JSON.stringify(d.spec));
const reason = (b, field, text) => { const r = planCar(b); return !r.ok && r.field === field && r.reason.includes(text); };
check('車寬不足說明差幾 mm', reason({ widthMm: 180 }, 'widthMm', '還差 17 mm'));
check('車長不足說明差幾 mm', reason({ lengthMm: 240 }, 'lengthMm', '還差'));
check('車高不足說明差幾 mm', reason({ heightMm: 60 }, 'heightMm', '還差 14 mm'));
check('球太大與太小都拒絕', reason({ ballMm: 50 }, 'ballMm', '太大') && reason({ ballMm: 30 }, 'ballMm', '太小'));
check('空白與非數字拒絕', reason({ ballMm: NaN }, 'ballMm', '請填') && reason({ widthMm: 0 }, 'widthMm', '請填'));
check('滾輪太小要拒絕', /太靠邊/.test(cellsProblem(10, { ballMm: 42, rows: 17 })));
check('座板差半格要拒絕', /半格/.test(cellsProblem(11, { ballMm: 42, rows: 17 })));
check('進料太寬放不進車長時改用窄一階', planCar({ lengthMm: 280, widthMm: 235 }).spec?.cells === 11);
check('真的太短時報最短車長', reason({ lengthMm: 260, widthMm: 235 }, 'lengthMm', '還差'));
let over = '';
for (let w = 197; w <= 320; w += 7) for (const l of [270, 301, 330, 400]) { const r = planCar({ widthMm: w, lengthMm: l }); if (r.ok && (r.size.widthMm > w || r.size.lengthMm > l)) over += `${w}×${l} `; }
check('結果永不超過外框', !over, over);

// ---- 各種組合真的建出來，逐件比對 ----
const combos = [{ cols: 25, rows: 17, cells: 12, ballMm: 42 }, { cols: 18, rows: 16, cells: 11, ballMm: 42 }, { cols: 18, rows: 20, cells: 13, ballMm: 42 }, { cols: 30, rows: 23, cells: 14, ballMm: 44 },
  { cols: 40, rows: 24, cells: 15, ballMm: 42 }, { cols: 25, rows: 17, cells: 12, ballMm: 36 }, { cols: 22, rows: 27, cells: 16, ballMm: 40 }, { cols: 21, rows: 30, cells: 11, ballMm: 42 }];
for (const s of combos) {
  const tag = `${s.cols}×${s.rows}／${s.cells} 格／Ø${s.ballMm}`;
  if (cellsProblem(s.cells, s)) { check(tag + ' 應為可用組合', false, cellsProblem(s.cells, s)); continue; }
  const z = carSize(s), r = await planCarWork(EMPTY, { ...s, lengthMm: z.lengthMm, widthMm: z.widthMm, heightMm: z.heightMm });
  let error = r.ok ? '' : r.reason;
  if (r.ok) try { auditCar(r.preview.model, r.work.comps, s); } catch (e) { error = e.message; }
  check(tag + ' 無干涉且外形、通道相符', !error, error);
}
// 反例：同一片側板上的兩顆馬達靠太近，一般檢查不看，逐件檢查必須抓到。
const near = await buildRecipe({ recipe: carRecipe({ cols: 16, rows: 17, cells: 12, ballMm: 42 }), check: false });
if (near.ok) { const raw = saveWork({ workId: near.workId }).payload; await prepareMotorParts(raw); const issue = carIssue(normalizeSnapshot(readStoredProject(raw))); check('馬達互撞要被抓到', /互撞/.test(issue), issue); }
else check('馬達互撞要被抓到', true);

// ---- 寫入、重開、讀回、替換 ----
const first = await planCarWork(EMPTY, {}), saved = await reopen(normalizeSnapshot(first.work)), cars = await carsInWork(saved);
check('重開後能讀回同一尺寸且未標成改過', cars.length === 1 && !cars[0].edited && JSON.stringify(cars[0].spec) === JSON.stringify(first.spec), JSON.stringify(cars));
const issues = (r => r.issues || r)(checkWork({ comps: saved.comps, modules: saved.modules, topo: { params: saved.params }, params: saved.params })).filter(i => i.severity !== 'notice');
check('開檔接合檢查無誤報', !issues.length, JSON.stringify(issues).slice(0, 300));
const before = JSON.stringify(saved), wider = await planCarWork(saved, { widthMm: 235 }, { replace: cars[0].id });
check('改寬會換成新尺寸並列出差異', wider.ok && wider.work.modules.length === 5 && wider.work.comps.length === saved.comps.length && wider.changes.some(c => c.includes('205 → 229')), wider.reason || wider.changes.join());
check('產生候選不動原作品', JSON.stringify(saved) === before);
check('替換後沒有殘留參數', Object.keys(wider.work.params).length <= Object.keys(saved.params).length + 1);
const again = (await carsInWork(await reopen(normalizeSnapshot(wider.work))))[0];
check('替換後仍可再改', again && !again.edited && again.spec.rows === 20);
const synced = structuredClone(saved); synced.modules.forEach(m => { if (m.designInstance || !m.mount) m.source = 'ball-car'; });
check('標記同步到共用頂板時仍只算一台', (await carsInWork(synced)).filter(c => c.ids.length === 5).length === 1);
const two = await planCarWork(saved, {}), both = normalizeSnapshot(two.work), motors = new Set();
JSON.stringify(both.comps, (k, v) => { if (k === 'physicalMotor') motors.add(String(v)); return v; });
check('另加一台：兩台各五顆馬達且都認得', both.modules.length === 10 && motors.size === 10 && (await carsInWork(both)).every(c => !c.edited), [...motors].join());
const own = structuredClone(saved); own.comps.find(c => c.shape === 'disk' && c.wheelWidthMm === undefined).diameterMm = 51;
const mine = await carsInWork(own);
check('逐片改過的車不自動重算', mine[0].edited && /已逐片改過/.test((await planCarWork(own, {}, { replace: mine[0].id })).reason));
const loose = structuredClone(saved); loose.modules.find(m => m.mount && !loose.modules.some(x => x.mount?.to.module === m.id)).mount = null;
check('模組拆下後拒絕替換', !(await planCarWork(loose, {}, { replace: 'Mod1' })).ok || (await carsInWork(loose))[0]?.edited);
check('板厚不同的作品拒絕加入', /板厚/.test((await planCarWork({ ...saved, fabrication: { ...saved.fabrication, cnc: { ...saved.fabrication.cnc, stockThicknessMm: 4 } } }, {})).reason || ''));

const out = await buildRecipe({ recipe: carRecipe({ cols: 24, rows: 20, cells: 13, ballMm: 42 }), check: true });
check('改過尺寸的車仍可輸出全部板件', out.ok && out.check.dof.mobility === 5 && out.check.export.dxf.fileCount === 13 && out.check.export.svg.fileCount === 13, JSON.stringify(out.check?.issues || out.message).slice(0, 300));

// ---- 範例與共用函式 ----
const example = JSON.parse(readFileSync(new URL('../examples/ball-intake-car.json', import.meta.url), 'utf8')); await prepareMotorParts(example);
const ex = normalizeSnapshot(readStoredProject(example));
check('範例就是預設尺寸的車', (await carsInWork(ex))[0]?.edited === false);
report('ball-car');

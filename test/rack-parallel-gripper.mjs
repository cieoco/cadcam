// 齒條平行夾爪：直線開合、齒條孔接合，以及單一設計的干涉檢查不得空跑。
import { readFileSync } from 'node:fs';
import { check, report } from './_harness.mjs';
import recipe, { auditMotion } from '../recipes/rack-parallel-gripper.mjs';
import { buildRecipe, saveWork, insertPin, createWork, addPart } from '../tools/blocks-agent-api.mjs';
import { prepareMotorParts, readStoredProject } from '../js/blocks/project-envelope.js';
import { normalizeSnapshot } from '../js/blocks/schema.js';
import { faceCandidateModel } from '../js/blocks/face-candidate.js';
import { checkWork } from '../js/blocks/integrity.js';
import { checkMaterialInterference } from '../js/blocks/material-interference.js';

const built = await buildRecipe({ recipe, check: true });
check('配方可建立並通過核對', built.ok, built.message);
check('單自由度、六片板', built.check.dof.mobility === 1 && built.check.export.svg.fileCount === 6 && built.check.export.dxf.fileCount === 6);
check('單一設計確實檢查每個姿態', built.check.material.status === 'pass' && built.check.material.posesChecked === recipe.sampleAngles.length, JSON.stringify(built.check.material));

const load = async raw => { const p = structuredClone(raw); await prepareMotorParts(p); return normalizeSnapshot(readStoredProject(p)); };
const example = await load(JSON.parse(readFileSync(new URL('../examples/rack-parallel-gripper.json', import.meta.url), 'utf8')));
const fresh = await load(saveWork({ workId: built.workId }).payload);
check('範例與配方幾何相同', JSON.stringify(example.comps) === JSON.stringify(fresh.comps));

const posed = (snap, a) => {
  const s = faceCandidateModel({ work: { comps: structuredClone(snap.comps), modules: snap.modules, topo: { params: { ...snap.params } }, params: { ...snap.params }, fabrication: snap.fabrication } }, { theta: a, motorAngles: { 1: a } });
  if (!s.model) throw Error('無法求解 ' + a);
  return { points: s.points, model: s.model };
};
let error = '';
try { auditMotion({ pose: m => posed(example, m[1]), comps: example.comps, checkMaterialInterference }); } catch (e) { error = e.message; }
check('全行程夾口、平行度、導銷與板件干涉', !error, error);

// 開檔接合檢查：接在齒條孔上的零件不得誤報；真的離孔仍要抓到。
const work = { comps: example.comps, modules: example.modules, topo: { params: example.params }, params: example.params };
const issues = w => (r => r.issues || r)(checkWork(w)).filter(i => i.severity !== 'notice');
check('開檔接合檢查無誤報', issues(work).length === 0, JSON.stringify(issues(work)).slice(0, 300));
const off = structuredClone(work);
off.comps.find(c => c.name.startsWith('右夾指')).p3.x += 3;
check('夾指真的離開齒條孔時仍會提示', issues(off).length > 0);

// 反例：齒條錯開四分之一齒距就必須抓到。
const m = posed(example, 0).model, rack = example.comps.find(c => c.type === 'rack').id;
const shifted = m.materialParts.map(p => { const q = { ...p, moduleId: p.partId, pose: { matrix: [...p.pose.matrix] } }; if (p.partId === rack) q.pose.matrix[12] += 2.36; return q; });
check('齒條錯位會被抓到', checkMaterialInterference({ ...m, collisionParts: [], materialParts: shifted, poseRevision: 'x' }).findings.length > 0);

// 齒條孔接合：找不到孔或孔距不合都要拒絕。
const { workId } = createWork({ name: 't' }), d = { workId, design: '甲' };
addPart({ ...d, kind: 'plate', id: '座板', cols: 9, rows: 9, ground: true });
addPart({ ...d, kind: 'gear', id: '齒輪', on: '座板', hole: [5, 5], teeth: 16, module: 3 });
addPart({ ...d, kind: 'rack', id: '齒條', pinion: '齒輪', axisDeg: 0, length: 96, rackHoles: [{ id: 'RA', u: 24, v: -16 }, { id: 'RB', u: 40, v: -16 }] });
addPart({ ...d, kind: 'plate', id: '板', cols: 4, rows: 3 });
const pin = (h, hole) => insertPin({ ...d, partA: '齒條', holeA: h, partB: '板', holeB: hole });
check('不存在的齒條孔會拒絕', pin('RX', [1, 1]).code === 'hole_not_found');
check('第一孔接上並帶板件就位', pin('RA', [1, 1]).ok);
{ const bad = pin('RB', [2, 1]); check('孔距不合的第二孔會拒絕', bad.code === 'pin_failed', JSON.stringify(bad)); }
check('孔距相符的第二孔可接上', pin('RB', [3, 1]).ok);
report('rack-parallel-gripper');

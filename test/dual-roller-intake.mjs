// 雙滾輪進料：反向同速、球的間隙與淨空、圓盤零件的拒絕條件。
import { readFileSync } from 'node:fs';
import { check, report } from './_harness.mjs';
import recipe, { auditMotion } from '../recipes/dual-roller-intake.mjs';
import { buildRecipe, saveWork, createWork, addPart } from '../tools/blocks-agent-api.mjs';
import { prepareMotorParts, readStoredProject } from '../js/blocks/project-envelope.js';
import { normalizeSnapshot } from '../js/blocks/schema.js';
import { faceCandidateModel } from '../js/blocks/face-candidate.js';
import { checkWork } from '../js/blocks/integrity.js';
import { checkMaterialInterference } from '../js/blocks/material-interference.js';

const built = await buildRecipe({ recipe, check: true });
check('配方可建立並通過核對', built.ok && built.check.material.posesChecked === recipe.sampleAngles.length, built.message);
check('單自由度、五片板', built.check.dof.mobility === 1 && built.check.export.svg.fileCount === 5 && built.check.export.dxf.fileCount === 5);

const load = async raw => { const p = structuredClone(raw); await prepareMotorParts(p); return normalizeSnapshot(readStoredProject(p)); };
const example = await load(JSON.parse(readFileSync(new URL('../examples/dual-roller-intake.json', import.meta.url), 'utf8')));
check('範例與配方幾何相同', JSON.stringify(example.comps) === JSON.stringify((await load(saveWork({ workId: built.workId }).payload)).comps));

const audit = snap => {
  const pose = m => {
    const s = faceCandidateModel({ work: { comps: structuredClone(snap.comps), modules: snap.modules, topo: { params: { ...snap.params } }, params: { ...snap.params }, fabrication: snap.fabrication } }, { theta: m[1], motorAngles: m });
    if (!s.model) throw Error('無法求解 ' + m[1]);
    return { points: s.points, model: s.model };
  };
  try { auditMotion({ pose, comps: snap.comps, checkMaterialInterference }); return ''; } catch (e) { return e.message; }
};
const error = audit(example);
check('整圈反向同速、間隙、淨空與板件干涉', !error, error);
const wide = structuredClone(example); wide.comps.filter(c => c.shape === 'disk').forEach(c => { c.diameterMm = 59; });
check('滾輪加大到硬邊會卡球時要被抓到', /裸切間隙 37/.test(audit(wide)), audit(wide));
const low = structuredClone(example); low.comps.filter(c => c.shape === 'disk').forEach(c => { c.zlift = 1; });
check('滾輪吊得不夠低、球會撞齒輪時要被抓到', audit(low) !== '');
const issues = (r => r.issues || r)(checkWork({ comps: example.comps, modules: example.modules, topo: { params: example.params }, params: example.params })).filter(i => i.severity !== 'notice');
check('開檔接合檢查無誤報', !issues.length, JSON.stringify(issues).slice(0, 300));

const { workId } = createWork({ name: 't' }), disk = o => addPart({ workId, design: '甲', kind: 'disk', ...o });
check('圓盤工作孔太靠邊會拒絕', disk({ diameterMm: 40, pinRadius: 16 }).code === 'invalid_disk');
check('圓盤直徑過小會拒絕', disk({ diameterMm: 12, pinRadius: 4 }).code === 'invalid_disk');
check('正常圓盤可建立', disk({ diameterMm: 53, pinRadius: 16 }).ok);
report('dual-roller-intake');

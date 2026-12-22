// 拖到桿件末端：座板的 A–B 安裝邊壓在桿上 20 mm、機構朝桿端外伸出、左右置中，角碼放得下、不干涉。
import { readFileSync } from 'node:fs';
import { check, report } from './_harness.mjs';
globalThis.document = { getElementById: () => null, createElement: () => ({ style: {}, append() {}, setAttribute() {} }), addEventListener() {} };
globalThis.window = globalThis; globalThis.location = { origin: 'http://localhost' };
const { inferDropMount, BAR_END_OVERLAP_MM } = await import('../js/blocks/drop-mount.js');
const { buildFaceCandidate, validateFaceCandidate, faceCandidateModel } = await import('../js/blocks/face-candidate.js');
const { candidateHostFace } = await import('../js/blocks/face-candidate-view.js');
await (await import('../js/blocks3d/assembly-pin-runtime.js')).loadAssemblyPinScene();
const fx = JSON.parse(readFileSync(new URL('./fixtures/claw-arm-bracket.json', import.meta.url), 'utf8'));
const old = fx.modules.find(m => m.id === 'Mod4').mount;
const modules = structuredClone(fx.modules); modules.find(m => m.id === 'Mod4').mount = null;
const src = { comps: fx.comps, modules, topo: { params: fx.params, assemblyMembers: ['Mod3', 'Mod4'] }, counter: 900, fabrication: fx.fabrication }, pose = { theta: 0 };
const probe = buildFaceCandidate({ ...src, params: fx.params }, { childId: 'Mod4', hostEndpoint: { moduleId: 'Mod3', partId: 'Blank140' }, childEndpoint: { partId: 'Blank145' }, selection: { hostFace: 'front', childFace: 'bottom', alignU: 0, alignV: 0, offsetU: 0, offsetV: 0, gap: 0, quarterTurns: 0 } });
const scene = faceCandidateModel(probe, pose), f = candidateHostFace({ ...probe, model: scene.model, hostReference: scene.hostReference }, 'front');
const end = Math.sign(old.face.selection.offsetU || -1);
const cross = (a, b) => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x }), n0 = cross(f.u, f.v);
const at = d => ({ x: f.center.x + f.u.x * d, y: f.center.y + f.u.y * d, z: f.center.z + f.u.z * d });
const drop = (d, keep) => { for (const s of [1, -1]) { const r = inferDropMount(src, { id: 'Mod4', hit: { partId: 'Blank140', world: at(d), worldNormal: { x: n0.x * s, y: n0.y * s, z: n0.z * s } }, pose, keep }); if (r.ok && r.selection.hostFace === 'front') return r; } return null; };
const mountOf = r => r.candidate.work.modules.find(m => m.id === 'Mod4').mount.face;
for (const s of [1, -1]) {
  const r = drop(s * 78), m = r && mountOf(r);
  const pts = r && r.candidate.childSurface.outlines.flat().map(p => m.rotation[0][0] * p.x + m.rotation[0][1] * p.y + m.translation.x), b = r?.candidate.hostSurface.box;
  const lap = r && Math.min(b.max.x - Math.min(...pts), Math.max(...pts) - b.min.x);
  check(`落在${s > 0 ? '一' : '另一'}端 2 mm 內：安裝邊壓在桿上 ${BAR_END_OVERLAP_MM} mm`, r?.barEnd && Math.abs(lap - BAR_END_OVERLAP_MM) < .2, JSON.stringify([r?.selection, lap]));
}
const all = [1, -1].map(s => mountOf(drop(s * 78)));
check('其中一端與精靈三個關係建立的姿態相同（位置差 0.2 mm 內）', all.some(m => ['x', 'y', 'z'].every(k => Math.abs(m.translation[k] - old.face.translation[k]) < .2) && m.rotation.flat().every((v, i) => Math.abs(v - old.face.rotation.flat()[i]) < 1e-6)), JSON.stringify([all.map(m => m.translation), old.face.translation]));
const far = drop(20); check('桿件中段照一般規則', far && !far.barEnd);
const flip = drop(78, { flip: true }); check('換面向後回到一般規則', flip && !flip.barEnd);
const best = [1, -1].map(s => drop(s * 78)).find(r => ['x', 'y', 'z'].every(k => Math.abs(mountOf(r).translation[k] - old.face.translation[k]) < .2));
if (best) {
  const v = await validateFaceCandidate(best.candidate, pose); check('不干涉、可存檔', v.saveable && v.validation.status !== 'fail', v.reason);
  const b = buildFaceCandidate(best.candidate.work, { childId: 'Mod4', reselect: true, hostEndpoint: { moduleId: 'Mod3', partId: 'Blank140' }, childEndpoint: { partId: 'Blank145' }, selection: { alignU: 0, alignV: 0, gap: 0, ...best.selection, brackets: { enabled: true, childPart: 'Blank145', offsets: {} } } });
  check('直接按金屬角碼就放得下', b.ok, b.reason);
}
if (best) {
  const { checkedMountAdjust } = await import('../js/blocks/mount-adjust.js');
  const w = best.candidate.work, U = best.selection.offsetU, sgn = Math.sign(U);
  const near = await checkedMountAdjust(w, 'Mod4', { offsetU: U - sgn * 6 }, pose), away = await checkedMountAdjust(w, 'Mod4', { offsetU: sgn * 400 }, pose);
  check('臂端定位後可小幅移動（兩面仍有重疊）', near.ok && near.work.modules.find(m => m.id === 'Mod4').mount.face.selection.offsetU === U - sgn * 6, near.reason);
  check('移到完全離開桿件仍拒絕並說明', !away.ok && /離開承接板/.test(away.reason), away.reason);
}
report('drop-bar-end');

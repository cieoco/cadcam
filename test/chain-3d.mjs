// 鏈輪與鏈條在立體圖裡是真的零件，也會檢查互撞（docs/SDD-MECH-LANG.md「鏈條」）。這是規格，只能增加、不能放寬。
import { check, report } from './_harness.mjs';
import { placeChainDrive } from '../js/blocks/chain-tools.js';
import { outsideDiameter, pitchDiameter } from '../js/core/chain-drive.js';
import { checkMaterialInterference } from '../js/blocks/material-interference.js';
import { solidsAt } from '../js/blocks/seat-rule.js';
const r = placeChainDrive([], {}, { x: 0, y: 0 }, { x: 102, y: 0 }, { teeth1: 12, teeth2: 24 }), work = { comps: r.comps, params: r.params, modules: [] };
const at = a => solidsAt(work, { 1: a }), part = (s, id) => s.solids.find(p => p.partId === id), deg = p => Math.atan2(p.pose.matrix[1], p.pose.matrix[0]) * 180 / Math.PI;
const a = at(0), b = at(40), turn = id => { let d = deg(part(b, id)) - deg(part(a, id)); return ((d % 360) + 540) % 360 - 180; };
for (const [id, t] of [['SprocketA1', 12], ['SprocketB1', 24]]) {
  const p = part(a, id); check(`${t} 齒鏈輪有實體`, !!p?.geometry?.outlines?.[0]?.length); if (!p) continue;
  const o = p.geometry.outlines[0], wide = Math.max(...o.map(q => q.x)) - Math.min(...o.map(q => q.x));
  check(`${t} 齒鏈輪大小在節圓與外徑之間`, wide >= pitchDiameter(t) * 0.9 && wide <= outsideDiameter(t) + 0.5, wide.toFixed(1));
}
if (part(a, 'SprocketA1') && part(a, 'SprocketB1')) { check('主動轉 40 度', Math.abs(Math.abs(turn('SprocketA1')) - 40) < 0.5, String(turn('SprocketA1'))); check('從動同方向轉一半（12：24）', Math.abs(turn('SprocketB1') / turn('SprocketA1') - 0.5) < 0.02, String(turn('SprocketB1'))); }
const chain = a.solids.filter(p => String(p.partId).startsWith('Chain1')); check('鏈條有實體，會參與互撞檢查', chain.length > 0);
{ const r = checkMaterialInterference(a.model); check('鏈條和自己的鏈輪咬合不算互撞', !r.findings.some(f => /Chain1|Sprocket/.test(JSON.stringify(f))), JSON.stringify(r.findings).slice(0, 300)); }
const band = chain.find(p => p.geometry.kind === 'chain');
const drive = r.comps.find(c => c.kind === 'chain');
const wheel = part(a, drive.driver), follower = part(a, drive.driven);
if (band && wheel && follower) {
  const x = follower.pose.matrix[12] / 2;
  const probe = y => {
    const matrix = [...wheel.pose.matrix];
    matrix[12] = x;
    matrix[13] = y;
    const other = { ...wheel, partId: 'probe', pose: { partId: 'probe', matrix } };
    return checkMaterialInterference({ materialParts: [other, band] });
  };
  check('第三顆輪在環內空處不互撞', probe(0).status === 'pass');
  check('同層第三顆輪壓到直線鏈段會互撞', probe((pitchDiameter(12) + pitchDiameter(24)) / 4).findings.length === 1);
}
report('chain-3d');

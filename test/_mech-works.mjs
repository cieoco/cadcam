// 機構描述語言的測試資料：真正組好的車，加上所有範例檔。
import fs from 'node:fs';
import { startRobot } from './_robot-rig.mjs';
import { normalizeSnapshot } from '../js/blocks/schema.js';
import { planActuatorPlateHoles } from '../js/blocks/actuator-plate-holes.js';
export async function gripperCar() {
  const rig = await startRobot({ chassis: 'four-wheel-box-chassis' });
  await rig.put('arm', 'swap-tool-arm'); await rig.put('gripper', 'compact-parallel-claw'); await rig.build(); return rig;
}
export function exampleWorks() {
  const out = [];
  for (const f of fs.readdirSync('examples').filter(f => f.endsWith('.json')).sort()) {
    const raw = JSON.parse(fs.readFileSync('examples/' + f, 'utf8')), w = raw.project || raw;
    if (Array.isArray(w.comps)) out.push([f.replace('.json', ''), normalizeSnapshot(w)]);
  }
  return out;
}
/** 畫面重畫後的樣子：馬達佔用的孔移到 standardBlank.mountHoles。 */
export const drawn = w => { const r = planActuatorPlateHoles(w, { assembly: true }); return r.ok ? { ...w, comps: r.comps } : w; };
/** 去掉 id，只留名稱，用來比對「除了 id 以外相同」。 */
export function noIds(m) {
  const name = new Map(m.parts.map(p => [p.id, p.name])), n = id => name.get(id) ?? id;
  return { parts: m.parts.map(({ id, group, ...p }) => p), motors: m.motors.map(q => ({ ...q, on: q.on && { ...q.on, part: n(q.on.part) }, drives: n(q.drives) })), relations: m.relations.map(r => ({ ...r, a: n(r.a), b: n(r.b) })), unknown: m.unknown.length };
}

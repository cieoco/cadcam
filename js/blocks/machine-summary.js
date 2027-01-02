/** 整車資訊（SDD-ROBOT-FIRST B 包）：由 3D 模型的實際零件外形與姿態，算長寬高、重量與重心。純資料，無 DOM。
 *  重量＝外形淨面積 × 厚度 × 密度；外購件用標示重量。沒有資料的零件列在 missing，不猜。 */
import { geometryProps, materialDensity, PLYWOOD_DENSITY_KG_M3 } from './part-mass.js';
import { memberStock } from './member-stock.js';
import { motorCollisionParts } from '../blocks3d/motor-collision.js';
import { withPivotHardware } from '../blocks3d/pivot-hardware.js';

export const STEEL_KG_M3 = 7850;
// 外購件標示重量（g），2026-12-28 查。TT 馬達與 actuator-specs.js 相同。
export const BOUGHT_G = Object.freeze({
  tt: 30.6,
  mg995: 55,     // https://components101.com/motors/mg995-servo-motor
  n20: 9.5,      // https://www.pololu.com/product/3065/specs
  wheel: 31.5    // Ø65 × 18 mm：https://thepihut.com/products/thin-white-wheel-for-tt-dc-gearbox-motors-65mm-diameter
});
const MISSING_NAMES = { syringe: '針筒', slider: '滑塊', cam: '凸輪', pulley: '皮帶輪', belt: '皮帶', chain: '鏈條', sprocket: '鏈輪' };
const at = (m, p, z) => [0, 1, 2].map(i => m[i] * p.x + m[4 + i] * p.y + m[8 + i] * z + m[12 + i]);
const motorKey = id => id.replace(/:(gearbox|can)$/, '');

/** @returns null（沒有零件）或 { size:{length,width,height}, massG, cg|null, assumed:[], missing:[], outline:[], center } */
export function summarizeMachine(model, comps = [], fabrication) {
  if (!model?.materialParts?.length) return null;
  const full = withPivotHardware(model), byId = new Map(comps.map(c => [c.id, c])), linear = comps.filter(c => c.motorType === 'linear' || c.p1?.motorType === 'linear');
  const bodies = [...(model.collisionParts || []).filter(p => /^(servo|motor)-body:/.test(p.partId))], have = new Set(bodies.map(p => p.partId));
  bodies.push(...motorCollisionParts(full, fabrication).filter(p => !have.has(p.partId)));
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity], items = [], assumed = new Set(), missing = new Set(), shown = new Set(), outline = [];
  const solid = part => {
    const g = part.geometry, m = part.pose.matrix, t = g.thicknessMm, props = geometryProps(g);
    for (const ring of g.outlines || []) for (const p of ring) for (const z of [0, t]) at(m, p, z).forEach((v, i) => { min[i] = Math.min(min[i], v); max[i] = Math.max(max[i], v); });
    return { volume: props.areaMm2 * t, at: at(m, { x: props.u, y: props.v }, t / 2) };
  };
  for (const part of full.materialParts) {
    const s = solid(part), id = String(part.partId), roller = byId.get(part.rollerId);
    const c = byId.get(id) || byId.get(id.split('/')[0]) || (roller?.axleSet && roller);
    if (roller?.axleSet && part.geometry.kind === 'roller-rubber') {
      missing.add('滾輪橡皮筋');
      continue;
    }
    if (part.axleRole) {
      // 馬達整組估重一次，輸出軸、凸台與外筒仍參與外形及互撞。
      const role = part.axleRole;
      if (role === 'motor-body') {
        assumed.add('長軸馬達含輸出軸每組估 100 g');
        items.push({ g: 100, at: s.at });
      } else if (role.startsWith('608-')) {
        assumed.add('608ZZ 軸承每顆估 12 g');
        items.push({ g: 12, at: s.at });
      } else if (['shaft', 'coupler', 'flange', 'flange-sleeve'].includes(role)) {
        assumed.add('長軸按鋼材、聯軸器與法蘭座按鋁材估重');
        items.push({ g: s.volume * (role === 'shaft' ? STEEL_KG_M3 : 2700) * 1e-6, at: s.at });
      }
      continue;
    }
    if (c) {
      shown.add(c.id); outline.push({ rings: part.geometry.outlines, matrix: part.pose.matrix, thickness: part.geometry.thicknessMm });
      if (c.wheelWidthMm !== undefined) {
        if (Math.abs(c.diameterMm - 65) > 5) { missing.add(`Ø${c.diameterMm} mm 輪子`); continue; }
        assumed.add('TT 輪子以 31.5 g 計（Ø65 × 18 mm 標示值）'); items.push({ g: BOUGHT_G.wheel, at: s.at }); continue;
      }
      const density = materialDensity(memberStock(c).material);
      if (density === null) assumed.add('板件未指定材料，以夾板 700 kg/m³ 計');
      items.push({ g: s.volume * (density ?? PLYWOOD_DENSITY_KG_M3) * 1e-6, at: s.at });
    } else { assumed.add('螺絲、螺帽、角碼與隔柱以鋼材外形體積計'); items.push({ g: s.volume * STEEL_KG_M3 * 1e-6, at: s.at }); }
  }
  // 固定底盤的原車體只有外形，沒有秤過：算尺寸，不算重量。
  for (const part of model.collisionParts || []) if (part.reference) { solid(part); missing.add('麥輪底盤原車體（輪組、馬達、多孔梁與側板）'); }
  const motors = new Map();
  for (const part of bodies) {
    const key = motorKey(part.partId), s = solid(part), m = motors.get(key) || { volume: 0, at: [0, 0, 0], kind: part.partId.startsWith('servo') ? 'mg995' : part.partId === key ? 'n20' : 'tt' };
    m.volume += s.volume; m.at = m.at.map((v, i) => v + s.at[i] * s.volume); motors.set(key, m);
  }
  for (const [key, m] of motors) {
    if (linear.some(c => key.includes(c.id) || key.includes(c.p1?.id))) { missing.add('線性致動器'); continue; }
    items.push({ g: BOUGHT_G[m.kind], at: m.at.map(v => v / m.volume) });
  }
  if (motors.size) assumed.add('馬達用廠商標示重量');
  for (const c of comps) if (!shown.has(c.id) && MISSING_NAMES[c.type]) missing.add(MISSING_NAMES[c.type]);
  for (const scope of [model, ...(model.orthogonal || []).map(o => o.model)]) if (scope?.belts?.length) missing.add('皮帶或鏈條');
  const up = model.viewUp === 'z' ? 2 : 1, flat = [0, 1, 2].filter(i => i !== up), span = max.map((v, i) => v - min[i]);
  // 長＝水平方向較長的一邊；放進最大外形時可以轉 90 度，所以長配長、寬配寬。
  const [L, W] = span[flat[0]] >= span[flat[1]] - 1e-6 ? flat : [flat[1], flat[0]];
  const massG = items.reduce((a, q) => a + q.g, 0), cg = [0, 1, 2].map(i => items.reduce((a, q) => a + q.g * q.at[i], 0) / massG);
  return {
    size: { lengthMm: span[L], widthMm: span[W], heightMm: span[up] }, motors: [...motors.values()].reduce((a, m) => ({ ...a, [m.kind]: a[m.kind] + 1 }), { tt: 0, mg995: 0, n20: 0 }), massG, assumed: [...assumed], missing: [...missing], cgAt: massG > 0 ? cg : null,
    cg: massG > 0 && !missing.size ? { lengthMm: cg[L] - (min[L] + max[L]) / 2, widthMm: cg[W] - (min[W] + max[W]) / 2, heightMm: cg[up] - min[up] } : null,
    // 上視外形：以外形中心為原點，x＝長向、y＝寬向。
    outline: outline.flatMap(o => o.rings.map(r => [0, o.thickness].flatMap(z => r.map(p => at(o.matrix, p, z))).map(p => ({ x: p[L] - (min[L] + max[L]) / 2, y: p[W] - (min[W] + max[W]) / 2 }))))
  };
}

const LIMITS = [['lengthMm', '長度'], ['widthMm', '寬度'], ['heightMm', '高度']];
/** 超出最大外形的方向與差值；空陣列＝符合或沒設定。 */
export function overLimit(size, limit) {
  if (!limit) return [];
  const flat = [limit.lengthMm, limit.widthMm], both = flat.every(v => v > 0), max = { lengthMm: both ? Math.max(...flat) : limit.lengthMm, widthMm: both ? Math.min(...flat) : limit.widthMm, heightMm: limit.heightMm };
  return LIMITS.filter(([k]) => max[k] > 0 && size[k] > max[k] + 0.05).map(([k, name]) => `${name}超出 ${Math.ceil((size[k] - max[k]) * 10 - 1e-6) / 10} mm`);
}

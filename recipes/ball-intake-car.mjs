/**
 * 標準 8 mm 積木配方：撿球進料車（外包側板底盤＋雙滾輪進料，五顆 TT）
 * 尺寸由 js/blocks/machines/ball-car.js 推算，與畫面「撿球車」共用；這裡只固定預設值。
 */
import { carRecipe, planCar, carSize, BALL_CAR_DEFAULTS } from '../js/blocks/machines/ball-car.js';
const plan = planCar(BALL_CAR_DEFAULTS);
export const spec = plan.spec;
export default carRecipe(plan.spec);
export const auditServoCount = 10;   // 五顆 TT，各有齒輪箱與馬達筒兩塊

/** 稽核腳本逐姿態呼叫：外形不超過推算值、滾輪高度、球的通道。整車逐件干涉由腳本本身負責。 */
export function auditMotion({ pose, comps }) { auditCar(pose({ 1: 0 }).model, comps, spec); }

export function auditCar(model, comps, s) {
  const need = (ok, msg) => { if (!ok) throw Error('撿球進料車：' + msg); }, size = carSize(s);
  const box = p => {
    const g = p.geometry, M = p.pose.matrix, lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
    for (const q of g.outlines.flat()) for (const z of [0, g.thicknessMm]) for (let k = 0; k < 3; k++) {
      const v = M[k] * q.x + M[4 + k] * q.y + M[8 + k] * z + M[12 + k]; lo[k] = Math.min(lo[k], v); hi[k] = Math.max(hi[k], v);
    }
    return { lo, hi };
  };
  const solid = model.materialParts.filter(p => !/^connection:|frame$/.test(p.partId)), all = solid.map(p => ({ id: p.partId, ...box(p) }));
  const lo = k => Math.min(...all.map(b => b.lo[k])), hi = k => Math.max(...all.map(b => b.hi[k])), ground = lo(2);
  need(Math.abs(hi(0) - lo(0) - size.lengthMm) < 0.6, `車長 ${(hi(0) - lo(0)).toFixed(1)}，推算 ${size.lengthMm}`);
  need(Math.abs(hi(1) - lo(1) - size.widthMm) < 0.6, `車寬 ${(hi(1) - lo(1)).toFixed(1)}，推算 ${size.widthMm}`);
  const of = test => comps.filter(test).map(c => all.find(b => b.id === c.id));
  const rollers = of(c => c.shape === 'disk' && c.wheelWidthMm === undefined).sort((a, b) => a.lo[1] - b.lo[1]), gears = of(c => c.type === 'gear');
  need(rollers.length === 2 && gears.length === 2, '應有兩個滾輪與兩個齒輪');
  const mid = (rollers[0].lo[2] + rollers[0].hi[2]) / 2 - ground;
  need(Math.abs(mid - 20.5) < 0.6, `滾輪中線離地 ${mid.toFixed(1)}`);
  need(Math.abs(rollers[1].lo[1] - rollers[0].hi[1] - size.gapMm) < 0.05, `滾輪間隙 ${(rollers[1].lo[1] - rollers[0].hi[1]).toFixed(2)}`);
  need(Math.min(...gears.map(g => g.lo[2])) - ground - s.ballMm >= 5 - 1e-6, '球頂離齒輪不足 5 mm');
  // 球沿車子中線從最前端走到滾輪後方停球處，通道內不得有板件（滾輪除外）。
  const yc = (rollers[0].hi[1] + rollers[1].lo[1]) / 2, r = s.ballMm / 2, axis = (rollers[0].lo[0] + rollers[0].hi[0]) / 2, end = axis - r - 5;
  for (const b of all) if (!rollers.includes(b))
    need(b.hi[0] <= end || b.lo[0] >= hi(0) || b.hi[1] <= yc - r || b.lo[1] >= yc + r || b.lo[2] >= ground + s.ballMm, `球的通道被 ${b.id} 擋住`);
}

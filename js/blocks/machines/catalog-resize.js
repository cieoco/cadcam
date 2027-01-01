/** 這三件來自作品與整車拆件。沿用目錄產生的獨立副本，保留原孔、鎖固、輸出端與加工設定。 */
import { builtinTemplate } from '../builtin-templates.js';
import { jawCenterline } from '../plate-geometry.js';
import { rackGuideTravel } from '../rack-limits.js';

export const BLOCK_GRIP = Object.freeze({ open: 90 });
export const FUSED_GRIP = Object.freeze({ open: 50 });
export const RACK_LIFT = Object.freeze({ stroke: Math.round(rackGuideTravel(144, 3.4).travel) });

function grip(id, open) {
  const t = builtinTemplate(id);
  t.comps.find(c => c.type === 'gear' && c.motorType === 'mg995').servoEnd = open;
  return t;
}
export const blockGripRecipe = ({ open } = BLOCK_GRIP) => grip('block-gear-gripper', open);
export const fusedGripRecipe = ({ open } = FUSED_GRIP) => grip('fused-gear-gripper', open);

// 原位左爪尖相對於主動輪心的向量。兩側等齒數，水平淨距扣掉兩個圓頭半徑。
export function gearGripGap(fused, degrees) {
  const { comps } = fused ? fusedGripRecipe() : blockGripRecipe();
  const [left, right] = comps.filter(c => c.type === 'gear');
  const arm = comps.find(c => fused ? c.fusedWith === left.id : c.p2?.id === left.holes[0].id);
  const tip = fused ? jawCenterline([arm.p1, arm.p2, arm.p3], arm.jawTurnSign, arm.jawTipLength).at(-1) : arm.p3;
  const a = degrees * Math.PI / 180;
  const inward = (tip.x - left.p1.x) * Math.cos(a) - (tip.y - left.p1.y) * Math.sin(a);
  return right.p1.x - left.p1.x - 2 * inward - arm.stock.widthMm;
}

export function rackLiftRecipe({ stroke } = RACK_LIFT) {
  const t = builtinTemplate('rack-lift');
  // 每次兩端各增加一齒（4π，取到 0.1 mm），使齒相位與導銷相對位置幾乎不變。
  const steps = (stroke - RACK_LIFT.stroke) / 21;
  const rack = t.comps.find(c => c.type === 'rack');
  t.params[rack.lenParam] += 25.2 * steps;
  rack.slot.length += 25 * steps;
  // 主孔 endB 隨桿長定位，副孔用絕對座標，保持原孔距 9.75 mm。
  rack.holes.find(h => h.id === 'LiftOutputB').u += 12.6 * steps;
  return t;
}

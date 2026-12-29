/** 我的機器人的控制板與電池（robot.space.boards）→ 3D 薄板：固定在所鎖的那片板上，跟著它的姿態。總高沒量過，只畫電路板本身。 */
export const PCB_MM = 1.6, STANDOFF_MM = 8;
const stand = b => b.stand || (/^(drive|blockly|arm|sorter|r2)$/.test(b.id) ? 20 : STANDOFF_MM);   // 下面還有 D1 R32（board-stack.js 的 standOf）
export function boardBoxes(parts, boards) {
  return (boards || []).flatMap(b => {
    const part = parts.find(p => p.partId === b.part), m = part?.pose.matrix; if (!m) return [];
    if (b.side) {   // 立板外側：板面朝外，寬沿車長、高往上。座標以前橫板第一點為原點
      const col = i => ({ x: m[4 * i], y: m[4 * i + 1], z: m[4 * i + 2] }), p = [b.x + b.w / 2, b.side * (107.5 + stand(b) + PCB_MM / 2) + 0.4, b.z], n = col(1);
      const [cx, cy, cz] = [0, 1, 2].map(i => m[i] * p[0] + m[4 + i] * p[1] + m[8 + i] * p[2] + m[12 + i]);
      return [{ center: { x: cx, y: cy, z: cz }, axes: [col(0), col(2), { x: -n.x, y: -n.y, z: -n.z }], size: { x: b.w, y: b.h, z: PCB_MM }, moduleId: part.moduleId, board: b.id, at: b, ...(b.guess ? { ghost: true } : {}) }];
    }
    const x = b.x + b.w / 2, y = b.y + b.h / 2, z = Number.isFinite(b.z) ? b.z + STANDOFF_MM + PCB_MM / 2 : b.under ? -stand(b) - PCB_MM / 2 : part.geometry.thicknessMm + stand(b) + PCB_MM / 2, axis = i => ({ x: m[4 * i], y: m[4 * i + 1], z: m[4 * i + 2] });
    const [cx, cy, cz] = [0, 1, 2].map(i => m[i] * x + m[4 + i] * y + m[8 + i] * z + m[12 + i]);
    return [{ center: { x: cx, y: cy, z: cz }, axes: [axis(0), axis(1), axis(2)], size: { x: b.w, y: b.h, z: PCB_MM }, moduleId: part.moduleId, board: b.id, at: b, ...(b.guess ? { ghost: true } : {}) }];
  });
}

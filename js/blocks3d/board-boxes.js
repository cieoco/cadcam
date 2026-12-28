/** 我的機器人的控制板與電池（robot.space.boards）→ 3D 薄板：固定在所鎖的那片板上，跟著它的姿態。總高沒量過，只畫電路板本身。 */
export const PCB_MM = 1.6, STANDOFF_MM = 8;
export function boardBoxes(parts, boards) {
  return (boards || []).flatMap(b => {
    const part = parts.find(p => p.partId === b.part), m = part?.pose.matrix; if (!m) return [];
    const x = b.x + b.w / 2, y = b.y + b.h / 2, z = b.under ? -STANDOFF_MM - PCB_MM / 2 : part.geometry.thicknessMm + STANDOFF_MM + PCB_MM / 2, axis = i => ({ x: m[4 * i], y: m[4 * i + 1], z: m[4 * i + 2] });
    const [cx, cy, cz] = [0, 1, 2].map(i => m[i] * x + m[4 + i] * y + m[8 + i] * z + m[12 + i]);
    return [{ center: { x: cx, y: cy, z: cz }, axes: [axis(0), axis(1), axis(2)], size: { x: b.w, y: b.h, z: PCB_MM }, moduleId: part.moduleId, board: b.id }];
  });
}

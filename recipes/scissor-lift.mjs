/**
 * 標準 8 mm 積木範例配方：MG995 雙層剪刀式垂直升降機構（單舵機＋滑塊驅動雙層 X 剪刀臂）
 *
 * 結構配置與受力路徑（單模組、MG995 −65°～+65° 驅動、DOF＝1、垂直倍增行程 88.3 mm、頂端零水平偏移）：
 * 1. `固定底座板`（26×11 標準板＝205×93 mm）：
 *    - 左側 [6,6]（(40, 40)）背面安裝 MG995 舵機，正面直驅 4 孔三列輸出板曲柄（r＝24 mm）與 10 孔拉桿（L＝72 mm）。
 *    - 中段 [11,6]（(80, 40)）與 [20,6]（(152, 40)）鎖固水平直線滑軌，推動底部活動端 B0 在 x∈[89.5, 133.0] mm 水平往返（43.5 mm）。
 *    - 右側 [23,6]（(176, 40)）為剪刀臂固定樞軸 A0。
 * 2. `雙層 X 型剪刀臂`（4 支 13 孔標準直桿，每支長 96 mm，中點第 7 孔為剪刀交叉轉軸）：
 *    - 剪刀夾角隨舵機在 25.7°～63.4° 平穩開合（遠離平貼死點），將 43.5 mm 水平推距倍增為 88.3 mm 純垂直舉升（H＝83.4 → 171.7 mm）。
 *    - 右上頂端樞軸 A2 全程保持在 x＝176.00 mm 正上方（0.000 mm 水平偏移），與左側頂點 B2 全程等高。
 *
 * 誠實界限（重要施工說明）：
 * - 固定座板、MG995 曲柄、傳動連桿與 4 支剪刀直桿均輸出 8 mm 標準板材 SVG／DXF（僅開必要連接與馬達孔）；
 * - 底部滑軌與滑塊為幾何導軌示範，頂部置物台面需另配滑槽承接 B2 端水平伸縮；實物間隙、摩擦力與高舉重心承載尚未實測。
 */
const A0 = { x: 176, y: 40 };
const B0 = { x: 107.882251, y: 40 };
const H1 = Math.sqrt(96 * 96 - (A0.x - B0.x) ** 2); // 67.646138
const DEG = 180 / Math.PI;
const angRightUp = Math.atan2(H1, A0.x - B0.x) * DEG;   // +44.80°
const angLeftUp = 180 - angRightUp;                      // +135.20°

export default {
  name: '標準積木：MG995 雙層剪刀式垂直升降機構',
  thicknessMm: 3,
  sampleAngles: [-65, -35, 0, 35, 65],
  designs: {
    剪刀升降台: {
      parts: [
        { id: '座板', kind: 'plate', cols: 26, rows: 11, ground: true, color: '#475569', name: '剪刀升降固定座板' },
        { id: '曲柄', kind: 'bar', holes: 4, origin: { x: 40, y: 40 }, angleDeg: 90, color: '#e74c3c', name: 'MG995 驅動曲柄（24 mm）' },
        { id: '拉桿', kind: 'bar', holes: 10, origin: { x: 40, y: 64 }, color: '#3b82f6', name: '滑塊傳動拉桿（72 mm）' },
        {
          id: '滑塊',
          kind: 'slider',
          m1: { on: '座板', hole: [11, 6] },
          m2: { on: '座板', hole: [20, 6] },
          railOffset: 8,
          carriageLen: 24,
          p3: { x: B0.x, y: B0.y },
          color: '#10b981',
          name: '底部驅動滑塊'
        },
        { id: '下剪左', kind: 'bar', holes: 13, origin: B0, angleDeg: angRightUp, color: '#f59e0b', name: '下層剪刀臂 A（96 mm）' },
        { id: '下剪右', kind: 'bar', holes: 13, origin: A0, angleDeg: angLeftUp, color: '#eab308', name: '下層剪刀臂 B（96 mm）' },
        { id: '上剪左', kind: 'bar', holes: 13, origin: { x: B0.x, y: B0.y + H1 }, angleDeg: angRightUp, color: '#22c55e', name: '上層剪刀臂 A（96 mm）' },
        { id: '上剪右', kind: 'bar', holes: 13, origin: { x: A0.x, y: A0.y + H1 }, angleDeg: angLeftUp, color: '#14b8a6', name: '上層剪刀臂 B（96 mm）' }
      ],
      motors: [
        { id: 'M1', motorType: 'mg995', on: '座板', hole: [6, 6], face: 'back', orientation: 'horizontal', angleDeg: 0, reversed: true, servo: [-65, 65], drives: '曲柄', driveEnd: 'p1', outputPlate: true }
      ],
      pins: [
        ['曲柄', 4, '拉桿', 1],
        ['拉桿', 10, '滑塊', 'p3'],
        ['滑塊', 'p3', '下剪左', 1],
        ['座板', [23, 6], '下剪右', 1],
        ['下剪左', 7, '下剪右', 7],
        ['下剪右', 13, '上剪左', 1],
        ['下剪左', 13, '上剪右', 1],
        ['上剪左', 7, '上剪右', 7]
      ]
    }
  }
};

/**
 * 標準 8 mm 積木範例配方：曲柄滑塊平推／推料機構（MG995 舵機定點伸縮）
 *
 * 結構配置與受力路徑（單模組、MG995 舵機 −80°～+80° 定點驅動、DOF＝1、純水平 63.0 mm 直線推料行程）：
 * 1. `固定底座板`（26×13 標準板＝205×109 mm，平放 XY 平面）：
 *    - 左側 [8,6]（(56, 40)）背面穿板安裝 MG995 舵機，正面直驅 5 孔三列輸出板曲柄（r＝32 mm，初始 90° 朝上）。
 *    - 右側 [13,6]（(96, 40)）與 [25,6]（(192, 40)）兩孔鎖固水平直線滑軌（總距 96 mm、有效槽長 80 mm）。
 * 2. `MG995 曲柄`（5 孔三列輸出板，r＝32 mm）＋ `傳動推料連桿`（12 孔標準桿，L＝88 mm，L/r＝2.75）：
 *    - MG995 在 −80°～+80° 對稱擺動（各避開死點 10°），透過 88 mm 連桿推動水平滑塊於 x∈[112.3, 175.3] mm 往復滑動，
 *      輸出 63.0 mm 精準可控直線行程，全行程最小傳力角 ≥ 68.7°。
 *
 * 誠實界限（重要施工說明）：
 * - 固定座板、MG995 曲柄與傳動連桿依 8 mm 標準板材輸出 SVG／DXF（僅開實際連接孔、MG995 槽耳孔與滑軌固定孔）；
 * - 滑軌槽與滑塊方塊為幾何導軌示範，實物滑塊配合間隙、摩擦力、承重與推料物件接觸尚未實測。
 */
export default {
  name: '標準積木：MG995 曲柄滑塊推料機構',
  thicknessMm: 3,
  sampleAngles: [-80, -40, 0, 40, 80],
  designs: {
    曲柄滑塊推料: {
      parts: [
        { id: '座板', kind: 'plate', cols: 26, rows: 13, ground: true, color: '#475569', name: '推料機構固定座板' },
        { id: '曲柄', kind: 'bar', holes: 5, origin: { x: 56, y: 40 }, angleDeg: 90, color: '#e74c3c', name: 'MG995 輸出曲柄（32 mm）' },
        { id: '連桿', kind: 'bar', holes: 12, origin: { x: 56, y: 72 }, color: '#3b82f6', name: '傳動推料連桿（88 mm）' },
        {
          id: '滑塊',
          kind: 'slider',
          m1: { on: '座板', hole: [13, 6] },
          m2: { on: '座板', hole: [25, 6] },
          railOffset: 8,
          carriageLen: 32,
          p3: { x: 137.975606, y: 40 },
          color: '#10b981',
          name: '水平直線推料滑塊'
        }
      ],
      motors: [
        { id: 'M1', motorType: 'mg995', on: '座板', hole: [8, 6], face: 'back', orientation: 'horizontal', angleDeg: 0, reversed: true, servo: [-80, 80], drives: '曲柄', driveEnd: 'p1', outputPlate: true }
      ],
      pins: [
        ['曲柄', 5, '連桿', 1],
        ['連桿', 12, '滑塊', 'p3']
      ]
    }
  }
};

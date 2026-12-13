/**
 * 標準 8 mm 積木 3D 組立配方：單舵機停車場升降柵欄（四連桿角度放大＋雙組 M3 榫槽底座）
 *
 * 結構配置與受力路徑（2 模組、5 片 3 mm 雷切板材、1 顆 MG995、DOF＝1、−45°～+42° 驅動 0°～90° 柵欄起降）：
 * 1. `固定底座`（XY 水平面，15×13 標準板＝125×109 mm）：
 *    平放桌面作為穩定底座，頂面以 2 組 M3 榫槽螺母（tab-nut，setCount＝2）承接閘門立柱。
 * 2. `閘門立柱與四連桿`（XZ 垂直面）：
 *    - `閘門立柱板`（13×17 標準板＝109×141 mm）：底部雙組 M3 榫槽鎖固於底座中央；[8,7]（(56, 48)）背面安裝 MG995 舵機（−45°～+42°），[7,14]（(48, 104)）作為柵欄主轉軸。
 *    - `MG995 輸出曲柄`（5 孔三列輸出板，r2＝32 mm，初始 180° 朝左）經 `8 孔傳動連桿`（r3＝56 mm）拉動柵欄配重端短臂（r4＝24 mm，夾角 135°）。
 *    - 連桿傳力角全行程維持 40°～90°（無死點），由單顆 MG995 穩定驅動柵欄 0°（水平放下）↔ 90°（直立全開）標準起降動作。
 *
 * 誠實界限（重要施工說明）：
 * - 底座與立柱採 2 組 M3×12 榫槽螺母實作鎖固，5 片 3 mm 板材全數輸出 SVG／DXF（僅開實體必要孔）；
 * - 雷射切縫未自動補償，組裝前請先以試片核對實際板厚與榫槽鬆緊；
 * - 柵欄臂長向重心、風阻與 MG995 堵轉負載尚未實物驗證。
 */
export default {
  name: '標準積木：單舵機升降柵欄（角度放大四連桿）',
  thicknessMm: 3,
  sampleAngles: [-45, -22, 0, 21, 42],
  designs: {
    固定底座: {
      parts: [
        { id: '底座', kind: 'plate', cols: 15, rows: 13, ground: true, color: '#475569', name: '固定式桌面底座' }
      ]
    },
    閘門立柱: {
      parts: [
        { id: '立柱', kind: 'plate', cols: 13, rows: 17, ground: true, color: '#64748b', name: '閘門立柱支撐板' },
        { id: '曲柄', kind: 'bar', holes: 5, origin: { x: 56, y: 48 }, angleDeg: 180, color: '#e74c3c', name: 'MG995 驅動曲柄（32 mm）' },
        { id: '連桿', kind: 'bar', holes: 8, origin: { x: 24, y: 48 }, angleDeg: 90, color: '#3b82f6', name: '四連桿傳動拉桿（56 mm）' },
        {
          id: '柵欄',
          kind: 'arms',
          arms: [
            { holes: 4, angleDeg: 0 },
            { holes: 20, angleDeg: 225 }
          ],
          origin: { x: 48, y: 104 },
          angleDeg: 180,
          color: '#f59e0b',
          name: '升降柵欄橫桿（152 mm）'
        }
      ],
      motors: [
        { id: 'M1', motorType: 'mg995', on: '立柱', hole: [8, 7], face: 'back', orientation: 'horizontal', angleDeg: 0, reversed: false, servo: [-45, 42], drives: '曲柄', driveEnd: 'p1', outputPlate: true }
      ],
      pins: [
        ['立柱', [7, 14], '柵欄', 'center'],
        ['曲柄', 5, '連桿', 1],
        ['連桿', 8, '柵欄', 'arm1:4']
      ]
    }
  },
  assembly: [
    { place: '固定底座', as: '桌面底座', plane: 'xy' },
    { place: '閘門立柱', as: '立柱機構', plane: 'xz' },
    {
      mate: '立柱機構',
      to: '桌面底座',
      hostPart: '固定式桌面底座',
      childPart: '閘門立柱支撐板',
      relations: [
        { kind: 'mate', host: 'top', child: 'back', offsetMm: 0 },
        { kind: 'center', host: ['left', 'right'], child: ['left', 'right'], offsetMm: 0 },
        { kind: 'center', host: ['front', 'back'], child: ['top', 'bottom'], offsetMm: 0 }
      ],
      fastener: { kind: 'tab-nut', setCount: 2 }
    }
  ]
};

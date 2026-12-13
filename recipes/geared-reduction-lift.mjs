/**
 * 標準 8 mm 積木 3D 組立配方：2:1 齒輪減速高扭力舉臂（12T → 24T 標準積木齒輪，3D 立座版）
 *
 * 結構配置與受力路徑（2 模組、5 片 3 mm 雷切板材、1 顆 MG995、DOF＝1、2:1 減速增扭）：
 * 1. `固定底座`（XY 水平面，19×13 標準板＝157×109 mm）：
 *    平放桌面作為穩定底座，頂面以 2 組 M3 榫槽螺母（tab-nut，setCount＝2）鎖固減速舉臂立座板。
 * 2. `減速舉臂立座`（XZ 垂直面）：
 *    - `減速舉臂垂直座板`（19×18 標準板＝157×149 mm）：底部雙組 M3 榫槽鎖固於底座中央；
 *      左側 [5,12]（(32, 88)）與右側 [14,12]（(104, 88)）相距剛好 72.0 mm（＝9 格＝12 齒 R24＋24 齒 R48 節圓半徑和）。
 *    - 左側背面穿板固定 MG995 舵機（−85°～+85°，總擺角 170°），正面直驅 `12 齒主動小齒輪`（0 外孔純軸心），
 *      外嚙合右側 `24 齒標準大齒輪`（固定 8 mm 腹板孔陣、預設只開實體用孔），形成精確 **2:1 減速增扭**（輸出擺角 85°、理論扭力×2）。
 *    - `減速高扭力舉臂鏟斗`（一體式 120° 彎臂：主臂 96 mm＋前端鏟斗 40 mm）以雙 M3 插銷對鎖於 24 齒標準孔位 `(16,0)` 與 `(32,0)`（鎖固力臂 16 mm）：
 *      舵機從 +85° 轉至 −85° 時，舉臂由 −42.5° 舉升至 +42.5°（肘部垂直舉升 151.3 mm、鏟斗尖端舉升 178.4 mm，全程避開底座與 12 齒主動輪）。
 *
 * 誠實界限（重要施工說明）：
 * - 底座與立座為 2 組 M3×12 榫槽螺母實作鎖固，5 片 3 mm 板材全數輸出 SVG／DXF（僅開實體必要孔）；
 * - 雷射切縫、齒側間隙（backlash）、實際負載重心傾覆力矩與舵機堵轉電流尚未實物驗證，重載使用時建議於底座左側加配重或鎖固桌面。
 */
export default {
  name: '標準積木：2:1 齒輪減速高扭力舉臂（12T→24T）',
  thicknessMm: 3,
  sampleAngles: [-85, -45, 0, 45, 85],
  designs: {
    固定底座: {
      parts: [
        { id: '底座', kind: 'plate', cols: 19, rows: 13, ground: true, color: '#475569', name: '固定式桌面底座' }
      ]
    },
    減速舉臂立座: {
      parts: [
        { id: '座板', kind: 'plate', cols: 19, rows: 18, ground: true, color: '#64748b', name: '減速舉臂垂直座板' },
        { id: '主動小輪', kind: 'gear', on: '座板', hole: [5, 12], teeth: 12, module: 4, phase: 0, color: '#e74c3c', name: '12 齒主動小齒輪（MG995）' },
        { id: '從動大輪', kind: 'gear', on: '座板', hole: [14, 12], mesh: '主動小輪', teeth: 24, module: 4, phase: 0, color: '#3b82f6', name: '24 齒標準減速大齒輪（2:1）' },
        {
          id: '舉臂',
          kind: 'arms',
          arms: [
            { holes: 12, angleDeg: 0 },
            { holes: 5, angleDeg: 240 }
          ],
          origin: { x: 216, y: 88 },
          angleDeg: 180,
          color: '#f59e0b',
          name: '高扭力舉臂鏟斗（96+40 mm）'
        }
      ],
      motors: [
        { id: 'M1', motorType: 'mg995', on: '座板', hole: [5, 12], face: 'back', orientation: 'vertical', angleDeg: 0, servo: [-85, 85], drives: '主動小輪' }
      ],
      pins: [
        ['從動大輪', [16, 0], '舉臂', 'arm1:12'],
        ['從動大輪', [32, 0], '舉臂', 'arm1:10']
      ]
    }
  },
  assembly: [
    { place: '固定底座', as: '桌面底座', plane: 'xy' },
    { place: '減速舉臂立座', as: '減速舉臂', plane: 'xz' },
    {
      mate: '減速舉臂',
      to: '桌面底座',
      hostPart: '固定式桌面底座',
      childPart: '減速舉臂垂直座板',
      relations: [
        { kind: 'mate', host: 'top', child: 'back', offsetMm: 0 },
        { kind: 'center', host: ['left', 'right'], child: ['left', 'right'], offsetMm: 0 },
        { kind: 'center', host: ['front', 'back'], child: ['top', 'bottom'], offsetMm: 0 }
      ],
      fastener: { kind: 'tab-nut', setCount: 2 }
    }
  ]
};

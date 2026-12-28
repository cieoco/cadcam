/**
 * 標準 8 mm 積木 3D 組立配方：2:1 齒輪減速高扭力舉臂（12T → 24T 標準積木齒輪，3D 立座版）
 *
 * 結構配置與受力路徑（3 模組、6 片 3 mm 雷切板材、1 顆 MG995、DOF＝1、2:1 減速增扭）：
 * 1. `固定底座`（XY 水平面，19×13 標準板＝157×109 mm）：
 *    平放桌面作為穩定底座，頂面以 2 組 M3 榫槽螺母（tab-nut，setCount＝2）鎖固減速舉臂立座板。
 * 2. `減速舉臂立座`（XZ 垂直面）：
 *    - `減速舉臂垂直座板`（19×22 標準板）：底部雙組 M3 榫槽鎖固於底座中央；
 *      左側 [5,16] 與右側 [14,16] 相距 72.0 mm（＝9 格＝12 齒 R24＋24 齒 R48 節圓半徑和）。
 *      座板高度讓末端座板全行程不低於底座底面。
 *    - 左側背面穿板固定 MG995 舵機（−85°～+85°），直驅 12 齒小齒輪，帶 24 齒大齒輪（2:1）。
 *    - `舉臂板`（16×3）以兩支插銷對鎖於大齒輪孔位 `(16,0)` 與 `(32,0)`，舉臂擺動 −42.5°～+42.5°。
 * 3. `末端座板`（9×9 水平）：角碼固定於舉臂板上緣，隨臂轉動；夾爪依接合通則裝在上面。
 *
 * 誠實界限（重要施工說明）：
 * - 底座與立座為 2 組 M3×12 榫槽螺母實作鎖固，6 片 3 mm 板材全數輸出 SVG／DXF（僅開實體必要孔）；
 * - 雷射切縫、齒側間隙（backlash）、實際負載重心傾覆力矩與舵機堵轉電流尚未實物驗證，重載使用時建議於底座左側加配重或鎖固桌面。
 */
const mate = (host, child, offsetMm = 0) => ({ kind: 'mate', host, child, offsetMm });
const center = (host, child, offsetMm = 0) => ({ kind: 'center', host, child, offsetMm });
const x = ['left', 'right'], y = ['front', 'back'], z = ['top', 'bottom'];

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
        { id: '座板', kind: 'plate', cols: 19, rows: 22, ground: true, color: '#64748b', name: '減速舉臂垂直座板' },
        { id: '主動小輪', kind: 'gear', on: '座板', hole: [5, 16], teeth: 12, module: 4, phase: 0, color: '#e74c3c', name: '12 齒主動小齒輪（MG995）' },
        { id: '從動大輪', kind: 'gear', on: '座板', hole: [14, 16], mesh: '主動小輪', teeth: 24, module: 4, phase: 0, color: '#3b82f6', name: '24 齒標準減速大齒輪（2:1）' },
        { id: '臂', kind: 'plate', cols: 16, rows: 3, origin: { x: 120, y: 112 }, color: '#f59e0b', name: '舉臂板' }
      ],
      motors: [
        { id: 'M1', motorType: 'mg995', on: '座板', hole: [5, 16], face: 'back', orientation: 'vertical', angleDeg: 0, servo: [-85, 85], drives: '主動小輪' }
      ],
      pins: [
        ['從動大輪', [16, 0], '臂', [1, 2]],
        ['從動大輪', [32, 0], '臂', [3, 2]]
      ]
    },
    末端座板: { parts: [{ id: '座', kind: 'plate', cols: 9, rows: 9, ground: true, color: '#10b981', name: '末端座板' }] }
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
    },
    { place: '末端座板', as: '末端座', plane: 'xy' },
    { mate: '末端座', to: '減速舉臂', hostPart: '舉臂板', childPart: '末端座板', relations: [mate('back', 'top'), center(z, y), center(x, x, -56)], fastener: { kind: 'bracket' } }
  ]
};

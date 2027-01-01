/**
 * 標準 8 mm 積木 3D 組立配方：雙齒輪對嚙同步夾爪（3D 雙組 M3 榫槽立座版）
 *
 * 結構配置與受力路徑（2 模組、6 片 3 mm 雷切板材、1 顆 MG995、DOF＝1、左右夾指嚴格反向對稱開合）：
 * 1. `固定底座`（XY 水平面，17×13 標準板＝141×109 mm）：
 *    平放桌面作為穩定底座，頂面以 2 組 M3 榫槽螺母（tab-nut，setCount＝2）鎖固齒輪夾爪垂直座板。
 * 2. `齒輪同步夾爪座`（XZ 垂直面）：
 *    - `齒輪夾爪垂直座板`（17×14 標準板＝141×117 mm）：底部雙組 M3 榫槽鎖固於底座中央；
 *      左側 [5,10]（(32, 72)）與右側 [13,10]（(96, 72)）相距剛好 64.0 mm（＝兩組 16 齒／模數 4 齒輪節圓半徑和 32＋32 mm）。
 *    - 左側背面穿板固定 MG995 舵機（−14°～+35°），正面直驅 `主動 16 齒齒輪`，與右側 `從動 16 齒齒輪` 外嚙合產生嚴格 1:1 反向同步轉動（−θ）。
 *    - 兩顆標準 16 齒齒輪共用固定 8 mm 12 孔腹板陣列（預設僅加工實體用到的孔，側欄可切換「全部格孔」），左右各一支一體式 165° 彎臂夾指（基座 16 mm＋夾臂 72 mm）雙孔對鎖於標準孔位 `(-16,±8)`／`(16,±8)`，
 *      隨雙齒輪嚴格對稱開合：夾指末端中心距由 21.4 mm（內緣間距 8.4 mm）展開至 148.8 mm（內緣開口 135.8 mm）。
 *
 * 誠實界限（重要施工說明）：
 * - 底座與立座為 2 組 M3×12 榫槽螺母實作鎖固，6 片 3 mm 板材全數輸出 SVG／DXF（僅開實體必要孔）；
 * - 雷射切縫、齒側間隙（backlash）、物件接觸與夾持力尚未實物測試，雷切前建議先試切對嚙齒輪確認嚙合鬆緊。
 */
const rad = d => d * Math.PI / 180;
export const GEARED_DUAL = Object.freeze({ arm: 9, open: 35 });
// 左爪從輪心偏左 16、偏上 8 mm 處向內斜 15°。右爪鏡射，兩個圓頭合計扣掉 13 mm。
const tip = ({ arm }) => [arm * 8 * Math.sin(rad(15)) - 16, 8 + arm * 8 * Math.cos(rad(15))];
export const gearedDualReach = v => Math.hypot(...tip(v));
export function gearedDualGap(v, deg) {
  const [x, y] = tip(v);
  return 64 - 2 * (x * Math.cos(rad(deg)) - y * Math.sin(rad(deg))) - 13;
}
/** arm 是上方固定孔到爪尖的格數。下方固定孔不移動，閉合端沿用原配方。 */
export function gearedDualRecipe({ arm, open } = GEARED_DUAL) {
  return {
    name: '標準積木：雙齒輪對嚙同步夾爪（3D 立座版）',
    thicknessMm: 3,
    sampleAngles: [-14, 0, Math.round(open / 2), open],
    designs: {
      固定底座: {
        parts: [
          { id: '底座', kind: 'plate', cols: 17, rows: 13, ground: true, color: '#475569', name: '固定式桌面底座' }
        ]
      },
      齒輪同步夾爪座: {
        parts: [
          { id: '座板', kind: 'plate', cols: 17, rows: 14, ground: true, color: '#64748b', name: '齒輪夾爪垂直座板' },
          { id: '主動輪', kind: 'gear', on: '座板', hole: [5, 10], teeth: 16, module: 4, phase: 0, color: '#e74c3c', name: '主動 16 齒齒輪（左）' },
          { id: '從動輪', kind: 'gear', on: '座板', hole: [13, 10], mesh: '主動輪', teeth: 16, module: 4, phase: 0, color: '#3b82f6', name: '從動 16 齒齒輪（右）' },
          {
            id: '左夾指',
            kind: 'arms',
            arms: [
              { holes: 2, angleDeg: 0 },
              { holes: arm, angleDeg: 165 }
            ],
            origin: { x: 16, y: 80 },
            angleDeg: 270,
            color: '#22c55e',
            name: `左側同步夾指（${arm * 8} mm）`
          },
          {
            id: '右夾指',
            kind: 'arms',
            arms: [
              { holes: 2, angleDeg: 0 },
              { holes: arm, angleDeg: 195 }
            ],
            origin: { x: 112, y: 80 },
            angleDeg: 270,
            color: '#10b981',
            name: `右側同步夾指（${arm * 8} mm）`
          }
        ],
        motors: [
          { id: 'M1', motorType: 'mg995', on: '座板', hole: [5, 10], face: 'back', orientation: 'vertical', angleDeg: 0, servo: [-14, open], drives: '主動輪' }
        ],
        pins: [
          ['主動輪', [-16, 8], '左夾指', 'center'],
          ['主動輪', [-16, -8], '左夾指', 'arm1:2'],
          ['從動輪', [16, 8], '右夾指', 'center'],
          ['從動輪', [16, -8], '右夾指', 'arm1:2']
        ]
      }
    },
    assembly: [
      { place: '固定底座', as: '桌面底座', plane: 'xy' },
      { place: '齒輪同步夾爪座', as: '齒輪夾爪', plane: 'xz' },
      {
        mate: '齒輪夾爪',
        to: '桌面底座',
        hostPart: '固定式桌面底座',
        childPart: '齒輪夾爪垂直座板',
        relations: [
          { kind: 'mate', host: 'top', child: 'back', offsetMm: 0 },
          { kind: 'center', host: ['left', 'right'], child: ['left', 'right'], offsetMm: 0 },
          { kind: 'center', host: ['front', 'back'], child: ['top', 'bottom'], offsetMm: 0 }
        ],
        fastener: { kind: 'tab-nut', setCount: 2 }
      }
    ]
  };
}

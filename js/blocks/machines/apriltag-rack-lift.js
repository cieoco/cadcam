/**
 * 標準 8 mm 積木 3D 組立配方：AprilTag 齒輪齒條垂直升降標靶架（MG995＋導槽齒條＋雙組 M3 榫槽底座）
 *
 * 結構配置與受力路徑（3 模組、5 片 3 mm 雷切板材、1 顆 MG995、DOF＝1、純垂直零水平偏移）：
 * 1. `固定底座`（XY 水平面，15×13 標準板＝125×109 mm）：
 *    平放桌面作為穩定底座，頂面承接垂直升降立塔的雙組 M3 榫槽鎖固（tab-nut，setCount＝2）。
 * 2. `垂直升降立塔`（XZ 垂直面，13×20 標準板＝109×157 mm）：
 *    - 底部以 2 組 M3 榫槽螺母（tab-nut）牢牢鎖固於固定底座中央，防止前後傾倒。
 *    - 背面於 [5,15]（(32, 112)）穿板安裝 MG995 舵機（−60°～+60°），正面直驅 16 齒／模數 4 小齒輪（R＝32 mm）。
 *    - 右側垂直齒條（axisDeg＝90°、長度 136 mm、內建 108×5 mm 導軌長槽）與小齒輪純滾動嚙合，
 *      長槽套在立塔 [11,13] 與 [11,17] 兩支相距 32 mm 的固定導銷上，限制純垂直直線運動（行程 67.0 mm，0.000 mm 水平漂移）。
 * 3. `標靶背板`（XZ 垂直面，11×11 方形標準板＝93×93 mm）：
 *    - 正面留 2 mm M3 隔圈間隙貼齊齒條頂端非齒區，以 [6,1] 鎖固插銷（selection.pin，對齊齒條 RackTopA）與 [6,2] 防旋轉對鎖孔（對齊齒條 RackTopB，距 8 mm）
 *      雙孔 M3 鎖固於齒條上端，隨齒條純垂直升降供 AMB82 二軸雲台做不同高度之 AprilTag 視覺測試。
 *
 * 誠實界限（重要施工說明）：
 * - 底座與立塔為 2 組 M3×12 榫槽螺母實作鎖固，齒條與標靶背板為雙孔 M3 對鎖（主孔由 3D 選面插銷定位，副孔已預開防轉）；
 * - 雷射切縫、齒側間隙（backlash）與導銷／長槽實物滑動摩擦未模擬，雷切前建議先試切小齒輪與短齒條確認鬆緊；
 * - 標靶紙面貼附方式與 MG995 長時間負載承重尚未實物測試。
 */
export const TAG_LIFT = Object.freeze({ stroke: 67 });

export function tagLiftRecipe({ stroke } = TAG_LIFT) {
  const delta = stroke - TAG_LIFT.stroke;
  const angle = delta === 0 ? 60 : stroke * 90 / (32 * Math.PI);
  return {
    name: '標準積木：AprilTag 齒輪齒條垂直升降標靶架',
    thicknessMm: 3,
    sampleAngles: [-angle, -angle / 2, 0, angle / 2, angle],
    designs: {
      固定底座: {
        parts: [
          { id: '底座', kind: 'plate', cols: 15, rows: 13, ground: true, color: '#475569', name: '固定式桌面底座' }
        ]
      },
      垂直升降立塔: {
        parts: [
          { id: '立塔', kind: 'plate', cols: 13, rows: 20, ground: true, color: '#64748b', name: '垂直升降立塔板' },
          { id: '小齒輪', kind: 'gear', on: '立塔', hole: [5, 15], teeth: 16, module: 4, pinRadius: 16, color: '#e74c3c', name: '16齒驅動小齒輪' },
          {
            id: '齒條',
            kind: 'rack',
            pinion: '小齒輪',
            length: 136 + delta,
            axisDeg: 90,
            sign: 1,
            bodyHeight: 22,
            slot: { length: 108 + delta, width: 5, offset: 0 },
            framePins: [
              { on: '立塔', hole: [11, 13] },
              { on: '立塔', hole: [11, 17] }
            ],
            rackHoles: [
              { id: 'RackTopA', u: 64 + delta / 2, v: -16, diameter: 3.2 },
              { id: 'RackTopB', u: 72 + delta / 2, v: -16, diameter: 3.2 }
            ],
            color: '#0ea5e9',
            name: '垂直導槽升降齒條'
          }
        ],
        motors: [
          { id: 'M1', motorType: 'mg995', on: '立塔', hole: [5, 15], face: 'back', orientation: 'vertical', angleDeg: 0, servo: [-angle, angle], drives: '小齒輪' }
        ]
      },
      標靶背板: {
        parts: [
          { id: '背板', kind: 'plate', cols: 11, rows: 11, ground: true, manufacturedHoles: [[6, 2]], color: '#22c55e', name: 'AprilTag 標靶背板' }
        ]
      }
    },
    assembly: [
      { place: '固定底座', as: '桌面底座', plane: 'xy' },
      { place: '垂直升降立塔', as: '升降立塔', plane: 'xz' },
      {
        mate: '升降立塔',
        to: '桌面底座',
        hostPart: '固定式桌面底座',
        childPart: '垂直升降立塔板',
        relations: [
          { kind: 'mate', host: 'top', child: 'back', offsetMm: 0 },
          { kind: 'center', host: ['left', 'right'], child: ['left', 'right'], offsetMm: 0 },
          { kind: 'center', host: ['front', 'back'], child: ['top', 'bottom'], offsetMm: 0 }
        ],
        fastener: { kind: 'tab-nut', setCount: 2 }
      },
      { place: '標靶背板', as: '標靶板', plane: 'xz' },
      {
        mate: '標靶板',
        to: '升降立塔',
        hostPart: '垂直導槽升降齒條',
        childPart: 'AprilTag 標靶背板',
        hostFace: 'top',
        childFace: 'bottom',
        gap: 2,
        fastener: { kind: 'pin', hostHole: 'RackTopA', childHole: [6, 1], diameterMm: 3, locked: true }
      }
    ]
  };
}

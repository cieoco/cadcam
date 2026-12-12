/**
 * 標準 8 mm 積木 3D 組立配方：VEX IQ Flex 底盤立塔前叉舉升車
 *
 * 來源對照與板材化改製說明：
 * - 參考 VEX IQ Flex（228-4444-300，2018–19 Next Level Hero Bot）車架與高塔前叉配置：
 *   原機為四輪差速底盤、雙側垂直立塔、12:60 齒輪驅動高塔平行四連桿前叉與頂部吊掛鉤。
 * - 本範例示範 8 mm 標準積木「多模組 3D 直交組立＋可動機構」：
 *   1. `車架底板`（水平 XY 平面，18×12 標準座板）承接左右雙側直立塔板；
 *   2. `主前叉塔` 與 `對稱副塔`（垂直 XZ 平面，15×14 側框高塔板）各自以 2 組 M3 榫槽螺母（tab-nut）
 *      直交鎖固於底板頂面，自動在底板生成對接榫孔、在雙側塔板底緣生成公榫；
 *   3. 主高塔上搭載單顆 MG995 舵機（−25°～+40°）驅動雙 12 孔平行臂與 L 型前叉臂，
 *      於 3D 組立中直接驅動前叉平穩升降，並經全行程 3D 實體干涉核對確認不碰撞底盤與副塔。
 * - 原機四輪傳動、12:60 齒輪箱、頂部獨立掛鉤結構與實物負載／重心翻覆未納入模擬。
 */
export default {
  name: '標準積木：VEX IQ Flex 3D 底盤立塔前叉車',
  thicknessMm: 3,
  sampleAngles: [-25, -15, 0, 15, 30, 40],
  designs: {
    車架底板: {
      parts: [
        { id: '底板', kind: 'plate', cols: 18, rows: 12, ground: true, color: '#64748b', name: '水平車架底板' }
      ]
    },
    副支撐側板: {
      parts: [
        { id: '副板', kind: 'plate', cols: 15, rows: 14, ground: true, color: '#94a3b8', name: '對稱副支撐立板' }
      ]
    },
    前叉舉升塔: {
      parts: [
        { id: '高塔', kind: 'plate', cols: 15, rows: 14, ground: true, name: '主高塔馬達立板' },
        { id: '下臂', kind: 'bar', holes: 12, angleDeg: 0, color: '#e67e22', name: '下平行驅動臂' },
        { id: '上臂', kind: 'bar', holes: 12, angleDeg: 0, color: '#3498db', name: '上平行從動臂' },
        {
          id: '前叉',
          kind: 'arms',
          arms: [
            { holes: 6, angleDeg: 0 },
            { holes: 8, angleDeg: 270 }
          ],
          angleDeg: 90,
          color: '#2ecc71',
          name: 'L型水平前叉'
        }
      ],
      motors: [
        { id: '馬達', motorType: 'mg995', on: '高塔', hole: [12, 9], face: 'back', angleDeg: 180, servo: [-25, 40], drives: '下臂', outputPlate: true }
      ],
      pins: [
        ['高塔', [12, 13], '上臂', 1],
        ['下臂', 12, '前叉', 'center'],
        ['上臂', 12, '前叉', 'arm1:4', { branch: 1 }]
      ]
    }
  },
  assembly: [
    { place: '車架底板', as: '車架底盤', plane: 'xy' },
    { place: '前叉舉升塔', as: '主前叉塔', plane: 'xz' },
    {
      mate: '主前叉塔',
      to: '車架底盤',
      relations: [
        { kind: 'mate', host: 'top', child: 'back', offsetMm: 0 },
        { kind: 'flush', host: 'front', child: 'bottom', offsetMm: -12 },
        { kind: 'center', host: ['left', 'right'], child: ['left', 'right'], offsetMm: 0 }
      ],
      fastener: { kind: 'tab-nut', setCount: 2 }
    },
    { place: '副支撐側板', as: '對稱副塔', plane: 'xz' },
    {
      mate: '對稱副塔',
      to: '車架底盤',
      relations: [
        { kind: 'mate', host: 'top', child: 'back', offsetMm: 0 },
        { kind: 'flush', host: 'back', child: 'top', offsetMm: -12 },
        { kind: 'center', host: ['left', 'right'], child: ['left', 'right'], offsetMm: 0 }
      ],
      fastener: { kind: 'tab-nut', setCount: 2 }
    }
  ]
};

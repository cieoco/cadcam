/**
 * 標準 8 mm 積木 3D 組立配方：四輪外包立板雙層 TT 底盤（Four-Wheel Box Chassis）
 *
 * 結構設計重點（4 模組、2 套共用設計、8 件輸出、4 顆真實 TT 馬達 M1～M4、DOF＝4）：
 * 1. **左右立板外包上下板（解決真實 TT 馬達軸長問題）**：
 *    - 傳統上下板往外突出會擋住 Ø65 mm 輪子，讓實物僅約 8 mm 長的 TT 輸出軸接不到輪轂；
 *    - 本範例將左右 `外包側板`（XZ，25×7＝205×61 mm）置於最外側，上下各突出 8 mm 包夾 `下底板` 與 `上頂板`（XY，25×18＝205×149 mm），
 *      使 TT 輸出軸只需穿過單片 3 mm 側板即可直接套上 Ø65×15 mm 輪子，外側完全無板材凸出遮擋。
 * 2. **四邊全鎖 M3 榫槽封閉箱體**：
 *    - 上下板兩側長出公榫橫向插進左右側板母槽，四條接縫各以 2 組 M3 榫槽螺母（`tab-nut`＋`peers`，共 8 組）互鎖成封閉箱體，
 *      徹底消除單層倒吊側板外八變形；且上頂板頂面完全平整無凸出螺絲頭，方便直接承載高塔、機械臂或感測器。
 * 3. **4 顆 TT 馬達藏於雙層箱內、160 mm 長軸距**：
 *    - 左右側板內側各裝 2 顆 TT 馬達（孔位 `[3,4]` 與 `[23,4]`，前後相對朝內躺平完全收納於上下板 39 mm 箱體內），
 *      中央保留約 60 mm 空間供電池盒與走線配置。
 *
 * 誠實界限：
 * - M1～M4 僅模擬四顆 TT 輪子原地旋轉，尚未模擬車體地面行進與輪胎摩擦；
 * - 雷射切縫、TT 雙扁軸鬆緊度、M3 螺絲頭實物干涉與載重強度須實切試裝確認。
 */
const mate = (host, child, offsetMm = 0) => ({ kind: 'mate', host, child, offsetMm });
const flush = (host, child, offsetMm = 0) => ({ kind: 'flush', host, child, offsetMm });
const center = (host, child, offsetMm = 0) => ({ kind: 'center', host, child, offsetMm });
const x = ['left', 'right'];

export default {
  name: '標準積木：四輪外包立板雙層 TT 底盤',
  thicknessMm: 3,
  sampleAngles: [0, 90, 180, 270],
  designs: {
    水平底頂板: {
      parts: [
        { id: '水平板', kind: 'plate', cols: 25, rows: 18, ground: true, color: '#64748b', name: '雙層車架水平板（205×149）' }
      ]
    },
    外包輪架側板: {
      parts: [
        { id: '側板', kind: 'plate', cols: 25, rows: 7, ground: true, color: '#94a3b8', name: '外包 TT 輪架側板（205×61）' },
        { id: '後輪', kind: 'wheel', diameterMm: 65, widthMm: 15, name: '後驅 TT 輪子（Ø65）' },
        { id: '前輪', kind: 'wheel', diameterMm: 65, widthMm: 15, name: '前驅 TT 輪子（Ø65）' }
      ],
      motors: [
        { motorType: 'tt', on: '側板', hole: [3, 4], face: 'back', orientation: 'follow-frame', angleDeg: 0, drives: '後輪' },
        { motorType: 'tt', on: '側板', hole: [23, 4], face: 'back', orientation: 'follow-frame', angleDeg: 180, drives: '前輪' }
      ]
    }
  },
  assembly: [
    { place: '水平底頂板', as: '下底板', plane: 'xy' },
    { place: '外包輪架側板', as: '左側板', plane: 'xz' },
    {
      mate: '左側板',
      to: '下底板',
      hostPart: '雙層車架水平板（205×149）',
      childPart: '外包 TT 輪架側板（205×61）',
      relations: [
        mate('front', 'bottom'),
        flush('bottom', 'back', 8),
        center(x, x)
      ],
      fastener: { kind: 'tab-nut', setCount: 2 }
    },
    { place: '外包輪架側板', as: '右側板', plane: 'xz' },
    {
      mate: '右側板',
      to: '下底板',
      hostPart: '雙層車架水平板（205×149）',
      childPart: '外包 TT 輪架側板（205×61）',
      quarterTurns: 2,
      relations: [
        mate('back', 'bottom'),
        flush('bottom', 'back', 8),
        center(x, x)
      ],
      fastener: { kind: 'tab-nut', setCount: 2 }
    },
    { place: '水平底頂板', as: '上頂板', plane: 'xy' },
    {
      mate: '上頂板',
      to: '左側板',
      hostPart: '外包 TT 輪架側板（205×61）',
      childPart: '雙層車架水平板（205×149）',
      relations: [
        mate('bottom', 'front'),
        flush('front', 'top', -8),
        center(x, x)
      ],
      fastener: {
        kind: 'tab-nut',
        setCount: 2,
        peers: [{ module: '右側板', part: '外包 TT 輪架側板（205×61）', setCount: 2 }]
      }
    }
  ]
};

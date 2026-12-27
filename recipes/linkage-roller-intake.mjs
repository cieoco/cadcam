/**
 * 標準 8 mm 積木配方：MG995 四連桿收放滾輪進料（收集）
 *
 * 結構（2 設計、側視單側板、DOF＝2）：
 * 1. `固定底座`（XY，20×13 孔＝165×109 mm 外框）：以 2 組 M3 榫槽螺母承接進料側板。
 * 2. `進料側板`（XZ，20×11 孔）：[9,6] 背面 MG995 帶 24 mm 曲柄 → 32 mm 連桿 → 滾輪擺臂上方 [1,4] 孔；
 *    擺臂以左下角 [1,1] 為樞軸（側板 [15,6]），[12,2] 背面裝 TT 馬達，直接帶 Ø65 輪子。
 *    舵機 −45°～+45°：滾輪軸由車內（底座邊緣內）收起位置，放到車外，離桌面低於 76 mm。
 *
 * 誠實界限：
 * - 滾筒以一個 TT 輪子代替；76 mm 球徑只是淨空依據，球的接觸與輸送未模擬，不代表符合比賽規則。
 * - 擺臂單側支承（樞軸與連桿為 M3 加隔柱）；剛性、扭力與 TT 軸伸出長度須實物確認。
 */
const P = { x: 112, y: 40 };  // 擺臂樞軸＝側板 [15,6]
const S = { x: 64, y: 40 };   // 舵機軸＝側板 [9,6]
const D = Math.PI / 180;

export default {
  name: '標準積木：連桿收放滾輪進料',
  thicknessMm: 3,
  sampleAngles: [-45, -34, -23, -11, 0, 11, 23, 34, 45],
  designs: {
    固定底座: {
      parts: [
        { id: '底座', kind: 'plate', cols: 20, rows: 13, ground: true, color: '#475569', name: '固定式桌面底座' }
      ]
    },
    進料側板: {
      parts: [
        { id: '側板', kind: 'plate', cols: 20, rows: 11, ground: true, color: '#64748b', name: '進料側板' },
        { id: '曲柄', kind: 'bar', holes: 4, origin: S, angleDeg: -30, color: '#e74c3c', name: 'MG995 收放曲柄（24 mm）' },
        { id: '連桿', kind: 'bar', holes: 5, origin: { x: S.x + 24 * Math.cos(-30 * D), y: S.y + 24 * Math.sin(-30 * D) }, angleDeg: 0, color: '#3b82f6', name: '收放連桿（32 mm）' },
        { id: '擺臂', kind: 'plate', cols: 13, rows: 4, origin: P, angleDeg: 40, zlift: 4, color: '#f59e0b', name: '滾輪擺臂板' },
        { id: '滾輪', kind: 'wheel', diameterMm: 65, widthMm: 15, zlift: 6, name: '進料滾輪（TT 輪子代替滾筒）' }
      ],
      motors: [
        { id: 'M1', motorType: 'mg995', on: '側板', hole: [9, 6], face: 'back', orientation: 'horizontal', angleDeg: 0, servo: [-45, 45], drives: '曲柄', driveEnd: 'p1', outputPlate: true },
        // 擺臂是活動零件，等閉環接好再裝馬達。
        { id: 'M2', afterPins: true, motorType: 'tt', on: '擺臂', hole: [12, 2], face: 'back', orientation: 'follow-frame', angleDeg: 180, drives: '滾輪' }
      ],
      pins: [
        ['側板', [15, 6], '擺臂', [1, 1]],
        ['曲柄', 4, '連桿', 1],
        ['連桿', 5, '擺臂', [1, 4]]
      ]
    }
  },
  assembly: [
    { place: '固定底座', as: '桌面底座', plane: 'xy' },
    { place: '進料側板', as: '進料機構', plane: 'xz' },
    {
      mate: '進料機構',
      to: '桌面底座',
      hostPart: '固定式桌面底座',
      childPart: '進料側板',
      relations: [
        { kind: 'mate', host: 'top', child: 'back', offsetMm: 0 },
        { kind: 'center', host: ['left', 'right'], child: ['left', 'right'], offsetMm: 0 },
        { kind: 'center', host: ['front', 'back'], child: ['top', 'bottom'], offsetMm: 0 }
      ],
      fastener: { kind: 'tab-nut', setCount: 2 }
    }
  ]
};

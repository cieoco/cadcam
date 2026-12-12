/**
 * 標準 8 mm 積木配方：VEX IQ Fling 急回曲柄投球臂（TT 360°）
 *
 * 來源對照與板材化改製說明：
 * - 參考 VEX IQ Fling（2021–22 Pitching In Hero Bot）高塔式投球臂結構：
 *   原機以垂直塔板支撐頂部投擲臂樞軸，下端透過 12:60 齒輪帶動偏心曲柄與拉桿拉下三叉投擲臂，
 *   並搭配橡皮筋儲能與滑齒釋放完成拋射，另附前置滾輪進料機構與四輪底盤。
 * - 本範例抽出單一驅動核心，改製為純 8 mm 標準積木、單顆 TT 馬達 360° 連續旋轉驅動的急回曲柄搖桿投球臂：
 *   10×16 垂直高塔座板（頂部 [4,15] 為投擲臂樞軸、下部 [4,6] 安裝 TT 馬達與 5 孔連續曲柄）、
 *   10 孔傳動拉桿，以及一體式三叉投球臂（10 孔主臂＋9 孔下支撐臂＋7 孔前翹球托，夾角 60°／145°）。
 * - 幾何形成典型急回特性（慢速下壓蓄力約 213°、快速上拋回程約 147°，急回比約 1.45，投擲擺角約 57.9°、球托垂直行程約 97.5 mm）。
 * - 原機橡皮筋彈力、滑齒瞬間釋放、球體接觸／拋物線彈道、滾輪進料、齒輪箱與底盤均未納入模擬。
 */
export default {
  name: '標準積木：VEX IQ Fling 急回投球臂（TT 360°）',
  thicknessMm: 3,
  sampleAngles: [0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330],
  designs: {
    急回投球臂: {
      parts: [
        { id: '高塔', kind: 'plate', cols: 10, rows: 16, ground: true, name: '高塔馬達座板' },
        { id: '曲柄', kind: 'bar', holes: 5, angleDeg: 180, color: '#e67e22', name: 'TT 偏心曲柄' },
        { id: '拉桿', kind: 'bar', holes: 10, angleDeg: 120, color: '#3498db', name: '曲柄傳動拉桿' },
        {
          id: '投球臂',
          kind: 'arms',
          arms: [
            { holes: 10, angleDeg: 0 },
            { holes: 9, angleDeg: 300 },
            { holes: 7, angleDeg: 145 }
          ],
          angleDeg: -20,
          color: '#2ecc71',
          name: '三叉前翹投球臂'
        }
      ],
      motors: [
        { id: '馬達', motorType: 'tt', on: '高塔', hole: [4, 6], face: 'back', angleDeg: 0, drives: '曲柄', outputPlate: true }
      ],
      pins: [
        ['高塔', [4, 15], '投球臂', 'arm1:10'],
        ['曲柄', 5, '拉桿', 1],
        ['拉桿', 10, '投球臂', 'arm2:9', { branch: 1 }]
      ]
    }
  }
};

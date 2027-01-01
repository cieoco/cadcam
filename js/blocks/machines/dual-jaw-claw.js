/**
 * 標準 8 mm 積木配方：單舵機雙側連桿夾爪（參考 VEX V5 Lift / Claw 雙側對稱開合結構）
 *
 * 來源結構對照（VEX V5 Lift 搭建手冊 Lift_BuildInstructions.pdf 步驟 70–78 夾爪模組）：
 * - 單一動力同時帶動左右對稱雙夾指反向開合（原機以對嚙齒輪同步，此處改以單曲柄＋左右雙 7 孔傳動連桿同步）
 *
 * 預設尺寸的板材化改製說明：
 * - 全部採 3 mm 標準 8 mm 孔格板件：17×10 夾爪座板、單顆背面安裝 MG995 舵機（行程 −30°～30°）
 *   與 3 列格孔輸出曲柄、兩支 7 孔傳動連桿（48 mm），以及左右 60° 彎臂夾指。
 * - 開口量測：夾指末端中心距由 −30° 的 21.3 mm 展開至 +30° 的 136.2 mm（行程約 115 mm）；
 *   因曲柄端點沿圓弧微幅左右擺動，兩側行程會略有數 mm 差異（不同於齒輪強制對稱）。
 * - 未模擬物件接觸、夾持力、橡皮筋／止擋塊與實物加工公差。
 */
export const DUAL_JAW = Object.freeze({ link: 6, finger: 8 });

// 兩轉軸相距 80 mm。曲柄銷相對兩軸的位置不同，分別解 24 mm 短臂與連桿的夾角。
export function dualJawGap({ link, finger }, deg) {
  const a = deg * Math.PI / 180, y = 24 * Math.sin(a) - 32;
  const inward = side => {
    const x = 40 + side * 24 * (Math.cos(a) - 1), d = Math.hypot(x, y);
    const bend = Math.acos((d * d + 24 ** 2 - (link * 8) ** 2) / (2 * d * 24));
    return finger * 8 * Math.cos(Math.atan2(y, x) + bend + Math.PI / 3);
  };
  return 80 - inward(1) - inward(-1) - 13;
}

export function dualJawRecipe({ link, finger } = DUAL_JAW) {
  return {
    name: '標準積木：單舵機雙側夾爪',
    thicknessMm: 3,
    sampleAngles: [-30, -20, -10, 0, 10, 20, 30],
    designs: {
      單舵機雙側夾爪: {
        parts: [
          { id: '座板', kind: 'plate', cols: 17, rows: 10, ground: true, name: '夾爪舵機座板' },
          { id: '曲柄', kind: 'bar', holes: 4, angleDeg: 0, color: '#e67e22', name: '中心驅動曲柄' },
          { id: '左連桿', kind: 'bar', holes: link + 1, angleDeg: 120, color: '#3498db', name: '左側傳動連桿' },
          { id: '右連桿', kind: 'bar', holes: link + 1, angleDeg: 60, color: '#2980b9', name: '右側傳動連桿' },
          { id: '左夾指', kind: 'arms', arms: [{ holes: 3, angleDeg: 0 }, { holes: finger, angleDeg: 60 }], angleDeg: 30, color: '#2ecc71', name: '左側彎臂夾指' },
          { id: '右夾指', kind: 'arms', arms: [{ holes: 3, angleDeg: 0 }, { holes: finger, angleDeg: 300 }], angleDeg: 150, color: '#27ae60', name: '右側彎臂夾指' }
        ],
        motors: [
          { id: '舵機', motorType: 'mg995', on: '座板', hole: [6, 5], face: 'back', angleDeg: 180, servo: [-30, 30], drives: '曲柄', outputPlate: true }
        ],
        pins: [
          ['座板', [4, 9], '左夾指', 'center'],
          ['座板', [14, 9], '右夾指', 'center'],
          ['曲柄', 4, '左連桿', 1],
          ['左連桿', link + 1, '左夾指', 'arm1:3', { branch: -1 }],
          ['曲柄', 4, '右連桿', 1],
          ['右連桿', link + 1, '右夾指', 'arm1:3', { branch: 1 }]
        ]
      }
    }
  };
}

/**
 * 標準 8 mm 積木配方：TT 馬達 360° 恐龍步態連桿（參考 VEX IQ V-Rex 步行腿步態用途）
 *
 * 來源對照與板材化改製說明：
 * - 原機 VEX IQ V-Rex（228-4444-752）採雙 60T 齒輪、平行四連桿框架與橡皮筋張力完成雙足步行；
 * - 本範例為 8 mm 標準積木單平面步態試作，改以 1 顆 TT 馬達連續 360° 旋轉搭配 8 mm 整數格曲柄搖桿比例
 *   （曲柄 24 mm、機架固定樞軸偏移 +56/−32 mm、擺桿 56 mm、90° 彎腿上臂 56 mm＋下腿 96 mm），
 *   讓單腿腳底在機身下方畫出「底部逾半圈（約 185°）近似水平著地推進＋上方抬腳約 40 mm 弧形前跨」的 D 型步態軌跡。
 * - 腿抬高一層（zlift 2）：讓出擺桿固定軸的螺絲與螺帽，否則腿轉過來會撞上。
 * - 原機雙足相位、齒輪傳動、橡皮筋與機身平衡未納入；地面接觸、摩擦與實物承重未模擬。
 */
export default {
  name: '標準積木：VEX IQ V-Rex 步態連桿（TT 360°）',
  thicknessMm: 3,
  sampleAngles: [0, 45, 90, 135, 180, 225, 270, 315],
  designs: {
    恐龍步態連桿: {
      parts: [
        { id: '機身', kind: 'plate', cols: 16, rows: 10, ground: true, name: '機身馬達座板' },
        { id: '曲柄', kind: 'bar', holes: 4, angleDeg: 0, color: '#e67e22', name: 'TT 連續曲柄' },
        { id: '擺桿', kind: 'bar', holes: 8, angleDeg: 70, color: '#3498db', name: '腿部支撐擺桿' },
        { id: '恐龍腿', kind: 'arms', arms: [{ holes: 7, angleDeg: 0 }, { holes: 12, angleDeg: 90 }], angleDeg: 200, zlift: 2, color: '#2ecc71', name: '90°恐龍步態腿' }
      ],
      motors: [
        { id: '馬達', motorType: 'tt', on: '機身', hole: [7, 7], face: 'back', angleDeg: 0, drives: '曲柄', outputPlate: true }
      ],
      pins: [
        ['機身', [14, 3], '擺桿', 1],
        ['曲柄', 4, '恐龍腿', 'arm1:7'],
        ['擺桿', 8, '恐龍腿', 'center', { branch: -1 }]
      ]
    }
  }
};

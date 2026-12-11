/**
 * 標準 8 mm 積木配方：高塔平行四連桿升降鏟斗（參考 VEX IQ Linq 鏟球車前懸升降結構）
 *
 * 來源結構對照（VEX IQ Linq 搭建手冊 228-4444-754）：
 * - 上下兩支平行臂各 14 孔（13 孔距＝104 mm）
 * - 塔座上下樞軸與鏟斗末端垂桿孔距皆為 4 孔距（32 mm），垂桿下方延伸 3 孔接水平前鏟臂
 *
 * 板材化改製說明：
 * - 以 3 mm 標準 8 mm 孔格板材與單顆 MG995 舵機（搭配格孔輸出板）直驅下平行臂，
 *   省略原機 12:60 齒輪減速、左右雙側對稱框架與底盤輪組；未驗證實際承重、扭力餘量與實物加工公差。
 */
export default {
  name: '標準積木：VEX IQ Linq 高塔升降鏟斗',
  thicknessMm: 3,
  sampleAngles: [-40, -30, -20, -10, 0, 10, 20, 30, 40],
  designs: {
    高塔升降鏟斗: {
      parts: [
        { id: '塔座', kind: 'plate', cols: 9, rows: 17, ground: true, name: '高塔舵機座板' },
        { id: '下臂', kind: 'bar', holes: 14, angleDeg: 0, color: '#e67e22', name: '下平行驅動臂' },
        { id: '上臂', kind: 'bar', holes: 14, angleDeg: 0, color: '#3498db', name: '上平行從動臂' },
        { id: '鏟斗', kind: 'arms', arms: [{ holes: 7, angleDeg: 0 }, { holes: 8, angleDeg: 270 }], angleDeg: 90, color: '#2ecc71', name: 'L型水平鏟斗' }
      ],
      motors: [
        { id: '舵機', motorType: 'mg995', on: '塔座', hole: [7, 12], face: 'back', angleDeg: 180, servo: [-40, 40], drives: '下臂', outputPlate: true }
      ],
      pins: [
        ['塔座', [7, 16], '上臂', 1],
        ['下臂', 14, '鏟斗', 'arm1:3'],
        ['上臂', 14, '鏟斗', 'arm1:7', { branch: 1 }]
      ]
    }
  }
};

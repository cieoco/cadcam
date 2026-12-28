/**
 * 標準 8 mm 積木配方：六連桿雙平行水平力臂（參考 VEX IQ Armbot IQ 雙段平行力臂結構）
 *
 * 來源結構對照（VEX IQ Armbot IQ 搭建手冊 228-4444-751）：
 * - 原機採雙段平行四連桿（下段肩臂＋上段前臂），使末端夾爪大範圍舉升前伸時仍維持姿態水平。
 * - 原機下段與上段各有獨立馬達與齒輪減速；此處以單一 MG995 舵機耦合成「六連桿雙平行機構」（DOF＝1），
 *   保留兩組串聯平行四連桿（底座→肘部直桿→腕部板），讓零基礎學生一次觀察六剛體七轉軸與長行程水平舉升。
 *
 * 板材化改製說明：
 * - 全部採 3 mm 標準 8 mm 孔格板件（7 片）：12×16 立座板、17 孔下段驅動長臂（格孔輸出板，中孔第 9 孔接肘部）、
 *   9 孔上段平行輔桿、9 孔肘部直桿（中孔第 5 孔接輔桿）、9 孔前臂平行桿，以及前伸水平腕部板；腕部板上緣以角碼固定 9×9 水平「末端座板」供裝夾爪。
 * - 原機旋轉底盤、齒輪減速與末端夾爪馬達未納入；未驗證實物負載扭力餘量與加工公差。
 */
const mate = (host, child, offsetMm = 0) => ({ kind: 'mate', host, child, offsetMm });
const center = (host, child, offsetMm = 0) => ({ kind: 'center', host, child, offsetMm });
const x = ['left', 'right'], y = ['front', 'back'], z = ['top', 'bottom'];

export default {
  name: '標準積木：VEX IQ Armbot 六連桿水平力臂',
  thicknessMm: 3,
  sampleAngles: [-30, -20, -10, 0, 10, 20, 30, 40, 45],
  designs: {
    六連桿水平力臂: {
      parts: [
        { id: '底座', kind: 'plate', cols: 12, rows: 16, ground: true, name: '力臂舵機座板' },
        { id: '驅動長臂', kind: 'bar', holes: 17, angleDeg: 0, color: '#e67e22', name: '下段驅動長臂' },
        { id: '平行輔桿', kind: 'bar', holes: 9, angleDeg: 0, color: '#3498db', name: '上段平行輔桿' },
        { id: '肘部直桿', kind: 'bar', holes: 9, angleDeg: 90, color: '#9b59b6', name: '肘部垂直傳動桿' },
        { id: '前臂桿', kind: 'bar', holes: 9, angleDeg: 0, color: '#2980b9', name: '前臂平行桿' },
        { id: '腕部架', kind: 'plate', cols: 9, rows: 11, origin: { x: 176, y: 80 }, color: '#2ecc71', name: '前伸水平腕部板' }
      ],
      motors: [
        { id: '舵機', motorType: 'mg995', on: '底座', hole: [7, 11], face: 'back', angleDeg: 180, servo: [-30, 45], drives: '驅動長臂', outputPlate: true }
      ],
      pins: [
        ['底座', [7, 15], '平行輔桿', 1],
        ['驅動長臂', 9, '肘部直桿', 1],
        ['平行輔桿', 9, '肘部直桿', 5, { branch: 1 }],
        ['肘部直桿', 9, '前臂桿', 1],
        ['驅動長臂', 17, '腕部架', [1, 1]],
        ['前臂桿', 9, '腕部架', [1, 9], { branch: 1 }]
      ]
    },
    末端座板: { parts: [{ id: '座', kind: 'plate', cols: 9, rows: 9, ground: true, color: '#10b981', name: '末端座板' }] }
  },
  assembly: [
    { place: '六連桿水平力臂', as: '力臂', plane: 'xz' },
    { place: '末端座板', as: '末端座', plane: 'xy' },
    { mate: '末端座', to: '力臂', hostPart: '前伸水平腕部板', childPart: '末端座板', quarterTurns: 2, relations: [mate('front', 'bottom'), center(z, y), center(x, x, -48)], fastener: { kind: 'bracket' } }
  ]
};

/**
 * 25 行標準積木配方：單伺服四連桿撥桿（MG995 標準座板＋三列輸出板＋連桿＋90° 彎桿撥臂）
 */
export default {
  name: '標準積木：單伺服撥桿',
  thicknessMm: 3,
  sampleAngles: [-30, 0, 45],
  designs: {
    單伺服撥桿: {
      parts: [
        { id: '座板', kind: 'plate', cols: 14, rows: 9, ground: true, name: '標準舵機座板' },
        { id: '曲柄', kind: 'bar', holes: 4, angleDeg: 90, color: '#e67e22', name: '輸出曲柄' },
        { id: '連桿', kind: 'bar', holes: 7, color: '#3498db', name: '傳動連桿' },
        { id: '撥桿', kind: 'arms', arms: [{ holes: 5, angleDeg: 0 }, { holes: 6, angleDeg: 270 }], angleDeg: 90, color: '#2ecc71', name: '撥臂彎桿' }
      ],
      motors: [
        { id: '舵機', motorType: 'mg995', on: '座板', hole: [6, 5], face: 'back', angleDeg: 0, servo: [-30, 45], drives: '曲柄', outputPlate: true }
      ],
      pins: [
        ['座板', [12, 5], '撥桿', 'center'],
        ['曲柄', 4, '連桿', 1],
        ['連桿', 7, '撥桿', 'arm1:5', { branch: 1 }]
      ]
    }
  }
};

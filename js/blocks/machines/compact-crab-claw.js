/**
 * 標準 8 mm 積木獨立模組範例：方案 B — 精巧雙齒輪蟹爪（24T 小齒輪直驅 C 型彎臂）
 *
 * 結構配置與動作（1 模組、5 片 3 mm 雷切板材、1 顆 MG995、DOF＝1）：
 * - 參考專案內建「積木夾爪（block-gear-gripper）」的經典「長臂前伸＋前端 138° 內折勾尖」造型，
 *   縮放改搭小巧標準 `24T m=2`（節圓 Ø48 mm、外徑 Ø52 mm，中心距 48 mm）對嚙齒輪與精簡座板（11×13＝85×101 mm）。
 * - 背面水平安裝 1 顆 MG995 舵機（行程 −30°～+12°，對應齒輪外展角 −45°～−3°）直驅左主動輪，
 *   雙齒輪嚴格 1:1 反向同步帶動左右 C 型蟹爪開合，無額外連桿疊加、結構最俐落。
 * - 兩爪以隔套墊高一層（zlift），從動齒輪的軸頭才有空間；直接疊在齒輪上會壓到軸端螺帽。
 * - 開口範圍：末端中心距由 15.2 mm（淨開口 2.2 mm）展開至 153.2 mm（淨開口 140.2 mm）。
 *
 * 誠實界限：
 * - 屬於旋轉式雙指開合（夾角隨開合改變，非平行夾持）；
 * - 僅驗證幾何、全行程無分支翻轉、3D 材料干涉與 SVG／DXF 輸出；雷切公差、齒隙與夾持力待實測。
 */
const PHASE_DEG = -15, PR = PHASE_DEG * Math.PI / 180, PC = Math.cos(PR), PS = Math.sin(PR), rad = d => d * Math.PI / 180;
export const CRAB_CLAW = Object.freeze({ arm: 11, open: 30 });
/** 舵機在 deg 時兩爪尖的淨開口。兩齒輪相距 48 mm，爪寬 13 mm，勾尖 32 mm、內折 42°。 */
export const crabClawGap = ({ arm }, deg) => 2 * (24 - (arm * 8 - 16) * Math.sin(rad(PHASE_DEG + deg)) - 32 * Math.sin(rad(PHASE_DEG + deg + 42))) - 13;
/** 夾到剩約 2 mm 就停。 */
export function crabClawClose(v) { let d = -10; while (d < 40 && crabClawGap(v, d + 1) >= 1.5) d++; return d; }
/** arm：爪臂幾格（含鎖在齒輪上的兩格）；open：往外張幾度。左右一起改，保持對稱。 */
export function crabClawRecipe({ arm, open } = CRAB_CLAW) {
  const close = crabClawClose({ arm });
  return {
    name: '精巧雙齒輪蟹爪（24T 小齒輪）',
    thicknessMm: 3,
    sampleAngles: [-open, Math.round(-open / 2), 0, close],
    designs: {
      精巧雙齒輪蟹爪: {
        parts: [
          { id: '爪座', kind: 'plate', cols: 11, rows: 13, ground: true, color: '#475569', name: '精巧蟹爪座板（85×101）' },
          { id: '左齒輪', kind: 'gear', on: '爪座', hole: [7, 4], teeth: 24, module: 2, phase: PHASE_DEG, color: '#dc2626', name: '主動 24T 小齒輪（Ø52, M1）' },
          { id: '右齒輪', kind: 'gear', on: '爪座', hole: [7, 10], mesh: '左齒輪', teeth: 24, module: 2, phase: -PHASE_DEG, color: '#ef4444', name: '從動 24T 小齒輪（Ø52）' },
          {
            id: '左蟹爪',
            kind: 'arms',
            arms: [{ holes: arm, angleDeg: 0 }, { holes: 4, angleDeg: 222 }],
            origin: { x: 48 + (arm * 8 - 16) * PC, y: 24 + (arm * 8 - 16) * PS },
            angleDeg: 180 + PHASE_DEG,
            zlift: 1,
            color: '#f59e0b',
            name: '左側 138° 內勾蟹爪'
          },
          {
            id: '右蟹爪',
            kind: 'arms',
            arms: [{ holes: arm, angleDeg: 0 }, { holes: 4, angleDeg: 138 }],
            origin: { x: 48 + (arm * 8 - 16) * PC, y: 72 - (arm * 8 - 16) * PS },
            angleDeg: 180 - PHASE_DEG,
            zlift: 1,
            color: '#d97706',
            name: '右側 138° 內勾蟹爪'
          }
        ],
        motors: [
          { id: 'M1', motorType: 'mg995', on: '爪座', hole: [7, 4], face: 'back', orientation: 'horizontal', angleDeg: 180, servo: [-open, close], drives: '左齒輪' }
        ],
        pins: [
          ['左齒輪', [-16, 0], '左蟹爪', `arm1:${arm}`],
          ['左齒輪', [16, 0], '左蟹爪', `arm1:${arm - 4}`],
          ['右齒輪', [-16, 0], '右蟹爪', `arm1:${arm}`],
          ['右齒輪', [16, 0], '右蟹爪', `arm1:${arm - 4}`]
        ]
      }
    }
  };
}

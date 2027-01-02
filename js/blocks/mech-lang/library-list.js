// 由 node tools/mech-library.mjs 產生
export const LIBRARY = [
  {
    "file": "crank-rocker-sweeper.mech.txt",
    "name": "曲柄搖桿撥球臂",
    "fn": "intake",
    "principle": "四連桿：舵機轉短曲柄，經連桿讓長撥臂來回掃",
    "level": 2
  },
  {
    "file": "cross-link-gate.mech.txt",
    "name": "交叉連桿對開爪",
    "fn": "gripper",
    "principle": "反平行四邊形：一根斜連桿讓兩支爪臂反向擺動，不用齒輪",
    "level": 2
  },
  {
    "file": "parallel-scoop.mech.txt",
    "name": "平行連桿鏟斗",
    "fn": "intake",
    "principle": "平行四邊形：兩根等長連桿，鏟板升降時保持方向",
    "level": 2
  },
  {
    "file": "three-roller-intake.mech.txt",
    "name": "三滾輪直送進料（42 mm 球）",
    "fn": "intake",
    "principle": "三根滾輪同向轉動，把球貼著背板由地面往上送",
    "level": 3
  },
  {
    "file": "twin-gate.mech.txt",
    "name": "對開閘門",
    "fn": "storage",
    "principle": "一對等大齒輪反向轉動，各帶一片門",
    "level": 1
  },
  {
    "file": "twin-wiper-intake.mech.txt",
    "name": "同向雙撥桿",
    "fn": "intake",
    "principle": "中間加惰輪，兩支撥桿同方向同角度擺動，像雨刷",
    "level": 2
  }
];
export const libraryFor = fn => LIBRARY.filter(e => e.fn === fn).sort((a,b) => a.level - b.level);

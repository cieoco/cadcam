/** 電控模組的板子資料（docs/SDD-ROBOT-MODULE-SPACE.md 第 3 節）。純資料，無 DOM；網頁尚未載入。
 *  來源：分散式控制系統的 KiCad 正式板檔，2026-12-28 由該專案整理。座標 mm，板子正面朝上、USB 朝左，左下角為原點。
 *  null＝還沒有實物量測，不可當成 0，也不可據此判定放得下。 */
const at = (...points) => Object.freeze(points.map(([x, y]) => Object.freeze({ x, y, d: 3.2 })));
const board = b => Object.freeze({ heightMm: null, massG: null, motors: 0, servos: 0, encoders: 0, ...b });

export const BOARDS = Object.freeze([
  // 控制板。heightMm 是整疊（D1 R32＋中介板＋馬達盾板）由最下面的底面到最高點。
  board({ id: 'drive', name: '底盤板 DRIVE', kind: 'control', w: 96, h: 72, holes: at([4, 60.5], [84, 60.5], [4, 12.5], [84, 12.5]), motors: 4, encoders: 4 }),
  board({ id: 'blockly', name: 'Blockly 配件板 A15', kind: 'control', w: 96, h: 87.5, holes: at([4, 83.75], [84, 83.75], [4, 3.75], [84, 3.75]), motors: 4, servos: 2, encoders: 2 }),
  board({ id: 'arm', name: '手臂板 ARM', kind: 'control', w: 96, h: 72, holes: at([4, 60.5], [84, 60.5], [4, 12.5], [84, 12.5]) }),
  board({ id: 'sorter', name: '分球板', kind: 'control', w: 96, h: 87.5, holes: at([4, 83.75], [84, 83.75], [4, 3.75], [84, 3.75]) }),
  // 主控 R2 疊在 D1 R32 上，用 UNO 的三個固定孔；(15.24, 50.80) 只對位，不裝螺絲，所以不列。板檔在 i2cESP32 的 hardware/wemos_r32_master_shield，2026-12-28 逐孔核對。
  board({ id: 'r2', name: '主控 R2 擴張板', kind: 'control', w: 68.58, h: 53.34, holes: at([13.97, 2.54], [66.04, 35.56], [66.04, 7.62]), align: at([15.24, 50.8]) }),
  // 二板主控就是一塊 D1 R32 直接疊馬達盾板，外形與固定孔同 UNO（車體中間那片板原有的 4 孔就是照它開的）。
  board({ id: 'host-direct', name: '二板主控（D1 R32＋馬達盾板）', kind: 'control', w: 68.58, h: 53.34, holes: at([13.97, 2.54], [66.04, 35.56], [66.04, 7.62]), align: at([15.24, 50.8]), motors: 4 }),
  board({ id: 'host-nodemcu', name: '三板主控 NodeMCU-32S', kind: 'control', w: null, h: null, holes: null }),
  // 18650 電源板。完整版上緣是一排 5 孔、間距 16 mm（more 是四角以外的三個），可對齊 16 mm 孔距的車體；外形與孔位 2026-12-28 用送廠的 Gerber 核對。
  board({ id: 'battery-2s', name: '2 串完整版 A22', kind: 'battery', cells: 2, w: 84, h: 90, holes: at([10, 85], [74, 85], [10, 5], [74, 5]), more: at([26, 85], [42, 85], [58, 85]), regulated: true }),
  board({ id: 'battery-3s', name: '3 串完整版 A17', kind: 'battery', cells: 3, w: 84, h: 99, holes: at([10, 94], [74, 94], [10, 6], [74, 6]), more: at([26, 94], [42, 94], [58, 94]), regulated: true }),
  board({ id: 'battery-2s-compact', name: '2 串精簡版 A1', kind: 'battery', cells: 2, w: 84, h: 66, holes: at([6, 61], [78, 61], [6, 5], [78, 5]), regulated: false }),
  board({ id: 'battery-3s-compact', name: '3 串精簡版 A2', kind: 'battery', cells: 3, w: 84, h: 82, holes: at([6, 77], [78, 77], [6, 5], [78, 5]), regulated: false }),
  board({ id: 'battery-2s-slim', name: '2 串窄版 A1', kind: 'battery', cells: 2, w: 99, h: 49, holes: at([3, 45.5], [96, 45.5], [3, 3.5], [96, 3.5]), regulated: false })
]);
/** 套組：馬達與舵機路數由所含的板子加總。二板主控不裝 R2：R2 的模式開關占用 GPIO27，與 M3 馬達衝突。 */
export const KITS = Object.freeze([
  Object.freeze({ id: 'two', name: '二板', boards: Object.freeze(['host-direct', 'blockly']) }),
  Object.freeze({ id: 'three', name: '三板', boards: Object.freeze(['r2', 'drive', 'blockly']) })
]);
/** 三板可以接好幾塊 Blockly 板：第一塊是 blockly，之後是 blockly-2…blockly-6；外形與孔位都相同。 */
export const boardType = id => String(id).replace(/^blockly-[2-6]$/, 'blockly');
export const boardById = id => { const type = boardType(id), b = BOARDS.find(q => q.id === type); return b && type !== id ? { ...b, id, name: `Blockly 第 ${id.slice(8)} 塊` } : b; };
/** 固定孔彼此的距離都是 8 mm 的倍數，才能直接鎖在標準板上。孔位未知回 null。
 *  定位一律以孔為準：板子左右邊距不同（DRIVE 是 4 與 12），用外形置中會偏 4 mm。 */
export const onGrid = b => b.holes && b.holes.every(p => ['x', 'y'].every(k => { const n = (p[k] - b.holes[0][k]) / 8; return Math.abs(n - Math.round(n)) < 1e-6; }));
export const outputsOf = kit => kit.boards.map(boardById).reduce((s, b) => ({ motors: s.motors + b.motors, servos: s.servos + b.servos, encoders: s.encoders + b.encoders }), { motors: 0, servos: 0, encoders: 0 });
/** 還缺哪些實物尺寸；有缺就不能判定立體空間。 */
export const missingOf = b => [['w', '外形'], ['holes', '固定孔'], ['heightMm', '總高'], ['massG', '重量']].filter(([k]) => b[k] === null).map(([, name]) => name);

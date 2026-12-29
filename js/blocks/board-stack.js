/** 控制板實際是一疊：最下面一定是 Wemos D1 R32，中間是我們自己的板子，要推馬達時最上面再疊 Adafruit Motor Shield V1（使用者 2026-12-29 確認）。
 *  純資料，無 DOM、無 three。平面位置由板檔的排針與盾板的 Eagle 檔換算（UNO 板左下角為原點、USB 朝左）；板與板的間隙和零件高度是估計，只供 3D 示意。 */
export const D1_NAME = 'Wemos D1 R32', SHIELD_NAME = 'Adafruit Motor Shield V1（或相容板）';
import { boardType } from './board-specs.js';
const PCB = 1.6, GAP = 11, STEP = PCB + GAP;   // 直流插座約 11 mm 高，上面那塊板不會比它低
const both = (x, y) => [{ kind: 'd1', x, y, z: -STEP }, { kind: 'shield', x, y, z: STEP }];
/** 每塊板子上下各疊什麼：x、y 是 UNO 板原點在板子上的位置，z 是與板子本身的高度差。 */
const STACKS = { r2: [{ kind: 'd1', x: 0, y: 0, z: -STEP }], drive: both(13.44, 18.46), arm: both(13.44, 18.46), blockly: both(13.44, 25.71), sorter: both(13.44, 25.71), 'host-direct': [{ kind: 'd1', x: 0, y: 0, z: 0 }, { kind: 'shield', x: 0, y: 0, z: STEP }] };
export const stackOf = id => STACKS[boardType(id)] || [];
export const drivesMotors = id => stackOf(id).some(s => s.kind === 'shield');
/** 含馬達盾板的整疊在艙內要的淨高（艙底到頂板底面，含接線）。使用者 2026-12-29 照實車給的：比原來的 41 mm 再加 18 mm，一共 59 mm。 */
export const STACK_CLEAR_MM = 59;
/** 自己的板子離安裝面多高：下面有 D1 R32 時用 20 mm 銅柱，其餘 8 mm。 */
export const standOf = id => stackOf(id).some(s => s.z < 0) ? 20 : 8;
/** 銅柱可以多短、多長。最下面那塊電路板的焊腳約 3 mm（估計），所以離板至少留 5 mm，不能完全貼平。 */
export const minStand = id => standOf(id) === 20 ? 18 : 5, MAX_STAND = 40;
/** 銅柱 mm 高時，最下面那塊電路板離安裝面多少。 */
export const lowGap = (id, mm) => Math.round((mm - (standOf(id) === 20 ? STEP : 0)) * 10) / 10;
/** 由下往上的名稱，給卡片與製作包用。 */
export const layersOf = (id, name) => { const s = stackOf(id), own = s.some(q => !q.z) ? [] : [name]; return s.length ? [...s.filter(q => q.z <= 0).map(() => D1_NAME), ...own, ...s.filter(q => q.z > 0).map(() => SHIELD_NAME)] : []; };
/** 這些板子總共要另外買幾塊 D1 R32 與馬達盾板。 */
export const stackParts = ids => [['d1', D1_NAME], ['shield', SHIELD_NAME]].map(([kind, name]) => ({ kind, name, count: ids.flatMap(stackOf).filter(s => s.kind === kind).length })).filter(p => p.count);
/** 二板主控就是 D1 R32 加馬達盾板，沒有另外的板子要做。 */
export const ownBoard = id => !stackOf(id).some(s => !s.z);

// ---- 3D 示意用的外形 ----
export const UNO_OUTLINE = [[0, 0], [0, 53.34], [64.52, 53.34], [66.04, 51.82], [66.04, 40.39], [68.58, 37.85], [68.58, 5.08], [66.04, 2.54], [66.04, 0]];
/** 四排排針的位置（盾板 Eagle 檔的 JP1、JP2、JP3、JP5 排針）；相鄰兩塊板之間用它連起來。 */
export const HEADERS = [[17.5, 49.5, 42.9, 52.1], [44.4, 49.5, 64.8, 52.1], [26.6, 1.2, 47, 3.8], [49.5, 1.2, 64.8, 3.8]];
/** [x0, y0, x1, y1, 高, 顏色]，都立在電路板上面。 */
export const SOLIDS = {
  d1: { color: 0x232a33, parts: [[-1.9, 3.3, 11.4, 12.3, 10.9, 0x15181c], [-1, 34, 4.8, 42, 2.8, 0xb9c0c8], [41, 17, 59.5, 35, 3.2, 0xb9c0c8], [59.5, 17, 66, 35, 0.8, 0x15181c], [5, 45.5, 11, 51.5, 3.5, 0xb9c0c8]] },
  shield: { color: 0x1f5c99, parts: [[0.3, 13, 7.3, 31, 9, 0x4c8fd6], [61.6, 17.3, 68.6, 35.3, 9, 0x4c8fd6], [16, -0.2, 23, 6.8, 9, 0x4c8fd6], [14.1, 16.4, 20.4, 36.7, 4.5, 0x15181c], [48.9, 16.1, 55.2, 36.4, 4.5, 0x15181c], [31.5, 16.9, 37.8, 37.2, 4.5, 0x15181c], [11.2, 9.4, 17.2, 15.4, 11, 0x2b3f63], [42.1, 11.3, 48.1, 17.3, 11, 0x2b3f63], [0.9, 49.6, 8.5, 52.2, 8.5, 0x15181c], [0.7, 46, 8.4, 48.5, 8.5, 0x15181c], [2.8, 1.6, 8.8, 7.6, 4, 0xb9c0c8]] }
};

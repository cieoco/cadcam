/** 電控模組（docs/SDD-ROBOT-MODULE-SPACE.md 第 3 節）：套組與電源板、路數比對、電池提醒，以及板子鎖在 8 mm 孔格的位置。純資料，無 DOM。
 *  存檔：robot.electronics = { kit, battery, blockly:Blockly 板幾塊（沒寫＝1）, extra:[板子 id], sizes:{ 板子 id:{w,h,heightMm,massG} }, ttVolts:'6-12'|'3-6', cutoff, custom:[{name,w,h,heightMm,massG}] }。
 *  沒量過的值一律保持 null，不當成 0，也不據此判定放得下。 */
import { BOARDS, KITS, boardById, boardType, onGrid } from './board-specs.js';
import { drivesMotors, layersOf, stackParts, standOf, STACK_CLEAR_MM } from './board-stack.js';

const P = 8;
export const ELECTRONICS_DEFAULTS = Object.freeze({ kit: 'two', battery: 'battery-2s-compact', extra: [], sizes: {}, ttVolts: '6-12', cutoff: false, custom: [] });
/** 固定麥輪底盤用三板加三串完整版：主控、底盤控制板、Blockly 各管一塊。 */
export const DECK_KIT = Object.freeze({ kit: 'three', battery: 'battery-3s' });
export const kitById = id => KITS.find(k => k.id === id);
export const BATTERIES = BOARDS.filter(b => b.kind === 'battery');
/** 套用使用者量到的尺寸。unknown＝連外形都沒有，不能排；standMm＝墊多高；clearMm＝整疊在艙內要的淨高（沒有自填總高時用，0＝沒有要求）。 */
export function boardInfo(id, e = {}) {
  const custom = /^custom-(\d+)$/.exec(id), base = custom ? { id, kind: 'control', name: e.custom?.[custom[1]]?.name || '自填板子', w: null, h: null, holes: null, heightMm: null, massG: null, motors: 0, servos: 0, encoders: 0, ...pick(e.custom?.[custom[1]]) } : boardById(id); if (!base) return null;
  const mine = pick(e.sizes?.[id] || e.sizes?.[boardType(id)]), known = { ...base, ...mine };
  return { ...known, standMm: standOf(id), clearMm: drivesMotors(id) ? STACK_CLEAR_MM : 0, estimated: false, unknown: !(known.w > 0 && known.h > 0) };
}
const pick = o => Object.fromEntries(['w', 'h', 'heightMm', 'massG'].filter(k => o?.[k] > 0 && o[k] < 1000 || k === 'massG' && o?.[k] > 0).map(k => [k, Number(o[k])]));

/** 這台機器人要用到哪些板子：選了套組就整組裝上（使用者 2026-12-29 指定），先留好 Blockly 板的位置。
 *  need：{ chassis: 底盤的馬達數, motors: 其他馬達數, servos } */
/** Blockly 板最多幾塊：主控韌體給三板（編碼器 PS4 版）留 0x36～0x3B 六個 I²C 位址，二板只用 0x36（robot/docs/mecanum-kits.md）。 */
export const blocklyMax = e => e?.kit === 'three' ? 6 : 1;
/** 選了幾塊。可以是 0，但有機構要用時至少一塊。 */
export const blocklyCount = (e, need) => Math.min(blocklyMax(e), Math.max(need.motors > 0 || need.servos > 0 || need.chassis > 4 ? 1 : 0, Number.isInteger(e?.blockly) ? e.blockly : 1));
const blocklyIds = (e, need) => Array.from({ length: blocklyCount(e, need) }, (_, i) => i ? `blockly-${i + 1}` : 'blockly');
export const blocklyAddress = id => `0x${(0x35 + Number(id.slice(8) || 1)).toString(16).toUpperCase()}`;
const extraOf = (e, kit) => (e.extra || []).filter(id => boardById(id)?.kind === 'control' && !kit.boards.includes(id));   // 三板已經有底盤板，不重複算
/** 選控制板時還沒有電池，就一起裝上配這組的電池。 */
export const batteryFor = (kit, wheels) => kit === DECK_KIT.kit || wheels ? DECK_KIT.battery : ELECTRONICS_DEFAULTS.battery;
export function boardsFor(e, need) {
  const kit = kitById(e?.kit), out = []; if (!kit) return e?.battery ? [e.battery] : [];
  for (const id of kit.boards) if (id !== 'blockly') out.push(id);
  out.push(...blocklyIds(e, need), ...extraOf(e, kit), ...(e.custom || []).map((_, i) => `custom-${i}`));
  if (e.battery) out.push(e.battery); return out;
}
/** 路數比對。回傳 { ok, have, need, lines }；lines 說出差幾路、要加哪塊板。 */
export function checkOutputs(e, need) {
  const total = { motors: need.chassis + need.motors, servos: need.servos }, kit = kitById(e?.kit);
  if (!kit) return { ok: false, have: { motors: 0, servos: 0 }, need: total, lines: ['還沒選控制板。'] };
  const have = [...kit.boards.filter(id => id !== 'blockly'), ...blocklyIds(e, need), ...extraOf(e, kit)].map(boardById).reduce((s, b) => ({ motors: s.motors + b.motors, servos: s.servos + b.servos }), { motors: 0, servos: 0 }), lines = [];
  const dm = total.motors - have.motors, ds = total.servos - have.servos;
  const more = Math.max(Math.ceil(dm / 4), Math.ceil(ds / 2)), left = blocklyMax(e) - blocklyCount(e, need);
  if (e.kit === 'three' && more > 0) {   // 三板：車體以外的馬達與舵機都由 Blockly 板接，不夠就再加一塊
    const lack = [dm > 0 ? `馬達差 ${dm} 路` : '', ds > 0 ? `舵機差 ${ds} 路` : ''].filter(Boolean).join('、');
    return { ok: false, have, need: total, more: Math.min(more, left), lines: [more <= left ? `${lack}，要再加 ${more} 塊 Blockly 板（每塊 4 路馬達、2 路舵機）。` : `${lack}，Blockly 板最多 ${blocklyMax(e)} 塊，還是不夠。`] };
  }
  if (dm > 0) lines.push(`馬達差 ${dm} 路，要再加${dm > 4 ? ` ${Math.ceil(dm / 4)} 塊` : '一塊'}「${boardById('drive').name}」（每塊 4 路）。`);
  if (ds > 0) lines.push(`舵機差 ${ds} 路，要加 PCA9685 舵機擴充板；它的外形還沒量。`);
  return { ok: !lines.length, have, need: total, lines };
}
/** 只提醒，不替使用者決定。 */
export function powerNotes(e, need, wheels = 0) {   // wheels：固定底盤自帶、不是 TT 的輪馬達數
  const b = boardById(e?.battery), out = []; if (!b) return ['還沒選電源板。'];
  const full = b.cells * 4.2, tt = need.chassis + need.motors - wheels > 0, max = e.ttVolts === '3-6' ? 6 : 12;
  if (tt && full > max + 1e-6) out.push(max === 12 ? `${b.cells} 串滿電 ${full.toFixed(1)} V，略高於 TT 馬達的 12 V 上限。` : `TT 馬達若是 3～6 V 規格，${b.cells} 串滿電 ${full.toFixed(1)} V 會超過。`);
  if (wheels) out.push(`車體的四顆 JGA25-371 請先看標示電壓；${b.cells} 串滿電是 ${full.toFixed(1)} V。馬達盾板 V1 每路只能連續 0.6 A（瞬間 1.2 A），也要核對馬達卡住時的電流。`);
  if (e.kit === 'three' && e.cutoff && b.cells === 2) out.push('三板主控開啟低電壓保護時，10 V 以下會停止輸出；2 串最高 8.4 V，車子不會動。請改用 3 串，或用沒有這項保護的版本。');
  if (need.servos > 0) out.push('MG995 需要另外的舵機電源；位置先留著，尺寸待定。');
  if (!b.regulated) out.push(`「${b.name}」沒有 5 V／3.3 V 輸出。`);
  return out;
}
export const wiringNotes = ids => { const c = ids.map(boardById).filter(b => b?.kind === 'control'), many = c.filter(b => boardType(b.id) === 'blockly'); return c.length > 1 ? [`I²C：${c.map(b => b.name).join(' → ')}（SDA、SCL、GND 相接）`, ...(many.length > 1 ? [`每塊 Blockly 板要在自己的設定頁設不同位址：${many.map((b, i) => `第 ${i + 1} 塊 ${blocklyAddress(b.id)}`).join('、')}。主控要用三板「編碼器 PS4 版」韌體。`] : [])] : []; };
/** 還沒量、需要在畫面標「待量」的項目。 */
export const unmeasured = info => [[info.unknown || info.estimated, '外形'], [!info.holes, '固定孔'], [!(info.heightMm > 0) && !info.clearMm, '總高'], [!(info.massG > 0), '重量']].filter(([v]) => v).map(([, t]) => t);

/** 轉 turn 個直角後的外形與孔位（左下角為原點）；外形、孔位與 USB 方向一起轉。 */
export function turned(info, turn = 0) {
  const q = ((turn % 4) + 4) % 4, { w, h } = info, spin = p => q === 0 ? { x: p.x, y: p.y } : q === 1 ? { x: h - p.y, y: p.x } : q === 2 ? { x: w - p.x, y: h - p.y } : { x: p.y, y: w - p.x };
  return { w: q % 2 ? h : w, h: q % 2 ? w : h, holes: info.holes?.map(spin) || null, more: info.more?.map(spin) || [], usb: ['左', '下', '右', '上'][q] };
}
/** 把板子鎖在一片標準板上：以固定孔定位，不以外形置中。
 *  want 是板子中心希望的位置（承接板第一孔為原點）；回傳 { sites:[[u,v]…], x, y, w, h, usb }，x、y 是實際左下角。孔不合格或會落在板外回 null。 */
export function seatBoard(info, { cols, rows }, want, turn = 0) {
  if (!info.holes || !onGrid(info)) return null;
  const t = turned(info, turn), [first] = t.holes, u = Math.round((want.x - t.w / 2 + first.x) / P) * P, v = Math.round((want.y - t.h / 2 + first.y) / P) * P, x = u - first.x, y = v - first.y;
  const sites = t.holes.map(p => [p.x + x, p.y + y].map(k => Math.round(k / P) * P)), corner = ([a, b]) => (a === 0 || a === (cols - 1) * P) && (b === 0 || b === (rows - 1) * P);
  return sites.every(s => s[0] >= 0 && s[1] >= 0 && s[0] <= (cols - 1) * P && s[1] <= (rows - 1) * P && !corner(s)) ? { sites, x, y, w: t.w, h: t.h, usb: t.usb } : null;
}
/** 排空間用的外形：要用托板的板子以托板大小計。 */
export function layoutBoard(info, always = false) { const t = trayRecipe(info.id, always); return t ? { ...info, w: (t.cols - 1) * P + 13, h: (t.rows - 1) * P + 13, tray: true } : info; }
/** 孔距不合 8 mm 的板子用的轉接托板配方：板子鎖在托板上，托板用自己的 8 mm 孔鎖在底盤。 */
export function trayRecipe(id, always = false) {   // always：固定橫板是 16 mm 孔距，每塊板都要托板
  const info = boardById(id); if (!info?.holes || onGrid(info) && !always) return null;
  const grid = onGrid(info), xs = info.holes.map(p => p.x), cols = Math.max(9, Math.ceil((Math.max(...xs) - Math.min(...xs)) / P) + 1), rows = Math.ceil((info.h + 13) / P) + 1;
  // 孔距合 8 mm 的板子讓固定孔落在托板的孔格上；其餘以外形置中。
  const ox = grid ? ((cols - 1) * P - Math.min(...xs) - Math.max(...xs)) / 2 : ((cols - 1) * P - info.w) / 2, mid = ((rows - 1) * P - info.h) / 2, oy = grid ? Math.round((mid + info.holes[0].y) / P) * P - info.holes[0].y : mid;
  const own = info.holes.map(p => [p.x + ox, p.y + oy]), feet = [];
  // 四個腳孔取最靠外、離板子固定孔至少 7 mm 的孔格；板角三孔是定位點，不用。
  const ok = (c, r) => own.every(([x, y]) => Math.hypot(c * P - x, r * P - y) >= 7);
  for (const top of [0, 1]) for (const right of [0, 1]) for (let k = 1; k < cols / 2; k++) { const c = right ? cols - 1 - k : k, r = top ? rows - 1 : 0; if (ok(c, r)) { feet.push([c + 1, r + 1]); break; } }
  return feet.length === 4 ? { name: `${info.name}轉接托板`, source: `tray-${id}`, thicknessMm: 3, designs: { 轉接托板: { parts: [{ id: '托板', kind: 'plate', cols, rows, ground: true, color: '#94a3b8', name: `${info.name}轉接托板`, ...(grid ? { manufacturedHoles: own.map(q => q.map(v => Math.round(v / P) + 1)) } : { extraHoles: own, ...(always ? {} : { manufacturedHoles: feet }) }) }] } }, assembly: [{ place: '轉接托板', as: '轉接托板', plane: 'xy' }], feet, cols, rows, ox, oy } : null;
}
/** 製作包：列出控制板與電池、固定方式、接法與待量項目。板子是外購件，不輸出加工圖。 */
export function addBoardsToPack(html, robot) {
  const esc = t => String(t).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`), e = robot.electronics || {}, fixed = new Map((robot.space?.boards || []).map(b => [b.id, b])), ids = Object.keys(robot.space?.place || {}).filter(k => k.startsWith('board-')).map(k => k.slice(6)), rows = ids.map(id => boardInfo(id, e)).filter(Boolean);
  const how = b => fixed.get(b.id)?.note ? esc(fixed.get(b.id).note) : fixed.has(b.id) ? trayRecipe(b.id) ? `鎖在轉接托板上，墊高 ${fixed.get(b.id).stand || b.standMm} mm` : `${b.holes.length} 顆 M3 鎖在底盤，墊高 ${fixed.get(b.id).stand || b.standMm} mm` : '固定孔待量，先只留位置';
  const table = `<table id="robotBoards"><thead><tr><th>板子</th><th>外形</th><th>固定</th><th>還沒量的</th></tr></thead><tbody>${rows.map(b => `<tr><td>${esc(b.name)}</td><td>${b.w} × ${b.h} mm${b.estimated ? '（估計）' : ''}</td><td>${how(b)}</td><td>${unmeasured(b).join('、') || '無'}</td></tr>`).join('')}</tbody></table>`;
  const tall = rows.filter(b => layersOf(b.id).length), buy = stackParts(ids), stack = tall.length ? `<p id="robotStacks">每塊控制板由下往上疊：${tall.map(b => `${esc(b.name.replace(/（.*）/, ''))}＝${layersOf(b.id, '這塊板').map(esc).join(' → ')}`).join('；')}。另外要買：${buy.map(p => `${esc(p.name)} ${p.count} 塊`).join('、')}。${tall.some(b => b.clearMm) ? `疊馬達盾板的整疊，艙內淨高要 ${STACK_CLEAR_MM} mm；馬達線接在最上面盾板的 M1～M4，馬達電源接盾板的電源端子。馬達盾板每路只能連續 0.6 A（瞬間 1.2 A）。` : ''}</p>` : '';
  return html.replace('</body>', () => `<h2>控制板與電池</h2>${table}${stack}<p>${wiringNotes(ids).map(esc).join('')}</p><p class="muted">換電池、USB 與鎖螺絲的方向要留空；ESP32 天線周圍留 15 mm。M3 螺絲長度依實際墊高與板厚選用。MG995 的舵機電源另外準備。</p></body>`);
}

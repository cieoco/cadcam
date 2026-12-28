/** 撿球車：由球徑與最大外形推算底盤、進料兩個模組的尺寸與接法。純計算，無 DOM。
 *  產生的是一般配方，交給 work-builder.js 建成可逐片修改的作品；既有範例也由這裡的函式產生，避免兩套尺寸。 */
const P = 8, EDGE = 6.5;                       // 孔距、末孔到板邊
export const plateMm = holes => (holes - 1) * P + 2 * EDGE;
const mate = (host, child, offsetMm = 0) => ({ kind: 'mate', host, child, offsetMm });
const flush = (host, child, offsetMm = 0) => ({ kind: 'flush', host, child, offsetMm });
const center = (host, child, offsetMm = 0) => ({ kind: 'center', host, child, offsetMm });
const x = ['left', 'right'];

/** 外包側板底盤：cols 為車長方向孔數，rows 為車寬方向孔數，wall 為側板高度方向孔數（艙內淨高＝wall × 8 − 17）。 */
export function chassisRecipe({ cols = 25, rows = 18, wall: tall = 7 } = {}) {
  const size = `${plateMm(cols)}×${plateMm(rows)}`, flat = `雙層車架水平板（${size}）`, wall = `外包 TT 輪架側板（${plateMm(cols)}×${plateMm(tall)}）`;
  const side = (alias, quarterTurns, face) => [
    { place: '外包輪架側板', as: alias, plane: 'xz' },
    { mate: alias, to: '下底板', hostPart: flat, childPart: wall, ...(quarterTurns ? { quarterTurns } : {}),
      relations: [mate(face, 'bottom'), flush('bottom', 'back', 8), center(x, x)], fastener: { kind: 'tab-nut', setCount: 2 } }
  ];
  return {
    designs: {
      水平底頂板: { parts: [{ id: '水平板', kind: 'plate', cols, rows, ground: true, color: '#64748b', name: flat }] },
      外包輪架側板: {
        parts: [
          { id: '側板', kind: 'plate', cols, rows: tall, ground: true, color: '#94a3b8', name: wall },
          { id: '後輪', kind: 'wheel', diameterMm: 65, widthMm: 15, name: '後驅 TT 輪子（Ø65）' },
          { id: '前輪', kind: 'wheel', diameterMm: 65, widthMm: 15, name: '前驅 TT 輪子（Ø65）' }
        ],
        motors: [
          { motorType: 'tt', on: '側板', hole: [3, 4], face: 'back', orientation: 'follow-frame', angleDeg: 0, drives: '後輪' },
          { motorType: 'tt', on: '側板', hole: [cols - 2, 4], face: 'back', orientation: 'follow-frame', angleDeg: 180, drives: '前輪' }
        ]
      }
    },
    assembly: [
      { place: '水平底頂板', as: '下底板', plane: 'xy' },
      ...side('左側板', 0, 'front'), ...side('右側板', 2, 'back'),
      { place: '水平底頂板', as: '上頂板', plane: 'xy' },
      { mate: '上頂板', to: '左側板', hostPart: wall, childPart: flat,
        relations: [mate('bottom', 'front'), flush('front', 'top', -8), center(x, x)],
        fastener: { kind: 'tab-nut', setCount: 2, peers: [{ module: '右側板', part: wall, setCount: 2 }] } }
    ],
    names: { flat, wall }
  };
}

/** 雙滾輪進料：cells 為兩軸相距的孔格數；margin 為座板在軸外側的孔排數；rear／front 為軸後、軸前的孔排數。 */
export function intakeRecipe({ cells = 12, ballMm = 42, margin = 3, rear = 6, front = 3, seatName = '進料座板' } = {}) {
  const teeth = cells * 2, D = cells * P - ballMm - 1, axis = [margin + 1, rear + 1], far = [margin + 1 + cells, rear + 1];
  const roller = (id, col, name) => ({ id, kind: 'disk', diameterMm: D, pinRadius: 16, extraHoles: [[-16, 0]], origin: { x: (col - 1) * P, y: rear * P }, zlift: 4, color: '#f59e0b', name: `${name}（Ø${D}）` });
  return {
    designs: {
      雙滾輪進料: {
        parts: [
          { id: '座板', kind: 'plate', cols: cells + 1 + 2 * margin, rows: rear + 1 + front, ground: true, color: '#475569', name: seatName },
          { id: '主動輪', kind: 'gear', on: '座板', hole: axis, teeth, module: 4, color: '#e74c3c', name: `${teeth} 齒主動齒輪（TT）` },
          { id: '從動輪', kind: 'gear', on: '座板', hole: far, mesh: '主動輪', teeth, module: 4, color: '#3b82f6', name: `${teeth} 齒從動齒輪` },
          roller('左滾輪', axis[0], '左滾輪'), roller('右滾輪', far[0], '右滾輪')
        ],
        motors: [{ id: 'M1', motorType: 'tt', on: '座板', hole: axis, face: 'back', angleDeg: 270, drives: '主動輪' }],
        pins: [['左滾輪', '主動輪'], ['右滾輪', '從動輪']].flatMap(([a, b]) => [16, -16].map(u => [a, [u, 0], b, [u, 0]]))
      }
    }
  };
}

// ---- 整車尺寸 ----
export const BALL_CAR_DEFAULTS = Object.freeze({ ballMm: 42, lengthMm: 330, widthMm: 210, heightMm: 80 });
export const CAR_HEIGHT = 74;                    // 地面到進料馬達頂，板厚 3、輪徑 65、TT 尺寸固定
export const BALL_RANGE = [36, 44];              // 下限：滾輪中線（離地 20.5）仍夾在球腰附近；上限：球頂到齒輪留 5
export const COLS = [18, 40], ROWS = [16, 30], CELLS = [11, 16];
const LIFT = 3;                                  // 齒輪頂到頂板前緣最小間隙
const tip = cells => cells * P / 2 + 4;          // 齒頂半徑（模數 4）
const reach = cells => Math.ceil((tip(cells) + LIFT + EDGE) / P);   // 滾輪軸到頂板最前排孔的格數
const nose = cells => reach(cells) * P - EDGE + tip(cells);          // 頂板前緣到車頭最前端
const innerRows = cells => cells + 5;            // 座板（cells＋3 排）要落在兩側板之間，且與榫槽五金保持間距；同奇偶才對得上孔

/** 每個孔數組合的實際外形。 */
export function carSize({ cols, rows, cells, ballMm }) {
  return { lengthMm: 10 + plateMm(cols) + nose(cells), widthMm: plateMm(rows) + 64, heightMm: CAR_HEIGHT,
    intakeMm: 2 * cells * P + 8, rollerMm: cells * P - ballMm - 1, gapMm: ballMm + 1, plateMm: plateMm(cols),
    ballTopGapMm: 49 - ballMm, holdMm: reach(cells) * P - EDGE };
}
/** 這個進料軸距能不能用；回傳空字串或原因（含差值）。 */
export function cellsProblem(cells, { ballMm, rows }) {
  const s = carSize({ cols: 25, rows, cells, ballMm }), pin = 2 * (16 + 1.6 + 3);
  if (s.rollerMm < pin) return `滾輪只剩 Ø${s.rollerMm} mm，工作孔太靠邊，至少要 Ø${pin.toFixed(1)}。`;
  if (s.intakeMm > s.widthMm) return `進料寬 ${s.intakeMm} mm 超過車寬 ${s.widthMm} mm。`;
  if (rows < innerRows(cells)) return `座板放不進兩側板之間，車寬至少要 ${plateMm(innerRows(cells)) + 64} mm。`;
  if ((rows - cells) % 2 === 0) return '座板孔位和頂板差半格，螺絲對不上。';
  return '';
}
const steps = ([lo, hi]) => Array.from({ length: hi - lo + 1 }, (_, i) => lo + i);
/** 需求 → 孔數。brief：ballMm、lengthMm、widthMm、heightMm 為最大值；cells、rows、cols 可指定，否則取放得下的最大一階。 */
export function planCar(brief) {
  const b = { ...BALL_CAR_DEFAULTS, ...brief }, no = (field, reason) => ({ ok: false, field, reason });
  for (const [k, label] of [['ballMm', '球徑'], ['lengthMm', '最大車長'], ['widthMm', '最大車寬'], ['heightMm', '最大車高']])
    if (!Number.isFinite(b[k]) || b[k] <= 0) return no(k, `請填${label}。`);
  if (b.ballMm < BALL_RANGE[0] || b.ballMm > BALL_RANGE[1]) return no('ballMm', `目前只支援 Ø${BALL_RANGE[0]}–${BALL_RANGE[1]} mm 的球；${b.ballMm < BALL_RANGE[0] ? '球太小，滾輪夾不到球腰' : '球太大，會碰到齒輪'}。`);
  if (b.heightMm < CAR_HEIGHT) return no('heightMm', `車高固定 ${CAR_HEIGHT} mm，還差 ${fmt(CAR_HEIGHT - b.heightMm)} mm。`);
  const fits = rows => steps(CELLS).filter(c => !cellsProblem(c, { ballMm: b.ballMm, rows }));
  const wide = steps(ROWS).filter(r => carSize({ cols: 25, rows: r, cells: 12, ballMm: b.ballMm }).widthMm <= b.widthMm);
  const okRows = wide.filter(r => fits(r).length);
  if (!okRows.length) { const least = steps(ROWS).find(r => fits(r).length), need = plateMm(least) + 64; return no('widthMm', `最小車寬 ${need} mm，還差 ${fmt(need - b.widthMm)} mm。`); }
  const long = (r, c) => steps(COLS).filter(n => carSize({ cols: n, rows: r, cells: c, ballMm: b.ballMm }).lengthMm <= b.lengthMm);
  // 沒指定時由寬到窄試：進料越寬，車頭越長，太寬會放不進車長。
  const pairs = okRows.filter(r => b.rows === undefined || r === b.rows).reverse().flatMap(r => fits(r).reverse().filter(c => b.cells === undefined || c === b.cells).map(c => [r, c]));
  const pick = pairs.find(([r, c]) => long(r, c).length) || pairs.reduce((a, p) => !a || p[1] < a[1] ? p : a, null);
  const rows = b.rows ?? pick?.[0];
  if (!okRows.includes(rows)) return no('widthMm', b.rows ? `車寬 ${plateMm(b.rows) + 64} mm 放不進外框或沒有合用的進料寬。` : `進料寬 ${2 * b.cells * P + 8} mm 放不進這個車寬。`);
  const cells = b.cells ?? pick?.[1] ?? fits(rows).at(-1), bad = cellsProblem(cells, { ballMm: b.ballMm, rows });
  if (bad) return no('cells', bad);
  const okCols = long(rows, cells);
  if (!okCols.length) { const need = carSize({ cols: COLS[0], rows, cells, ballMm: b.ballMm }).lengthMm; return no('lengthMm', `這個進料寬最短要 ${fmt(need)} mm 車長，還差 ${fmt(need - b.lengthMm)} mm。`); }
  const cols = b.cols ?? okCols.at(-1);
  if (!okCols.includes(cols)) return no('lengthMm', `底盤板長 ${plateMm(cols)} mm 放不進最大車長。`);
  const spec = { cols, rows, cells, ballMm: b.ballMm };
  return { ok: true, spec, size: carSize(spec), rowsOptions: okRows, cellsOptions: fits(rows), colsOptions: okCols };
}
const fmt = v => Number(v.toFixed(1));

export const CAR_SOURCE = 'ball-car';            // 記在根模組，供日後認出並重算
export const CAR_NAME = '標準積木：撿球進料車', INTAKE_ALIAS = '前置進料';
/** 孔數 → 整車配方。座板夾在頂板上方兩側板之間，後段四顆 M3 鎖在頂板最前四排孔。 */
export function carRecipe({ cols, rows, cells, ballMm }) {
  const c = chassisRecipe({ cols, rows }), f = reach(cells), rear = f + 3, front = 3, seatName = '進料座板';
  const i = intakeRecipe({ cells, ballMm, margin: 1, rear, front, seatName }), flat = c.names.flat, lateral = (rows - (cells + 3)) / 2;
  const lastCol = (cols - 1) * P, seatDepth = plateMm(rear + 1 + front);
  const screws = [0, 24].flatMap(v => [3, cells - 1].map(u => [['上頂板', flat, lastCol - 24 + v, (u + lateral) * P], [INTAKE_ALIAS, seatName, u * P, v], true]));
  // 跨板螺絲只認已加工的孔；上下水平板同一款，下板也會有這四孔。
  c.designs.水平底頂板.parts[0].manufacturedHoles = screws.map(([[, , u, v]]) => [u / P + 1, v / P + 1]);
  i.designs.雙滾輪進料.parts[0].manufacturedHoles = screws.map(([, [, , u, v]]) => [u / P + 1, v / P + 1]);
  return {
    name: CAR_NAME, source: CAR_SOURCE, thicknessMm: 3, sampleAngles: [0, 90, 180, 270],
    designs: { ...c.designs, ...i.designs }, axles: { [INTAKE_ALIAS]: screws },
    assembly: [...c.assembly, { place: '雙滾輪進料', as: INTAKE_ALIAS, plane: 'xy' },
      { mate: INTAKE_ALIAS, to: '上頂板', hostPart: flat, childPart: seatName,
        relations: [mate('top', 'top'), flush('right', 'front', seatDepth - 24 - 2 * EDGE), center(['front', 'back'], x)] }]
  };
}

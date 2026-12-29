/** 電路板的實際板面：板框與正反面圖由送廠的 Gerber 產生（tools/render-board-faces.mjs），固定孔取自 board-specs。
 *  控制板連同下面的 D1 R32 與上面的馬達盾板一起畫（board-stack.js；平面位置照板檔，高度是示意）；其餘接頭與電池沒有量過高度，不畫立體。沒有板檔的板子回 null，仍畫虛線框。 */
import { boardById, boardType } from '../blocks/board-specs.js';
import { HEADERS, SOLIDS, stackOf, UNO_OUTLINE } from '../blocks/board-stack.js';

const round = (w, h, r) => [[w - r, h - r, 0], [r, h - r, 1], [r, r, 2], [w - r, r, 3]].flatMap(([x, y, q]) => [0, 1, 2, 3, 4, 5, 6].map(k => { const a = (q + k / 6) * Math.PI / 2; return [x + r * Math.cos(a), y + r * Math.sin(a)]; }));
const box = (w, h) => [[0, 0], [w, 0], [w, h], [0, h]];
// 板框（mm，左下角為原點，和 board-specs 相同）
const OUTLINES = {
  r2: [[0.76, 0], [65.28, 0], [65.82, 0.22], [66.04, 0.76], [66.04, 1.27], [68.58, 3.81], [68.58, 38.1], [66.04, 40.64], [66.04, 50.8], [63.5, 53.34], [0.76, 53.34], [0.22, 53.12], [0, 52.58], [0, 0.76], [0.22, 0.22]],
  drive: round(96, 72, 1), blockly: round(96, 87.5, 3),
  'battery-2s': box(84, 90), 'battery-3s': box(84, 99), 'battery-2s-compact': box(84, 66), 'battery-3s-compact': box(84, 82), 'battery-2s-slim': box(99, 49)
};
export const hasFace = id => boardType(id) in OUTLINES;
export const faceImage = (id, back = false) => hasFace(id) ? `media/boards/${boardType(id)}${back ? '-back' : ''}.webp` : '';

/** 板子的右（u）、上（v）與正面（n）在世界座標的方向；b 來自 board-boxes，b.at 是存檔那一筆。舊存檔沒有記朝向，由長寬推出。 */
export function facing({ at, axes: [x, y] }) {
  const lie = /^battery-\ds$/.test(at.id) !== at.w > at.h, flip = at.side > 0 || at.under;
  const [u, v] = at.u && at.v ? [at.u, at.v] : lie ? [[at.side > 0 ? -1 : 1, 0], [0, at.under ? -1 : 1]] : [[0, 1], [flip ? 1 : -1, 0]];
  const [p, q] = [u, v].map(k => ({ x: x.x * k[0] + y.x * k[1], y: x.y * k[0] + y.y * k[1], z: x.z * k[0] + y.z * k[1] }));
  return { u: p, v: q, n: { x: p.y * q.z - p.z * q.y, y: p.z * q.x - p.x * q.z, z: p.x * q.y - p.y * q.x } };
}
/** 回傳畫一塊板的函式。 */
export function createBoardFaces(THREE, thicknessMm = 1.6) {
  const loader = new THREE.TextureLoader(), mats = new Map(), core = new THREE.MeshStandardMaterial({ color: 0xb9a86a, metalness: 0.05, roughness: 0.8 });
  const paint = (id, back) => {
    const key = `${id}/${back}`; if (mats.has(key)) return mats.get(key);
    const m = new THREE.MeshStandardMaterial({ color: 0x336633, metalness: 0.15, roughness: 0.55, side: back ? THREE.BackSide : THREE.FrontSide }); mats.set(key, m);
    loader.load(faceImage(id, back), t => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; m.map = t; m.color.set(0xffffff); m.needsUpdate = true; }, undefined, () => { /* 圖沒載到：維持素面綠板 */ });
    return m;
  };
  // D1 R32 與馬達盾板：整塊合成一個有頂點色的形體，只算一次。原點是 UNO 板左下角、電路板厚度中央；drop＝往下連到下一塊板的排針長度。
  const ready = new Map(), tinted = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.1, roughness: 0.6 });
  const unit = (kind, drop) => {
    const key = `${kind}/${drop}`; if (ready.has(key)) return ready.get(key);
    const { color, parts } = SOLIDS[kind], pos = [], nor = [], col = [], half = thicknessMm / 2, put = (g, hex) => { const q = g.index ? g.toNonIndexed() : g, c = new THREE.Color(hex); pos.push(...q.attributes.position.array); nor.push(...q.attributes.normal.array); for (let i = q.attributes.position.count; i--;) col.push(c.r, c.g, c.b); };
    const cube = (x0, y0, x1, y1, z0, z1, hex) => put(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), hex);
    put(new THREE.ExtrudeGeometry(new THREE.Shape(UNO_OUTLINE.map(p => new THREE.Vector2(...p))), { depth: thicknessMm, bevelEnabled: false }).translate(0, 0, -half), color);
    for (const [x0, y0, x1, y1, tall, hex] of parts) cube(x0, y0, x1, y1, half, half + tall, hex);
    if (drop) for (const [x0, y0, x1, y1] of HEADERS) cube(x0, y0, x1, y1, Math.min(half, half + drop), Math.max(-half, -half + drop), 0x15181c);
    const g = new THREE.BufferGeometry(); for (const [name, list] of [['position', pos], ['normal', nor], ['color', col]]) g.setAttribute(name, new THREE.Float32BufferAttribute(list, 3));
    const made = { g, ink: new THREE.EdgesGeometry(g, 40) }; ready.set(key, made); return made;
  };
  return {
    build(b, edge) {
      const layers = b.at ? stackOf(b.board) : [], face = hasFace(b.board); if (!b.at || !face && !layers.length) return null;
      const f = facing(b), spec = boardById(b.board), { w, h } = spec, group = new THREE.Group();
      // bare：正在看這塊板的板面，先把上面的馬達盾板拿開
      for (const s of layers) if (!(b.bare && s.z > 0)) { const { g, ink } = unit(s.kind, !s.z ? 0 : s.z < 0 ? -s.z - thicknessMm : thicknessMm - s.z), at = [s.x - w / 2, s.y - h / 2, s.z], m = new THREE.Mesh(g, tinted); m.position.set(...at); group.add(m); if (edge) { const l = new THREE.LineSegments(ink, edge); l.raycast = () => {}; l.position.set(...at); group.add(l); } }
      const place = () => { const [u, v, n] = [f.u, f.v, f.n].map(k => new THREE.Vector3(k.x, k.y, k.z)); group.matrixAutoUpdate = false; group.matrix.makeBasis(u, v, n).setPosition(b.center.x, b.center.y, b.center.z); group.matrixWorldNeedsUpdate = true; return group; };
      if (!face) return place();
      const shape = new THREE.Shape(OUTLINES[boardType(b.board)].map(([x, y]) => new THREE.Vector2(x - w / 2, y - h / 2)));
      for (const p of [...spec.holes, ...spec.more || [], ...spec.align || []]) shape.holes.push(new THREE.Path().absarc(p.x - w / 2, p.y - h / 2, p.d / 2, 0, Math.PI * 2, true));
      const body = new THREE.ExtrudeGeometry(shape, { depth: thicknessMm, bevelEnabled: false, curveSegments: 12 }); body.translate(0, 0, -thicknessMm / 2); group.add(new THREE.Mesh(body, core));
      for (const back of [false, true]) {
        const geo = new THREE.ShapeGeometry(shape, 12), pos = geo.attributes.position, uv = geo.attributes.uv;
        for (let i = 0; i < pos.count; i++) { const s = pos.getX(i) / w + 0.5; uv.setXY(i, back ? 1 - s : s, pos.getY(i) / h + 0.5); }
        const face = new THREE.Mesh(geo, paint(b.board, back)); face.position.z = (back ? -1 : 1) * (thicknessMm / 2 + 0.03); group.add(face);
      }
      if (edge) { const ink = new THREE.LineSegments(new THREE.EdgesGeometry(body, 40), edge); ink.raycast = () => {}; group.add(ink); }
      return place();
    },
    dispose() { for (const m of mats.values()) { m.map?.dispose(); m.dispose(); } for (const { g, ink } of ready.values()) { g.dispose(); ink.dispose(); } tinted.dispose(); core.dispose(); }
  };
}

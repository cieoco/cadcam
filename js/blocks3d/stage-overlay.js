/** 機器人工作台的 3D 輔助：最大外形框、車頭／車尾標示、比賽道具、底色與格線。只負責顯示，不參與計算。 */
import * as THREE from '../vendor/three.module.js';

const label = (text, color, wide = 192) => {
  const c = document.createElement('canvas'); c.width = wide; c.height = 80;
  const g = c.getContext('2d'); g.font = "600 44px 'Microsoft JhengHei','PingFang TC','Noto Sans TC',sans-serif"; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = color; g.fillText(text, wide / 2, 40);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false })); s.scale.set(62 * wide / 192, 26, 1); s.raycast = () => {}; return s;
};
export function createStageOverlay(scene, { grid, partsBox }) {
  const root = new THREE.Group(); root.visible = false; scene.add(root);
  const clear = () => { root.traverse(o => { o.geometry?.dispose(); o.material?.map?.dispose(); o.material?.dispose?.(); }); root.clear(); };
  let key = '';
  const things = new THREE.Group(); things.visible = false; scene.add(things); let kept = '', ball = null;
  const still = o => { o.traverse(q => { q.raycast = () => {}; }); return o; };
  return {
    /** 比賽道具：ball { d, at, spot 地上那顆的位置 }、basket { open, h, at 底面中心, text }；座標是世界座標，axes＝車頭、左、上。null＝不畫。只有球的位置每幀更新。 */
    props(p) {
      things.visible = !!p; if (!p) return;
      const sig = JSON.stringify([p.ball?.d, p.ball?.spot, p.basket, p.axes, p.paint]);
      if (sig !== kept) {
        kept = sig; things.traverse(o => { o.geometry?.dispose(); o.material?.map?.dispose(); o.material?.dispose?.(); }); things.clear(); ball = null; const { ball: b, basket: k, axes, paint } = p;
        if (b) { const g = () => new THREE.SphereGeometry(b.d / 2, 32, 20); ball = still(new THREE.Mesh(g(), new THREE.MeshStandardMaterial({ color: paint.ball, roughness: .55 }))); things.add(ball);
          if (b.spot) { const s = still(new THREE.Mesh(g(), new THREE.MeshBasicMaterial({ color: paint.ball, transparent: true, opacity: .28, depthWrite: false }))); s.position.set(...b.spot); things.add(s); } }
        if (k) {
          const t = 3, w = k.open, mat = new THREE.MeshStandardMaterial({ color: paint.basket, roughness: .8, transparent: true, opacity: .55, side: THREE.DoubleSide, depthWrite: false }), ink = new THREE.LineBasicMaterial({ color: paint.line }), box = new THREE.Group();
          for (const [x, y, z, a, c, h] of [[-(w + t) / 2, 0, k.h / 2, t, w + 2 * t, k.h], [(w + t) / 2, 0, k.h / 2, t, w + 2 * t, k.h], [0, -(w + t) / 2, k.h / 2, w, t, k.h], [0, (w + t) / 2, k.h / 2, w, t, k.h]]) { const g = new THREE.BoxGeometry(a, c, h), m = new THREE.Mesh(g, mat); m.add(new THREE.LineSegments(new THREE.EdgesGeometry(g), ink)); m.position.set(x, y, z); box.add(m); }
          const tag = label(k.text, paint.text, 384); tag.position.set(0, 0, k.h + 22); box.add(tag);
          const [u, v, n] = axes.map(q => new THREE.Vector3(q[0], q[1], q[2])); box.matrixAutoUpdate = false; box.matrix.makeBasis(u, v, n).setPosition(...k.at); things.add(still(box));
        }
      }
      if (ball) ball.position.set(...p.ball.at);
    },
    /** 取景時要一起框進來的道具範圍。 */
    bounds: () => things.visible ? new THREE.Box3().setFromObject(things) : null,
    /** colors＝{ bg, major, minor }；跟著深色／淺色切換。 */
    theme({ bg, major, minor }) { scene.background.set(bg); const c = grid.geometry.attributes.color, a = new THREE.Color(major), b = new THREE.Color(minor), mid = Math.floor(c.count / 8) * 4; for (let i = 0; i < c.count; i++) { const q = i >= mid && i < mid + 4 ? a : b; c.setXYZ(i, q.r, q.g, q.b); } c.needsUpdate = true; },
    /** limit＝最大外形（可只填幾項）；沒有零件時只畫框。car＝只看車上的零件（還沒裝上的不算），前後標示照它排。front＝車頭朝世界 x 的哪一邊（1／-1）。超出的方向整個框轉紅。 */
    show({ limit, line, bad, text, front = 1, car = null }) {
      const box = partsBox(null), size = box ? box.getSize(new THREE.Vector3()) : new THREE.Vector3(200, 160, 60), at = box ? box.getCenter(new THREE.Vector3()) : new THREE.Vector3(), low = box ? box.min.z : 0;
      const over = !!limit && [['lengthMm', size.x], ['widthMm', size.y], ['heightMm', size.z]].some(([k, v]) => limit[k] > 0 && v > limit[k] + 0.05);
      const sig = JSON.stringify([limit, line, bad, text, front, !!car, size.toArray().map(Math.round), at.toArray().map(Math.round)]); if (sig === key) { root.visible = true; return over; }
      key = sig; clear(); root.visible = true;
      const w = limit?.lengthMm || size.x, d = limit?.widthMm || size.y, h = limit?.heightMm || size.z;
      if (limit) {
        const g = new THREE.EdgesGeometry(new THREE.BoxGeometry(w, d, h)), m = new THREE.LineSegments(g, over ? new THREE.LineBasicMaterial({ color: bad }) : new THREE.LineDashedMaterial({ color: line, dashSize: 12, gapSize: 9 }));
        m.computeLineDistances(); m.position.set(at.x, at.y, low + h / 2); m.raycast = () => {}; root.add(m);
        if (over) { const f = new THREE.Mesh(new THREE.BoxGeometry(w, d, h), new THREE.MeshBasicMaterial({ color: bad, transparent: true, opacity: .07, side: THREE.DoubleSide, depthWrite: false })); f.position.copy(m.position); f.raycast = () => {}; root.add(f); }
      }
      const own = car && partsBox(car), mid = own ? own.getCenter(new THREE.Vector3()) : at, far = Math.max(w, own ? own.max.x - own.min.x : size.x) / 2 + 46, a = label('車頭', text), b = label('車尾', text); a.position.set(mid.x + front * far, mid.y, low); b.position.set(mid.x - front * far, mid.y, low); root.add(a, b);
      return over;
    },
    hide() { root.visible = false; things.visible = false; }
  };
}

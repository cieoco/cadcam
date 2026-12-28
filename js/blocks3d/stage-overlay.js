/** 機器人工作台的 3D 輔助：最大外形框、車頭／車尾標示、底色與格線。只負責顯示，不參與計算。 */
import * as THREE from '../vendor/three.module.js';

const label = (text, color) => {
  const c = document.createElement('canvas'); c.width = 192; c.height = 80;
  const g = c.getContext('2d'); g.font = "600 44px 'Microsoft JhengHei','PingFang TC','Noto Sans TC',sans-serif"; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = color; g.fillText(text, 96, 40);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false })); s.scale.set(62, 26, 1); s.raycast = () => {}; return s;
};
export function createStageOverlay(scene, { grid, partsBox }) {
  const root = new THREE.Group(); root.visible = false; scene.add(root);
  const clear = () => { root.traverse(o => { o.geometry?.dispose(); o.material?.map?.dispose(); o.material?.dispose?.(); }); root.clear(); };
  let key = '';
  return {
    /** colors＝{ bg, major, minor }；跟著深色／淺色切換。 */
    theme({ bg, major, minor }) { scene.background.set(bg); const c = grid.geometry.attributes.color, a = new THREE.Color(major), b = new THREE.Color(minor), mid = Math.floor(c.count / 8) * 4; for (let i = 0; i < c.count; i++) { const q = i >= mid && i < mid + 4 ? a : b; c.setXYZ(i, q.r, q.g, q.b); } c.needsUpdate = true; },
    /** limit＝最大外形（可只填幾項）；沒有零件時只畫框。超出的方向整個框轉紅。 */
    show({ limit, line, bad, text }) {
      const box = partsBox(null), size = box ? box.getSize(new THREE.Vector3()) : new THREE.Vector3(200, 160, 60), at = box ? box.getCenter(new THREE.Vector3()) : new THREE.Vector3(), low = box ? box.min.z : 0;
      const over = !!limit && [['lengthMm', size.x], ['widthMm', size.y], ['heightMm', size.z]].some(([k, v]) => limit[k] > 0 && v > limit[k] + 0.05);
      const sig = JSON.stringify([limit, line, bad, text, size.toArray().map(Math.round), at.toArray().map(Math.round)]); if (sig === key) { root.visible = true; return over; }
      key = sig; clear(); root.visible = true;
      const w = limit?.lengthMm || size.x, d = limit?.widthMm || size.y, h = limit?.heightMm || size.z;
      if (limit) {
        const g = new THREE.EdgesGeometry(new THREE.BoxGeometry(w, d, h)), m = new THREE.LineSegments(g, over ? new THREE.LineBasicMaterial({ color: bad }) : new THREE.LineDashedMaterial({ color: line, dashSize: 12, gapSize: 9 }));
        m.computeLineDistances(); m.position.set(at.x, at.y, low + h / 2); m.raycast = () => {}; root.add(m);
        if (over) { const f = new THREE.Mesh(new THREE.BoxGeometry(w, d, h), new THREE.MeshBasicMaterial({ color: bad, transparent: true, opacity: .07, side: THREE.DoubleSide, depthWrite: false })); f.position.copy(m.position); f.raycast = () => {}; root.add(f); }
      }
      const far = Math.max(w, size.x) / 2 + 46, a = label('車頭', text), b = label('車尾', text); a.position.set(at.x + far, at.y, low); b.position.set(at.x - far, at.y, low); root.add(a, b);
      return over;
    },
    hide() { root.visible = false; }
  };
}

/** 選到／滑過的零件亮起來：在原本的網格上疊一層半透明色與邊線，不改材質、不重建場景。 */
import * as THREE from '../vendor/three.module.js';

export function createPartGlow(dynamic) {
  let rules = [], made = [], shade = null; const mats = new Map(), edges = new WeakMap();
  const mat = (color, fill) => { const k = `${color}/${fill}`; if (!mats.has(k)) mats.set(k, fill ? new THREE.MeshBasicMaterial({ color, transparent: true, opacity: fill, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }) : new THREE.LineBasicMaterial({ color })); return mats.get(k); };
  const lines = g => { if (!edges.has(g)) edges.set(g, new THREE.EdgesGeometry(g, 28)); return edges.get(g); };
  const hush = o => { o.raycast = () => {}; o.userData.glow = true; return o; };
  function clear() { for (const o of made) o.parent?.remove(o); made = []; }
  function refresh() {
    clear(); if (!rules.length) return; const found = [];
    dynamic.traverse(o => { if (!o.isMesh || o.isInstancedMesh || o.userData.glow || !o.visible) return; let k = o; while (k && k !== dynamic && k.userData.pickKey === undefined) k = k.parent; if (!k || k === dynamic) return; const r = rules.find(q => q.test(k.userData.pickKey, k.userData.partId)); if (r) found.push([o, r]); });
    for (const [o, r] of found) {
      const m = hush(new THREE.Mesh(o.geometry, mat(r.color, r.fill))); m.userData.baseMaterial = m.material; m.renderOrder = 3; o.add(m); made.push(m);
      if (r.edge) { const l = hush(new THREE.LineSegments(lines(o.geometry), mat(r.color, 0))); l.renderOrder = 4; o.add(l); made.push(l); }
    }
  }
  /** 把符合的零件照 matrix（世界座標，16 個數）多畫一份半透明的，看放好會是什麼樣子；null＝收掉。 */
  function ghost(test, matrix, color) {
    shade?.parent?.remove(shade); shade = null; if (!test) return; shade = new THREE.Group(); const at = new THREE.Matrix4().fromArray(matrix), found = []; dynamic.updateMatrixWorld(true);
    dynamic.traverse(o => { if (!o.isMesh || o.isInstancedMesh || o.userData.glow || !o.visible) return; let k = o; while (k && k !== dynamic && k.userData.pickKey === undefined) k = k.parent; if (k && k !== dynamic && test(k.userData.pickKey, k.userData.partId)) found.push(o); });
    for (const o of found) for (const m of [new THREE.Mesh(o.geometry, mat(color, .3)), new THREE.LineSegments(lines(o.geometry), mat(color, 0))]) { hush(m); m.matrixAutoUpdate = false; m.matrix.multiplyMatrices(at, o.matrixWorld); shade.add(m); }
    dynamic.parent.add(shade); shade.updateMatrixWorld(true);
  }
  /** 還不在場景裡的零件（改尺寸的候選）：由輪廓與厚度畫半透明板。solids 的姿態先乘 matrix 才是世界座標。 */
  function ghostSolids(solids, matrix, color) {
    ghost(null); if (!solids?.length) return; shade = new THREE.Group(); const at = new THREE.Matrix4().fromArray(matrix);
    for (const p of solids) {
      const loop = p.geometry.outlines[0]; if (!loop || loop.length < 3) continue; const g = new THREE.ExtrudeGeometry(new THREE.Shape(loop.map(q => new THREE.Vector2(q.x, q.y))), { depth: p.geometry.thicknessMm, bevelEnabled: false }), m = new THREE.Matrix4().fromArray(p.pose.matrix).premultiply(at);
      for (const o of [new THREE.Mesh(g, mat(color, .3)), new THREE.LineSegments(new THREE.EdgesGeometry(g, 28), mat(color, 0))]) { hush(o); o.matrixAutoUpdate = false; o.matrix.copy(m); shade.add(o); }
    }
    dynamic.parent.add(shade); shade.updateMatrixWorld(true);
  }
  return {
    ghost, ghostSolids,
    /** 半透明預覽佔的範圍（沒有就是 null），全覽時一起放進畫面。 */
    bounds() { const box = shade && new THREE.Box3().setFromObject(shade); return box && !box.isEmpty() ? box : null; },
    /** rules：[{ test(pickKey, partId), color, fill, edge }]，前面的優先。 */
    set(next) { rules = next || []; refresh(); }, refresh,
    /** 第一條規則亮起的範圍上緣中央，給名稱標籤用。 */
    top() { const box = new THREE.Box3(); for (const o of made) if (o.isMesh && o.material === mat(rules[0].color, rules[0].fill)) box.expandByObject(o); return box.isEmpty() ? null : { x: (box.min.x + box.max.x) / 2, y: (box.min.y + box.max.y) / 2, z: box.max.z }; }
  };
}

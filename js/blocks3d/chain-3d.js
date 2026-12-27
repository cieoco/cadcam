// 鏈輪與 #25 鏈條的 3D 形狀（viewer 第一次畫到才載入）。
// 鏈輪：薄圓盤（厚 2.8 mm）＋滾子槽與齒尖；鏈條：每節一個滾子圓柱＋兩側鏈板，沿兩輪外公切線與包角弧排列。
import * as THREE from 'three';
import { CHAIN_25 } from '../core/chain-drive.js';
import { sprocketOutline } from '../blocks/transmission-geometry.js';

import {chainRollerPoints, SPROCKET_THICKNESS} from '../blocks/chain-path.js';
export {chainRollerPoints, SPROCKET_THICKNESS};

export function sprocketGeometry(teeth, boreR) {
  const outline = sprocketOutline(teeth);
  const shape = new THREE.Shape();
  outline.forEach((q, i) => (i ? shape.lineTo(q.x, q.y) : shape.moveTo(q.x, q.y)));
  shape.closePath();
  const bore = new THREE.Path();
  bore.absarc(0, 0, boreR, 0, Math.PI * 2, true);
  shape.holes.push(bore);
  return new THREE.ExtrudeGeometry(shape, { depth: SPROCKET_THICKNESS, bevelEnabled: false, curveSegments: 8 });
}

// 回傳一個 Group：滾子（InstancedMesh）＋內外鏈板（InstancedMesh），中心面在 zMid。
export function chainGroup(b, materials) {
  const links = Math.max(2, Math.round(Number(b.links) || 0));
  const pts = chainRollerPoints(b.driver.center, b.driver.radius, b.driven.center, b.driven.radius, links);
  const group = new THREE.Group();
  if (pts.length < links) return group;
  const zMid = b.zMid;
  const roller = new THREE.InstancedMesh(new THREE.CylinderGeometry(CHAIN_25.rollerDiameter / 2, CHAIN_25.rollerDiameter / 2, CHAIN_25.innerWidth, 12), materials.roller, links);
  const plates = new THREE.InstancedMesh(new THREE.BoxGeometry(1, CHAIN_25.plateHeight, CHAIN_25.plateThickness), materials.plate, links * 2);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3();
  const flat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2);
  const side = CHAIN_25.innerWidth / 2 + CHAIN_25.plateThickness / 2;
  pts.forEach((a, i) => {
    const n = pts[(i + 1) % pts.length];
    m.compose(p.set(a.x, a.y, zMid), flat, s);
    roller.setMatrixAt(i, m);
    const len = Math.hypot(n.x - a.x, n.y - a.y) + CHAIN_25.plateHeight * 0.6;   // 鏈板長度略大於節距，兩端包住滾子
    q.setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.atan2(n.y - a.y, n.x - a.x));
    [-1, 1].forEach((sign, j) => {
      m.compose(p.set((a.x + n.x) / 2, (a.y + n.y) / 2, zMid + sign * side), q, s.set(len, 1, 1));
      plates.setMatrixAt(i * 2 + j, m);
    });
    s.set(1, 1, 1);
  });
  roller.instanceMatrix.needsUpdate = plates.instanceMatrix.needsUpdate = true;
  group.add(roller, plates);
  return group;
}

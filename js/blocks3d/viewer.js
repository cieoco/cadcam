import {addMecanumBase} from './mecanum-base.js';
import {stackControls} from './shaft-stack.js';
import {rollerPreview} from './roller-preview.js';
import {createCollisionOverlay} from './collision-overlay.js';
import {withPivotHardware} from './pivot-hardware.js';
import {partHoleDisplay} from './hole-display.js';
import {normalizeMaterialVoids,materialCircleContour} from '../blocks/material-voids.js';
import {diskOrientationMark} from '../blocks/disk-orientation.js';
import {wheelAppearance} from '../blocks/wheel-appearance.js';
import {retainedSceneKey,createSceneLifetime} from './scene-reuse.js';
import {createStageOverlay} from './stage-overlay.js';
import {createBoardFaces} from './board-face.js';
import {createSurfacePickFocus} from './surface-pick-focus.js';
import {createPartGlow} from './part-glow.js';
/**
 * blocks3d / viewer
 *
 * THREE.js 3D 預覽器（碰 DOM / WebGL 的 ui 層）。吃 scene-model.js 產生的「場景模型」，
 * 把每根桿擠出成「有厚度、打了孔的扁板」（沿用 2D 的冰棒棍外形），關節畫成銷柱。
 *
 * 唯讀：相機可繞、可縮放，但不編輯機構——建構/拖曳仍在 2D SVG 完成。
 *
 * 用法：
 *   const viewer = createViewer(containerEl);
 *   viewer.update(model);   // 每幀（或每次編輯）把最新姿勢推進來
 *   viewer.resize();        // 容器尺寸改變時
 *   viewer.dispose();       // 卸載
 */

import * as THREE from 'three';
import { OrbitControls } from '../vendor/OrbitControls.js';
import { createGearPath } from '../utils/gear-geometry.js';
import { applyMatrix4 } from './orthogonal-3d.js';
import { SPROCKET_THICKNESS, sprocketGeometry, chainGroup } from './chain-3d.js';
import { presetCameraPose } from './view-presets.js';
import { explodeOffsets } from './explode.js';

// 把一根桿（兩端 a、b、半徑 r、兩端孔徑 holeR）做成 THREE.Shape。
// 外形與 blocks.html 的 barHullPath 一致：兩端圓 + 外切線 + 半圓封口，外加兩個孔。
function stadiumShape(a, b, r, holeR) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dist = Math.hypot(dx, dy) || 1;
  const nx = dy / dist;   // 右側法線
  const ny = -dx / dist;

  const s1 = { x: a.x + nx * r, y: a.y + ny * r };
  const e1 = { x: b.x + nx * r, y: b.y + ny * r };
  const s2 = { x: b.x - nx * r, y: b.y - ny * r };
  const e2 = { x: a.x - nx * r, y: a.y - ny * r };

  const shape = new THREE.Shape();
  shape.moveTo(s1.x, s1.y);
  shape.lineTo(e1.x, e1.y);
  // b 端封口：從 e1 繞到 s2，外凸（CCW）
  shape.absarc(b.x, b.y, r,
    Math.atan2(e1.y - b.y, e1.x - b.x),
    Math.atan2(s2.y - b.y, s2.x - b.x), false);
  shape.lineTo(e2.x, e2.y);
  // a 端封口：從 e2 繞到 s1，外凸（CCW）
  shape.absarc(a.x, a.y, r,
    Math.atan2(e2.y - a.y, e2.x - a.x),
    Math.atan2(s1.y - a.y, s1.x - a.x), false);

  // 兩端鑽孔（反向繞，當作 hole）
  const ha = new THREE.Path();
  ha.absarc(a.x, a.y, holeR, 0, Math.PI * 2, true);
  const hb = new THREE.Path();
  hb.absarc(b.x, b.y, holeR, 0, Math.PI * 2, true);
  shape.holes.push(ha, hb);

  return shape;
}

// 膠囊形（stadium）孔路徑：給軌道挖長槽用。順時針繞（與圓孔同向），當作 hole。
function capsuleHolePath(a, b, r) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dist = Math.hypot(dx, dy) || 1;
  const nx = dy / dist;   // 右側法線
  const ny = -dx / dist;
  const aR = { x: a.x + nx * r, y: a.y + ny * r };
  const bR = { x: b.x + nx * r, y: b.y + ny * r };
  const aL = { x: a.x - nx * r, y: a.y - ny * r };
  const bL = { x: b.x - nx * r, y: b.y - ny * r };
  const p = new THREE.Path();
  p.moveTo(aR.x, aR.y);
  p.lineTo(bR.x, bR.y);
  p.absarc(b.x, b.y, r,
    Math.atan2(bR.y - b.y, bR.x - b.x),
    Math.atan2(bL.y - b.y, bL.x - b.x), true);   // b 端半圓（CW）
  p.lineTo(aL.x, aL.y);
  p.absarc(a.x, a.y, r,
    Math.atan2(aL.y - a.y, aL.x - a.x),
    Math.atan2(aR.y - a.y, aR.x - a.x), true);   // a 端半圓（CW）
  return p;
}

// 膠囊形（stadium）實心 THREE.Shape：給槽底有色墊片用（逆時針繞，當實心輪廓）。
function capsuleShape(a, b, r) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dist = Math.hypot(dx, dy) || 1;
  const nx = dy / dist;
  const ny = -dx / dist;
  const aR = { x: a.x + nx * r, y: a.y + ny * r };
  const bR = { x: b.x + nx * r, y: b.y + ny * r };
  const aL = { x: a.x - nx * r, y: a.y - ny * r };
  const bL = { x: b.x - nx * r, y: b.y - ny * r };
  const s = new THREE.Shape();
  s.moveTo(aR.x, aR.y);
  s.lineTo(bR.x, bR.y);
  s.absarc(b.x, b.y, r,
    Math.atan2(bR.y - b.y, bR.x - b.x),
    Math.atan2(bL.y - b.y, bL.x - b.x), false);
  s.lineTo(aL.x, aL.y);
  s.absarc(a.x, a.y, r,
    Math.atan2(aL.y - a.y, aL.x - a.x),
    Math.atan2(aR.y - a.y, aR.x - a.x), false);
  return s;
}

// 三點桿（三角板）做成 THREE.Shape：三個孔中心圓 + 外切線 hull + 三個角鑽孔。
// 外形與 2D 的 roundedTriangleHullPath 一致（三個等半徑圓的外切線 hull）。
function triPlateShape(corners, r, holeR) {
  const [A, B, C] = corners;
  const area = (B.x - A.x) * (C.y - A.y) - (B.y - A.y) * (C.x - A.x);
  const ordered = area < 0 ? [A, C, B] : [A, B, C]; // 走 CCW，外凸弧才朝外
  const tangent = (p, q) => {
    const dx = q.x - p.x, dy = q.y - p.y;
    const dist = Math.hypot(dx, dy) || 1;
    const nx = dy / dist, ny = -dx / dist; // 右側法線
    return {
      start: { x: p.x + nx * r, y: p.y + ny * r },
      end: { x: q.x + nx * r, y: q.y + ny * r },
    };
  };
  const ts = ordered.map((p, i) => tangent(p, ordered[(i + 1) % 3]));
  const shape = new THREE.Shape();
  shape.moveTo(ts[0].start.x, ts[0].start.y);
  for (let i = 0; i < 3; i++) {
    const curr = ts[i];
    const next = ts[(i + 1) % 3];
    const corner = ordered[(i + 1) % 3];
    shape.lineTo(curr.end.x, curr.end.y);
    // 角落外凸圓弧（CCW，與冰棒棍封口同向）
    shape.absarc(corner.x, corner.y, r,
      Math.atan2(curr.end.y - corner.y, curr.end.x - corner.x),
      Math.atan2(next.start.y - corner.y, next.start.x - corner.x), false);
  }
  // 三個角鑽孔
  ordered.forEach(p => {
    const h = new THREE.Path();
    h.absarc(p.x, p.y, holeR, 0, Math.PI * 2, true);
    shape.holes.push(h);
  });
  return shape;
}

function jawPlateShape(corners, r, holeR, turnSign = 0) {
  const [pivot, drive, tip] = corners;
  const dx = tip.x - pivot.x;
  const dy = tip.y - pivot.y;
  const len = Math.hypot(dx, dy);
  if (len <= 1e-6) return triPlateShape(corners, r, holeR);
  const ux = dx / len;
  const uy = dy / len;
  const cross = ux * (drive.y - pivot.y) - uy * (drive.x - pivot.x);
  const side = Number(turnSign) < 0 ? -1 : (Number(turnSign) > 0 ? 1 : (Math.sign(cross) || 1));
  const turn = side * 55 * Math.PI / 180;
  const cos = Math.cos(turn);
  const sin = Math.sin(turn);
  const ex = ux * cos - uy * sin;
  const ey = ux * sin + uy * cos;
  const extend = Math.max(38, Math.min(84, len * 0.58));
  const end = { x: tip.x + ex * extend, y: tip.y + ey * extend };
  const a = stadiumShape(drive, pivot, r, holeR);
  const b = stadiumShape(pivot, tip, r, holeR);
  const c = stadiumShape(tip, end, r, holeR);
  c.holes.pop(); // 夾爪末端不鑽孔。
  return [a, b, c];
}

function gearShape(gear, centerHoleR) {
  const pts = createGearPath({
    teeth: gear.teeth,
    module: gear.module,
    segmentsPerTooth: 5,
  });
  const shape = new THREE.Shape();
  if (!pts.length) return shape;
  shape.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) shape.lineTo(pts[i].x, pts[i].y);
  shape.closePath();

  const center = new THREE.Path();
  center.absarc(0, 0, centerHoleR, 0, Math.PI * 2, true);
  shape.holes.push(center);
  const angle = -gear.meshPhase;
  for (const h of gear.holes || []) {
    const hole = new THREE.Path();
    hole.absarc(h.u*Math.cos(angle)-h.v*Math.sin(angle), h.u*Math.sin(angle)+h.v*Math.cos(angle), h.diameter/2, 0, 2*Math.PI, true);
    shape.holes.push(hole);
  }
  return shape;
}

function polygonShape(points) {
  const shape = new THREE.Shape();
  if (!points || !points.length) return shape;
  shape.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < points.length; i++) shape.lineTo(points[i].x, points[i].y);
  shape.closePath();
  return shape;
}

function pulleyShape(radius, centerHoleR) {
  const shape = new THREE.Shape();
  shape.moveTo(radius, 0);
  shape.absarc(0, 0, radius, 0, Math.PI * 2, false);
  const center = new THREE.Path();
  center.absarc(0, 0, centerHoleR, 0, Math.PI * 2, true);
  shape.holes.push(center);
  return shape;
}

function doubleDShape(radius, flatWidth, boreR) {
  const r = Math.max(0.1, Number(radius) || 2.7);
  const halfFlat = Math.min(r * 0.98, Math.max(0.1, (Number(flatWidth) || 3.7) / 2));
  const xFlat = Math.sqrt(Math.max(0, r * r - halfFlat * halfFlat));
  const a = Math.atan2(halfFlat, xFlat);
  const shape = new THREE.Shape();
  shape.moveTo(xFlat, halfFlat);
  shape.lineTo(-xFlat, halfFlat);
  shape.absarc(0, 0, r, Math.PI - a, Math.PI + a, false);
  shape.lineTo(xFlat, -halfFlat);
  shape.absarc(0, 0, r, -a, a, false);
  shape.closePath();
  if (boreR > 0) {
    const bore = new THREE.Path();
    bore.absarc(0, 0, boreR, 0, Math.PI * 2, true);
    shape.holes.push(bore);
  }
  return shape;
}

function openBeltTangents(c1, r1, c2, r2) {
  const dx = c2.x - c1.x;
  const dy = c2.y - c1.y;
  const d = Math.hypot(dx, dy);
  if (!Number.isFinite(d) || d <= Math.abs(r1 - r2) || d < 1e-6) return [];
  const ux = dx / d, uy = dy / d;
  const nx = -uy, ny = ux;
  const h = (r1 - r2) / d;
  const k = Math.sqrt(Math.max(0, 1 - h * h));
  return [-1, 1].map(sign => {
    const vx = h * ux + sign * k * nx;
    const vy = h * uy + sign * k * ny;
    return {
      a: { x: c1.x + vx * r1, y: c1.y + vy * r1 },
      b: { x: c2.x + vx * r2, y: c2.y + vy * r2 }
    };
  });
}

function beltArcPoints(center, radius, from, to, awayFrom, steps = 24) {
  const a0 = Math.atan2(from.y - center.y, from.x - center.x);
  const a1 = Math.atan2(to.y - center.y, to.x - center.x);
  let ccw = a1 - a0;
  while (ccw < 0) ccw += Math.PI * 2;
  const cw = ccw - Math.PI * 2;
  const score = (delta) => {
    const mid = a0 + delta / 2;
    const p = { x: center.x + Math.cos(mid) * radius, y: center.y + Math.sin(mid) * radius };
    return Math.hypot(p.x - awayFrom.x, p.y - awayFrom.y);
  };
  const delta = score(ccw) >= score(cw) ? ccw : cw;
  const n = Math.max(4, Math.round(Math.abs(delta) / (Math.PI * 2) * steps));
  const pts = [];
  for (let i = 1; i <= n; i++) {
    const a = a0 + delta * (i / n);
    pts.push({ x: center.x + Math.cos(a) * radius, y: center.y + Math.sin(a) * radius });
  }
  return pts;
}

function openBeltPoints(c1, r1, c2, r2) {
  const t = openBeltTangents(c1, r1, c2, r2);
  if (t.length < 2) return [];
  return [
    t[0].a,
    t[0].b,
    ...beltArcPoints(c2, r2, t[0].b, t[1].b, c1),
    t[1].a,
    ...beltArcPoints(c1, r1, t[1].a, t[0].a, c2)
  ];
}

export function createViewer(container, {rendererFactory=()=>new THREE.WebGLRenderer({antialias:true}),controlsFactory=(camera,canvas)=>Object.assign(new OrbitControls(camera,canvas),{zoomToCursor:true})}={}) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#0f1420');

  const camera = new THREE.PerspectiveCamera(45, 1, 1, 20000);
  camera.position.set(0, 0, 600);

  const renderer = rendererFactory();
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  container.appendChild(renderer.domElement);
  const materialNotice=document.createElement('div');
  materialNotice.style.cssText='position:absolute;left:8px;bottom:8px;max-width:90%;padding:4px 7px;background:#fff3cd;color:#754b00;font-size:12px;pointer-events:none;display:none';
  container.appendChild(materialNotice);
  const unsupportedMaterial=new THREE.MeshBasicMaterial({color:0xd58a16,wireframe:true});

  let controls = controlsFactory(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;

  // 燈光：半球補光 + 主方向光，板面才有立體層次
  const hemisphere=new THREE.HemisphereLight(0xffffff, 0x2a2f3a, 1.0);
  scene.add(hemisphere);
  const key = new THREE.DirectionalLight(0xffffff, 1.1);
  key.position.set(0.5, 0.8, 1);
  scene.add(key);
  const fill = new THREE.DirectionalLight(0xafc4ff, 0.4);
  fill.position.set(-0.6, -0.3, -0.8);
  scene.add(fill);

  // 地面格線：XZ 平面、y=0，對應 2D 的地面基線
  const grid = new THREE.GridHelper(2000, 40, 0x3a4660, 0x222a3a);
  grid.position.y = 0;
  scene.add(grid);

  // 動態內容都掛在這個 group，update() 時整批換掉
  const dynamic = new THREE.Group();
  const surfacePickFocus=createSurfacePickFocus(dynamic);
  scene.add(dynamic);
  const syringeGroup=new THREE.Group();scene.add(syringeGroup);
  function clearSyringes(){syringeGroup.traverse(o=>{o.geometry?.dispose();if(o.material)o.material.dispose();});syringeGroup.clear();}
  function renderSyringes(items){
    clearSyringes();
    for(const s of items||[]){
      const plane=new THREE.Group();plane.userData.pickKey='syringe:'+s.id;syringeGroup.add(plane);
      if(s.matrix){plane.matrixAutoUpdate=false;plane.matrix.fromArray(s.matrix);}
      for(const tip of s.tips||[]){const sh=stadiumShape(tip.a,tip.b,4.5,1.5),m=new THREE.Mesh(new THREE.ExtrudeGeometry(sh,{depth:2,bevelEnabled:false}),new THREE.MeshStandardMaterial({color:'#dd9b39'}));m.position.z=s.z??12;plane.add(m);}
      const group=new THREE.Group();group.position.set(s.a.x,s.a.y,s.z??16);group.rotation.z=s.angle;group.scale.z=s.mountSide || 1;plane.add(group);
      const mesh=(geo,color,x,y=0,z=0)=>{const m=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({color,roughness:.6}));m.position.set(x,y,z);group.add(m);return m;};
      const cylinder=(r,len,x,color)=>{const m=mesh(new THREE.CylinderGeometry(r,r,len,24),color,x);m.rotation.z=Math.PI/2;};
      cylinder(s.r,s.end-s.start,(s.end+s.start)/2,'#d6e9e5');
      cylinder(1.5,8,s.start-4,'#e5ded0');
      mesh(new THREE.BoxGeometry(2,s.r*2+10,s.r*2),'#bac4b6',s.end);
      mesh(new THREE.BoxGeometry(Math.max(1,s.length-s.end),s.rodWidth,3),'#a89f92',(s.end+s.length)/2);
      const shape=new THREE.Shape();shape.moveTo(s.length-12,-5);shape.lineTo(s.length,-5);shape.absarc(s.length,0,5,-Math.PI/2,Math.PI/2,false);shape.lineTo(s.length-12,5);shape.closePath();
      const hole=new THREE.Path();hole.absarc(s.length,0,1.7,0,Math.PI*2,true);shape.holes.push(hole);
      mesh(new THREE.ExtrudeGeometry(shape,{depth:3,bevelEnabled:false}),'#b3ab9f',0,0,-1.5);
      if(s.clamp){
        const c=s.clamp,sh=new THREE.Shape();
        c.profile.forEach((p,i)=>i?sh.lineTo(p.y,p.z):sh.moveTo(p.y,p.z));sh.closePath();
        const band=new THREE.ExtrudeGeometry(sh,{depth:c.width,bevelEnabled:false});
        // The profile lives in YZ; extrude along the syringe axis X.
        band.rotateY(Math.PI/2);band.rotateX(Math.PI/2);band.translate(-c.width/2,0,0);
        mesh(band,'#647574',0);
        for(const foot of c.feet){
          const f=new THREE.Shape();foot.outline.forEach((p,i)=>i?f.lineTo(p.x,p.y):f.moveTo(p.x,p.y));f.closePath();
          const h=new THREE.Path();h.absarc(foot.hole.x,foot.hole.y,foot.hole.r,0,Math.PI*2,true);f.holes.push(h);
          mesh(new THREE.ExtrudeGeometry(f,{depth:c.thickness,bevelEnabled:false}),'#647574',0,0,c.baseZ);
        }
        // M3 reference hardware: washer + clamp + tube spacer + frame + nut.
        // Only draw a fastener when its frame hole and height were resolved.
        const ring=(outer,inner,height,x,y,z,color)=>{
          if(height<=.001)return;
          const sh=new THREE.Shape();sh.absarc(0,0,outer,0,Math.PI*2,false);
          const hole=new THREE.Path();hole.absarc(0,0,inner,0,Math.PI*2,true);sh.holes.push(hole);
          mesh(new THREE.ExtrudeGeometry(sh,{depth:height,bevelEnabled:false}),color,x,y,z);
        };
        for(const f of s.mount?.fasteners || []){
          const cap=c.baseZ+c.thickness,washerZ=cap;
          ring(f.spacerOuterDiameter/2,f.spacerInnerDiameter/2,f.spacerHeight,f.x,f.y,f.frameTopZ,'#b6bdc5');
          ring(f.washerDiameter/2,f.diameter/2+.1,f.washerThickness,f.x,f.y,washerZ,'#bdc7d0');
          ring(f.washerDiameter/2,f.diameter/2+.1,f.washerThickness,f.x,f.y,f.frameBottomZ-f.washerThickness,'#bdc7d0');
          const tip=f.frameBottomZ-f.washerThickness-f.nutHeight-1.2;
          const shaft=mesh(new THREE.CylinderGeometry(f.diameter/2,f.diameter/2,cap+f.washerThickness-tip,16),'#596575',f.x,f.y,(tip+cap+f.washerThickness)/2);shaft.rotation.x=Math.PI/2;
          const head=mesh(new THREE.CylinderGeometry(f.headDiameter/2,f.headDiameter/2,f.headHeight,6),'#475569',f.x,f.y,cap+f.washerThickness+f.headHeight/2);head.rotation.x=Math.PI/2;
          const nut=new THREE.Shape();for(let j=0;j<6;j++){const a=j*Math.PI/3,x=Math.cos(a)*f.nutDiameter/2,y=Math.sin(a)*f.nutDiameter/2;j?nut.lineTo(x,y):nut.moveTo(x,y);}nut.closePath();
          const bore=new THREE.Path();bore.absarc(0,0,f.diameter/2,0,Math.PI*2,true);nut.holes.push(bore);
          mesh(new THREE.ExtrudeGeometry(nut,{depth:f.nutHeight,bevelEnabled:false}),'#64748b',f.x,f.y,f.frameBottomZ-f.washerThickness-f.nutHeight);
        }
      }
    }
  }

  // 點選變半透明（ghost）：因為 update() 每幀重建 dynamic，隱藏狀態不能存在 mesh 上，
  // 改存在這個以 pickKey 為索引的 Set，重建時再套用。ghost 的部件仍可被點回實體。
  const ghosted = new Set();
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  let collisionOverlay=null;
  const setCollisionLocations=rows=>{if(!rows?.length){collisionOverlay?.set([]);return;}collisionOverlay ||= createCollisionOverlay(container,{project,subscribeProjection});collisionOverlay.set(rows);};
  let lastModel = null,holeDisplay="compact";
  try{holeDisplay=localStorage.getItem("blocks.3d.holes") || "compact";}catch{}
  let poseRevision=0;
  const lifetime=createSceneLifetime(),poseBindings=[],partObjects=[],childGroups=new Map();
  let bindingScope='';
  let geometryBuilds=0,geometryReuses=0,geometryDisposals=0;

  const holeR = 3.4;   // 板上孔徑（視覺用）
  const reservedHoleMat=new THREE.LineBasicMaterial({color:'#8dbcc4',transparent:true,opacity:.45,depthWrite:false});
  const pinMat = new THREE.MeshStandardMaterial({ color: 0x9aa4b2, metalness: 0.6, roughness: 0.35 });
  const bracketMat = new THREE.MeshStandardMaterial({ color: 0xd9dee5, metalness: 0.35, roughness: 0.4 });   // F1：金屬角碼
  const boardMat = new THREE.MeshStandardMaterial({ color: 0x1f6f54, metalness: 0.1, roughness: 0.7 });   // 控制板與電池（只畫電路板）
  const boardFaces = createBoardFaces(THREE);   // 有板檔的板子畫實際板面
  const slotMat = new THREE.MeshStandardMaterial({ color: 0x14171b, metalness: 0.3, roughness: 0.7 });
  const screwMat = new THREE.MeshStandardMaterial({ color: 0x3a3f47, metalness: 0.75, roughness: 0.38, side: THREE.DoubleSide });   // G2：M3 螺絲（深色鋼）
  const groundMat = new THREE.MeshStandardMaterial({ color: 0x34495e, metalness: 0.2, roughness: 0.8 });
  // TT 齒輪馬達：黃色齒輪箱 + 鐵灰色 DC 罐（與 2D drawTTMotor 同色系）
  const motorBoxMat = new THREE.MeshStandardMaterial({ color: 0xf7c948, metalness: 0.1, roughness: 0.55 });
  const motorCanMat = new THREE.MeshStandardMaterial({ color: 0x5f6b75, metalness: 0.5, roughness: 0.45 });
  // MG995 伺服：藍色殼體 + 白色舵盤（與 2D drawMG995Servo 同色系）
  const servoBodyMat = new THREE.MeshStandardMaterial({ color: 0x3d8bf0, metalness: 0.1, roughness: 0.5 });
  const servoHornMat = new THREE.MeshStandardMaterial({ color: 0xeef3fb, metalness: 0.1, roughness: 0.6 });
  const gearBoltMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, metalness: 0.15, roughness: 0.45 });
  const beltMat = new THREE.MeshStandardMaterial({ color: 0x1f2933, metalness: 0.05, roughness: 0.75 });
  const rollerMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, metalness: 0.2, roughness: 0.45 });
  // TT 馬達真實比例（mm）：齒輪箱 37(長)×22.5(寬)×16(厚)、DC 罐 ⌀20.5×22、輸出軸 ⌀~5。
  // 馬達躺在與機構平行的平面、沉在桿件背面；長軸(boxLen)朝機架方向，輸出軸沿 z。
  // shaftInset = 輸出軸距齒輪箱近端的距離（與 2D 的 ax 一致）。
  const MOTOR = {
    boxLen: 37, boxW: 22.5, boxThick: 16, canD: 20.5, canLen: 22,
    shaftR: 2.7, shaftFlatW: 3.7, shaftBoreR: 0.95,
    shaftInset: 11, gap: 1, collarR: 5.2, collarH: 3.2, shaftLen: 8
  };
  // MG995 標準伺服真實比例（mm）：本體 40×20×38、輸出軸距近端 10、舵盤 ⌀~20。
  const SERVO = { boxLen: 40, boxW: 20, boxThick: 38, hornR: 10, hornThick: 3, shaftInset: 10, gap: 1 };
  const MODULE_PLATE_COLOR = '#6b7f95';   // G1：模組固定板（比世界機架板 #465568 淡一些、偏藍灰）
  const matCache = new Map(); // color -> material（避免每幀重建材質）

  function plateMaterial(color) {
    if (!matCache.has(color)) {
      matCache.set(color, new THREE.MeshStandardMaterial({
        color: new THREE.Color(color),
        metalness: 0.1,
        roughness: 0.6,
        side: THREE.DoubleSide,
        polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1,   // 讓邊線（part.edge）不會跟板面互閃
      }));
    }
    return matCache.get(color);
  }
  const edgeCache = new Map(), xrayCache = new Map();
  const edgeMaterial = color => edgeCache.get(color) || edgeCache.set(color, new THREE.LineBasicMaterial({ color })).get(color);
  const xrayMaterial = color => xrayCache.get(color) || xrayCache.set(color, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: .1, depthWrite: false, side: THREE.DoubleSide })).get(color);

  // ghost 材質：把任一來源材質做成半透明複本（快取，避免逐幀重建）。
  // 用複本而非直接改共用材質，非 ghost 的部件材質才不受影響。
  const ghostMatCache = new Map();
  function ghostMaterialFor(mat) {
    if (!ghostMatCache.has(mat.uuid)) {
      const g = mat.clone();
      g.transparent = true;
      g.opacity = 0.16;
      g.depthWrite = false;
      ghostMatCache.set(mat.uuid, g);
    }
    return ghostMatCache.get(mat.uuid);
  }

  // 組立台預覽用的「半透明」：比使用者點選隱藏（0.16）濃一些，仍看得出形狀。
  const previewGhostMatCache = new Map();
  function previewGhostMaterialFor(mat) {
    if (!previewGhostMatCache.has(mat.uuid)) {
      const g = mat.clone();
      g.transparent = true;
      g.opacity = 0.42;
      g.depthWrite = false;
      previewGhostMatCache.set(mat.uuid, g);
    }
    return previewGhostMatCache.get(mat.uuid);
  }

  // B6 干涉高亮：把撞到的零件染紅（保留材質種類，只換顏色＋一點自發光）；快取複本避免逐幀重建。
  const redMatCache = new Map();
  function redMaterialFor(mat) {
    if (!redMatCache.has(mat.uuid)) {
      const r = mat.clone();
      if (r.color) r.color.set(0xe5322d);
      if (r.emissive) r.emissive.set(0x4a0805);
      r.transparent = false; r.opacity = 1;
      redMatCache.set(mat.uuid, r);
    }
    return redMatCache.get(mat.uuid);
  }
  function redify(obj) {
    obj.traverse(o => { if (o.isMesh && o.material && !Array.isArray(o.material)) o.material = redMaterialFor(o.material); });
  }
  // highlight：{ keys:Set<完整 pickKey>, prefixes:[前綴字串] }（prefix 例：'M2/' 整個直角子模組）
  let highlight = null;
  function isHighlightKey(key) {
    if (!highlight) return false;
    if (highlight.keys.has(key)) return true;
    return highlight.prefixes.some(p => key.startsWith(p));
  }
  // keys：陣列；以 '/*' 結尾的項目代表「該前綴底下全部」，其餘是完整 pickKey（例 'stick:LiftCrank_1'、'M2/gear:G1'、'frame'）。
  function setHighlight(keys) {
    const list = Array.isArray(keys) ? keys.filter(k => typeof k === 'string' && k) : [];
    const sig = list.slice().sort().join('\n');
    if (sig === (highlight ? highlight.sig : '')) return;
    highlight = list.length ? {
      sig, keys: new Set(list.filter(k => !k.endsWith('/*'))),
      prefixes: list.filter(k => k.endsWith('/*')).map(k => k.slice(0, -1))
    } : null;
    if(holeDisplay==='selected')lifetime.retire();
    if (lastModel) update(lastModel);
  }

  function ghostify(obj, preview = false) {
    obj.traverse(o => { if (o.isMesh) o.material = preview ? previewGhostMaterialFor(o.material) : ghostMaterialFor(o.material); });
  }

  // 組立台預覽：{ prefix, ids } —— prefix＝直角安裝子模組的 id（其 Group 內全部半透明）；
  // ids＝同平面子模組的零件／接點 id（pickKey 的 id 部分命中就半透明）。
  let previewGhost = null;
  let placementMemberId = null;
  let placementPartIds = new Set();
  let placementTargetKey = null;
  function isPlacementMember(key, partId) {
    if (!placementMemberId) return false;
    if (partId && placementPartIds.has(partId)) return true;
    if (key.startsWith(placementMemberId + '/')) return true;
    const memberKey = key.slice(key.lastIndexOf('/') + 1);
    return memberKey === 'stick:' + placementMemberId || memberKey === 'plate:' + placementMemberId;
  }
  function isPreviewGhostKey(rawKey, prefix=keyPrefix) {
    if (!previewGhost) return false;
    if (previewGhost.prefix && (prefix+rawKey).startsWith(previewGhost.prefix + '/')) return true;
    if (prefix || !previewGhost.ids || !previewGhost.ids.size) return false;
    const rest = rawKey.slice(rawKey.indexOf(':') + 1);
    return previewGhost.ids.has(rest) || rest.split('-').some(t => previewGhost.ids.has(t));
  }
  function setPreviewGhost(spec) {
    previewGhost = spec && (spec.prefix || (spec.ids && spec.ids.size)) ? { prefix: spec.prefix || null, ids: spec.ids ? new Set(spec.ids) : new Set() } : null;
    if (lastModel) update(lastModel);
  }

  // 統一的加入點：標上 pickKey 供點選判定；若該部件目前為 ghost 就套半透明材質。
  // sink／keyPrefix：直角安裝的子模組（model.orthogonal，O6）畫進自己的 Group，
  // 並用模組 id 當 pickKey 前綴，點選隱藏時不會與宿主同名零件互撞。
  let sink = dynamic;
  let keyPrefix = '';
  function addPart(obj, rawKey, {pickable=true,partId}={}) {
    const key = keyPrefix + rawKey;
    if(pickable)obj.userData.pickKey = key;
    if(partId)obj.userData.partId=partId;
    obj.traverse(o=>{if(o.isMesh)o.userData.baseMaterial=o.material;if(o.geometry)geometryBuilds++;});
    // 每個零件外包一層 wrap：分離（explode）只動 wrap.position，姿態更新改的是 obj.matrix，兩者互不覆蓋。
    const wrap=new THREE.Group();wrap.add(obj);
    partObjects.push({obj,wrap,key,rawKey,prefix:keyPrefix});
    if (isPlacementMember(key, obj.userData.partId) || isPreviewGhostKey(rawKey)) ghostify(obj, true);
    else if (ghosted.has(key)) ghostify(obj);
    else if (isHighlightKey(key)) redify(obj);
    sink.add(wrap);
    return obj;
  }
  function bindPose(obj,update){poseBindings.push({obj,scope:bindingScope,update});}
  function applyAppearance(){
    for(const {obj,key,rawKey,prefix} of partObjects){
      obj.traverse(o=>{if(o.isMesh)o.material=o.userData.baseMaterial;});
      if(isPlacementMember(key,obj.userData.partId)||isPreviewGhostKey(rawKey,prefix))ghostify(obj,true);else if(ghosted.has(key))ghostify(obj);else if(isHighlightKey(key))redify(obj);
    }
  }
  function updateRetainedPose(model){
    const scopes=new Map([['',model],...(model.orthogonal || []).map(c=>[c.id,c.model])]);
    for(const c of model.orthogonal || []){const group=childGroups.get(c.id);group.matrix.fromArray(c.matrix);group.matrixWorldNeedsUpdate=true;}
    for(const b of poseBindings)b.update(b.obj,scopes.get(b.scope),model);
    geometryReuses+=partObjects.reduce((n,p)=>{p.obj.traverse(o=>{if(o.geometry)n++;});return n;},0);
    applyAppearance();
    surfacePickFocus.refresh();
    applyExplode();
  }

  // G2：角碼一翼的幾何。有 hole：板面（兩個大尺寸軸）的矩形擠出厚度、挖一個圓孔（孔心依 hole.center 換算到板面座標），
  // 擠出後對中（z∈[−厚/2, +厚/2]）；沒有 hole：實心方塊（舊行為）。
  function bracketLegGeometry(b, ax, dims) {
    if (b.outline) {
      const shape=new THREE.Shape(b.outline.map(p=>new THREE.Vector2(p.x,p.y)));
      return new THREE.ExtrudeGeometry(shape,{depth:b.size.z,bevelEnabled:false}).translate(0,0,-b.size.z/2);
    }
    if (!b.hole || !b.hole.center) return new THREE.BoxGeometry(b.size.x, b.size.y, b.size.z);
    const ti = Number.isInteger(b.thicknessAxis) ? b.thicknessAxis : dims.indexOf(Math.min(...dims)), [ia, ib] = [0, 1, 2].filter(k => k !== ti);
    const hc = new THREE.Vector3(b.hole.center.x - b.center.x, b.hole.center.y - b.center.y, b.hole.center.z - b.center.z);
    const hx = hc.dot(ax[ia]), hy = hc.dot(ax[ib]);
    const w = dims[ia], h = dims[ib], th = dims[ti];
    const shape = new THREE.Shape();
    shape.moveTo(-w / 2, -h / 2); shape.lineTo(w / 2, -h / 2); shape.lineTo(w / 2, h / 2); shape.lineTo(-w / 2, h / 2); shape.closePath();
    const r = Math.max(0.2, (b.hole.diameterMm || 3) / 2);
    const hole = new THREE.Path(); hole.absarc(hx, hy, r, 0, Math.PI * 2, true); shape.holes.push(hole);
    const geo = new THREE.ExtrudeGeometry(shape, { depth: th, bevelEnabled: false, curveSegments: 24 });
    geo.translate(0, 0, -th / 2);
    return geo;
  }

  function clearDynamic() {
    surfacePickFocus.beforeRebuild();
    for (let i = dynamic.children.length - 1; i >= 0; i--) {
      const obj = dynamic.children[i];
      dynamic.remove(obj);
      // 含 group（馬達）：把底下每個 mesh 的 geometry 都釋放掉，避免逐幀洩漏
      obj.traverse(o => { if (o.geometry) {o.geometry.dispose();geometryDisposals++;} });
      // 材質有快取共用，不在這裡 dispose
    }
    poseBindings.length=0;partObjects.length=0;childGroups.clear();explodeCache=null;explodeApplied=false;
  }

  let initialized = false;
  const glow = createPartGlow(dynamic);
  let viewUp='y';

  const conveyor=rollerPreview(scene,container);
  function update(model) {
    conveyor.update(model);
    model=withPivotHardware(model);
    poseRevision++;
    if(model!==lastModel)setCollisionLocations(model?.collisionFindings || []);
    if(!model){clearDynamic();lifetime.retire();lastModel=null;return;}
    const nextUp=conveyor.upright?'x':model.viewUp==='z'?'z':'y';
    if(nextUp!==viewUp){
      viewUp=nextUp;camera.up.set(viewUp==='x'?1:0,viewUp==='y'?1:0,viewUp==='z'?1:0);
      // OrbitControls captures its up-axis quaternion in the constructor.
      // Recreate on basis changes so touch orbit/pan uses the same floor as the camera.
      const target=controls.target.clone();controls.dispose();
      controls=controlsFactory(camera,renderer.domElement);controls.target.copy(target);
      controls.enableDamping=true;controls.dampingFactor=.08;
      controls.addEventListener('start',beginInteraction);controls.addEventListener('end',endInteraction);
      grid.visible=viewUp!=='x';
      grid.rotation.x=viewUp==='z'?Math.PI/2:0;
      hemisphere.position.set(viewUp==='x'?1:0,viewUp==='y'?1:0,viewUp==='z'?1:0);
      key.position.set(.5,viewUp!=='y'?-1:.8,viewUp==='z'?.8:1);
      fill.position.set(-.6,viewUp==='z'?.8:-.3,viewUp==='z'?-.3:-.8);
      initialized=false;fitHeld=false;
    }
    const hadModel = !!lastModel;
    lastModel = model;
    renderSyringes(model.syringes);
    if(lifetime.begin(retainedSceneKey(model))){updateRetainedPose(model);focusCamera(model);return;}
    clearDynamic();bindingScope='';
    renderMaterialParts(model.materialParts || []);
    renderModel(model);
    // 直角安裝的子模組：各自的場景模型包進一個帶 4x4 矩陣的 Group（子平面 → 宿主座標）。
    (model.orthogonal || []).forEach(child => {
      if (!child || !child.model || !Array.isArray(child.matrix) || child.matrix.length !== 16) return;
      const group = new THREE.Group();
      group.matrixAutoUpdate = false;
      group.matrix.fromArray(child.matrix);
      group.matrixWorldNeedsUpdate = true;
      group.userData.orthogonalId = child.id;
      childGroups.set(child.id,group);
      dynamic.add(group);
      sink = group;
      keyPrefix = child.id + '/';
      bindingScope=child.id;
      try { renderModel(child.model); } finally { sink = dynamic; keyPrefix = '';bindingScope=''; }
    });
    // F1：金屬角碼（每處兩片、每片兩翼各一塊薄板）：主場景座標、淺金屬灰，跟著位姿每幀重畫。
    // G2：每一翼是「挖了圓孔的薄板」（擠出矩形＋圓孔），孔在翼的螺牙孔位置，看得到穿透；沒有 hole 資料時退回實心方塊。
    (model.brackets || []).forEach((b, i) => {
      if(b.materialPartId)return;
      if (!b || !b.center || !Array.isArray(b.axes) || b.axes.length !== 3 || !b.size) return;
      const ax = b.axes.map(a => new THREE.Vector3(a.x, a.y, a.z));
      const dims = [b.size.x, b.size.y, b.size.z];
      const face = b.board && !b.ghost && boardFaces.build(b, b.edge && edgeMaterial(b.edge));
      if (face) { keyPrefix = b.moduleId ? b.moduleId + '/' : ''; try { addPart(face, `bracket:${i}`); } finally { keyPrefix = ''; } return; }
      const mesh = new THREE.Mesh(bracketLegGeometry(b, ax, dims), b.ghost ? xrayMaterial('#c6a6ff') : b.board ? boardMat : bracketMat);
      if (b.edge) { const ink = new THREE.LineSegments(new THREE.EdgesGeometry(mesh.geometry, 28), edgeMaterial(b.edge)); ink.raycast = () => {}; mesh.add(ink); }
      mesh.matrixAutoUpdate = false;
      if (b.hole) {
        // 共用實體指定薄軸；舊盒體退回最小尺寸，其餘兩軸當板面的 x、y，z＝x×y（擠出方向，已對中到 −厚/2…+厚/2）
        const ti = Number.isInteger(b.thicknessAxis) ? b.thicknessAxis : dims.indexOf(Math.min(...dims)), [ia, ib] = [0, 1, 2].filter(k => k !== ti);
        mesh.matrix.makeBasis(ax[ia], ax[ib], new THREE.Vector3().crossVectors(ax[ia], ax[ib])).setPosition(b.center.x, b.center.y, b.center.z);
      } else {
        mesh.matrix.makeBasis(ax[0], ax[1], ax[2]).setPosition(b.center.x, b.center.y, b.center.z);
      }
      mesh.matrixWorldNeedsUpdate = true;
      // 帶模組 id 當 pickKey 前綴：組立台預覽整個子模組半透明時，角碼跟著半透明。
      keyPrefix = b.moduleId ? b.moduleId + '/' : '';
      try { addPart(mesh, `bracket:${i}`); } finally { keyPrefix = ''; }
    });
    // G2：鎖角碼的 M3 螺絲：頭座在木板外側面、軸沿孔軸穿過木板鎖進角碼，尖端略穿出；深色鋼，同樣帶模組 id 前綴。
    (model.screws || []).forEach((sc, i) => {
      if(sc.materialPartId)return;
      if (!sc || !sc.head || !sc.tip) return;
      const head = new THREE.Vector3(sc.head.x, sc.head.y, sc.head.z), tip = new THREE.Vector3(sc.tip.x, sc.tip.y, sc.tip.z);
      const len = head.distanceTo(tip);
      if (!(len > 1e-6)) return;
      const dir = tip.clone().sub(head).divideScalar(len);   // 頭 → 尖端
      const grp = new THREE.Group();
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry((sc.diameterMm || 3) / 2, (sc.diameterMm || 3) / 2, len, 16), screwMat);
      shaft.position.set(0, len / 2, 0);   // 局部 +y＝頭 → 尖端
      grp.add(shaft);
      // 圓頂圓盤頭（pan head）：旋轉輪廓，底面貼在頭座點、往背離角碼的方向凸出 headHeightMm
      const hr = (sc.headDiameterMm || 5.5) / 2, hh = sc.headHeightMm || 2;
      const prof = [[0, 0], [hr, 0], [hr, hh * 0.55], [hr * 0.86, hh * 0.85], [hr * 0.5, hh], [0, hh]].map(([x, y]) => new THREE.Vector2(x, -y));
      const headMesh = new THREE.Mesh(new THREE.LatheGeometry(prof, 20), screwMat);
      grp.add(headMesh);
      // 十字／一字槽：小的深色槽讓頭看起來像螺絲
      const slot = new THREE.Mesh(new THREE.BoxGeometry(hr * 1.4, 0.35, 0.5), slotMat);
      slot.position.set(0, -hh - 0.05, 0);
      grp.add(slot);
      grp.matrixAutoUpdate = false;
      grp.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
      grp.position.copy(head);
      grp.updateMatrix();
      grp.matrixWorldNeedsUpdate = true;
      keyPrefix = sc.moduleId ? sc.moduleId + '/' : '';
      try { addPart(grp, `screw:${i}`); } finally { keyPrefix = ''; }
    });
    applyExplode();
    focusCamera(model);
    glow.refresh();
    surfacePickFocus.afterRebuild();
    if (onRebuilt) onRebuilt({ first: !hadModel, sinceStart: performance.now() - startedAt });
  }

  // Representation only: every material island and machining feature comes from
  // the shared local catalog; pose matrices are already complete world poses.
  const diskInk=new THREE.MeshBasicMaterial({color:'#075985',side:THREE.DoubleSide,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2}),diskHalo=new THREE.MeshBasicMaterial({color:'#ffffff',side:THREE.DoubleSide,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1});
  function addDiskMark(mesh,part){
    if(!part.diskMark)return;
    const {radius,fixed,angle}=part.diskMark,mark=diskOrientationMark(radius,fixed,angle);
    // 貼在正反板面並沿用板件姿態；不改輪廓、孔或切槽，也不攔截點選。
    for(const side of [-1,1])for(const [i,rings] of [mark.outline,mark.ink].entries())for(const ring of rings){
      const shape=new THREE.Shape();ring.forEach((p,j)=>j?shape.lineTo(p.x,p.y):shape.moveTo(p.x,p.y));shape.closePath();
      const ink=new THREE.Mesh(new THREE.ShapeGeometry(shape),i?diskInk:diskHalo);
      ink.position.z=(side===1?part.geometry.thicknessMm:0)+side*(.04+i*.02);ink.raycast=()=>{};mesh.add(ink);
    }
  }
  function renderMaterialParts(parts) {
    const unverified=[];
    const inside=(p,ring)=>{let hit=false;for(let i=0,j=ring.length-1;i<ring.length;j=i++){
      const a=ring[i],b=ring[j];if((a.y>p.y)!==(b.y>p.y)&&p.x<(b.x-a.x)*(p.y-a.y)/(b.y-a.y)+a.x)hit=!hit;
    }return hit;};
    for(const part of parts) {
      const g=part.geometry,full=holeDisplay==='all'||holeDisplay==='selected'&&isHighlightKey(part.pickKey),display=partHoleDisplay(lastModel,part,full);
      if(part.wheelAppearance){
        // Visual purchased-wheel mesh; the shared fabrication catalog retains only the TT bore.
        const radius=part.wheelAppearance.radius,appearance=wheelAppearance(radius),group=new THREE.Group();
        const tire=new THREE.Shape();tire.absarc(0,0,radius,0,Math.PI*2,false);
        const inner=new THREE.Path();inner.absarc(0,0,appearance.hubRadius,0,Math.PI*2,true);tire.holes.push(inner);
        const hub=new THREE.Shape();hub.absarc(0,0,appearance.hubRadius,0,Math.PI*2,false);
        for(const h of [...appearance.holes,...g.holes]){const path=new THREE.Path();path.absarc(h.x,h.y,h.r,0,Math.PI*2,true);hub.holes.push(path);}
        for(const c of g.cutouts){const path=new THREE.Path();c.points.forEach((p,i)=>i?path.lineTo(p.x,p.y):path.moveTo(p.x,p.y));path.closePath();hub.holes.push(path);}
        for(const [shape,color] of [[tire,'#17191c'],[hub,'#f8fafc']])group.add(new THREE.Mesh(new THREE.ExtrudeGeometry(shape,{depth:g.thicknessMm,bevelEnabled:false,curveSegments:48}),plateMaterial(color)));
        group.matrixAutoUpdate=false;group.matrix.fromArray(part.pose.matrix);group.matrixWorldNeedsUpdate=true;group.userData.partId=part.partId;group.userData.geometryVersion=g.geometryVersion;
        addPart(group,part.pickKey);bindPose(group,(o,m,root)=>{const next=root.materialParts.find(p=>p.partId===part.partId);o.matrix.fromArray(next.pose.matrix);o.matrixWorldNeedsUpdate=true;});continue;
      }
      if(g.solid?.kind==='pan-head') {
        const group=new THREE.Group(),profile=g.solid.profile.map(([r,z])=>new THREE.Vector2(r,z));
        const head=new THREE.Mesh(new THREE.LatheGeometry(profile,20),screwMat);
        head.rotation.x=Math.PI/2;group.add(head);
        const slot=new THREE.Mesh(new THREE.BoxGeometry(g.solid.radiusMm*1.4,.5,.35),slotMat);
        slot.position.z=-.05;group.add(slot);
        group.matrixAutoUpdate=false;group.matrix.fromArray(part.pose.matrix);group.matrixWorldNeedsUpdate=true;
        group.userData.partId=part.partId;group.userData.geometryVersion=g.geometryVersion;
        addPart(group,part.pickKey);
        bindPose(group,(o,m,root)=>{const next=root.materialParts.find(p=>p.partId===part.partId);o.matrix.fromArray(next.pose.matrix);o.matrixWorldNeedsUpdate=true;});continue;
      }
      for(const ring of g.outlines) {
        const shape=new THREE.Shape();shape.moveTo(ring[0].x,ring[0].y);ring.slice(1).forEach(p=>shape.lineTo(p.x,p.y));shape.closePath();
        const rawVoids=[...display.holes.filter(h=>inside(h,ring)).map(h=>({circle:h,points:materialCircleContour(h,true)})),...g.cutouts.filter(c=>c.points.length&&inside(c.points[0],ring)).map(c=>({points:c.points}))];
        let voids,diagnostic=null;
        try{voids=normalizeMaterialVoids(rawVoids);}catch(e){
          voids=[];diagnostic=e.message;unverified.push(part.partId);
        } // Keep a visible wireframe outline when machining voids cannot be represented.
        for(const v of voids){const path=new THREE.Path();if(v.circle){const h=v.circle;path.absarc(h.x,h.y,h.r,0,Math.PI*2,true);}else{path.moveTo(v.points[0].x,v.points[0].y);v.points.slice(1).forEach(p=>path.lineTo(p.x,p.y));path.closePath();}shape.holes.push(path);}
        const geo=new THREE.ExtrudeGeometry(shape,{depth:g.thicknessMm,bevelEnabled:false,curveSegments:24});
        const material=diagnostic?unsupportedMaterial:g.kind==='bracket-wing'?bracketMat:g.kind.startsWith('screw')?gearBoltMat:plateMaterial(part.color || '#8799aa');
        const seeThrough=conveyor.active&&!diagnostic&&conveyor.isSide(part.partId);
        const mesh=new THREE.Mesh(geo,part.xray?xrayMaterial(part.color):seeThrough?ghostMaterialFor(material):material);
        // part.edge：機器人工作台依功能上色的邊線，見 stage-ui.js
        if(part.edge){const ink=new THREE.LineSegments(new THREE.EdgesGeometry(geo,28),edgeMaterial(part.edge));ink.raycast=()=>{};mesh.add(ink);}
        mesh.matrixAutoUpdate=false;mesh.matrix.fromArray(part.pose.matrix);mesh.matrixWorldNeedsUpdate=true;
        mesh.userData.partId=part.partId;mesh.userData.geometryVersion=g.geometryVersion;
        if(diagnostic)mesh.userData.geometryDiagnostic=diagnostic;
        if(full&&display.reserved.length){
          const vertices=[];for(const h of display.reserved.filter(h=>inside(h,ring)))for(const z of [-.06,g.thicknessMm+.06])for(let i=0;i<16;i++)for(const t of [i,i+1])vertices.push(h.x+h.r*Math.cos(t*Math.PI/8),h.y+h.r*Math.sin(t*Math.PI/8),z);
          const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));const ink=new THREE.LineSegments(geo,reservedHoleMat);ink.raycast=()=>{};mesh.add(ink);
        }
        if(part.chassisDeck===1)addMecanumBase(mesh,!!part.xray);
        addDiskMark(mesh,part);
        addPart(mesh,part.pickKey);
        bindPose(mesh,(o,m,root)=>{const next=root.materialParts.find(p=>p.partId===part.partId);o.matrix.fromArray(next.pose.matrix);o.matrixWorldNeedsUpdate=true;});
      }
    }
    materialNotice.textContent=unverified.length?`材料輪廓尚無法驗證（橙色線框）：${[...new Set(unverified)].join('、')}`:'';
    materialNotice.style.display=unverified.length?'':'none';
  }

  function renderModel(model) {

    // 機架：直接使用 2D / DXF 共用的 frameGeometry，孔位與加工輸出完全一致。
    if (model.frame && !model.frame.materialPartId && Array.isArray(model.frame.outlines)) {
      model.frame.outlines.forEach((outline,index)=>{
        if(!Array.isArray(outline)||outline.length<3)return;
        const shape=new THREE.Shape(); shape.moveTo(outline[0].x,outline[0].y);
        outline.slice(1).forEach(p=>shape.lineTo(p.x,p.y)); shape.closePath();
        if(index===0)(model.frame.holes||[]).forEach(h=>{ const path=new THREE.Path(); path.absarc(h.x,h.y,Math.max(.2,h.r),0,Math.PI*2,false); shape.holes.push(path); });
        // 非圓形切割（MG995 穿板槽）：多邊形內孔，同樣只挖在主外形上。
        if(index===0)(model.frame.cutouts||[]).forEach(c=>{ const pts=c.points; if(!Array.isArray(pts)||pts.length<3)return;
          const path=new THREE.Path(); path.moveTo(pts[0].x,pts[0].y); pts.slice(1).forEach(p=>path.lineTo(p.x,p.y)); path.closePath(); shape.holes.push(path); });
        const geo=new THREE.ExtrudeGeometry(shape,{depth:model.frame.thickness,bevelEnabled:false,curveSegments:24});
        const mesh=new THREE.Mesh(geo,plateMaterial(model.frame.color||'#465568')); mesh.position.z=model.frame.z; addPart(mesh,'frame');
      });
    }

    // G1：已安裝模組的固定板（<id>-frame）：與世界機架板同一套擠出（外框＋圓孔＋MG995 開口），色調略不同；
    // pickKey＝modframe:<模組 id>（直角子模組的子場景自動加 `${plane}/` 前綴）。z＝板底面（墊在該模組零件正下方）。
    (model.modulePlates || []).forEach(pl => {
      if(pl.materialPartId)return;
      const outline = pl && pl.outline;
      if (!Array.isArray(outline) || outline.length < 3) return;
      const shape = new THREE.Shape(); shape.moveTo(outline[0].x, outline[0].y);
      outline.slice(1).forEach(p => shape.lineTo(p.x, p.y)); shape.closePath();
      (pl.holes || []).forEach(h => { const path = new THREE.Path(); path.absarc(h.x, h.y, Math.max(0.2, h.r), 0, Math.PI * 2, false); shape.holes.push(path); });
      (pl.cutouts || []).forEach(c => {
        const pts = c && c.points; if (!Array.isArray(pts) || pts.length < 3) return;
        const path = new THREE.Path(); path.moveTo(pts[0].x, pts[0].y); pts.slice(1).forEach(p => path.lineTo(p.x, p.y)); path.closePath(); shape.holes.push(path);
      });
      const geo = new THREE.ExtrudeGeometry(shape, { depth: pl.thicknessMm, bevelEnabled: false, curveSegments: 24 });
      const mesh = new THREE.Mesh(geo, plateMaterial(MODULE_PLATE_COLOR)); mesh.position.z = pl.z;
      addPart(mesh, `modframe:${pl.moduleId}`);
    });

    // 桿件：擠出成扁板
    model.sticks.forEach(s => {
      if(s.materialPartId)return;
      let shape;
      if (s.outline && s.outline.length >= 3) {
        shape = new THREE.Shape();
        shape.moveTo(s.outline[0].x, s.outline[0].y);
        s.outline.slice(1).forEach(p => shape.lineTo(p.x, p.y));
        shape.closePath();
        (s.holes || []).forEach(h => { const path = new THREE.Path(); path.absarc(h.x, h.y, Math.max(0.2, h.r), 0, Math.PI * 2, true); shape.holes.push(path); });
        (s.cutouts || []).forEach(c => {
          if (!c?.points || c.points.length < 3) return;
          const path = new THREE.Path(); path.moveTo(c.points[0].x, c.points[0].y);
          c.points.slice(1).forEach(p => path.lineTo(p.x, p.y)); path.closePath(); shape.holes.push(path);
        });
      } else {
        shape = stadiumShape(s.a, s.b, s.r, holeR);
      }
      const geo = new THREE.ExtrudeGeometry(shape, {
        depth: s.thickness,
        bevelEnabled: false,
        curveSegments: 24,
      });
      const mesh = new THREE.Mesh(geo, plateMaterial(s.color));
      mesh.position.z = s.z;     // 幾何已是世界 XY 絕對座標，只需抬 z
      addPart(mesh, 'stick:' + s.id);
    });

    // 三點桿：擠出成實心三角板（取代它三條邊各自的桿）
    (model.plates || []).forEach(pl => {
      if(pl.materialPartId)return;
      let shape;
      if (pl.outline && pl.outline.length >= 3) {
        // 共用板形（world 座標）：夾爪等直接沿用 2D/DXF 外形與孔位，形狀完全一致。
        shape = new THREE.Shape();
        shape.moveTo(pl.outline[0].x, pl.outline[0].y);
        pl.outline.slice(1).forEach(p => shape.lineTo(p.x, p.y));
        shape.closePath();
        (pl.holes || []).forEach(h => { const path = new THREE.Path(); path.absarc(h.x, h.y, Math.max(0.2, h.r), 0, Math.PI * 2, true); shape.holes.push(path); });
        // 非圓形切割（如 MG995 穿板槽）：多邊形子路徑挖空
        (pl.cutouts || []).forEach(c => {
          if (!c || !Array.isArray(c.points) || c.points.length < 3) return;
          const path = new THREE.Path();
          path.moveTo(c.points[0].x, c.points[0].y);
          c.points.slice(1).forEach(p => path.lineTo(p.x, p.y));
          path.closePath();
          shape.holes.push(path);
        });
      } else {
        shape = pl.shape === 'jaw' ? jawPlateShape(pl.corners, pl.r, holeR, pl.jawTurnSign) : triPlateShape(pl.corners, pl.r, holeR);
      }
      const geo = new THREE.ExtrudeGeometry(shape, {
        depth: pl.thickness,
        bevelEnabled: false,
        curveSegments: 24,
      });
      const mesh = new THREE.Mesh(geo, plateMaterial(pl.color));
      mesh.position.z = pl.z;
      addPart(mesh, 'plate:' + (pl.ids || []).join('-'));
    });

    // 滑塊軌道：m1-m2 承載桿擠成扁條（兩端鎖孔＝固定螺絲），沿行程方向挖一條長槽
    (model.rails || []).forEach((r, ri) => {
      const railKey = 'rail:' + ri;
      const shape = stadiumShape(r.a, r.b, r.r, holeR);
      if (r.slot) shape.holes.push(capsuleHolePath(r.slot.a, r.slot.b, r.slot.half));
      const geo = new THREE.ExtrudeGeometry(shape, {
        depth: r.thickness,
        bevelEnabled: false,
        curveSegments: 24,
      });
      const mesh = new THREE.Mesh(geo, plateMaterial(r.color));
      mesh.position.z = r.z;
      addPart(mesh, railKey,{partId:r.id});

      // 槽底有色墊片：墊在洞後方、只填底部一小段厚度 → 看起來像「有色底的凹槽」而非透空黑洞
      if (r.slot && r.slot.color) {
        const floorGeo = new THREE.ExtrudeGeometry(
          capsuleShape(r.slot.a, r.slot.b, r.slot.half),
          { depth: 1.5, bevelEnabled: false, curveSegments: 20 });
        const floor = new THREE.Mesh(floorGeo, plateMaterial(r.slot.color));
        floor.position.z = r.z;   // 與軌道背面齊，凹槽剩 (thickness-1.5) 的深度
        addPart(floor, railKey,{partId:r.id});
      }
    });

    // 滑件：短滑件本體連起前後兩螺絲；兩根導引螺絲沿 z 穿過軌道槽（中心銷接連桿由 pins 處理）
    (model.carriages || []).forEach((c, ci) => {
      const carKey = 'carriage:' + ci;
      const shape = stadiumShape(c.bodyA, c.bodyB, c.bodyR, c.screwR);
      const geo = new THREE.ExtrudeGeometry(shape, {
        depth: c.thickness,
        bevelEnabled: false,
        curveSegments: 20,
      });
      const body = new THREE.Mesh(geo, plateMaterial(c.color));
      body.position.z = c.z;
      addPart(body, carKey,{partId:c.id});
      (c.screws || []).forEach(s => {
        const h = Math.max(1, c.screwZ1 - c.screwZ0);
        const pin = new THREE.Mesh(new THREE.CylinderGeometry(c.screwR, c.screwR, h, 16), pinMat);
        pin.rotation.x = Math.PI / 2;
        pin.position.set(s.x, s.y, (c.screwZ0 + c.screwZ1) / 2);
        addPart(pin, carKey,{partId:c.id});
      });
    });

    // 齒輪：和 2D 共用齒形產生器，整條嚙合鏈在同一個內側 z 平面。
    // 齒形本體套 meshPhase 讓齒對齒隙；輪緣輸出銷另依 solver p2 畫在真實位置。
    (model.gears || []).forEach(g => {
      if(!g.materialPartId) {
      const group = new THREE.Group();
      group.position.set(g.center.x, g.center.y, 0);
      group.rotation.z = g.angle + g.meshPhase;

      const shape = gearShape(g, holeR * 1.05);
      const geo = new THREE.ExtrudeGeometry(shape, {
        depth: g.thickness,
        bevelEnabled: false,
        curveSegments: 18,
      });
      const body = new THREE.Mesh(geo, plateMaterial(g.color));
      body.position.z = g.z;
      group.add(body);
      addPart(group, 'gear:' + g.id);
      }

      if (g.partGeometry && !(g.partGeometry.holes || []).some(h => h.layer === 'PIN_HOLE')) return;
      const boltH = Math.max(1, g.thickness * 0.35);
      const pinR = Math.max(0.5, Number(g.pinHoleDiameter || 5) / 2);
      const bolt = new THREE.Mesh(new THREE.CylinderGeometry(pinR, pinR, boltH, 20), gearBoltMat);
      bolt.rotation.x = Math.PI / 2;
      bolt.position.set(g.pin.x, g.pin.y, g.z + g.thickness + boltH / 2 + 0.2);
      addPart(bolt, 'gear:' + g.id);
      bindPose(bolt,(o,m)=>{const next=m.gears.find(p=>p.id===g.id);o.position.set(next.pin.x,next.pin.y,next.z+next.thickness+boltH/2+.2);});
    });

    // 齒條：和齒輪同在內側傳動平面，齒形本身擠出成一片有厚度的齒桿。
    (model.racks || []).forEach(r => {
      if(r.materialPartId)return; // Common fabrication material already includes its holes and slot.
      const group = new THREE.Group();
      group.position.set(r.ref.x, r.ref.y, 0);
      group.rotation.z = (r.axisDeg || 0) * Math.PI / 180;
      const shape = polygonShape(r.local);
      if (r.slot) shape.holes.push(capsuleHolePath(r.slot.a, r.slot.b, r.slot.half));
      const geo = new THREE.ExtrudeGeometry(shape, {
        depth: r.thickness,
        bevelEnabled: false,
        curveSegments: 8,
      });
      const mesh = new THREE.Mesh(geo, plateMaterial(r.color));
      mesh.position.z = r.z;
      group.add(mesh);
      if (r.slot && r.slot.color) {
        const floorGeo = new THREE.ExtrudeGeometry(
          capsuleShape(r.slot.a, r.slot.b, r.slot.half),
          { depth: 1.2, bevelEnabled: false, curveSegments: 16 });
        const floor = new THREE.Mesh(floorGeo, plateMaterial(r.slot.color));
        floor.position.z = r.z;
        group.add(floor);
      }
      addPart(group, 'rack:' + r.id);
    });

    // 皮帶輪與皮帶：圓盤留中心孔，輪緣銷由 solver 位置決定；皮帶用閉合管線繞外公切線。
    (model.pulleys || []).forEach(p => {
      const group = new THREE.Group();
      group.position.set(p.center.x, p.center.y, 0);
      group.rotation.z = p.angle || 0;
      // 鏈輪（買現成的金屬件）：薄圓盤＋滾子槽；一般皮帶輪維持原樣。
      const sprocket = p.kind === 'sprocket' && p.teeth >= 3;
      const thick = sprocket ? SPROCKET_THICKNESS : p.thickness;
      if (!p.materialPartId) {
        const geo = sprocket ? sprocketGeometry(p.teeth, holeR * 1.05) : new THREE.ExtrudeGeometry(pulleyShape(p.radius, holeR * 1.05), {
          depth: p.thickness,
          bevelEnabled: false,
          curveSegments: 36,
        });
        const disk = new THREE.Mesh(geo, plateMaterial(p.color));
        disk.position.z = p.z;
        group.add(disk);
      }

      if (!sprocket) {
        const groove = new THREE.Mesh(
          new THREE.TorusGeometry(Math.max(1, p.radius - 2.2), 0.8, 8, 48),
          plateMaterial('#7f4a17'));
        groove.position.z = p.z + p.thickness + 0.35;
        group.add(groove);
      }

      if(p.rollerWidth>0){
        const roller=new THREE.Mesh(new THREE.CylinderGeometry(p.radius,p.radius,p.rollerWidth,40),plateMaterial('#238f78'));
        roller.rotation.x=Math.PI/2; roller.position.z=p.z+p.thickness/2; group.add(roller);
      }

      const spokeLen = Math.max(1, p.pinRadius);
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(spokeLen, 2.4, 1.8), plateMaterial(p.color));
      spoke.position.set(spokeLen / 2, 0, p.z + thick + 1.2);
      group.add(spoke);
      addPart(group, 'pulley:' + p.id);

      const boltH = Math.max(1, thick * 0.35);
      const bolt = new THREE.Mesh(new THREE.CylinderGeometry(holeR * 1.05, holeR * 1.05, boltH, 20), gearBoltMat);
      bolt.rotation.x = Math.PI / 2;
      bolt.position.set(p.pin.x, p.pin.y, p.z + thick + boltH / 2 + 0.2);
      addPart(bolt, 'pulley:' + p.id);
    });

    (model.belts || []).forEach(b => {
      if (b.materialPartId) return;
      if (b.kind === 'chain') {   // #25 鏈條：滾子＋鏈板，放在鏈輪的中心面
        addPart(chainGroup({ ...b, zMid: b.driver.z + SPROCKET_THICKNESS / 2 }, { roller: plateMaterial('#1f2933'), plate: plateMaterial(b.color || '#34495e') }), 'belt:' + b.id);
        return;
      }
      const pts = openBeltPoints(b.driver.center, b.driver.radius, b.driven.center, b.driven.radius);
      if (pts.length < 4) return;
      const curve = new THREE.CatmullRomCurve3(
        pts.map(p => new THREE.Vector3(p.x, p.y, b.z)),
        true,
        'centripetal'
      );
      const geo = new THREE.TubeGeometry(curve, Math.max(12, pts.length * 2), b.thickness, 8, true);
      const mat = b.color ? plateMaterial(b.color) : beltMat;
      addPart(new THREE.Mesh(geo, mat), 'belt:' + b.id);
    });

    // 凸輪從動件：凸輪輪廓在底層旋轉，滾子/從動塊沿導桿方向顯示輸出位置。
    (model.cams || []).forEach(c => {
      const group = new THREE.Group();
      group.position.set(c.center.x, c.center.y, 0);
      group.rotation.z = c.angle || 0;
      const geo = new THREE.ExtrudeGeometry(polygonShape(c.local), {
        depth: c.thickness,
        bevelEnabled: false,
        curveSegments: 18,
      });
      const body = new THREE.Mesh(geo, plateMaterial(c.color));
      body.position.z = c.z;
      group.add(body);
      addPart(group, 'cam:' + c.id);

      const hub = new THREE.Mesh(new THREE.CylinderGeometry(holeR * 1.05, holeR * 1.05, c.thickness + 1, 24), gearBoltMat);
      hub.rotation.x = Math.PI / 2;
      hub.position.set(c.center.x, c.center.y, c.z + c.thickness / 2);
      addPart(hub, 'cam:' + c.id);

      const roller = new THREE.Mesh(
        new THREE.CylinderGeometry(c.rollerRadius, c.rollerRadius, c.thickness, 24),
        rollerMat);
      roller.rotation.x = Math.PI / 2;
      roller.position.set(c.follower.x, c.follower.y, c.z + c.thickness / 2);
      addPart(roller, 'cam:' + c.id);

      const blockLen = 22;
      const blockW = 16;
      const block = new THREE.Mesh(new THREE.BoxGeometry(blockLen, blockW, c.thickness), rollerMat);
      block.position.set(
        c.follower.x + c.axis.x * (c.rollerRadius + blockLen / 2 + 3),
        c.follower.y + c.axis.y * (c.rollerRadius + blockLen / 2 + 3),
        c.z + c.thickness / 2
      );
      block.rotation.z = c.axis.deg * Math.PI / 180;
      addPart(block, 'cam:' + c.id);

      const guideLen = 120;
      const guide = new THREE.Mesh(new THREE.BoxGeometry(guideLen, 2.2, 1.8), plateMaterial('#8a96a3'));
      guide.position.set(
        c.center.x + c.axis.x * (guideLen / 2),
        c.center.y + c.axis.y * (guideLen / 2),
        c.z - 1
      );
      guide.rotation.z = c.axis.deg * Math.PI / 180;
      addPart(guide, 'cam:' + c.id);
    });

    // 馬達：躺在機構背面（z<0）、長軸朝機架方向，輸出軸沿 +z 往上頂到曲柄那層帶動它。
    // 用一個 group 擺位 + 繞 z 轉到朝向；輸出軸在 local 原點（不受轉向影響、永遠在關節軸上）。
    // 輸出軸兼當該關節的軸，因此 scene-model 不再為馬達中心畫銷柱／地錨支柱。
    (model.motors || []).forEach(m => {
      const g = new THREE.Group();
      g.position.set(m.x, m.y, 0);
      g.rotation.z = Math.atan2(m.dir ? m.dir.y : -1, m.dir ? m.dir.x : 0);
      if(m.face){
        const gap=m.type==='mg995'?SERVO.gap:MOTOR.gap;
        g.scale.z=m.shaftDirection;
        g.position.z=m.mountZ+m.shaftDirection*gap;
      }

      if(m.type==='n20') {
        // 通用 N20：同軸金屬齒輪箱與馬達罐，12×10 mm 截面、約 26 mm 本體。
        // 軸長為示意連接；實際減速比、支架、軸接頭及干涉仍待核對。
        const front=-2;
        g.position.z=m.face?m.mountZ+m.shaftDirection*2:(Number.isFinite(m.mountZ)?m.mountZ:0)+2;
        const box=new THREE.Mesh(new THREE.BoxGeometry(12,10,10),motorBoxMat);
        box.position.set(0,0,front-5);g.add(box);
        const can=new THREE.Mesh(new THREE.BoxGeometry(12,10,16),motorCanMat);
        can.position.set(0,0,front-18);g.add(can);
        const top=m.face?(m.shaftEndZ-g.position.z)/m.shaftDirection:m.shaftTopZ-g.position.z;
        const len=Math.max(2,top-front);
        const shaft=new THREE.Mesh(new THREE.CylinderGeometry(1.5,1.5,len,16),pinMat);
        shaft.rotation.x=Math.PI/2;shaft.position.set(0,0,front+len/2);g.add(shaft);
        g.userData.motorType='n20';addPart(g,'motor:'+m.id);
        bindPose(g,(o,scene)=>{const next=scene.motors.find(p=>p.id===m.id);o.position.x=next.x;o.position.y=next.y;o.rotation.z=Math.atan2(next.dir?next.dir.y:-1,next.dir?next.dir.x:0);});
        return;
      }

      if (m.type === 'mg995') {
        // MG995 伺服：藍色扁方殼沉在背面、輸出軸近端有白色舵盤
        const bodyCz = -(SERVO.gap + SERVO.boxThick / 2);
        const body = new THREE.Mesh(
          new THREE.BoxGeometry(SERVO.boxLen, SERVO.boxW, SERVO.boxThick), servoBodyMat);
        body.position.set(SERVO.boxLen / 2 - SERVO.shaftInset, 0, bodyCz);
        g.add(body);

        // 舵盤（horn）：已穿板安裝時露在承載板外側，不能埋在板厚內。
        // 無承載的舊模型仍貼在齒輪箱頂面；尺寸均為預覽示意。
        const hornThick = m.hornThickness ?? SERVO.hornThick;
        const hornZ = Number.isFinite(m.hornBaseZ)
          ? (m.hornBaseZ - g.position.z) / m.shaftDirection + hornThick / 2
          : -SERVO.gap + hornThick / 2;
        const horn = new THREE.Mesh(
          new THREE.CylinderGeometry(SERVO.hornR, SERVO.hornR, hornThick, 24), servoHornMat);
        horn.rotation.x = Math.PI / 2;
        horn.position.set(0, 0, hornZ);
        g.add(horn);

        // 輸出軸：沿 z，從舵盤頂到原動件外側；末端略突出，讓「軸接到原動件」看得見。
        const topZ = -SERVO.gap;
        const shaftTop = m.face?(m.shaftEndZ-g.position.z)/m.shaftDirection:m.shaftTopZ + 3.5;
        const sLen = Math.max(1, shaftTop - topZ);
        const shaft = new THREE.Mesh(
          new THREE.CylinderGeometry(MOTOR.shaftR, MOTOR.shaftR, sLen, 16), pinMat);
        shaft.rotation.x = Math.PI / 2;
        shaft.position.set(0, 0, topZ + sLen / 2);
        g.add(shaft);

        addPart(g, 'motor:' + m.id);
        bindPose(g,(o,scene)=>{const next=scene.motors.find(p=>p.id===m.id);o.position.x=next.x;o.position.y=next.y;o.rotation.z=Math.atan2(next.dir?next.dir.y:-1,next.dir?next.dir.x:0);});
        return;
      }

      const bodyCz = -(MOTOR.gap + MOTOR.boxThick / 2);   // 本體中心 z（沉在桿件背面）
      // 齒輪箱：寬面平行機構平面、薄邊沿 z；輸出軸在近端，本體往機架方向延伸不壓到連桿
      const box = new THREE.Mesh(
        new THREE.BoxGeometry(MOTOR.boxLen, MOTOR.boxW, MOTOR.boxThick), motorBoxMat);
      box.position.set(MOTOR.boxLen / 2 - MOTOR.shaftInset, 0, bodyCz);
      g.add(box);

      // DC 罐：軸沿馬達長軸（local x），接在齒輪箱遠端再往外凸；130 馬達兩側扁平（15.4 mm），不超出齒輪箱厚度
      const can = new THREE.Mesh(
        new THREE.CylinderGeometry(MOTOR.canD / 2, MOTOR.canD / 2, MOTOR.canLen, 20), motorCanMat);
      can.rotation.z = Math.PI / 2;   // 預設沿 y → 轉成沿 x（長軸）
      can.scale.z = 15.4 / MOTOR.canD;
      can.position.set(MOTOR.boxLen - MOTOR.shaftInset + MOTOR.canLen / 2 - 2, 0, bodyCz);
      g.add(can);

      // 輸出軸：沿 z，從齒輪箱頂面頂到原動件外側；殼體不直接貼桿，真正接觸的是這支軸。
      const boxTopZ = -MOTOR.gap;
      const collar = new THREE.Mesh(
        new THREE.CylinderGeometry(MOTOR.collarR, MOTOR.collarR, MOTOR.collarH, 24), pinMat);
      collar.rotation.x = Math.PI / 2;
      collar.position.set(0, 0, boxTopZ + MOTOR.collarH / 2);
      g.add(collar);

      const shaftBaseZ = boxTopZ + MOTOR.collarH;
      // 有機架時：齒輪箱正面(boxTopZ)貼齊機架背面(mountZ)，輸出軸改為可變長度橋接到被驅動件(baseZ)，
      // 讓馬達實際「坐」在機架上，不再因被驅動件所在層數不同而懸空。無機架則沿用固定軸長、軸頂落在 baseZ。
      let shaftLen;
      if(m.face){
        shaftLen=Math.max(2,(m.shaftEndZ-g.position.z)/m.shaftDirection-shaftBaseZ);
      } else if (Number.isFinite(m.mountZ)) {
        g.position.z = m.mountZ - boxTopZ;
        const reach = Number.isFinite(m.baseZ) ? m.baseZ : m.mountZ + shaftBaseZ + MOTOR.shaftLen;
        shaftLen = Math.max(2, reach - g.position.z - shaftBaseZ);
      } else {
        shaftLen = MOTOR.shaftLen;
        const shaftTopZ = shaftBaseZ + shaftLen;
        g.position.z = (Number.isFinite(m.baseZ) ? m.baseZ : shaftTopZ) - shaftTopZ;
      }
      const shaft = new THREE.Mesh(
        new THREE.ExtrudeGeometry(
          doubleDShape(MOTOR.shaftR, MOTOR.shaftFlatW, MOTOR.shaftBoreR),
          { depth: shaftLen, bevelEnabled: false, curveSegments: 20 }
        ),
        pinMat
      );
      shaft.position.set(0, 0, shaftBaseZ);
      g.add(shaft);

      addPart(g, 'motor:' + m.id);
      bindPose(g,(o,scene)=>{const next=scene.motors.find(p=>p.id===m.id);o.position.x=next.x;o.position.y=next.y;o.rotation.z=Math.atan2(next.dir?next.dir.y:-1,next.dir?next.dir.x:0);});
    });

    // 關節：銷柱（圓柱預設沿 Y 軸，轉成沿 Z）
    model.pins.forEach((p,index) => {
      const h = Math.max(1, p.z1 - p.z0);
      const geo = new THREE.CylinderGeometry(p.r, p.r, h, 16);
      const mesh = new THREE.Mesh(geo, p.ground ? groundMat : pinMat);
      mesh.rotation.x = Math.PI / 2;
      mesh.position.set(p.x, p.y, (p.z0 + p.z1) / 2);
      addPart(mesh,'pin:'+(p.id || index),{pickable:false});
      bindPose(mesh,(o,m)=>{const next=m.pins[index];o.position.set(next.x,next.y,(next.z0+next.z1)/2);});
    });

    // 地錨是「固定」的慣例（接點本身的銷柱已標示），不另外畫立柱實體。
    // model.grounds 仍保留，供下方相機對焦用。
  }

  function focusCamera(model) {
    // 相機對焦：對到固定的地錨形心（model.focus）。動畫時 focus 不動，畫面就不會晃。
    // 有地錨（anchored）時每幀同步沒差（反正是同一點）；沒地錨時只在初次定位、之後凍結。
    // 直角安裝子模組（orthogonal）：擴展 span 計算以涵蓋子模組的轉換邊界。
    const f = model.focus;
    if (f) {
      if (!initialized) {
        controls.target.set(f.x, f.y, f.z);
        // 計算整體 span（包括直角安裝子模組的轉換後邊界與各模組固定板）
        let span = model.span;
        if(model.syringes?.length){
          const bounds=new THREE.Box3().setFromObject(syringeGroup);
          if(!bounds.isEmpty())span=Math.max(span,2*Math.max(Math.abs(bounds.min.x-f.x),Math.abs(bounds.max.x-f.x),Math.abs(bounds.min.y-f.y),Math.abs(bounds.max.y-f.y)));
        }
        const xs = [], ys = [];
        const addPlates = (m, matrix) => (m.modulePlates || []).forEach(pl => (pl.outline || []).forEach(p => {
          const t = matrix ? applyMatrix4(matrix, { x: p.x, y: p.y, z: Number.isFinite(pl.z) ? pl.z : 0 }) : p;
          if (t && Number.isFinite(t.x) && Number.isFinite(t.y)) { xs.push(t.x); ys.push(t.y); }
        }));
        addPlates(model, null);   // G1：主平面上的模組固定板（含跟著滑台動的同平面模組）
        if (model.orthogonal && model.orthogonal.length > 0) {
          (model.orthogonal || []).forEach(child => {
            if (!child || !child.model || !Array.isArray(child.matrix) || child.matrix.length !== 16) return;
            addPlates(child.model, child.matrix);
            // 從子模型蒐集所有點
            const collectPoints = (m) => {
              const pts = [];
              // 桿件端點
              (m.sticks || []).forEach(s => { pts.push(s.a, s.b); });
              // 三角板角點
              (m.plates || []).forEach(pl => (pl.corners || []).forEach(c => pts.push(c)));
              // 軌道端點
              (m.rails || []).forEach(r => { pts.push(r.a, r.b); });
              // 齒輪中心加半徑
              (m.gears || []).forEach(g => {
                const outer = g.radius + g.module;
                pts.push({ x: g.center.x - outer, y: g.center.y - outer, z: g.z });
                pts.push({ x: g.center.x + outer, y: g.center.y + outer, z: g.z });
              });
              // 皮帶輪中心加半徑
              (m.pulleys || []).forEach(p => {
                pts.push({ x: p.center.x - p.radius, y: p.center.y - p.radius, z: p.z });
                pts.push({ x: p.center.x + p.radius, y: p.center.y + p.radius, z: p.z });
              });
              return pts;
            };
            const pts = collectPoints(child.model);
            // 轉換每個點並更新邊界
            pts.forEach(p => {
              if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) return;
              // 桿件端點只有 x、y（沒有 z）：缺的 z 當 0，否則整個 span 會變 NaN、畫面全黑。
              const t = applyMatrix4(child.matrix, { x: p.x, y: p.y, z: Number.isFinite(p.z) ? p.z : 0 });
              if (Number.isFinite(t.x) && Number.isFinite(t.y)) { xs.push(t.x); ys.push(t.y); }
            });
          });
        }
        // 重新計算 span（有子模組或固定板時才做）
        if (xs.length > 0 && ys.length > 0) {
          const minX = Math.min(...xs), maxX = Math.max(...xs);
          const minY = Math.min(...ys), maxY = Math.max(...ys);
          const childSpan = Math.max(maxX - minX, maxY - minY, 1);
          if (Number.isFinite(childSpan)) span = Math.max(Number.isFinite(span) ? span : 0, childSpan);
        }
        // 直向手機的水平視角較窄，初始距離需補償寬高比，否則兩側零件會被裁掉。
        const dist = Math.max(300, span * 2.2) / Math.min(1, camera.aspect);
        if(viewUp==='x')camera.position.set(f.x+.2*dist,f.y-.9*dist,f.z+.5*dist);
        else if(viewUp==='z')camera.position.set(f.x+dist*.45,f.y-dist*.8,(f.z||0)+dist*.55);
        else camera.position.set(f.x, f.y, dist);
        initialized = true;
        if(model.syringes?.length)fitTo(null,{fill:0.7,insetBottom:80});
      } else if (model.anchored && !fitHeld) {   // 精靈框過鏡頭後（fitHeld）目標不再每幀被拉回地錨
        controls.target.set(f.x, f.y, f.z);
      }
    }
  }

  function resize() {
    const box = container.getBoundingClientRect();
    const w = Math.max(1, Math.round(box.width || container.clientWidth || window.innerWidth || 1));
    const h = Math.max(1, Math.round(box.height || container.clientHeight || window.innerHeight || 1));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.render(scene, camera);
  }

  let raf = null;
  const projectionListeners=new Set();let projectionSignature='';
  function notifyProjection(){if(!projectionListeners.size)return;camera.updateMatrixWorld();const signature=[...camera.matrixWorld.elements,...camera.projectionMatrix.elements,renderer.domElement.width,renderer.domElement.height].join(',');if(signature===projectionSignature)return;projectionSignature=signature;for(const fn of projectionListeners)fn();}
  function renderNow(timestamp=null){conveyor.tick();const at=timestamp===null?0:performance.now();stepCamAnim();controls.update();renderer.render(scene,camera);notifyProjection();return timestamp===null?null:{cpuMs:performance.now()-at,poseRevision,rendererRafTimestamp:timestamp};}
  function loop() {
    renderNow();
    raf = requestAnimationFrame(loop);
  }
  function start() { startedAt = performance.now(); if (!raf) loop(); }
  function stop() { if (raf) cancelAnimationFrame(raf); raf = null; }

  // 點選判定：從滑鼠位置射線找出最近、且帶 pickKey 的部件（關節銷柱無 key，會穿透到後方板件）。
  function pickAt(clientX, clientY, all = null) {   // all：收集這條射線由近到遠碰到的每個部件

    const rect = renderer.domElement.getBoundingClientRect();
    pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects([...dynamic.children,...(onPick?syringeGroup.children:[])], true);
    for (const hit of hits) {
      let o = hit.object;
      while (o && o !== dynamic && o.userData.pickKey === undefined) o = o.parent;
      if (o && o.userData.pickKey !== undefined) { if (!all) return {key:o.userData.pickKey,partId:o.userData.partId}; if (!all.includes(o.userData.pickKey)) { all.push(o.userData.pickKey); (all.ids ||= []).push(o.userData.partId); } }
    }
    return all;
  }

  /** 射線由近到遠碰到的實體表面（世界座標的點與法向）；量測用，不含線條與背面。 */
  function hitsAt(clientX, clientY) {
    const rect = renderer.domElement.getBoundingClientRect(), out = [], seen = new Set(), nm = new THREE.Matrix3();
    pointer.set((clientX - rect.left) / rect.width * 2 - 1, -(clientY - rect.top) / rect.height * 2 + 1); dynamic.updateMatrixWorld(true); camera.updateMatrixWorld(true); raycaster.setFromCamera(pointer, camera);
    for (const hit of raycaster.intersectObjects(dynamic.children, true)) {
      let o = hit.object; while (o && o !== dynamic && o.userData.pickKey === undefined) o = o.parent;
      if (!o || o.userData.pickKey === undefined || !hit.face || seen.has(o.userData.pickKey)) continue; seen.add(o.userData.pickKey);
      const n = hit.face.normal.clone().applyNormalMatrix(nm.getNormalMatrix(hit.object.matrixWorld)).normalize(); out.push({ key: o.userData.pickKey, partId: o.userData.partId, p: hit.point.toArray(), n: n.toArray(), d: hit.distance });
    }
    return out;
  }

  let surfaceOverlay = null;
  function highlightSurface(hit) {
    if (surfaceOverlay) { scene.remove(surfaceOverlay); surfaceOverlay.geometry.dispose(); surfaceOverlay.material.dispose(); surfaceOverlay = null; }
    if (!hit) return;
    let target;
    dynamic.traverse(o => { if (o.userData.pickKey === hit.key && o.isMesh) target = o; });
    if (!target) return;
    const pos = target.geometry.attributes.position, index = target.geometry.index;
    const n = new THREE.Vector3(hit.normal.x, hit.normal.y, hit.normal.z);
    const point = new THREE.Vector3(hit.point.x, hit.point.y, hit.point.z);
    const vertices = [], a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    for (let i = 0; i < (index ? index.count : pos.count); i += 3) {
      a.fromBufferAttribute(pos, index ? index.getX(i) : i);
      b.fromBufferAttribute(pos, index ? index.getX(i + 1) : i + 1);
      c.fromBufferAttribute(pos, index ? index.getX(i + 2) : i + 2);
      const normal = b.clone().sub(a).cross(c.clone().sub(a)).normalize();
      if (normal.dot(n) < 0.99 || Math.abs(a.clone().sub(point).dot(n)) > 0.05) continue;
      [a, b, c].forEach(v => vertices.push(v.x, v.y, v.z));
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    surfaceOverlay = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0x22ddcc, transparent: true, opacity: 0.6, side: THREE.DoubleSide, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    surfaceOverlay.matrixAutoUpdate = false;
    surfaceOverlay.matrix.copy(target.matrixWorld);
    scene.add(surfaceOverlay);
  }

  // 組立選面：回傳命中的實際板面法向與板件座標，不以螢幕距離代替面命中。
  function pickSurface(clientX, clientY, placement = false) {
    const rect = renderer.domElement.getBoundingClientRect();
    if (!rect.width || !rect.height || clientX < rect.left || clientX > rect.right ||
        clientY < rect.top || clientY > rect.bottom) return null;
    pointer.set((clientX - rect.left) / rect.width * 2 - 1, -(clientY - rect.top) / rect.height * 2 + 1);
    dynamic.updateMatrixWorld(true);
    camera.updateMatrixWorld(true);
    raycaster.setFromCamera(pointer, camera);
    for (const hit of raycaster.intersectObjects(dynamic.children, true)) {
      let owner = hit.object;
      while (owner && owner !== dynamic && owner.userData.pickKey === undefined) owner = owner.parent;
      if (!owner || owner.userData.pickKey === undefined || !hit.face) continue;
      const key = owner.userData.pickKey;
      if (placement ? isPlacementMember(key, owner.userData.partId) : !surfacePickFocus.allows(key)) continue;
      // 馬達、齒輪等實體也遮擋後面的板，不穿透選面。
      if (!/(^|\/)(frame$|modframe:|stick:|plate:)/.test(key)) return null;
      const normal = hit.face.normal.clone();
      const point = owner.worldToLocal(hit.point.clone());
      if (placement) {
        const worldNormal = normal.applyNormalMatrix(new THREE.Matrix3().getNormalMatrix(hit.object.matrixWorld));
        const [x, y, z] = worldNormal.toArray().map(Math.abs);
        const plane = z >= x && z >= y ? 'xy' : y >= x ? 'xz' : 'yz';
        return { key, partId: owner.userData.partId, world: { x: hit.point.x, y: hit.point.y, z: hit.point.z },
          worldNormal: { x: worldNormal.x, y: worldNormal.y, z: worldNormal.z }, plane };
      }
      return { key, point: { x: point.x, y: point.y, z: point.z },
        normal: { x: normal.x, y: normal.y, z: normal.z },
        world: { x: hit.point.x, y: hit.point.y, z: hit.point.z } };
    }
    return null;
  }
  const pickPlacementSurface = (clientX, clientY) => pickSurface(clientX, clientY, true);
  /** 同一條射線上所有可承接的板面（依距離，每個零件只取最近一次）；馬達等實體仍會擋住後面的板。 */
  function pickPlacementSurfaces(clientX, clientY) {
    const rect = renderer.domElement.getBoundingClientRect();
    if (!rect.width || !rect.height || clientX < rect.left || clientX > rect.right || clientY < rect.top || clientY > rect.bottom) return [];
    pointer.set((clientX - rect.left) / rect.width * 2 - 1, -(clientY - rect.top) / rect.height * 2 + 1);
    dynamic.updateMatrixWorld(true);camera.updateMatrixWorld(true);raycaster.setFromCamera(pointer, camera);
    const out = [], seen = new Set();
    for (const hit of raycaster.intersectObjects(dynamic.children, true)) {
      let owner = hit.object;
      while (owner && owner !== dynamic && owner.userData.pickKey === undefined) owner = owner.parent;
      if (!owner || owner.userData.pickKey === undefined || !hit.face) continue;
      const key = owner.userData.pickKey;
      if (isPlacementMember(key, owner.userData.partId)) continue;
      if (!/(^|\/)(frame$|modframe:|stick:|plate:)/.test(key)) break;
      const n = hit.face.normal.clone().applyNormalMatrix(new THREE.Matrix3().getNormalMatrix(hit.object.matrixWorld)).normalize();
      if (n.dot(raycaster.ray.direction) >= 0 || seen.has(key)) continue;   // 背面不算可接的面
      seen.add(key);
      const [x, y, z] = [n.x, n.y, n.z].map(Math.abs);
      out.push({ key, partId: owner.userData.partId, distance: hit.distance, world: { x: hit.point.x, y: hit.point.y, z: hit.point.z },
        worldNormal: { x: n.x, y: n.y, z: n.z }, plane: z >= x && z >= y ? 'xy' : y >= x ? 'xz' : 'yz' });
    }
    return out;
  }

  // 點選與相機手勢分開：拖出後回原處、第二指與取消都不能觸發零件操作。
  const pointers=new Set();
  let tap=null,onPick=null,onTap=null;
  function onPointerDown(e) {
    pointers.add(e.pointerId);
    if(pointers.size!==1){tap=null;return;}
    tap=e.button===0?{id:e.pointerId,x:e.clientX,y:e.clientY}:null;
  }
  function onPointerMove(e) {
    if(tap?.id===e.pointerId&&Math.hypot(e.clientX-tap.x,e.clientY-tap.y)>5)tap=null;
  }
  function onPointerCancel(e){pointers.delete(e.pointerId);tap=null;}
  function onPointerUp(e) {
    const hitTap=tap?.id===e.pointerId&&pointers.size===1&&Math.hypot(e.clientX-tap.x,e.clientY-tap.y)<=5;
    pointers.delete(e.pointerId);tap=null;
    if(hitTap&&e.button===0&&onTap?.(e.clientX,e.clientY,e.pointerType))return;   // 工作台先看是不是點到要對齊的邊線或實體
    if(!hitTap||e.button!==0||!pickEnabled)return;
    const hit=pickAt(e.clientX,e.clientY);
    if(!hit)return;
    if(onPick){onPick(hit);return;}
    // 獨立安裝預覽仍沿用原本點選透明；設計畫面由既有編輯入口接手。
    if(ghosted.has(hit.key))ghosted.delete(hit.key);else ghosted.add(hit.key);
    if(lastModel)update(lastModel);
  }
  renderer.domElement.addEventListener('pointerdown',onPointerDown);
  renderer.domElement.addEventListener('pointermove',onPointerMove);
  renderer.domElement.addEventListener('pointerup',onPointerUp);
  renderer.domElement.addEventListener('pointercancel',onPointerCancel);

  // ---- 組立台：接口標記（疊在場景上、不被 update() 清掉）、螢幕投影、關閉點選隱藏 ----
  let pickEnabled = true;
  const markerGroup = new THREE.Group();
  scene.add(markerGroup);
  const labelTexCache = new Map();
  function labelTexture(text) {
    if (labelTexCache.has(text)) return labelTexCache.get(text);
    const c = document.createElement('canvas');
    c.width = 256; c.height = 64;
    const g = c.getContext('2d');
    g.fillStyle = 'rgba(15,20,32,0.82)';
    g.beginPath(); g.roundRect ? g.roundRect(2, 8, 252, 48, 14) : g.rect(2, 8, 252, 48); g.fill();
    g.fillStyle = '#fff'; g.font = 'bold 26px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(text.length > 11 ? text.slice(0, 10) + '…' : text, 128, 33);
    const tex = new THREE.CanvasTexture(c);
    labelTexCache.set(text, tex);
    return tex;
  }
  function clearMarkers() {
    for (let i = markerGroup.children.length - 1; i >= 0; i--) {
      const o = markerGroup.children[i];
      markerGroup.remove(o);
      o.traverse(m => { if (m.geometry) m.geometry.dispose(); if (m.material) m.material.dispose(); });
    }
  }
  // markers: [{ kind:'edge'|'bolt', points:[{x,y,z}], tone:'normal'|'suggested'|'dim'|'snap'|'selected', label? }]
  const TONES = {
    normal: { color: 0x22d3ee, opacity: 0.9, scale: 1 },
    suggested: { color: 0x4ade80, opacity: 1, scale: 1.5 },
    dim: { color: 0x94a3b8, opacity: 0.35, scale: 0.8 },
    snap: { color: 0xffffff, opacity: 1, scale: 2.1 },
    selected: { color: 0xfb923c, opacity: 1, scale: 1.9 }
  };
  function setMarkers(list) {
    clearMarkers();
    (list || []).forEach(mk => {
      const tone = TONES[mk.tone] || TONES.normal;
      const pts = mk.points || [];
      const mat = (opacity) => new THREE.MeshBasicMaterial({ color: tone.color, transparent: true, opacity, depthTest: false, depthWrite: false });
      let anchor = null;
      if (mk.kind === 'edge' && pts.length === 2) {
        const a = pts[0], b = pts[1];
        const len = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) || 1;
        const th = 3 * tone.scale;
        const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2 };
        // C2：直角子平面上的邊在 3D 裡可能朝任何方向（含 z），用四元數把 x 軸轉到 a→b。
        const dir = new THREE.Vector3(b.x - a.x, b.y - a.y, b.z - a.z).normalize();
        const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 0, 0), dir);
        [[th, tone.opacity], [th * 2.6, tone.opacity * 0.28]].forEach(([t, op]) => {
          const box = new THREE.Mesh(new THREE.BoxGeometry(len, t, t), mat(op));
          box.position.set(mid.x, mid.y, mid.z);
          box.quaternion.copy(quat);
          box.renderOrder = 20;
          markerGroup.add(box);
        });
        anchor = mid;
      } else if (pts.length >= 1) {
        const p = pts[0], r = 6 * tone.scale;
        const ring = new THREE.Mesh(new THREE.TorusGeometry(r, r * 0.22, 10, 36), mat(tone.opacity));
        ring.position.set(p.x, p.y, p.z); ring.renderOrder = 20; markerGroup.add(ring);
        const ball = new THREE.Mesh(new THREE.SphereGeometry(r * 0.45, 14, 10), mat(tone.opacity * 0.9));
        ball.position.set(p.x, p.y, p.z); ball.renderOrder = 20; markerGroup.add(ball);
        const halo = new THREE.Mesh(new THREE.SphereGeometry(r * 1.25, 16, 12), mat(tone.opacity * 0.18));
        halo.position.set(p.x, p.y, p.z); halo.renderOrder = 19; markerGroup.add(halo);
        anchor = p;
      }
      if (anchor && mk.label) {
        const px = mk.labelPx;   // 接合精靈：標籤固定螢幕大小（高 labelPx px），貼在標記上方（labelDir > 0）或下方，手機上才讀得到
        const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: labelTexture(mk.label), transparent: true, depthTest: false, depthWrite: false, sizeAttenuation: !px }));
        if (px) {
          const s = px * 2 * Math.tan(camera.fov * Math.PI / 360) / (renderer.domElement.clientHeight || 1);
          sprite.scale.set(s * 4, s, 1); sprite.center.set(0.5, mk.labelDir > 0 ? 0 : 1);
          sprite.position.set(anchor.x, anchor.y, anchor.z + 6);
        } else {
          sprite.scale.set(110, 27.5, 1);
          sprite.position.set(anchor.x, anchor.y - 14 * tone.scale, anchor.z + 6);
        }
        sprite.renderOrder = 30;
        markerGroup.add(sprite);
      }
    });
  }
  // 場景座標 → 螢幕（clientX/Y）；在相機後方回 null。
  function project(p) {
    camera.updateMatrixWorld();
    const v = new THREE.Vector3(p.x, p.y, p.z).project(camera);
    if (!Number.isFinite(v.x) || v.z > 1) return null;
    const rect = renderer.domElement.getBoundingClientRect();
    return { x: rect.left + (v.x + 1) / 2 * rect.width, y: rect.top + (1 - v.y) / 2 * rect.height };
  }
  function projectPoints(points){
    camera.updateMatrixWorld();const rect=renderer.domElement.getBoundingClientRect(),v=new THREE.Vector3();
    return points.map(p=>{v.set(p.x,p.y,p.z).project(camera);return !Number.isFinite(v.x)||v.z>1?null:{x:rect.left+(v.x+1)/2*rect.width,y:rect.top+(1-v.y)/2*rect.height};});
  }
  function subscribeProjection(fn){projectionListeners.add(fn);return ()=>projectionListeners.delete(fn);}
  // 把相機繞目標點轉到斜上方（組立台第一次進來用，讓直角安裝的立體關係看得出來）。
  function tiltView(azimuthDeg = -28, elevationDeg = viewUp==='z'?28:18) {
    const t = controls.target;
    const off = camera.position.clone().sub(t);
    const r = off.length() * 0.75;   // 順便拉近一點，組立台的 3D 才是主角
    const az = (viewUp==='x'?-8:azimuthDeg) * Math.PI / 180, el = (viewUp==='x'?6:elevationDeg) * Math.PI / 180;
    if(viewUp==='x')camera.position.set(t.x+r*Math.sin(el),t.y-r*Math.cos(el)*Math.cos(az),t.z-r*Math.cos(el)*Math.sin(az));
    else if(viewUp==='z')camera.position.set(t.x+r*Math.cos(el)*Math.sin(az),t.y-r*Math.cos(el)*Math.cos(az),t.z+r*Math.sin(el));
    else camera.position.set(t.x + r * Math.cos(el) * Math.sin(az), t.y + r * Math.sin(el), t.z + r * Math.cos(el) * Math.cos(az));
    camera.lookAt(t);
    controls.update();
  }

  // ---- 組立台精靈：把相機拉到剛好框住符合 filter(pickKey) 的零件（沒給＝全部）；保留目前的視角，只改距離與目標 ----
  let fitHeld = false;       // fitTo 設定過目標：focusCamera 不再把目標拉回地錨（releaseFit 還原）
  let interacting = false;   // 使用者正在拖曳／捏合：不要搶鏡頭
  const beginInteraction=()=>{interacting=true;camAnim=null;},endInteraction=()=>{interacting=false;};
  controls.addEventListener('start',beginInteraction);
  controls.addEventListener('end',endInteraction);
  function partsBox(filter) {
    scene.updateMatrixWorld(true);
    const box = new THREE.Box3(), tmp = new THREE.Box3();
    let n = 0;
    const visit = o => {
      if (o.userData.pickKey === undefined) { o.children.forEach(visit); return; }
      if (filter && !filter(o.userData.pickKey, o.userData.partId)) return;
      tmp.setFromObject(o);
      if (!tmp.isEmpty()) { box.union(tmp); n++; }
    };
    dynamic.children.forEach(visit);
    if(!filter&&conveyor.active){box.union(conveyor.bounds());n++;}
    if(!filter&&syringeGroup.children.length){tmp.setFromObject(syringeGroup);if(!tmp.isEmpty()){box.union(tmp);n++;}}
    return n ? box : null;
  }
  // 外框投影到畫面的範圍（px，相對畫布）；有角落在相機後方回 null。
  function boxPx(box) {
    camera.updateMatrixWorld(true);
    const W = renderer.domElement.clientWidth || 1, H = renderer.domElement.clientHeight || 1;
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (let i = 0; i < 8; i++) {
      const v = new THREE.Vector3(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).project(camera);
      if (!Number.isFinite(v.x) || v.z > 1) return null;
      const x = (v.x + 1) / 2 * W, y = (1 - v.y) / 2 * H;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
    return { x0, x1, y0, y1, w: x1 - x0, h: y1 - y0, W, H };
  }
  // 零件外框佔畫布寬或高的比例（0..1），給測試與精靈判斷「夠不夠大」。
  function viewFill(filter) {
    const box = partsBox(filter), e = box && boxPx(box);
    return e ? Math.max(e.w / e.W, e.h / e.H) : 0;
  }
  // fill＝目標佔比；insetBottom＝畫面下方被播放列等蓋住的 px（機構放在剩下的區域中央）。回傳是否真的調整了。
  function fitTo(filter, { fill = 0.66, insetBottom = 0 } = {}) {
    if (interacting) return false;
    const box = partsBox(filter), more = !filter && stageOverlay.bounds();
    if (!box) return false;
    if (more && !more.isEmpty()) box.union(more);
    const shade = !filter && glow.bounds();
    if (shade) box.union(shade);
    resize();
    const c = box.getCenter(new THREE.Vector3());
    const dir = camera.position.clone().sub(controls.target);
    if (dir.lengthSq() < 1e-6) dir.set(0, 0, 1);
    dir.normalize();
    let dist = Math.min(15000, Math.max(60, camera.position.distanceTo(controls.target) || 600));
    const place = () => { camera.position.copy(c).addScaledVector(dir, dist); camera.lookAt(c); };
    controls.target.copy(c); fitHeld = true;
    for (let i = 0; i < 8; i++) {
      place();
      const e = boxPx(box);
      if (!e) { dist *= 1.5; continue; }
      const s = Math.max(e.w / (fill * e.W), e.h / Math.min(fill * e.H, Math.max(40, e.H - insetBottom - 16)));
      if (Math.abs(s - 1) < 0.01) break;
      dist = Math.min(15000, Math.max(60, dist * s));
    }
    place();
    const e = boxPx(box);
    if (e && insetBottom > 0) {   // 往上推：機構放在播放列上方的區域中央
      const dy = (e.H - insetBottom) / 2 - (e.y0 + e.y1) / 2;
      const up = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
      const shift = up.multiplyScalar(dy * 2 * dist * Math.tan(camera.fov * Math.PI / 360) / e.H);
      controls.target.add(shift); camera.position.add(shift);
    }
    camera.lookAt(controls.target);
    controls.update();
    return true;
  }

  function placementPreviewBounds() {
    if (!placementMemberId) return null;
    const getBounds = filter => {
      const part = partObjects.find(p => filter(p.key, p.obj.userData.partId));
      const box = part && partsBox(filter);
      const bounds = box && boxPx(box);
      return bounds ? {key: part.key, partId: part.obj.userData.partId, ...bounds} : null;
    };
    return {member: getBounds(isPlacementMember),
      target: placementTargetKey ? getBounds(key => key === placementTargetKey) : null};
  }

  function updatePlacementPreview(model, {memberId, targetKey, targetNormal, fit = true,
    insetBottom = 0, insetLeft = 0, insetRight = 0, insetTop = 0} = {}) {
    placementMemberId = memberId || null;
    placementPartIds = new Set((model.materialParts || []).filter(p => p.moduleId === memberId).map(p => p.partId));
    placementTargetKey = targetKey || null;
    update(model);
    if (!fit || interacting) return false;
    const box = partsBox(targetKey ? (key, partId) => key === targetKey || isPlacementMember(key, partId) : null);
    if (!box) return false;
    resize();
    const canvas = renderer.domElement;
    const width = canvas.clientWidth, height = canvas.clientHeight;
    const visibleWidth = width - insetLeft - insetRight, visibleHeight = height - insetTop - insetBottom;
    if (visibleWidth <= 0 || visibleHeight <= 0) return false;

    camera.updateMatrixWorld(true);
    const back = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 2);
    const normalOf = part => part && new THREE.Vector3(0, 0, 1)
      .applyNormalMatrix(new THREE.Matrix3().getNormalMatrix(part.obj.matrixWorld));
    const memberNormal = normalOf(partObjects.find(p => isPlacementMember(p.key, p.obj.userData.partId)));
    const hostNormal = targetNormal ? new THREE.Vector3(targetNormal.x, targetNormal.y, targetNormal.z).normalize()
      : normalOf(partObjects.find(p => p.key === targetKey));
    if (hostNormal && memberNormal && Math.abs(hostNormal.dot(memberNormal)) > 0.999) {
      if (back.dot(hostNormal) < 0.36) back.addScaledVector(hostNormal, 1 - back.dot(hostNormal)).normalize();
    } else {
      if (hostNormal && back.dot(hostNormal) < 0.36) back.addScaledVector(hostNormal, .65 - back.dot(hostNormal)).normalize();
      if (memberNormal && Math.abs(back.dot(memberNormal)) < 0.36) {
        const tilt = memberNormal.clone().addScaledVector(hostNormal || memberNormal, hostNormal ? -memberNormal.dot(hostNormal) : 0).normalize();
        back.addScaledVector(tilt, back.dot(tilt) < 0 ? -.65 : .65).normalize();
      }
    }
    if (Math.abs(back.dot(camera.up)) > 0.999) {
      back.addScaledVector(new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0), 0.12).normalize();
    }
    const orientation = new THREE.Matrix4().lookAt(back, new THREE.Vector3(), camera.up);
    const right = new THREE.Vector3().setFromMatrixColumn(orientation, 0);
    const up = new THREE.Vector3().setFromMatrixColumn(orientation, 1);
    const tanY = Math.tan(camera.fov * Math.PI / 360), tanX = tanY * camera.aspect;
    const cx = (insetLeft - insetRight) / width, cy = (insetBottom - insetTop) / height;
    const halfX = 0.86 * visibleWidth / width, halfY = 0.86 * visibleHeight / height;
    const center = box.getCenter(new THREE.Vector3()), corner = new THREE.Vector3();
    let distance = 60;
    for (let i = 0; i < 8; i++) {
      corner.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y,
        i & 4 ? box.max.z : box.min.z).sub(center);
      const depth = corner.dot(back);
      // Solve the perspective bounds with the optical axis shifted to the unobscured area.
      distance = Math.max(distance, depth + camera.near,
        depth + Math.abs(corner.dot(right) / tanX + cx * depth) / halfX,
        depth + Math.abs(corner.dot(up) / tanY + cy * depth) / halfY);
    }
    const target = center.addScaledVector(right, -cx * distance * tanX).addScaledVector(up, -cy * distance * tanY);
    return setCameraPose({target: target.toArray(), position: target.clone().addScaledVector(back, distance).toArray()});
  }

  function clearPlacementPreview() {
    placementMemberId = null;
    placementPartIds.clear();
    placementTargetKey = null;
    applyAppearance();
  }

  // ---- 分離（explode）與視角快捷 ----
  // 每個平面各自分層：主平面沿世界 z，直角安裝的子模組沿自己平面的法向（子 Group 的本地 z）；層來自場景模型的 z／plateGap。
  let startedAt = 0, explodeAmount = 0, explodeApplied = false, explodeCache = null, onRebuilt = null;
  function buildExplodeCache() {
    for (const p of partObjects) p.wrap.position.set(0, 0, 0);
    dynamic.updateMatrixWorld(true);
    const gap = lastModel?.plateGap > 0 ? lastModel.plateGap : 6, groups = new Map(), box = new THREE.Box3(), c = new THREE.Vector3();
    partObjects.forEach((p, i) => {
      box.setFromObject(p.obj);
      if (box.isEmpty()) return;
      const parent = p.wrap.parent;
      box.getCenter(c); parent.worldToLocal(c);
      if (!groups.has(parent)) groups.set(parent, []);
      groups.get(parent).push({ id: i, layer: Math.round(c.z / gap), normal: [0, 0, 1] });
    });
    explodeCache = { gap, groups: [...groups.values()] };
  }
  function applyExplode() {
    conveyor.explode(explodeAmount);
    if (explodeAmount <= 0) {
      if (explodeApplied) { for (const p of partObjects) p.wrap.position.set(0, 0, 0); explodeApplied = false; }
      return;
    }
    if (!explodeCache) buildExplodeCache();
    for (const items of explodeCache.groups) {
      const off = explodeOffsets(items, explodeAmount, { gap: explodeCache.gap });
      for (const it of items) partObjects[it.id].wrap.position.fromArray(off[it.id]);
    }
    explodeApplied = true;
  }
  function setExplode(amount) { explodeAmount = Math.min(1, Math.max(0, Number(amount) || 0)); applyExplode(); }
  // 整體外框（mm，世界座標，不含分離位移）；沒有零件回 null。
  function getExtents() {
    const was = explodeApplied;
    if (was) for (const p of partObjects) p.wrap.position.set(0, 0, 0);
    const box = partsBox(null);
    if (was) applyExplode();
    return box ? { min: box.min.toArray(), max: box.max.toArray() } : null;
  }
  let camAnim = null;
  const cancelCamAnim = () => { camAnim = null; };
  function getCameraPose() {
    return {position: camera.position.toArray(), target: controls.target.toArray()};
  }
  function setCameraPose(pose) {
    if (![pose?.position, pose?.target].every(v => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite))) return false;
    cancelCamAnim();
    // Consume residual orbit damping before applying the saved camera and pan.
    const damping = controls.enableDamping;
    controls.enableDamping = false;
    controls.update();
    camera.position.fromArray(pose.position);
    controls.target.fromArray(pose.target);
    controls.update();
    controls.enableDamping = damping;
    initialized = fitHeld = true;
    renderNow();
    return true;
  }
  function stepCamAnim() {
    if (!camAnim) return;
    const a = camAnim, k = Math.min(1, (performance.now() - a.t0) / a.ms), e = k * k * (3 - 2 * k);
    const target = a.fromTarget.clone().lerp(a.toTarget, e);
    const dir = a.fromDir.clone().lerp(a.toDir, e).normalize(), dist = a.fromDist + (a.toDist - a.fromDist) * e;
    controls.target.copy(target); camera.position.copy(target).addScaledVector(dir, dist); camera.lookAt(target);
    if (k >= 1) camAnim = null;
  }
  // id：top／front／right／iso／fit；instant＝不做動畫（減少動態偏好也一律直接到位）。
  function setViewPreset(id, { instant = false } = {}) {
    const from = { pos: camera.position.clone(), target: controls.target.clone() };
    cancelCamAnim();
    let ok;
    if (id === 'fit') { showAll(); ok = fitTo(null, { fill: 0.66, insetBottom: 70 }); }
    else {
      const box = partsBox(null);
      if (!box) return false;
      const c = box.getCenter(new THREE.Vector3()), r = Math.max(20, box.getSize(new THREE.Vector3()).length() / 2);
      const pose = presetCameraPose(id, { center: c.toArray(), radius: r, viewUp });
      camera.position.fromArray(pose.position);
      if (id === 'top') camera.position.addScaledVector(new THREE.Vector3().fromArray(pose.up), -r * 0.01);   // 避開正上方的奇異點
      controls.target.copy(c); camera.lookAt(c);
      ok = fitTo(null, { fill: 0.66, insetBottom: 70 });
    }
    if (!ok) { camera.position.copy(from.pos); controls.target.copy(from.target); camera.lookAt(from.target); return false; }
    const to = { pos: camera.position.clone(), target: controls.target.clone() };
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (instant || reduce) { controls.update(); return true; }
    camera.position.copy(from.pos); controls.target.copy(from.target); camera.lookAt(from.target);
    const dirOf = (p, t) => p.clone().sub(t).normalize(), distOf = (p, t) => p.distanceTo(t);
    camAnim = { t0: performance.now(), ms: 380, fromTarget: from.target, toTarget: to.target,
      fromDir: dirOf(from.pos, from.target), toDir: dirOf(to.pos, to.target), fromDist: distOf(from.pos, from.target), toDist: distOf(to.pos, to.target) };
    return true;
  }

  // 讓外部（如「全部顯示」按鈕）可清掉所有隱藏狀態。
  function showAll() {
    if (!ghosted.size) return;
    ghosted.clear();
    if (lastModel) update(lastModel);
  }

  const resizeObserver = 'ResizeObserver' in window ? new ResizeObserver(() => resize()) : null;
  if (resizeObserver) resizeObserver.observe(container);

  function dispose() {
    conveyor.clear();
    collisionOverlay?.dispose();
    surfacePickFocus.dispose();
    projectionListeners.clear();
    clearSyringes();
    lifetime.retire();
    materialNotice.remove();
    reservedHoleMat.dispose();
    unsupportedMaterial.dispose();
    diskInk.dispose();diskHalo.dispose();
    stop();
    highlightSurface(null);
    clearDynamic();
    clearMarkers();
    labelTexCache.forEach(t => t.dispose());
    previewGhostMatCache.forEach(m => m.dispose());
    redMatCache.forEach(m => m.dispose());
    renderer.domElement.removeEventListener('pointerdown', onPointerDown);
    renderer.domElement.removeEventListener('pointerup', onPointerUp);
    renderer.domElement.removeEventListener('pointermove',onPointerMove);
    renderer.domElement.removeEventListener('pointercancel',onPointerCancel);
    ghostMatCache.forEach(m => m.dispose());
    matCache.forEach(m => m.dispose());
    pinMat.dispose();boardFaces.dispose();
    groundMat.dispose();
    motorBoxMat.dispose();
    motorCanMat.dispose();
    servoBodyMat.dispose();
    servoHornMat.dispose();
    gearBoltMat.dispose();
    beltMat.dispose();
    rollerMat.dispose();
    controls.dispose();
    if (resizeObserver) resizeObserver.disconnect();
    renderer.dispose();
    if (renderer.domElement.parentNode) renderer.domElement.parentNode.removeChild(renderer.domElement);
  }

  resize();
  start();

  const stageOverlay = createStageOverlay(scene, { grid, partsBox });
  const api = {
    stageOverlay, renderNow,
    get holeDisplay(){return holeDisplay;},setHoleDisplay(value){if(!['compact','selected','all'].includes(value)||value===holeDisplay)return;holeDisplay=value;try{localStorage.setItem('blocks.3d.holes',value);}catch{}lifetime.retire();if(lastModel)update(lastModel);},
    cacheStats:()=>({...lifetime.stats(),geometryBuilds,geometryReuses,geometryDisposals}),
    stackControls, update, resize, dispose, start, stop, showAll, fitTo, getCameraPose, setCameraPose, setViewPreset, setExplode, getExtents, set onRebuilt(fn) { onRebuilt = fn; }, get viewUp() { return viewUp; }, viewFill, releaseFit() { fitHeld = false; }, setMarkers, setPreviewGhost, setHighlight, setCollisionLocations, project, projectPoints, subscribeProjection, tiltView, pickSurface, highlightSurface, setSurfacePickFocus:key=>surfacePickFocus.set(key),
    updatePlacementPreview, clearPlacementPreview, pickPlacementSurface, pickPlacementSurfaces, placementPreviewBounds,
    set onPick(fn) { onPick=fn; },
    set onTap(fn) { onTap=fn; }, partsAt: (x, y) => pickAt(x, y, []), hitsAt, glow,
    setPickEnabled(on) { pickEnabled = !!on; tap=null; },
    get canvas() { return renderer.domElement; },
    get interacting() { return interacting; },
    get camera() { return camera; }, get controls() { return controls; }
  };
  // 視角快捷列／分離滑桿／整體尺寸（標記在 blocks.html 的 #view3d 裡）；其他容器（安裝預覽）沒有就不載入。
  if (container.querySelector?.('.view-presets')) import('./view-tools-ui.js').then(m => m.bindViewTools(container, api));
  return api;
}

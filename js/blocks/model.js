import {gearPivotRotation} from './gear-pin-connection.js';
import {localHoles,holeWorld,holeWorlder,rackHoleWorld,holeSide,idCounts} from '../core/local-holes.js';
/**
 * blocks / model
 *
 * 機構資料模型操作（純函式，不碰 DOM）：在 `comps`（wizard 風格組件陣列）與
 * `topo.params` 上做查詢與修改——接點座標、角色判斷、吸附、合併、長度重算等。
 *
 * 慣例：
 * - 會「就地修改」組件物件的函式不回傳值（同參考，呼叫端自然看到變更）。
 * - 會「移除組件（重建陣列）」的函式回傳新的 comps，呼叫端需自行接回。
 * - 不持有狀態：comps / topo / compiled / theta 一律由呼叫端傳入。
 *
 * 之後的存檔 / undo 序列化就以這支的資料形狀為基礎。
 */

import { solveTopology } from '../multilink/solver.js';
import { pointKeysFor } from './part-types.js';
import { isGroundPoint, motorRecords, motorOfComps } from './motor-roles.js';
import { connectionModule } from './assembly.js';
import { syringeClampFrameNodes } from './syringe-shape.js';
import { planSyringeAttachmentResize } from '../core/syringe.js';
import { chainTensionSlot } from '../core/chain-drive.js';

export const LEGO_FRAME_STEP = 8;

export function pointCoords(comps) {
  const m = {};
  comps.forEach(c => pointKeysFor(c).forEach(k => {
    if (c[k] && c[k].id) m[c[k].id] = { x: Number(c[k].x) || 0, y: Number(c[k].y) || 0 };
  }));
  comps.filter(c => c.type === 'rack' && Array.isArray(c.holes)).forEach(c => c.holes.forEach(h => {
    if (h?.id) m[h.id] = rackHoleWorld(c, h);
  }));
  for(const c of comps){let at=null;const world=h=>(at||=holeWorlder(c))(h);for(const h of localHoles(c))m[h.id]=world(h);for(const h of c.standardBlank?.mountHoles||[])if(h?.id&&!(h.id in m)&&c.p1&&c.p2)m[h.id]=world(h);}
  return m;
}

// 該點「目前畫面上的位置」：能解就用 solver 解，解不出來才退回元件座標。
// motorAngles（選填）：多馬達時各馬達的角度表，沒帶就退回單一 theta 舊語意。
export function displayPoint(comps, compiled, theta, id, motorAngles) {
  const pts = pointCoords(comps);
  if (compiled) {
    try {
      const sol = solveTopology(compiled, motorAngles ? { thetaDeg: theta, motorAngles } : { thetaDeg: theta });
      const p = sol && sol.points && sol.points[id];
      if (p && Number.isFinite(p.x) && Number.isFinite(p.y)) return { x: p.x, y: p.y };
    } catch (_) {}
  }
  return pts[id] || null;
}

export function updatePointCoordsById(comps, id, x, y) {
  comps.forEach(c => pointKeysFor(c).forEach(k => {
    if (c[k] && c[k].id === id) { c[k].x = x; c[k].y = y; }
  }));
}

export function freezePointAtDisplay(comps, compiled, theta, id, motorAngles) {
  const p = displayPoint(comps, compiled, theta, id, motorAngles);
  if (p) updatePointCoordsById(comps, id, p.x, p.y);
}

export function movePointById(comps, id, dx, dy) {
  comps.forEach(c => pointKeysFor(c).forEach(k => {
    if (c[k] && c[k].id === id) {
      c[k].x = (Number(c[k].x) || 0) + dx;
      c[k].y = (Number(c[k].y) || 0) + dy;
    }
  }));
}

export function pointRefs(comps, id) {
  const refs = [];
  comps.forEach(c => pointKeysFor(c).forEach(k => {
    if (c[k] && c[k].id === id) refs.push({ comp: c, key: k, point: c[k] });
  }));
  comps.filter(c => c.type === 'rack' && Array.isArray(c.holes)).forEach(c => c.holes.forEach((h, index) => {
    if (h?.id === id) refs.push({ comp: c, key: `holes.${index}`, point: h });
  }));
  for(const c of comps){for(const h of localHoles(c))if(h.id===id)refs.push({comp:c,key:'holes',point:h});for(const h of c.standardBlank?.mountHoles||[])if(h?.id===id)refs.push({comp:c,key:'mountHoles',point:h});}
  return refs;
}

export function hasPoint(comps, id) { return pointRefs(comps, id).length > 0; }

export const pointHasMotor = (comps, id) => !!motorOfComps(comps, id);

export { isGroundPoint };

export function pointIsGround(comps, id) {
  return pointRefs(comps, id).some(ref => isGroundPoint(ref.point));
}

export const motorPointIds = comps => new Set(motorRecords(comps.filter(c=>!c.axleSet)).map(r => r.centerId).filter(Boolean));

export function sliderMountInfo(comps, id) {
  const sl = comps.find(c => c.type === 'slider' && (c.m1?.id === id || c.m2?.id === id));
  if (!sl) return null;
  return { slider: sl, label: sl.m1?.id === id ? 'M1' : 'M2' };
}

export function isSliderMountPoint(comps, id) {
  return Boolean(sliderMountInfo(comps, id));
}

export function isHiddenSliderRailPoint(comps, id) {
  return comps.some(c => c.type === 'slider' && c.m1 && c.m2 && (c.p1?.id === id || c.p2?.id === id));
}

export function frameNodeIds(comps) {
  const ids = new Set();
  comps.forEach(c => pointKeysFor(c).forEach(k => {
    if (c[k] && c[k].id && isGroundPoint(c[k])) ids.add(c[k].id);
  }));
  for(const c of comps){for(const h of localHoles(c))if(isGroundPoint(h))ids.add(h.id);for(const h of c.standardBlank?.mountHoles||[])if(h?.id&&isGroundPoint(h))ids.add(h.id);}
  return ids;
}

export function frameNodes(comps) {
  const m = pointCoords(comps);
  const holes=new Set(comps.filter(c=>c.frameHole).map(c=>c.p1.id));
  const stocks = new Map();
  comps.forEach(c => pointKeysFor(c).forEach(k => { if (c[k]?.frameStock) stocks.set(c[k].id,c[k].frameStock); }));
  return [...frameNodeIds(comps)]
    .map(id => ({ id, ...(holes.has(id)?{frameHole:true}:{}), ...(m[id] || {}), ...(stocks.has(id) ? {frameStock:stocks.get(id)} : {}) }))
    .filter(p => Number.isFinite(p.x) && Number.isFinite(p.y))
    .sort((a, b) => (a.x - b.x) || (a.y - b.y));
}

// 只當作「馬達裝配方向參考」的定位點——供 buildMotorMounts 讀座標，
// 本身不是要加工的連接孔，因此不列入機架孔位。
export function mountLocatorPointIds(comps) {
  const ids = new Set();
  (comps || []).forEach(c => { if (c && c.mountLocatorPoint) ids.add(c.mountLocatorPoint); });
  return ids;
}

export function frameConnectorNodes(comps) {
  const locators = mountLocatorPointIds(comps);
  const separateIds=new Set();
  for(const c of comps || [])if(c.axleSet)separateIds.add(c.p1.id);
  (comps||[]).forEach(c=>c.barFusion?.framePointIds?.forEach(id=>separateIds.add(id)));
  (comps||[]).filter(c=>c?.frameSeparate).forEach(c=>pointKeysFor(c).forEach(k=>{if(c[k]?.id)separateIds.add(c[k].id);}));
  for(const c of comps || [])if(c.motorMount?.frameBody&&comps.some(h=>h.id===c.motorMount.frameBody&&h.standardBlank&&h.type==='triangle'))separateIds.add(c.motorMount.center);
  const fixedIds=frameNodeIds(comps);
  (comps||[]).filter(c=>c.barFusion?.points.filter(p=>fixedIds.has(p.id)).length>=2)
    .forEach(c=>c.barFusion.points.forEach(p=>separateIds.add(p.id)));
  // 靜態結構板（三點桿、≥2 個機架固定點）＝使用者畫的機架本體：
  // 它的接點不再餵給自動地基，否則會生成第二塊重複的機架板。
  (comps||[]).filter(c=>(c?.type==='triangle'||c?.standardBlank)&&[...pointKeysFor(c).map(k=>c[k]),...localHoles(c)].filter(p=>p&&isGroundPoint(p)).length>=2)
    .forEach(c=>{pointKeysFor(c).forEach(k=>{if(c[k]?.id)separateIds.add(c[k].id);});localHoles(c).forEach(h=>separateIds.add(h.id));});
  // 齒條導銷孔徑（M3）：framePins 節點帶 holeDiameterMm（回傳新物件，不動 comps 內原物件）
  const pinHoleById = new Map();
  (comps||[]).filter(c=>c?.type==='rack'&&Number.isFinite(c.pinHoleDiameterMm)&&Array.isArray(c.framePins))
    .forEach(c=>c.framePins.forEach(id=>pinHoleById.set(id,c.pinHoleDiameterMm)));
  const slotById = new Map();   // 鏈條從動輪軸心：開張緊長孔（axleSlot），不開圓孔
  (comps||[]).filter(c=>c?.type==='belt'&&c.kind==='chain').forEach(c=>{const s=chainTensionSlot(comps,c.id);if(s)slotById.set(s.pointId,{dir:s.dir,travelMm:s.travelMm});});
  const nodes = frameNodes(comps).filter(p => !isHiddenSliderRailPoint(comps, p.id) && !locators.has(p.id) && !separateIds.has(p.id))
    .map(p => pinHoleById.has(p.id) ? { ...p, holeDiameterMm: pinHoleById.get(p.id) } : slotById.has(p.id) ? { ...p, axleSlot: slotById.get(p.id) } : p);
  return [...nodes, ...syringeClampFrameNodes(comps,nodes)];
}

export function snapFrameCoord(v, step = LEGO_FRAME_STEP) {
  return Math.round((Number(v) || 0) / step) * step;
}

export function removeMotorAtPoint(comps, id) {
  comps.forEach(c => {
    if (!['bar','gear','pulley','triangle'].includes(c.type)) return;
    const isMotorEnd = [c.p1,c.p2,c.p3,...(c.holes||[]),...(c.standardBlank?.mountHoles||[])].some(p=>p?.id===id&&(p.physicalMotor)) || c.motorMount?.center===id;
    if (!isMotorEnd) return;
    if(c.type==='bar'||c.type==='triangle')c.isInput = false;
    for(const key of ['physicalMotor','motorType','motorMount','motorCarrier','phaseOffset','servoStart','servoEnd'])delete c[key];
  });
  comps.forEach(c=>{if(c.motorMountPoint===id)delete c.motorMountPoint;});
  pointRefs(comps, id).forEach(ref => {
    delete ref.point.physicalMotor;
  });
}

// 移除以此點為錨的地錨組件——重建陣列，呼叫端需接回回傳值。
export function removeAnchorsAtPoint(comps, id) {
  return comps.filter(c => !(c.type === 'anchor' && c.p1 && c.p1.id === id));
}

export function setPointType(comps, id, type) {
  pointRefs(comps, id).forEach(ref => {
    ref.point.type = type;
    if (type !== 'fixed') {
      delete ref.point.physicalMotor;
    }
  });
}

export function roleLabel(comps, id) {
  if (pointHasMotor(comps, id)) return '馬達';
  if (pointIsGround(comps, id)) return '機架固定點';
  return '自由';
}

// 把 fromId 併到 toId（座標對齊 toId）；併成零長度的桿就移除。回傳新的 comps。
export function mergePoints(comps, fromId, toId) {
  const t = pointCoords(comps)[toId]; if (!t) return comps;
  comps.forEach(c => pointKeysFor(c).forEach(k => {
    if (c[k] && c[k].id === fromId) { c[k].id = toId; c[k].x = t.x; c[k].y = t.y; }
  }));
  for(const c of comps)for(const h of localHoles(c))if(h.id===fromId)h.id=toId;
  // 被合併成零長度的桿就移除
  return comps.filter(c => !(c.type === 'bar' && c.p1 && c.p2 && c.p1.id === c.p2.id));
}

// Drag connections are candidates: never change the live work or its dimensions on failure.
export function previewPointConnection(comps, topo, fromId, toId) {
  const fail = message => ({ ok:false, message });
  const points = pointCoords(comps), source=points[fromId], target=points[toId];
  if (!source || !target || fromId===toId) return fail('請選擇兩個不同接點');
  if (!connectionModule(comps,[fromId,toId]).ok) return fail('不同模組請使用組立接口接合');
  if(comps.some(c=>{const holes=[...pointKeysFor(c).map(k=>c[k]),...localHoles(c),...(c.standardBlank?.mountHoles||[])];return holes.some(h=>h?.id===fromId)&&holes.some(h=>h?.id===toId);}))return fail('不能合併同一零件的兩個孔');
  const ids=new Set([fromId,toId]);
  let changed=true;
  while(changed){changed=false;for(const c of comps){const keys=pointKeysFor(c).map(k=>c[k]?.id).filter(Boolean);if(keys.some(id=>ids.has(id)))for(const id of keys)if(!ids.has(id)){ids.add(id);changed=true;}}}
  const affected=comps.filter(c=>pointKeysFor(c).some(k=>ids.has(c[k]?.id)));
  if(affected.some(c=>!['bar','triangle','anchor'].includes(c.type))) return fail('此接合包含傳動件，尚不支援拖曳接合驗證；請使用組立接口');
  if(affected.some(c=>pointKeysFor(c).some(k=>c[k]?.id===fromId)&&pointKeysFor(c).some(k=>c[k]?.id===toId))) return fail('不能合併同一零件的兩個孔');
  if(pointIsGround(comps,fromId)&&Math.hypot(source.x-target.x,source.y-target.y)>1e-6) return fail('固定孔不能移到另一孔；請先調整機架');
  const candidate=structuredClone(comps);
  // Translate an unattached rigid part before identifying its hole with the target.
  const free=freeLinkForPoint(candidate,fromId)||freeTriangleForPoint(candidate,fromId);
  if(free)for(const k of pointKeysFor(free)){const p=free[k];p.x+=target.x-source.x;p.y+=target.y-source.y;}
  const merged=mergePoints(candidate,fromId,toId);
  if(!solvePinnedConstraints(merged,topo,toId,target,{iterations:1200,tolerance:1e-6,allowFree:true})) return fail('無法在保持設定桿長與固定孔位置下接合；請調整姿態或明確修改尺寸');
  if (affected.some(c => c.standardBlank && c.p3 && holeSide(c) !== holeSide(merged.find(m => m.id === c.id) || c))) return fail('接合會讓板件翻面，請先調整姿態或固定孔。');
  return {ok:true,comps:merged};
}

export function recomputeLengths(comps, topo) {
  // 固定長度的連桿不跟著拉伸；其餘桿（如曲柄）長度跟著畫面更新
  comps.forEach(c => {
    if (c.type === 'bar' && !c.fixedLen && c.lenParam && c.p1 && c.p2) {
      const length = Math.round(
        Math.hypot((c.p2.x || 0) - (c.p1.x || 0), (c.p2.y || 0) - (c.p1.y || 0)));
      planSyringeAttachmentResize(comps, c, Number(topo.params[c.lenParam]), length)
        .forEach(({ id, ...patch }) => Object.assign(comps.find(c => c.id === id), patch));
      topo.params[c.lenParam] = length;
    }
  });
}

// A dangling bar end turns about its attached hole; it must not pull the whole linkage.
export function looseBarRotation(comps, params, id) {
  const arms=comps.filter(c=>c.type==='bar'&&c.fixedLen&&c.shape!=='disk'&&[c.p1,c.p2].some(p=>p?.id===id));
  const bar = arms.length===1?arms[0]:fixedLinkFor(comps, id);
  if(bar&&comps.some(c=>c.pinLocks?.some(r=>c.id===bar.id||r.with===bar.id)))return false;
  if (!bar || bar.isInput || bar.barFusionRoot || bar.barFusion || pointIsGround(comps, id) || holeJoined(comps, bar)) return false;
  // A single free disk at the arm tip adds no arm-position constraint. Its
  // reference pin follows the center translation; this does not solve spin.
  const attached=comps.filter(c=>c!==bar&&pointKeysFor(c).some(k=>c[k]?.id===id));
  const disk=attached.length===1&&attached[0].shape==='disk'?attached[0]:null;
  if(attached.length&&(!disk||disk.type!=='bar'||!disk.fixedLen||disk.isInput||disk.physicalMotor||disk.p1?.id!==id||disk.p1.physicalMotor||disk.p2?.physicalMotor||disk.barFusion||disk.barFusionRoot||pointIsGround(comps,disk.p2?.id)||pointUseCount(comps,disk.p2?.id)!==1))return false;
  if (comps.some(c => c.type === 'syringe' && [c.a?.componentId, c.b?.componentId, c.outputId].some(host=>host===bar.id||disk&&host===disk.id))) return false;
  const pivot = bar.p1.id === id ? bar.p2 : bar.p1;
  if (!pointIsGround(comps, pivot.id) && pointUseCount(comps, pivot.id) < 2) return false;
  const end = bar.p1.id === id ? bar.p1 : bar.p2, length = Number(params[bar.lenParam]);
  if (!(length > 0)) return null;
  return {bar, pivot, end, length, ...(disk?{disk}:{}), angle: Math.atan2(end.y-pivot.y,end.x-pivot.x)*180/Math.PI};
}
export function rotateLooseBarEnd(comps, params, id, target, snapDegrees = false) {
  const rotation = looseBarRotation(comps, params, id);
  if (!rotation) return false;
  const {pivot,length} = rotation, dx = target.x - pivot.x, dy = target.y - pivot.y;
  if (!(length > 0) || !Number.isFinite(dx + dy)) return false;
  if (Math.hypot(dx, dy) < 1e-9) return true;
  let angle = Math.atan2(dy, dx);
  if (snapDegrees) angle = Math.round(angle * 180 / Math.PI) * Math.PI / 180;
  const x=pivot.x+length*Math.cos(angle),y=pivot.y+length*Math.sin(angle);
  if(rotation.disk)updatePointCoordsById(comps,rotation.disk.p2.id,rotation.disk.p2.x+x-rotation.end.x,rotation.disk.p2.y+y-rotation.end.y);
  updatePointCoordsById(comps, id, x, y);
  return true;
}

/** Shared one-pivot rotation. */
export function pointRotation(comps,params,id){
  const gear=gearPivotRotation(comps,params,id);if(gear)return gear;
  const bar=looseBarRotation(comps,params,id);if(bar)return bar;
  const pinned=pinnedTriangleForPoint(comps,id);if(!pinned)return null;
  const end=[pinned.tri.p1,pinned.tri.p2,pinned.tri.p3].find(p=>p.id===id),pivot=pinned.pivot;
  return {end,pivot,length:Math.hypot(end.x-pivot.x,end.y-pivot.y),angle:Math.atan2(end.y-pivot.y,end.x-pivot.x)*180/Math.PI};
}

export function solvePinnedConstraints(comps, topo, pinId, target, options = {}) {
  if (!pinId || !target || !Number.isFinite(target.x) || !Number.isFinite(target.y)) return false;
  const params = (topo && topo.params) ? topo.params : {};
  const points = pointCoords(comps);
  if (!points[pinId]) return false;

  const pointIds = new Set(Object.keys(points));
  const pinned = new Set([pinId]);
  comps.forEach(c => pointKeysFor(c).forEach(k => {
    const p = c[k];
    if (p && p.id && isGroundPoint(p)) pinned.add(p.id);
  }));
  comps.forEach(c => bodyHoles(c).forEach(h => { if (isGroundPoint(h) || c.type === 'gear') pinned.add(h.id); }));

  const constraints = [];
  const collinearConstraints = [];
  const copied = new Set(comps.flatMap(c => pointKeysFor(c).map(k => c[k]?.id)));
  const paramLen = (name, fallback) => {
    const v = name && params[name] !== undefined ? Number(params[name]) : fallback;
    return Number.isFinite(v) && v > 0 ? v : fallback;
  };
  const addDist = (a, b, len) => {
    if (!a || !b || a === b || !Number.isFinite(len) || len <= 0) return;
    pointIds.add(a);
    pointIds.add(b);
    constraints.push({ a, b, len });
  };
  const addCollinear = (a, mid, b, aMidLen, midBLen, aBLen) => {
    if (!a || !mid || !b || a === mid || mid === b || a === b) return;
    const sum = aMidLen + midBLen;
    const eps = Math.max(0.75, sum * 0.01);
    if (!Number.isFinite(sum) || sum <= 0 || Math.abs(sum - aBLen) > eps) return;
    collinearConstraints.push({ a, mid, b, t: aMidLen / sum });
  };

  // A local hole joined by another part moves with its body: it is a rigid third point of the body's base.
  const addHoles = (c, len) => bodyHoles(c).forEach(h => {
    if (copied.has(h.id) || isGroundPoint(h)) { addDist(c.p1.id, h.id, Math.hypot(h.u, h.v)); addDist(c.p2.id, h.id, Math.hypot(h.u - len, h.v)); }
  });
  comps.forEach(c => {
    if (c.type === 'bar' && c.p1?.id && c.p2?.id) {
      const fallback = Math.hypot((c.p2.x || 0) - (c.p1.x || 0), (c.p2.y || 0) - (c.p1.y || 0));
      addDist(c.p1.id, c.p2.id, paramLen(c.lenParam, fallback));
      addHoles(c, paramLen(c.lenParam, fallback));
    } else if (c.type === 'triangle' && c.p1?.id && c.p2?.id && c.p3?.id) {
      const g = Math.hypot((c.p2.x || 0) - (c.p1.x || 0), (c.p2.y || 0) - (c.p1.y || 0));
      const r1 = Math.hypot((c.p3.x || 0) - (c.p1.x || 0), (c.p3.y || 0) - (c.p1.y || 0));
      const r2 = Math.hypot((c.p3.x || 0) - (c.p2.x || 0), (c.p3.y || 0) - (c.p2.y || 0));
      const lg = paramLen(c.gParam, g);
      const lr1 = paramLen(c.r1Param, r1);
      const lr2 = paramLen(c.r2Param, r2);
      addDist(c.p1.id, c.p2.id, lg);
      addDist(c.p1.id, c.p3.id, lr1);
      addDist(c.p2.id, c.p3.id, lr2);
      addCollinear(c.p1.id, c.p2.id, c.p3.id, lg, lr2, lr1);
      addCollinear(c.p1.id, c.p3.id, c.p2.id, lr1, lr2, lg);
      addCollinear(c.p2.id, c.p1.id, c.p3.id, lg, lr1, lr2);
      addHoles(c, lg);
    }
  });

  const relevant = new Set([pinId]);
  let grew = true;
  while (grew) {
    grew = false;
    constraints.forEach(c => {
      if (relevant.has(c.a) && !relevant.has(c.b)) { relevant.add(c.b); grew = true; }
      if (relevant.has(c.b) && !relevant.has(c.a)) { relevant.add(c.a); grew = true; }
    });
  }
  const hasGround = Array.from(relevant).some(id => pinned.has(id) && id !== pinId);
  if (!hasGround && !options.allowFree) return false;

  points[pinId] = { x: target.x, y: target.y };
  const original = pointCoords(comps);
  const iterations = options.iterations || 80;
  for (let iter = 0; iter < iterations; iter++) {
    points[pinId] = { x: target.x, y: target.y };
    constraints.forEach(c => {
      if (!relevant.has(c.a) || !relevant.has(c.b)) return;
      const a = points[c.a];
      const b = points[c.b];
      if (!a || !b) return;
      let dx = b.x - a.x;
      let dy = b.y - a.y;
      let d = Math.hypot(dx, dy);
      if (d <= 1e-9) {
        const oa = original[c.a] || { x: 0, y: 0 };
        const ob = original[c.b] || { x: c.len, y: 0 };
        dx = ob.x - oa.x;
        dy = ob.y - oa.y;
        d = Math.hypot(dx, dy) || 1;
      }
      const err = (d - c.len) / d;
      const axPinned = pinned.has(c.a);
      const bxPinned = pinned.has(c.b);
      if (axPinned && bxPinned) return;
      if (axPinned) {
        b.x -= dx * err;
        b.y -= dy * err;
      } else if (bxPinned) {
        a.x += dx * err;
        a.y += dy * err;
      } else {
        a.x += dx * err * 0.5;
        a.y += dy * err * 0.5;
        b.x -= dx * err * 0.5;
        b.y -= dy * err * 0.5;
      }
    });
    collinearConstraints.forEach(c => {
      if (!relevant.has(c.a) || !relevant.has(c.mid) || !relevant.has(c.b) || pinned.has(c.mid)) return;
      const a = points[c.a];
      const b = points[c.b];
      const mid = points[c.mid];
      if (!a || !b || !mid) return;
      mid.x = a.x + (b.x - a.x) * c.t;
      mid.y = a.y + (b.y - a.y) * c.t;
    });
  }
  points[pinId] = { x: target.x, y: target.y };
  // The relaxation leaves a joined hole slightly off its body; put it back exactly on the solved body.
  comps.forEach(c => bodyHoles(c).forEach(h => {
    const a = points[c.p1?.id], b = points[c.p2?.id];
    if (a && b && relevant.has(h.id) && !pinned.has(h.id) && h.id !== pinId) points[h.id] = holeWorld({ p1: a, p2: b }, { u: h.u, v: h.v * holeSide(c) });
  }));

  let maxErr = 0;
  constraints.forEach(c => {
    if (!relevant.has(c.a) || !relevant.has(c.b)) return;
    const a = points[c.a];
    const b = points[c.b];
    if (!a || !b) return;
    maxErr = Math.max(maxErr, Math.abs(Math.hypot(b.x - a.x, b.y - a.y) - c.len));
  });
  if (maxErr > (options.tolerance || 2)) return false;

  relevant.forEach(id => {
    const p = points[id];
    if (p && !pinned.has(id)) updatePointCoordsById(comps, id, p.x, p.y);
  });
  updatePointCoordsById(comps, pinId, target.x, target.y);
  return true;
}

// 找出「以此點為端點、且只屬於一根」的固定長度連桿（用來做圓規式拖曳）
export function fixedLinkFor(comps, id) {
  const ls = comps.filter(c => c.type === 'bar' && c.fixedLen && (c.p1.id === id || c.p2.id === id));
  return ls.length === 1 ? ls[0] : null;
}

export function pointUseCount(comps,id){return pointRefs(comps,id).length;}
// A hole another part is joined at, or that is fixed, moves with its body: vertex-only moves would leave that copy behind.
const bodyHoles=c=>[...localHoles(c),...(c?.standardBlank?.mountHoles||[]).filter(h=>Number.isFinite(h.u)&&Number.isFinite(h.v))];
export const holeJoined=(comps,c)=>bodyHoles(c).some(h=>isGroundPoint(h)||comps.some(o=>o!==c&&pointKeysFor(o).some(k=>o[k]?.id===h.id)));

export function isFreeLink(comps, c) {
  return c && c.type === 'bar' && c.fixedLen && !holeJoined(comps, c) &&
    c.p1 && c.p2 &&
    !isGroundPoint(c.p1) && !isGroundPoint(c.p2) &&
    pointUseCount(comps, c.p1.id) === 1 && pointUseCount(comps, c.p2.id) === 1;
}

// Whole-body translation also respects local holes and indirect attachments.
export function isFreeBody(comps, c, modules = []) {
  const motor=c?.type==='motor'&&c.p1&&!c.motorCarrier&&(!c.motorMount?.frameBody||c.motorMount.frameBody==='world');
  if (!(motor || isFreeLink(comps,c) || (c?.type==='triangle' && freeTriangleForPoint(comps,c.p1?.id)===c))) return false;
  const holes=[...pointKeysFor(c).map(k=>c[k]),...localHoles(c)].filter(Boolean);
  // An unattached motor is grounded for simulation, but remains placeable in design.
  if(holes.some(p=>(!motor&&(isGroundPoint(p)||p.physicalMotor))||pointUseCount(comps,p.id)!==1))return false;
  const seen=idCounts(comps.filter(o=>o!==c),modules);
  return !c.isInput && ![c.id,...holes.map(p=>p.id)].some(id=>seen.has(id));
}

export function freeLinkForPoint(comps, id) {
  const c = fixedLinkFor(comps, id);
  return isFreeLink(comps, c) ? c : null;
}

export function barsAtNode(comps, nodeId) {
  return comps.filter(c => c.type === 'bar' && c.p1 && c.p2 && (c.p1.id === nodeId || c.p2.id === nodeId));
}

// 自由三點桿：三頂點都未接地、且各自只屬於這個三角（沒和別的桿/接點合併）。
// 此時整個三角是自由剛體——拖任一頂點＝整體平移，三邊長不變（不會被拖到變形）。
export function freeTriangleForPoint(comps, id) {
  const t = comps.find(c => c.type === 'triangle' &&
    [c.p1, c.p2, c.p3].some(p => p && p.id === id));
  if (!t || !t.p1 || !t.p2 || !t.p3) return null;
  const free = !holeJoined(comps, t) && [t.p1, t.p2, t.p3].every(p =>
    !isGroundPoint(p) && pointUseCount(comps, p.id) === 1);
  return free ? t : null;
}

// 一頂點被「固定」（接地，或與其他桿/元件共用而被牽制）、另兩頂點自由的三點桿：
// 拖自由頂點＝整個三角繞那個樞紐頂點剛性旋轉。回傳 { tri, pivot }；dragId 必須是兩個自由頂點之一。
// 樞紐放寬到「useCount>1」是為了支援「桿＋三點桿」相接：相接的角落雖非地錨，卻被另一支桿牽住，
// 仍應作為旋轉中心，三角才不會被拖到變形。
export function pinnedTriangleForPoint(comps, id) {
  const t = comps.find(c => c.type === 'triangle' &&
    [c.p1, c.p2, c.p3].some(p => p && p.id === id));
  if (!t || !t.p1 || !t.p2 || !t.p3 || holeJoined(comps, t)) return null;
  if(comps.some(c=>c.pinLocks?.some(r=>c.id===t.id||r.with===t.id)))return null;
  const verts = [t.p1, t.p2, t.p3];
  const isPivot = p => pointIsGround(comps, p.id) || pointUseCount(comps, p.id) > 1;
  const pivots = verts.filter(isPivot);
  if (pivots.length !== 1) return null;              // 需恰好一個樞紐頂點
  const pivot = pivots[0];
  if (pivot.id === id) return null;                  // 拖的是樞紐本身 → 不旋轉
  const others = verts.filter(p => p.id !== pivot.id);
  // 另兩頂點都必須自由（未接地、未與別處共用），才能單純繞樞紐旋轉
  if (!others.every(p => !pointIsGround(comps, p.id) && pointUseCount(comps, p.id) === 1)) return null;
  return { tri: t, pivot };
}

// 被機構鎖死的三點桿自由頂點：拖的是某三角的自由頂點（未接地、useCount===1），
// 但「另外兩個頂點都被牽制」（接地或與別的桿共用）。此時這個頂點被剛體完全決定（兩固定點＋三邊長
// → 唯一解），不該能自由拖動。回傳 true 表示「鎖住、別讓它變形」。
export function lockedTriangleVertex(comps, id) {
  const t = comps.find(c => c.type === 'triangle' &&
    [c.p1, c.p2, c.p3].some(p => p && p.id === id));
  if (!t || !t.p1 || !t.p2 || !t.p3) return false;
  if (pointIsGround(comps, id) || pointUseCount(comps, id) > 1) return false; // 拖的是樞紐本身，不鎖
  const others = [t.p1, t.p2, t.p3].filter(p => p.id !== id);
  const pinned = others.filter(p => pointIsGround(comps, p.id) || pointUseCount(comps, p.id) > 1);
  return pinned.length >= 2;                          // 另兩頂點都被牽制 → 此頂點被剛體決定
}

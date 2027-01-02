import {normalizePinLocks,expandPinLocks} from '../core/pin-lock.js';
import {BLANK_HOLE_LIMIT,armsValid} from './standard-blank.js';
import {normalizeLoads} from './load-schema.js';
import {syncFrameHoles,frameHoleAxis} from './frame-holes.js';
import {readStoredProject} from './project-envelope.js';
import {normalizeBoxPanel,boxPanelSize} from '../plugins/box-maker/box-contract.js';
import {normalizeBarFusion,inspectBarFusionData} from '../core/bar-fusion.js';
import {migrateH03RigidGrip} from './rigid-gripper.js';
import { normalizeLessonSequence, normalizeHydraulicSequence } from './sequence-schema.js';
import {normalizeAssemblyMembers, designIds} from './assembly-membership.js';
import {normalizeSyringe} from '../core/syringe.js';
import {normalizeDimensions} from './dimension-schema.js';
import {pitchDiameter,TEETH_MIN,TEETH_MAX,checkChainDrive} from '../core/chain-drive.js';
/**
 * blocks / schema
 *
 * 「機構積木」作品格式的正規化與輕量驗證。這裡只接受 UI 能做得出來的積木語法：
 * anchor、bar、triangle、接點角色、固定長度參數，以及放在連桿端點上的馬達。
 */

import { normalizeMemberStock } from './member-stock.js';
import { normalizeProjectName } from './project-name.js';
import { normalizeFrameStock } from './frame-stock.js';
import { normalizeFabricationProfile } from './fabrication-profile.js';
import { normalizeModules } from './module-schema.js?v=20261007_singleface';

const KIND = 'blocks';
const VERSION = 1;
const LEGO_STEP = 8;
const MAX_PLATE_POINTS = 6;
const SAFE_ID = /^[\w.-]+$/u;
const SAFE_COLOR = /^#[0-9a-fA-F]{6}$/;
const POINT_TYPES = new Set(['floating', 'fixed', 'motor', 'linear']);

const clone = value => JSON.parse(JSON.stringify(value));
const num = (value, fallback = 0) => Number.isFinite(Number(value)) ? Number(value) : fallback;
const roundTenth = (value, fallback = 0) => Number(num(value, fallback).toFixed(1));
const safeId = value => typeof value === 'string' && SAFE_ID.test(value);
const uniqueSafeIds = values => Array.from(new Set((values || []).filter(safeId)));
const keepLoads = normalizeLoads;
// 最大外形（組立資訊列）：只留正數；都沒有就不輸出，舊檔不變。
// 我的機器人：每個功能（slots 的鍵）有哪些設計；不存在的設計自動移除，一個設計只屬於一個功能。
// 空間配置與電控選擇：只留數字、是非與短字串，不解讀內容（SDD-ROBOT-MODULE-SPACE）。
const plainData = (v, d = 0) => typeof v === 'number' ? (Number.isFinite(v) ? v : undefined) : typeof v === 'boolean' ? v : typeof v === 'string' ? v.replace(/[\\<>'"`\u0000-\u001f]/g, ' ').slice(0, 40) : !v || typeof v !== 'object' || d > 4 ? undefined
  : Array.isArray(v) ? v.slice(0, 24).map(x => plainData(x, d + 1)).filter(x => x !== undefined)
  : Object.fromEntries(Object.entries(v).slice(0, 48).filter(([k]) => /^[#\w-]{1,40}$/.test(k) && k !== '__proto__').map(([k, x]) => [k, plainData(x, d + 1)]).filter(([, x]) => x !== undefined));
const keepRobot = (v, comps, modules) => {
  if (!v?.slots) return null;
  const left = new Set(designIds(comps, modules || [])), slots = {};
  for (const [k, ids] of Object.entries(v.slots).slice(0, 12)) if (/^[a-z]{2,16}$/.test(k) && Array.isArray(ids)) slots[k] = ids.filter(id => left.delete(id));
  return { task: String(v.task || '').replace(/[\\<>'"`\u0000-\u001f]/g, ' ').slice(0, 60), slots, ...Object.fromEntries(['space', 'electronics', 'props'].filter(k => v[k] && typeof v[k] === 'object' && !Array.isArray(v[k])).map(k => [k, plainData(v[k])])) };
};
const keepSizeLimit = v => { const e = ['lengthMm', 'widthMm', 'heightMm'].filter(k => v?.[k] > 0 && v[k] <= 10000).map(k => [k, Number(v[k])]); return e.length ? Object.fromEntries(e) : null; };

// 存檔長度是已提交的幾何，不再套用建立/編輯時的吸附或小數位數。
// 缺失/非法值以可用端點距離補回；重合端點則使用最小繪製孔距。
function restoredLength(value, inferred, key, warnings) {
  const numeric = typeof value === 'number' || (typeof value === 'string' && value.trim()) ? Number(value) : NaN;
  if (Number.isFinite(numeric) && numeric > 0) return numeric;
  const repaired = Number.isFinite(inferred) && inferred > 0 ? inferred : LEGO_STEP;
  warnings.push(`尺寸 ${key} 遺失或不是有效正長度，已修復為 ${repaired} mm。`);
  return repaired;
}

function normalizePoint(point, fallbackId, warnings) {
  if (!point || typeof point !== 'object') {
    warnings.push(`接點 ${fallbackId} 格式不正確，已用自由接點補上。`);
    return { id: fallbackId, type: 'floating', x: 0, y: 0 };
  }
  const id = safeId(point.id) ? point.id : fallbackId;
  if (id !== point.id) warnings.push(`接點 id 不安全或遺失，已改成 ${id}。`);
  const type = POINT_TYPES.has(point.type) ? point.type : 'floating';
  const out = {
    id,
    type,
    x: num(point.x, 0),
    y: num(point.y, 0)
  };
  if (point.manufactured === true) out.manufactured = true;
  if (point.physicalMotor) out.physicalMotor = String(point.physicalMotor);
  if (Number(point.solveSign) === -1) out.solveSign = -1;
  const frameStock = normalizeFrameStock(point.frameStock);
  if (frameStock) out.frameStock = frameStock;
  return out;
}

function localHoleRecords(raw){
 return (Array.isArray(raw)?raw:[]).filter(h=>h&&safeId(h.id)&&Number.isFinite(h.u)&&Number.isFinite(h.v)).map(h=>({id:h.id,u:h.u,v:h.v,diameter:Math.max(.5,Math.min(h.manufactured===true?22.5:20,num(h.diameter,3.2))),type:h.type==='fixed'?'fixed':'floating',...(h.physicalMotor?{physicalMotor:String(h.physicalMotor)}:{}),...(h.manufactured===true?{manufactured:true}:{})}));
}
function keepBlank(comp,out){if(['bar','plate','l','arms','gear'].includes(comp.standardBlank?.kind)){if(comp.standardBlank.kind==='arms')import('./arm-blank.js');out.standardBlank={kind:comp.standardBlank.kind,...(comp.standardBlank.kind==='arms'?{arms:comp.standardBlank.arms.map(({holes,angleDeg})=>({holes,angleDeg}))}:{}),...(comp.standardBlank.kind==='l'?{armWidthMm:Math.max(13,num(comp.standardBlank.armWidthMm,13))}:{})};if(comp.type==='bar'&&Number.isFinite(comp.standardBlank.rearMm)){out.standardBlank.rearMm=comp.standardBlank.rearMm;if(['shaft','hub'].includes(comp.ttOutput))out.ttOutput=comp.ttOutput;if(!out.stock)out.stock={widthMm:29,thicknessMm:3,material:'unspecified'};}if(comp.standardBlank.mountHoles?.length)out.standardBlank.mountHoles=localHoleRecords(comp.standardBlank.mountHoles);if(comp.standardBlank.drill=='all')out.standardBlank.drill='all';}}

function normalizeAnchor(comp, index, warnings) {
  const id = safeId(comp.id) ? comp.id : `Anchor${index + 1}`;
  const p1 = normalizePoint(comp.p1, `A${index + 1}`, warnings);
  p1.type = 'fixed';
  const h=comp.frameHole;
  const frameHole=h&&safeId(h.a)&&safeId(h.b)&&h.a!==h.b&&Number.isFinite(h.u)&&(h.v===undefined||Number.isFinite(h.v))&&(h.centered===undefined||typeof h.centered==='boolean')?{a:h.a,b:h.b,u:h.u,...(h.centered===false?{centered:false,v:h.v??0}:{})}:null;
  if(h&&!frameHole)warnings.push('機架孔的定位資料無效，保留為獨立固定點。');
  return { type: 'anchor', id, p1, ...(frameHole?{frameHole}:{}) };
}

function normalizeMotor(comp,index,warnings){
  const id=safeId(comp.id)?comp.id:`Motor${index+1}`,p1=normalizePoint(comp.p1,`${id}.A`,warnings),m=comp.motorMount||{};
  const motor=String(comp.physicalMotor||p1.physicalMotor||index+1),motorType=['tt','n20','mg995'].includes(comp.motorType)?comp.motorType:'tt';
  p1.physicalMotor=motor;if(!safeId(m.frameBody))p1.type='fixed';
  const out={type:'motor',id,p1,physicalMotor:motor,motorType,motorMount:{motor,center:p1.id,face:m.face==='front'?'front':'back',orientation:['horizontal','vertical','follow-frame'].includes(m.orientation)?m.orientation:'horizontal',angleDeg:Math.max(-360,Math.min(360,num(m.angleDeg))),reversed:!!m.reversed,...(safeId(m.frameBody)?{frameBody:m.frameBody}:{})}};
  if(motorType==='mg995'){out.servoStart=Math.max(-360,Math.min(360,num(comp.servoStart)));out.servoEnd=Math.max(-360,Math.min(360,num(comp.servoEnd,90)));}
  return out;
}

function normalizeBar(comp, index, params, warnings) {
  const id = safeId(comp.id) ? comp.id : `Link${index + 1}`;
  const p1 = normalizePoint(comp.p1, `P${index + 1}a`, warnings);
  const p2 = normalizePoint(comp.p2, `P${index + 1}b`, warnings);
  const lenParam = safeId(comp.lenParam) ? comp.lenParam : `LL${index + 1}`;
  const out = {
    type: 'bar',
    id,
    color: SAFE_COLOR.test(comp.color || '') ? comp.color : '#3498db',
    p1,
    p2,
    lenParam,
    isInput: Boolean(comp.isInput),
    fixedLen: comp.fixedLen !== false
  };
  if(comp.shape==='disk'){if(comp.boxPanel||comp.barFusion||comp.barFusionRoot)throw Error('圓盤不能同時為盒體或合成桿');out.shape='disk';out.frameSeparate=true;out.diameterMm=Math.max(20,Math.min(2000,Number(comp.diameterMm)||100));out.snapLength=false;}
  if(comp.wheelWidthMm!==undefined){if(out.shape!=='disk'||!Number.isFinite(comp.wheelWidthMm)||comp.wheelWidthMm<1||comp.wheelWidthMm>100)throw Error('輪子寬度無效');out.wheelWidthMm=comp.wheelWidthMm;}
  if(comp.barFusion) { out.barFusion=normalizeBarFusion(comp.barFusion); if(!out.barFusion)throw Error('合成資料格式無效'); }
  if(comp.barFusionRoot) { if(!safeId(comp.barFusionRoot))throw Error('合成基準無效'); out.barFusionRoot=comp.barFusionRoot; }
  if (comp.snapLength === false) out.snapLength = false;
  if (comp.frameSeparate === true) out.frameSeparate = true;
  if(comp.boxPanel)out.boxPanel=normalizeBoxPanel(comp.boxPanel);
  const stock = normalizeMemberStock(comp.stock);
  if (stock) out.stock = stock;
  if(out.shape==='disk'&&out.stock)delete out.stock.thicknessMm;
  if(comp.rollerLengthMm!==undefined){
    if(out.shape!=='disk'||out.wheelWidthMm!==undefined||!Number.isFinite(comp.rollerLengthMm)||comp.rollerLengthMm<=0)throw Error('滾輪長度無效');
    out.rollerLengthMm=comp.rollerLengthMm;
  }
  if(out.boxPanel)out.stock={...stock,widthMm:boxPanelSize(out.boxPanel).width,thicknessMm:(out.boxPanel.role.startsWith("divider")?out.boxPanel.settings.divider:out.boxPanel.settings).thicknessMm,material:stock?.material || 'unspecified'};
  // 宿主機架桿：此桿承載該馬達接點的穿板安裝特徵（MG995 槽/耳孔、TT 孔位），
  // 匯出時特徵切進桿身、不再進自動地基 frame.dxf。
  if (safeId(comp.motorMountPoint)) out.motorMountPoint = comp.motorMountPoint;
  // 馬達裝配方向定位點（同 gear/rack）：p1 是馬達軸心的桿可指定本體朝向。
  if (safeId(comp.mountLocatorPoint)) out.mountLocatorPoint = comp.mountLocatorPoint;
  if (Number.isFinite(Number(comp.assemblyMobility))) out.assemblyMobility = Math.max(0, Math.round(Number(comp.assemblyMobility)));
  if (safeId(comp.assemblyType)) out.assemblyType = comp.assemblyType;

  if (comp.phaseOffset !== undefined) out.phaseOffset = num(comp.phaseOffset, 0);
  if (comp.physicalMotor) out.physicalMotor = String(comp.physicalMotor);
  // 馬達的機架桿：騎乘馬達的殼鎖在這根桿上（那根桿＝這顆馬達的機架），
  // 曲柄角與 phaseOffset 都是相對它；沒有此欄＝世界機架。
  if (safeId(comp.motorCarrier)) out.motorCarrier = comp.motorCarrier;
  // A shared motor hole does not make every member of one rigid union a driver.
  if (comp.isInput || comp.physicalMotor || (!comp.barFusionRoot && (p1.physicalMotor || p2.physicalMotor))) {
    out.isInput = true;
    out.physicalMotor = String(comp.physicalMotor || p1.physicalMotor || p2.physicalMotor || '1');
    // 動力來源型號：TT 馬達（整圈轉）或 MG995 伺服（角度範圍內來回擺）。
    out.motorType = ['mg995','n20'].includes(comp.motorType) ? comp.motorType : 'tt';
    if (out.motorType === 'mg995') {
      // 伺服來回擺的兩端角度（與 play 的 theta 同座標系），clamp 0..360。
      // 伺服角度相對於組裝姿態，可以是負的（例如四連桿升降 −60～60°）。
      const clampAng = v => Math.max(-360, Math.min(360, num(v, 0)));
      out.servoStart = clampAng(comp.servoStart ?? 0);
      out.servoEnd = clampAng(comp.servoEnd ?? 90);
    }
    // Explicit assembly semantics. Older files may only have motorCarrier or
    // an implicit direction: preserve that input for buildMotorMounts' shared
    // fallback, rather than changing its direction by synthesizing horizontal.
    const rawMount = comp.motorMount && typeof comp.motorMount === 'object' ? comp.motorMount : {};
    const center = safeId(rawMount.center) ? rawMount.center : (p1.physicalMotor ? p1.id : (p2.physicalMotor ? p2.id : ''));
    const frameBody = safeId(rawMount.frameBody) ? rawMount.frameBody : out.motorCarrier;
    if (center && comp.motorMount && typeof comp.motorMount === 'object') {
      out.motorMount = {
        motor: String(rawMount.motor || out.physicalMotor),
        ...(safeId(rawMount.partId)?{partId:rawMount.partId}:{}),
        center,
        outputBody: id,
        ...(frameBody ? { frameBody } : {}),
        ...(['horizontal', 'vertical', 'follow-frame'].includes(rawMount.orientation)
          ? { orientation: rawMount.orientation } : {}),
        ...(Number.isFinite(rawMount.angleDeg)?{angleDeg:Math.max(-360,Math.min(360,rawMount.angleDeg))}:{}),
        reversed: Boolean(rawMount.reversed),
        ...(['front','back'].includes(rawMount.face) ? {face:rawMount.face} : {}),
        order: frameBody ? ['motor', 'frameBody', 'outputBody'] : ['motor', 'outputBody']
      };
    }
  }
  if (comp.zlift) out.zlift = Math.max(-4, Math.min(4, Math.round(num(comp.zlift, 0)))); // 手動疊放相對位移
  if (Array.isArray(comp.holes)) {
    const holes = comp.holes
      .filter(h => h && safeId(h.id))
      .map((h, hIndex) => {
        if(Number.isFinite(h.u)&&Number.isFinite(h.v))return localHoleRecords([h])[0];
        const distParam = safeId(h.distParam) ? h.distParam : `${lenParam}_H${hIndex + 1}`;
        if (params[distParam] === undefined) params[distParam] = Math.max(0, Math.round(num(h.dist, 0)));
        return { id: h.id, distParam };
      });
    if (holes.length) out.holes = holes;
  }

  keepBlank(comp,out);
  params[lenParam] = restoredLength(params[lenParam], Math.hypot(p2.x - p1.x, p2.y - p1.y), lenParam, warnings);
  return out;
}

function normalizeTriangle(comp, index, params, warnings) {
  const id = safeId(comp.id) ? comp.id : `Tri${index + 1}`;
  const p1 = normalizePoint(comp.p1, `T${index + 1}a`, warnings);
  const p2 = normalizePoint(comp.p2, `T${index + 1}b`, warnings);
  const p3 = normalizePoint(comp.p3, `T${index + 1}c`, warnings);
  const gParam = safeId(comp.gParam) ? comp.gParam : `TG${index + 1}`;
  const r1Param = safeId(comp.r1Param) ? comp.r1Param : `TR1_${index + 1}`;
  const r2Param = safeId(comp.r2Param) ? comp.r2Param : `TR2_${index + 1}`;
  const out = {
    type: 'triangle',
    id,
    color: SAFE_COLOR.test(comp.color || '') ? comp.color : '#27ae60',
    p1,
    p2,
    p3,
    gParam,
    r1Param,
    r2Param,
    sign: Number(comp.sign) < 0 ? -1 : 1
  };
  if (comp.snapLength === false) out.snapLength = false;   // 與 bar 同義：保留編輯吸附設定；存檔邊長不再取整數或 0.1mm
  const stock = normalizeMemberStock(comp.stock);
  if (stock) out.stock = stock;
  if (comp.zlift) out.zlift = Math.max(-4, Math.min(4, Math.round(num(comp.zlift, 0)))); // 手動疊放相對位移
  const inferredJaw = comp.shape === 'jaw' || /(^|[-_])(?:left|right)?jaw/i.test(id);
  if (inferredJaw) {
    out.shape = 'jaw';
    if (comp.jawTipLength != null && Number.isFinite(Number(comp.jawTipLength)))
      out.jawTipLength = roundTenth(Math.max(8, Math.min(160, Number(comp.jawTipLength))));
    out.shapeMode = 'polyline';
    if (Number(comp.jawTurnSign) < 0) out.jawTurnSign = -1;
    else if (Number(comp.jawTurnSign) > 0) out.jawTurnSign = 1;
    else if (/leftjaw/i.test(id)) out.jawTurnSign = -1;
    else if (/rightjaw/i.test(id)) out.jawTurnSign = 1;
  } else if (comp.shapeMode === 'polyline' || comp.shapeMode === 'hull' || comp.shapeMode === 'polygon') {
    out.shapeMode = comp.shapeMode;
  }
  // 有順序的頂點清單：solve 頂點用 ref 指向 p1/p2/p3；shape 頂點存局部 u,v(,hole)。
  // 新檔直接帶 vertices；舊檔（只有 outlinePoints）合成成「求解點在前、造形點在後」。
  const refExists = { p1: !!(p1 && p1.id), p2: !!(p2 && p2.id), p3: !!(p3 && p3.id) };
  const pushShape = (list, p, i) => {
    const u = num(p && p.u, NaN);
    const v = num(p && p.v, NaN);
    if (!Number.isFinite(u) || !Number.isFinite(v)) {
      warnings.push(`三點桿 ${id} 的造形頂點 ${i + 1} 格式錯誤，已略過`);
      return;
    }
    const pt = { solve: false, u: roundTenth(u), v: roundTenth(v) };
    if (p && p.hole === true) pt.hole = true;
    list.push(pt);
  };
  const vertices = [];
  if (Array.isArray(comp.vertices) && comp.vertices.length) {
    comp.vertices.slice(0, MAX_PLATE_POINTS).forEach((vt, i) => {
      if (vt && vt.solve) {
        const ref = vt.ref;
        if ((ref === 'p1' || ref === 'p2' || ref === 'p3') && refExists[ref]
          && !vertices.some(x => x.solve && x.ref === ref)) {
          vertices.push({ solve: true, ref });
        } else {
          warnings.push(`三點桿 ${id} 的求解頂點 ${i + 1} 無效，已略過`);
        }
      } else {
        pushShape(vertices, vt, i);
      }
    });
  } else {
    if (refExists.p1) vertices.push({ solve: true, ref: 'p1' });
    if (refExists.p2) vertices.push({ solve: true, ref: 'p2' });
    if (refExists.p3) vertices.push({ solve: true, ref: 'p3' });
    const extraLimit = Math.max(0, MAX_PLATE_POINTS - vertices.length);
    (Array.isArray(comp.outlinePoints) ? comp.outlinePoints : [])
      .slice(0, extraLimit)
      .forEach((p, i) => pushShape(vertices, p, i));
  }
  if (!vertices.some(v => v.solve) && refExists.p1) vertices.unshift({ solve: true, ref: 'p1' });
  out.vertices = vertices;
  const holes=localHoleRecords(comp.holes);if(holes.length)out.holes=holes;keepBlank(comp,out);
  if(comp.standardBlank&&safeId(comp.motorMountPoint))out.motorMountPoint=comp.motorMountPoint;
  if(comp.standardBlank&&comp.frameSeparate===true)out.frameSeparate=true;
  if(comp.standardBlank?.kind==='plate'&&(comp.isInput||comp.physicalMotor||comp.motorMount)){
    if(comp.phaseOffset!==undefined)out.phaseOffset=num(comp.phaseOffset,0);
    if(safeId(comp.motorCarrier))out.motorCarrier=comp.motorCarrier;
    const holeMotor=[p1,p2,p3,...(out.holes||[]),...(out.standardBlank?.mountHoles||[])].find(p=>p?.physicalMotor);
    out.isInput=true;
    out.physicalMotor=String(comp.physicalMotor||comp.motorMount?.motor||holeMotor?.physicalMotor||'1');
    out.motorType=['mg995','n20'].includes(comp.motorType)?comp.motorType:'tt';
    if(out.motorType==='tt'&&['shaft','hub'].includes(comp.ttOutput))out.ttOutput=comp.ttOutput;
    if(out.motorType==='mg995'){
      const clampAng=v=>Math.max(-360,Math.min(360,num(v,0)));
      out.servoStart=clampAng(comp.servoStart??0);
      out.servoEnd=clampAng(comp.servoEnd??90);
    }
    const rawMount=comp.motorMount&&typeof comp.motorMount==='object'?comp.motorMount:{};
    const center=safeId(rawMount.center)?rawMount.center:(holeMotor?.id||'');
    const frameBody=safeId(rawMount.frameBody)?rawMount.frameBody:out.motorCarrier;
    if(center&&comp.motorMount&&typeof comp.motorMount==='object'){
      out.motorMount={
        motor:String(rawMount.motor||out.physicalMotor),
        ...(safeId(rawMount.partId)?{partId:rawMount.partId}:{}),
        center,
        outputBody:id,
        ...(frameBody?{frameBody}:{}),
        ...(['horizontal','vertical','follow-frame'].includes(rawMount.orientation)?{orientation:rawMount.orientation}:{}),
        ...(Number.isFinite(rawMount.angleDeg)?{angleDeg:Math.max(-360,Math.min(360,rawMount.angleDeg))}:{}),
        reversed:Boolean(rawMount.reversed),
        ...(['front','back'].includes(rawMount.face)?{face:rawMount.face}:{}),
        order:frameBody?['motor','frameBody','outputBody']:['motor','outputBody']
      };
    }
  }
  if (comp.visualOnly) out.visualOnly = true;
  if (comp.snapLength === false) out.snapLength = false;

  params[gParam] = restoredLength(params[gParam], Math.hypot(p2.x - p1.x, p2.y - p1.y), gParam, warnings);
  params[r1Param] = restoredLength(params[r1Param], Math.hypot(p3.x - p1.x, p3.y - p1.y), r1Param, warnings);
  params[r2Param] = restoredLength(params[r2Param], Math.hypot(p3.x - p2.x, p3.y - p2.y), r2Param, warnings);
  return out;
}

function normalizeSlider(comp, index, params, warnings) {
  const id = safeId(comp.id) ? comp.id : `Slider${index + 1}`;
  const p1 = normalizePoint(comp.p1, `S${index + 1}a`, warnings);
  const p2 = normalizePoint(comp.p2, `S${index + 1}b`, warnings);
  const p3 = normalizePoint(comp.p3, `S${index + 1}c`, warnings);
  const m1Seed = comp.m1 || (comp.p1 ? { type: 'fixed', x: comp.p1.x, y: comp.p1.y } : null);
  const m2Seed = comp.m2 || (comp.p2 ? { type: 'fixed', x: comp.p2.x, y: comp.p2.y } : null);
  const m1 = normalizePoint(m1Seed, `S${index + 1}m1`, warnings);
  const m2 = normalizePoint(m2Seed, `S${index + 1}m2`, warnings);
  // 移動軌道由共享端孔的剛體承載；缺省仍為原本的固定軌道。
  p1.type = comp.movingRail === true ? 'floating' : 'fixed';
  p2.type = p1.type;
  p3.type = 'floating'; // 滑塊點沿軌道滑動（活塞模式由 input_linear 推算，型別仍非 fixed）
  m1.type = p1.type;
  m2.type = p1.type;
  const lenParam = safeId(comp.lenParam) ? comp.lenParam : `SL${index + 1}`;
  const rawLen = Math.max(1, roundTenth(params[lenParam] ?? Math.hypot(p2.x - p1.x, p2.y - p1.y), 1));
  const carriageLen = Math.max(1, Math.min(rawLen, roundTenth(comp.carriageLen, 32)));
  const carrierLen = Math.max(rawLen, Math.min(1000, roundTenth(comp.carrierLen ?? comp.trackLen ?? rawLen, rawLen)));
  const axisDx = p2.x - p1.x;
  const axisDy = p2.y - p1.y;
  const axisLen = Math.hypot(axisDx, axisDy) || 1;
  const ux = axisDx / axisLen;
  const uy = axisDy / axisLen;
  const maxOffset = Math.max(0, carrierLen - rawLen);
  let railOffset = Math.max(0, Math.min(maxOffset, roundTenth(comp.railOffset, 0)));
  if (!comp.m1 && !comp.m2 && comp.railOffset === undefined && carrierLen > rawLen) {
    railOffset = Math.round(maxOffset / 2);
  }
  if (comp.m1 && comp.m2 && comp.railOffset === undefined) {
    railOffset = Math.max(0, Math.min(maxOffset, roundTenth((p1.x - m1.x) * ux + (p1.y - m1.y) * uy, 0)));
  }
  m1.x = p1.x - ux * railOffset;
  m1.y = p1.y - uy * railOffset;
  m2.x = m1.x + ux * carrierLen;
  m2.y = m1.y + uy * carrierLen;
  const travelStart = Math.max(0, Math.min(rawLen, roundTenth(comp.travelStart ?? comp.strokeMin, 0)));
  const travelEnd = Math.max(travelStart, Math.min(rawLen, roundTenth(comp.travelEnd ?? comp.strokeMax, rawLen)));
  const out = {
    type: 'slider',
    id,
    ...(comp.movingRail === true ? {movingRail:true} : {}),
    color: SAFE_COLOR.test(comp.color || '') ? comp.color : '#16a085',
    p1,
    p2,
    p3,
    m1,
    m2,
    lenParam,
    baseEnd: comp.baseEnd === 'p2' ? 'p2' : 'p1',
    carriageLen,
    carrierLen,
    railOffset,
    travelStart,
    travelEnd,
    sign: Number(comp.sign) < 0 ? -1 : 1
  };
  // 線性致動器（活塞）模式：滑塊點本身被直線位移驅動
  if (comp.isInput || comp.physicalMotor || p3.physicalMotor) {
    out.isInput = true;
    out.physicalMotor = String(comp.physicalMotor || p3.physicalMotor || '1');
  }
  // 軌道長度參數（保留；被動時驅動桿長由 compile 自動找，這裡僅記錄軌道兩端距離）
  params[lenParam] = rawLen;
  return out;
}

function dropZeroBars(comps) {
  return comps.filter(comp => !(comp.type === 'bar' && comp.p1 && comp.p2 && comp.p1.id === comp.p2.id));
}

export function toSnapshot(comps, topo, counter, motor) {
  const snapshot = {
    kind: KIND,
    v: VERSION,
    counter: Number(counter) || 0,
    comps: clone(comps || []),
    params: clone((topo && topo.params) ? topo.params : {})
  };
  const sequence=normalizeLessonSequence(topo?.lessonSequence);
  if(sequence)snapshot.lessonSequence=sequence;
  const hydraulicSequence=normalizeHydraulicSequence(topo?.hydraulicSequence,snapshot.comps.filter(c=>c?.type==='syringe').map(c=>c.id));
  if(hydraulicSequence)snapshot.hydraulicSequence=hydraulicSequence;
  const projectName=normalizeProjectName(topo?.projectName);
  if(projectName)snapshot.projectName=projectName;
  const rootDesignName=normalizeProjectName(topo?.rootDesignName);
  if(rootDesignName)snapshot.rootDesignName=rootDesignName;
  // 多馬達：目前控制中的馬達編號與其他馬達的凍結角度（度）。單馬達檔案兩者皆省略。
  if (motor && safeId(String(motor.activeMotor || '')) && String(motor.activeMotor) !== '1') {
    snapshot.activeMotor = String(motor.activeMotor);
  }
  if (motor && motor.motorAngles && typeof motor.motorAngles === 'object') {
    const angles = {};
    Object.keys(motor.motorAngles).forEach(k => {
      if (safeId(k) && Number.isFinite(Number(motor.motorAngles[k]))) angles[k] = roundTenth(motor.motorAngles[k]);
    });
    if (Object.keys(angles).length) snapshot.motorAngles = angles;
  }
  const tracePoints = uniqueSafeIds([...(topo?.tracePoints || []), ...(safeId(topo?.tracePoint) ? [topo.tracePoint] : [])]);
  if (tracePoints.length === 1) snapshot.tracePoint = tracePoints[0]; // 舊欄位相容：單點檔案仍好讀。
  if (tracePoints.length) snapshot.tracePoints = tracePoints;
  if (safeId(topo?.referencePoint)) snapshot.referencePoint = topo.referencePoint;
  const dimensions = normalizeDimensions(topo?.dimensions);
  if (dimensions.length) snapshot.dimensions = dimensions;
  const loads = keepLoads(topo?.loads);
  if (loads.length) snapshot.loads = loads;
  if (topo?.gravity === 'flat') snapshot.gravity = 'flat';
  const sizeLimit = keepSizeLimit(topo?.sizeLimit); if (sizeLimit) snapshot.sizeLimit = sizeLimit;
  const robot = keepRobot(topo?.robot, comps, motor?.modules); if (robot) snapshot.robot = robot;
  if (motor?.fabrication) snapshot.fabrication = clone(motor.fabrication);
  // 模組（選配）：沒有模組時不輸出，舊檔逐位元組不變（SDD-ASSEMBLY-MODULES §3.1／§4.1）。
  if (Array.isArray(motor?.modules) && motor.modules.length) snapshot.modules = clone(motor.modules);
  if(Array.isArray(topo?.assemblyMembers))snapshot.assemblyMembers=normalizeAssemblyMembers(topo.assemblyMembers,comps,motor?.modules || []);
  return snapshot;
}

// 齒輪：p1 = 中心（fixed/motor，驅動輪在中心放馬達）、p2 = 腹板內側輸出銷（floating，由 solver 解出）。
// radiusParam = 節圓半徑;pinRadiusParam = 輸出銷半徑;teeth/module 供齒形繪製;mesh = 嚙合對象。
function normalizeGear(comp, index, params, warnings) {
  const id = safeId(comp.id) ? comp.id : `Gear${index + 1}`;
  const p1 = normalizePoint(comp.p1, `GC${index + 1}`, warnings);
  const p2 = normalizePoint(comp.p2, `GP${index + 1}`, warnings);
  const radiusParam = safeId(comp.radiusParam) ? comp.radiusParam : `GR${index + 1}`;
  const pinRadiusParam = safeId(comp.pinRadiusParam) ? comp.pinRadiusParam : '';
  const teeth = Math.max(6, Math.round(num(comp.teeth, 12)));
  const rawR = params[radiusParam] ?? Math.hypot(p2.x - p1.x, p2.y - p1.y);
  const R = Math.max(1, Math.round(num(rawR, 40)));
  params[radiusParam] = R;
  if (pinRadiusParam) {
    params[pinRadiusParam] = Math.max(1, num(params[pinRadiusParam] ?? comp.pinRadius, R * 0.6));
  }
  // 模數沒給就從節圓半徑反推（R = teeth·module/2 → module = 2R/teeth），讓齒形大小自洽。
  const module = num(comp.module, 0) > 0
    ? Math.max(1, num(comp.module, 6))
    : Math.max(1, Number((2 * R / teeth).toFixed(2)));
  const out = {
    type: 'gear',
    id,
    color: SAFE_COLOR.test(comp.color || '') ? comp.color : '#b0772e',
    p1,
    p2,
    radiusParam,
    teeth,
    module,
    phase: num(comp.phase, 0)
  };
  const holes = localHoleRecords(comp.holes);
  if (holes.length) out.holes = holes;
  keepBlank(comp, out);
  if (pinRadiusParam) out.pinRadiusParam = pinRadiusParam;
  else if (Number.isFinite(Number(comp.pinRadius))) out.pinRadius = Math.max(1, num(comp.pinRadius, R * 0.6));
  if (Number.isFinite(Number(comp.pinHoleDiameter))) out.pinHoleDiameter = Math.max(1, Math.min(30, roundTenth(comp.pinHoleDiameter, 5)));
  if (safeId(comp.mesh)) out.mesh = comp.mesh;
  if (safeId(comp.mountLocatorPoint)) out.mountLocatorPoint = comp.mountLocatorPoint;
  if (comp.physicalMotor) out.physicalMotor = String(comp.physicalMotor);
  if(comp.motorMount&&p1.physicalMotor){
    const m=comp.motorMount;
    out.motorMount={motor:String(p1.physicalMotor),center:p1.id,outputBody:id,
      ...(safeId(m.partId)?{partId:m.partId}:{}),
      ...(safeId(m.frameBody)?{frameBody:m.frameBody}:{}),
      ...(['front','back'].includes(m.face)?{face:m.face}:{}),
      ...(['horizontal','vertical','follow-frame'].includes(m.orientation)?{orientation:m.orientation}:{}),
      ...(Number.isFinite(m.angleDeg)?{angleDeg:Math.max(-360,Math.min(360,m.angleDeg))}:{}),
      reversed:!!m.reversed,order:m.frameBody?['motor','frameBody','outputBody']:['motor','outputBody']};
  }
  // 驅動輪可標 MG995 伺服（角度範圍內來回擺）；TT / 未標型號不輸出任何欄位，舊檔不變。
  if (comp.motorType === 'n20') out.motorType = 'n20';
  if (comp.motorType === 'mg995') {
    // 伺服角度相對於組裝姿態，可以是負的（例如四連桿升降 −60～60°）。
      const clampAng = v => Math.max(-360, Math.min(360, num(v, 0)));
    out.motorType = 'mg995';
    out.servoStart = clampAng(comp.servoStart ?? 0);
    out.servoEnd = clampAng(comp.servoEnd ?? 90);
  }
  if (comp.zlift) out.zlift = Math.max(-4, Math.min(4, Math.round(num(comp.zlift, 0))));
  return out;
}

// 齒條：與小齒輪嚙合的直線齒桿。p1 = 齒桿參考/輸出點（floating，沿 axisDeg 方向平移，由 solver 解出）。
// pinion = 嚙合的小齒輪 id（提供節圓半徑 R 與馬達）；位移 s = R·θ（純滾動）。lenParam = 齒桿長度（視覺/行程）。
function normalizeRack(comp, index, params, warnings) {
  const id = safeId(comp.id) ? comp.id : `Rack${index + 1}`;
  const p1 = normalizePoint(comp.p1, `RK${index + 1}`, warnings);
  const lenParam = safeId(comp.lenParam) ? comp.lenParam : `RKL${index + 1}`;
  const out = {
    type: 'rack',
    id,
    color: SAFE_COLOR.test(comp.color || '') ? comp.color : '#16a085',
    p1,
    lenParam,
    axisDeg: Math.round(num(comp.axisDeg, 0)),
    sign: Number(comp.sign) < 0 ? -1 : 1
  };
  if (safeId(comp.pinion)) out.pinion = comp.pinion;
  params[lenParam] = Math.max(1, roundTenth(params[lenParam] ?? comp.len, 160));
  if (Number.isFinite(Number(comp.bodyHeight))) out.bodyHeight = Math.max(4, roundTenth(comp.bodyHeight, 20));
  const normalizeSlot = (slot) => {
    const s = {
      length: Math.max(1, roundTenth(slot.length, Math.max(24, params[lenParam] - 32))),
      width: Math.max(1, roundTenth(slot.width, 5)),
      offset: roundTenth(slot.offset, 0)
    };
    // 長槽限位（縮短某一端，mm）：只在 > 0 時保留，舊檔不多欄位
    const ts = roundTenth(slot.trimStart, 0), te = roundTenth(slot.trimEnd, 0);
    if (ts > 0) s.trimStart = ts;
    if (te > 0) s.trimEnd = te;
    return s;
  };
  if (comp.slot && typeof comp.slot === 'object') {
    out.slot = normalizeSlot(comp.slot);
  } else if (comp.slot === true || comp.rackHoleType === 'slot') {
    out.slot = normalizeSlot({ length: comp.rackSlotL || Math.max(24, params[lenParam] - 32), width: comp.holeD || 5, offset: 0 });
  } else if (comp.guide && typeof comp.guide === 'object') {
    // 舊的「外掛導軌」資料視為齒條本體內的導軌長槽，避免範例多出不合理的獨立桿件。
    out.slot = normalizeSlot({ length: comp.guide.length, width: comp.guide.slotWidth || 5, offset: comp.guide.offset || 0 });
  } else if (comp.guide === true) {
    out.slot = normalizeSlot({});
  }
  const framePins = uniqueSafeIds(comp.framePins);
  if (framePins.length) out.framePins = framePins;
  if (Number.isFinite(comp.pinHoleDiameterMm)) out.pinHoleDiameterMm = Math.max(0.5, roundTenth(comp.pinHoleDiameterMm, 3.2));
  if (Array.isArray(comp.holes)) {
    const holes=comp.holes.filter(h=>h&&safeId(h.id)).slice(0,16).map(h=>{
      const hole={ id:h.id, type:'floating', u:roundTenth(h.u,0), v:roundTenth(h.v,0), diameter:Math.max(1,roundTenth(h.diameter,5)) };
      if(h.role==='endA'||h.role==='endB')hole.role=h.role;
      return hole;
    });
    if(holes.length)out.holes=holes;
  }
  out.endMargin=Math.max(6,roundTenth(comp.endMargin,12));
  if (comp.zlift) out.zlift = Math.max(-4, Math.min(4, Math.round(num(comp.zlift, 0))));
  return out;
}

// 凸輪：p1 = 凸輪軸心（fixed/motor），p2 = 直動從動件輸出點。
// 從動件沿 axisDeg 方向位移：offset = baseRadius + liftProfile(theta)。
function normalizeCam(comp, index, params, warnings) {
  const id = safeId(comp.id) ? comp.id : `Cam${index + 1}`;
  const p1 = normalizePoint(comp.p1, `CC${index + 1}`, warnings);
  const p2 = normalizePoint(comp.p2, `CF${index + 1}`, warnings);
  const baseRadiusParam = safeId(comp.baseRadiusParam) ? comp.baseRadiusParam : `CBR${index + 1}`;
  const liftParam = safeId(comp.liftParam) ? comp.liftParam : `CLF${index + 1}`;
  const profile = comp.profile === 'constant' ? 'constant' : 'harmonic';
  params[baseRadiusParam] = Math.max(1, Math.round(num(params[baseRadiusParam] ?? comp.baseRadius, 24)));
  params[liftParam] = Math.max(0, Math.round(num(params[liftParam] ?? comp.lift, 24)));
  const out = {
    type: 'cam',
    id,
    color: SAFE_COLOR.test(comp.color || '') ? comp.color : '#9b59b6',
    p1,
    p2,
    baseRadiusParam,
    liftParam,
    axisDeg: Math.round(num(comp.axisDeg, 90)),
    profile,
    phase: num(comp.phase, 0),
    rollerRadius: Math.max(0, roundTenth(comp.rollerRadius ?? 6, 6))
  };
  if (comp.zlift) out.zlift = Math.max(-4, Math.min(4, Math.round(num(comp.zlift, 0))));
  return out;
}

// 皮帶輪：p1 = 輪軸中心（fixed/motor），p2 = 輪緣輸出銷（floating，由 solver 解出）。
// radiusParam = 節圓半徑；belt 零件會用 pulley id 建立開口皮帶傳動。
function normalizePulley(comp, index, params, warnings) {
  const id = safeId(comp.id) ? comp.id : `Pulley${index + 1}`;
  const p1 = normalizePoint(comp.p1, `PLC${index + 1}`, warnings);
  const p2 = normalizePoint(comp.p2, `PLP${index + 1}`, warnings);
  const radiusParam = safeId(comp.radiusParam) ? comp.radiusParam : `PLR${index + 1}`;
  // 鏈輪（kind:'sprocket'）：齒數 9～40，節圓半徑由齒數算出、不四捨五入；一般皮帶輪維持整數半徑。
  const isSprocket = comp.kind === 'sprocket';
  let teeth = 0;
  let R;
  if (isSprocket) {
    const rawTeeth = Math.round(num(comp.teeth, 12));
    teeth = Math.max(TEETH_MIN, Math.min(TEETH_MAX, rawTeeth));
    if (teeth !== rawTeeth) warnings.push(`鏈輪 ${id} 的齒數要在 ${TEETH_MIN}～${TEETH_MAX} 之間，已改成 ${teeth} 齒。`);
    R = pitchDiameter(teeth) / 2;
  } else {
    const rawR = params[radiusParam] ?? Math.hypot(p2.x - p1.x, p2.y - p1.y);
    R = Math.max(1, Math.round(num(rawR, 32)));
  }
  params[radiusParam] = R;
  const pinRadiusParam = safeId(comp.pinRadiusParam) ? comp.pinRadiusParam : '';
  if (pinRadiusParam) {
    params[pinRadiusParam] = Math.max(1, Math.round(num(params[pinRadiusParam] ?? comp.pinRadius, R * 0.65)));
  }
  const out = {
    type: 'pulley',
    id,
    color: SAFE_COLOR.test(comp.color || '') ? comp.color : '#d35400',
    p1,
    p2,
    radiusParam,
    phase: num(comp.phase, 0)
  };
  if (isSprocket) { out.kind = 'sprocket'; out.teeth = teeth; }
  if (comp.motorType === 'n20') out.motorType = 'n20';
  if (pinRadiusParam) out.pinRadiusParam = pinRadiusParam;
  else if (Number.isFinite(Number(comp.pinRadius))) out.pinRadius = Math.max(1, Math.round(num(comp.pinRadius, R * 0.65)));
  if (safeId(comp.mountLocatorPoint)) out.mountLocatorPoint = comp.mountLocatorPoint;
  if (Number.isFinite(Number(comp.rollerWidth))) out.rollerWidth = Math.max(4, Math.min(120, Number(comp.rollerWidth)));
  if(comp.floatingPivot&&safeId(comp.floatingPivot.pivotCenter))out.floatingPivot={pivotCenter:comp.floatingPivot.pivotCenter,armLengthParam:safeId(comp.floatingPivot.armLengthParam)?comp.floatingPivot.armLengthParam:'',minAngle:Number(comp.floatingPivot.minAngle)||-30,maxAngle:Number(comp.floatingPivot.maxAngle)||15,restAngle:Number(comp.floatingPivot.restAngle)||0,targetWorkpiece:safeId(comp.floatingPivot.targetWorkpiece)?comp.floatingPivot.targetWorkpiece:'',targetCompression:Math.max(0,Number(comp.floatingPivot.targetCompression)||0)};
  if (comp.physicalMotor) out.physicalMotor = String(comp.physicalMotor);
  if (comp.zlift) out.zlift = Math.max(-4, Math.min(4, Math.round(num(comp.zlift, 0))));
  return out;
}

// 開口皮帶：driver/driven 連兩個 pulley id。第一版只做 open belt（同向），crossed 保留給後續。
function normalizeBelt(comp, index, params, warnings) {
  const id = safeId(comp.id) ? comp.id : `Belt${index + 1}`;
  const out = {
    type: 'belt',
    id,
    color: SAFE_COLOR.test(comp.color || '') ? comp.color : '#2c3e50',
    driver: safeId(comp.driver) ? comp.driver : '',
    driven: safeId(comp.driven) ? comp.driven : '',
    crossed: false
  };
  // 滾子鏈條（kind:'chain'）：目前只有 #25；鏈節數缺少時由 normalizeSnapshot 依兩輪中心距補上。
  if (comp.kind === 'chain') {
    out.kind = 'chain';
    out.standard = '25';
    if (Number.isFinite(Number(comp.links)) && Number(comp.links) >= 2) out.links = Math.round(Number(comp.links));
  }
  if (!out.driver || !out.driven || out.driver === out.driven) {
    warnings.push(`皮帶 ${id} 需要兩個不同的 pulley id。`);
  }
  if (comp.zlift) out.zlift = Math.max(-4, Math.min(4, Math.round(num(comp.zlift, 0))));
  return out;
}

// 鏈條沒存鏈節數時，用兩個鏈輪的中心距算出最接近的偶數鏈節。
function fillChainLinks(comps, warnings) {
  comps.forEach(chain => {
    if (chain.type !== 'belt' || chain.kind !== 'chain' || Number.isInteger(chain.links)) return;
    const a = comps.find(c => c.type === 'pulley' && c.id === chain.driver && c.kind === 'sprocket');
    const b = comps.find(c => c.type === 'pulley' && c.id === chain.driven && c.kind === 'sprocket');
    if (!a || !b) { warnings.push(`鏈條 ${chain.id} 要連接兩個鏈輪。`); return; }
    const center = Math.hypot(b.p1.x - a.p1.x, b.p1.y - a.p1.y);
    const check = checkChainDrive({ center, teeth1: a.teeth, teeth2: b.teeth });
    if (Number.isInteger(check.links)) chain.links = check.links;
  });
}

function normalizeWorkpiece(comp,index,warnings){
  return {type:'workpiece',id:safeId(comp.id)?comp.id:`Workpiece${index+1}`,p1:normalizePoint(comp.p1,`WP${index+1}`,warnings),width:Math.max(4,roundTenth(comp.width,48)),height:Math.max(4,roundTenth(comp.height,48)),color:SAFE_COLOR.test(comp.color||'')?comp.color:'#d97706'};
}

import {normalizeAxle} from './axle-set.js';
export function normalizeSnapshot(obj) {
  obj=readStoredProject(obj);
  if (!obj || typeof obj !== 'object') return null;
  const sourceComps = Array.isArray(obj.comps) ? obj.comps : null;
  if (!sourceComps) return null;
  if(sourceComps.some(c=>['bar','triangle'].includes(c?.type)&&Array.isArray(c.holes)&&(c.standardBlank||c.holes.some(h=>Number.isFinite(h?.u)&&Number.isFinite(h?.v)))&&(c.holes.length>(c.standardBlank?BLANK_HOLE_LIMIT:128)||new Set(c.holes.map(h=>h?.id)).size!==c.holes.length)))return null;
  if(sourceComps.some(c=>c?.standardBlank?.rearMm!==undefined&&(c.type!=='bar'||c.standardBlank.kind!=='bar'||!Number.isFinite(c.standardBlank.rearMm)||c.standardBlank.rearMm<0||c.standardBlank.rearMm>1000)))return null;
  if(sourceComps.some(c=>c?.standardBlank?.kind==='arms'&&(c.type!=='triangle'||!armsValid(c.standardBlank.arms))))return null;
  if(sourceComps.some(c=>c?.ttOutput!==undefined&&(c.type!=='bar'||c.standardBlank?.kind!=='bar'||!Number.isFinite(c.standardBlank.rearMm)||!['shaft','hub'].includes(c.ttOutput))))return null;
  if(sourceComps.some(c=>c?.standardBlank?.mountHoles!==undefined&&(!(['bar','triangle'].includes(c.type)&&['bar','plate','l','arms'].includes(c.standardBlank.kind))||!Array.isArray(c.standardBlank.mountHoles)||c.standardBlank.mountHoles.some(h=>!safeId(h?.id)||!Number.isFinite(h?.u)||!Number.isFinite(h?.v)))))return null;
  if(sourceComps.some(c=>c?.standardBlank?.mountHoles?.length&&((c.holes?.length || 0)+c.standardBlank.mountHoles.length>BLANK_HOLE_LIMIT||new Set([...(c.holes || []),...c.standardBlank.mountHoles].map(h=>h?.id)).size!==(c.holes?.length || 0)+c.standardBlank.mountHoles.length)))return null;
  if(sourceComps.some(c=>c?.boxPanel && (c.type!=='bar'||!normalizeBoxPanel(c.boxPanel))))return null;

  try {
    for(const c of sourceComps)if(c?.axleSet!==undefined)normalizeAxle(c.axleSet,safeId);
  } catch { return null; }
  const warnings = [];
  const fabricationResult = normalizeFabricationProfile(obj.fabrication);
  if (!fabricationResult.ok) return null;
  warnings.push(...fabricationResult.warnings);
  const params = (obj.params && typeof obj.params === 'object' && !Array.isArray(obj.params)) ? clone(obj.params) : {};
  const tracePoint = safeId(obj.tracePoint) ? obj.tracePoint : '';
  const tracePoints = uniqueSafeIds([...(Array.isArray(obj.tracePoints) ? obj.tracePoints : []), ...(tracePoint ? [tracePoint] : [])]);
  const referencePoint = safeId(obj.referencePoint) ? obj.referencePoint : '';
  const comps = [];

  migrateH03RigidGrip(sourceComps).forEach((raw, index) => {
    if (!raw || typeof raw !== 'object') {
      warnings.push(`第 ${index + 1} 個零件格式不正確，已略過。`);
      return;
    }
    if (raw.type === 'syringe') comps.push(normalizeSyringe({...raw,id:safeId(raw.id)?raw.id:`Syringe${index+1}`}));
    else if (raw.type === 'anchor') comps.push(normalizeAnchor(raw, index, warnings));
    else if (raw.type === 'motor') comps.push(normalizeMotor(raw, index, warnings));
    else if (raw.type === 'bar') comps.push(normalizeBar(raw, index, params, warnings));
    else if (raw.type === 'triangle') comps.push(normalizeTriangle(raw, index, params, warnings));
    else if (raw.type === 'slider') comps.push(normalizeSlider(raw, index, params, warnings));
    else if (raw.type === 'gear') comps.push(normalizeGear(raw, index, params, warnings));
    else if (raw.type === 'rack') comps.push(normalizeRack(raw, index, params, warnings));
    else if (raw.type === 'cam') comps.push(normalizeCam(raw, index, params, warnings));
    else if (raw.type === 'pulley') comps.push(normalizePulley(raw, index, params, warnings));
    else if (raw.type === 'workpiece') comps.push(normalizeWorkpiece(raw,index,warnings));
    else if (raw.type === 'belt') comps.push(normalizeBelt(raw, index, params, warnings));
    else { warnings.push(`不支援的零件 ${raw.type || '(unknown)'}，已略過。`); return; }
    if(raw.axleSet){
      const c=comps.at(-1);
      c.axleSet=normalizeAxle(raw.axleSet,safeId);
      if(c.axleSet.motor)c.motorType=c.axleSet.motor.type;
      if(Number.isFinite(c.axleSet.motor?.start))Object.assign(c,{servoStart:c.axleSet.motor.start,servoEnd:c.axleSet.motor.end});
    }
    if(raw.pinLocks!==undefined)comps.at(-1).pinLocks=normalizePinLocks(raw.pinLocks);
    if(typeof raw.name==='string'&&raw.name.trim())comps[comps.length-1].name=raw.name.trim().slice(0,80);
    // 模組標記：只在這裡加一次，不動十個 normalizeXxx（SDD-ASSEMBLY-MODULES §3.3）。
    if(raw.type==='triangle' && safeId(raw.fusedWith)) comps[comps.length-1].fusedWith=raw.fusedWith;
    if (safeId(raw.moduleId)) {
      const last = comps[comps.length - 1];
      if (last) last.moduleId = raw.moduleId;
    }
  });

  if(!expandPinLocks(comps,params).ok)return null;
  fillChainLinks(comps, warnings);
  let cleanComps = dropZeroBars(comps);
  const modulesResult = normalizeModules(obj.modules, cleanComps);
  if (!modulesResult.ok) return null;
  cleanComps = modulesResult.comps;
  for(const c of cleanComps)if(c.axleSet){
    const a=c.axleSet;
    if(c.type!=='bar'&&c.kind!=='sprocket'||a.near.part===a.far.part)return null;
    if([a.near,a.far,a.motor,a.motor?.farSeat].filter(Boolean).some(p=>!cleanComps.some(q=>q.id===p.part&&q.standardBlank?.kind==='plate')))return null;
    if(a.shared){
      const owner=cleanComps.find(q=>q.id===a.shared)?.axleSet;
      if(!owner||owner.shared||['near','far'].some(k=>JSON.stringify(owner[k])!==JSON.stringify(a[k])))return null;
      if(owner.motor)c.motorType=owner.motor.type;
    }
  }
  if(!fixedDecksValid(cleanComps,params))return null;
  // Each free-sheet slot belongs to exactly one perpendicular mount.
  const paired=new Set(),slotted=cleanComps.filter(c=>c.boxPanel?.settings.lap);
  for(const c of slotted){
    const b=c.boxPanel.settings;
    if(b.lap.upper)continue;
    const m=modulesResult.modules.find(m=>m.id===c.moduleId)?.mount;
    const host=slotted.find(p=>p.moduleId===m?.to.module&&p.boxPanel.settings.lap.upper);
    if(!host||paired.has(host)||m?.face?.childPart!==c.id)return null;
    const a=host.boxPanel.settings,x=a.lap,y=b.lap,s=m.face.selection;
    if(a.widthMm!==b.widthMm||x.gap!==y.gap||x.width!==b.thicknessMm+x.gap||y.width!==a.thicknessMm+y.gap||
      s.hostFace!=='top'||s.childFace!=='left'||s.quarterTurns!==3||s.offsetU!==x.at-a.lengthMm/2||s.offsetV!==0||
      s.faceRelations?.[0]?.offsetMm!==-a.thicknessMm/2-y.at)return null;
    paired.add(host);paired.add(c);
  }
  if(paired.size!==slotted.length)return null;
  if(cleanComps.some(c=>c.boxPanel?.cuts?.some(q=>!cleanComps.some(o=>o.id===q.src))))return null;
  if(!expandPinLocks(cleanComps,params).ok)return null;
  warnings.push(...modulesResult.warnings);
  for(const c of cleanComps){
    if(c.barFusion && !inspectBarFusionData(cleanComps,c,params).ok)return null;
    if(c.barFusionRoot && !cleanComps.some(r=>r.id===c.barFusionRoot && r.barFusion?.members.includes(c.id)))return null;
  }
  for(const c of cleanComps)if(c.frameHole&&!frameHoleAxis(cleanComps,c)){delete c.frameHole;warnings.push('機架孔的基準已不存在，保留原位置為獨立固定點。');}
  syncFrameHoles(cleanComps);
  const counter = Math.max(Number(obj.counter) || 0, highestIdNum(cleanComps));
  // 多馬達欄位（選配）：activeMotor = 目前控制中的馬達編號；motorAngles = 其他馬達的凍結角度。
  const activeMotor = safeId(String(obj.activeMotor || '')) ? String(obj.activeMotor) : '1';
  const motorAngles = {};
  if (obj.motorAngles && typeof obj.motorAngles === 'object' && !Array.isArray(obj.motorAngles)) {
    Object.keys(obj.motorAngles).forEach(k => {
      if (safeId(k) && Number.isFinite(Number(obj.motorAngles[k]))) motorAngles[k] = Number(obj.motorAngles[k]);
    });
  }
  const projectName=normalizeProjectName(obj.projectName==='H03 針筒夾具／被動夾片'?'H03 針筒夾具／一體式夾臂':obj.projectName);
  const hydraulicSequence=normalizeHydraulicSequence(obj.hydraulicSequence,cleanComps.filter(c=>c.type==='syringe').map(c=>c.id));
  const dimensions = normalizeDimensions(obj.dimensions), loads = keepLoads(obj.loads), sizeLimit = keepSizeLimit(obj.sizeLimit), robot = keepRobot(obj.robot, cleanComps, modulesResult.modules);
  return { ...(dimensions.length?{dimensions}:{}), ...(loads.length?{loads}:{}), ...(obj.gravity==='flat'?{gravity:'flat'}:{}), ...(sizeLimit?{sizeLimit}:{}), ...(robot?{robot}:{}), lessonSequence:normalizeLessonSequence(obj.lessonSequence), ...(hydraulicSequence?{hydraulicSequence}:{}), ...(Array.isArray(obj.assemblyMembers)?{assemblyMembers:normalizeAssemblyMembers(obj.assemblyMembers,cleanComps,modulesResult.modules)}:{}), ...(projectName?{projectName}:{}), ...(normalizeProjectName(obj.rootDesignName)?{rootDesignName:normalizeProjectName(obj.rootDesignName==='H03 針筒夾具／被動夾片'?'H03 針筒夾具／一體式夾臂':obj.rootDesignName)}:{}), comps: cleanComps, params, counter, tracePoint, tracePoints, referencePoint, activeMotor, motorAngles,
    fabrication: fabricationResult.status === 'present' ? fabricationResult.profile : null, modules: modulesResult.modules, warnings };
}

// 開檔 θ=0：輸入桿相位與存檔角度不符時以存檔姿勢為準（app 套用作品時呼叫）。
export function alignSavedInputPhase(snapshot) {
  const active = String(snapshot?.activeMotor || '1'), frozen = snapshot?.motorAngles || {};
  for (const c of snapshot?.comps || []) {
    const center = c.motorMount?.center || [c.p1, c.p2].find(p => p?.physicalMotor)?.id, motor = String(c.physicalMotor || '1');
    if (c.type !== 'bar' || !c.isInput || c.style === 'piston' || c.motorCarrier || (motor !== active && frozen[motor] !== undefined) || ![c.p1, c.p2].some(p => p?.id === center && ['fixed', 'motor'].includes(p.type))) continue;
    const saved = Math.atan2(c.p2.y - c.p1.y, c.p2.x - c.p1.x) * 180 / Math.PI;
    if (Math.abs(((saved - (c.phaseOffset || 0)) % 360 + 540) % 360 - 180) > 0.05) c.phaseOffset = saved;
  }
  return snapshot;
}

export function highestIdNum(comps) {
  let max = 0;
  const scan = (s) => {
    if (typeof s !== 'string') return;
    const matches = s.match(/(\d+)/g);
    if (matches) matches.forEach(n => { const v = Number(n); if (v > max) max = v; });
  };
  (comps || []).forEach(c => {
    scan(c.id);
    ['p1', 'p2', 'p3', 'm1', 'm2'].forEach(k => { if (c[k]) scan(c[k].id); });
  });
  return max;
}

/** STEP deck pair. The origin can move, but hole positions and spacing are fixed. */
export function fixedDecksValid(comps,params){
  const decks=comps.filter(c=>c.boxPanel?.chassisDeck);
  for(const c of decks){
    const d=c.boxPanel.chassisDeck,other=decks.filter(p=>p.moduleId===c.moduleId&&p!==c);
    if(other.length!==1||other[0].boxPanel.chassisDeck!==-d)return false;
    const near=(a,b)=>Math.abs(a-b)<1e-6;
    if(!near(params[c.lenParam],86)||!near(c.p2.x-c.p1.x,86)||!near(c.p2.y,c.p1.y)||
       !near(c.p1.x-other[0].p1.x,192*d)||!near(c.p1.y-other[0].p1.y,-.8*d))return false;
    if(c.holes?.length!==36)return false;
    const sites=new Set();
    for(const {u,v,diameter} of c.holes){
      const edge=Math.abs(v)===88.1;
      if(!(edge?[19,67]:[19,35,51,67]).includes(u)||!edge&&(![-56.1,-40.1,-24.1,-8.1,7.9,23.9,39.9,55.9].includes(v)))return false;
      if(diameter!==((v===-40.1||v===-24.1&&u===19)?3.4:4))return false;
      sites.add(u+','+v);
    }
    if(sites.size!==36)return false;
  }
  return true;
}

import {blankGeometry,isOutputBlank,isStandardBar} from './standard-blank.js';
import {localHoles,holeWorld} from '../core/local-holes.js';
import {isDisk,diskOutline} from './disk-plate.js';
import {fusionRoot, inspectBarFusionData} from '../core/bar-fusion.js';
import {instantiateTemplate} from './module-operations.js';
import {pointKeysFor, ownedParamKeys} from './part-types.js';
import {createPlateGeometry, roundedHullOutline} from './plate-geometry.js';
import {memberStock, memberHoleDiameter} from './member-stock.js';
import {runEdit} from './edit-pipeline.js';
import {partName} from './selection-target.js';
import {onParts} from './plan-shape.js';
import {isMotorPart} from './motor-part.js';

// 本體幾何預覽；附件、馬達與固定狀態不屬於複製的零件。
export function copyMemberGeometry(comp, params, settings = {}) {
  const points = pointKeysFor(comp).map(k => comp[k]);
  const radius = memberStock(comp).widthMm / 2, holeRadius = memberHoleDiameter(comp, settings) / 2;
  if (comp.type === 'triangle') return createPlateGeometry(comp, points, {radius, holeRadius});
  const [a,b] = points, length = Math.hypot(b.x-a.x,b.y-a.y);
  const holes = points.map(p => ({...p,r:holeRadius}));
  for (const hole of comp.holes || []) {
    if(localHoles(comp).includes(hole)){holes.push({...holeWorld(comp,hole),r:(hole.diameter || holeRadius*2)/2});continue;}
    const ratio = params[hole.distParam] / length;
    holes.push({x:a.x+(b.x-a.x)*ratio,y:a.y+(b.y-a.y)*ratio,r:holeRadius});
  }
  return {outlines:[isStandardBar(comp)?blankGeometry(comp,points):isDisk(comp)?diskOutline(comp,a):roundedHullOutline(points,radius)],holes,cutouts:[]};
}

export function planMemberCopy({comps, params, modules = [], counter = 0, id, positions = {}, mode = 'copy', settings = {}}) {
  const fail = reason => ({ok:false,reason});
  const selected = comps.find(c => c.id === id);
  if (!selected || !['bar','triangle'].includes(selected.type)) return fail('請先選取連桿或板件。');
  if(selected.boxPanel)return fail('盒體請從「卡榫盒子」新增另一組，或存成組合積木後加入。');
  if (!['copy','mirror-x','mirror-y'].includes(mode)) return fail('請選擇複製或鏡像方向。');
  const root = fusionRoot(comps,id);
  const fused = root && inspectBarFusionData(comps,root,params);
  if(root?.barFusion?.framePointIds)return fail('合成機架包含固定孔與安裝關係，請存成模組複製，或先解除合成。');
  if (fused && !fused.ok) return fail(fused.reason);
  const members = fused ? fused.members : [selected];
  if (members.some(c => c.fusedWith)) return fail('這片板已與齒輪合成，請先解除合成再複製。');
  if (members.some(c => c.type === 'bar' && (c.fixedLen === false || c.style === 'piston'))) return fail('伸縮桿目前不支援本體複製。');
  const source = JSON.parse(JSON.stringify(members));
  const sourceParams = {};
  for (const c of source) {
    if(c.standardBlank?.mountHoles?.length){c.holes=[...(c.holes || []),...c.standardBlank.mountHoles];delete c.standardBlank.mountHoles;}if(c.standardBlank)delete c.motorMountPoint;
    for (const key of [...ownedParamKeys(c), ...(c.holes || []).map(h => h.distParam).filter(Boolean)]) {
      if (!Number.isFinite(params[key]) || params[key] < 0) return fail('零件尺寸無效，請先修正尺寸。');
      sourceParams[key] = params[key];
    }
    for (const key of pointKeysFor(c)) {
      const p = c[key], pos = positions[p.id] || p;
      if (!Number.isFinite(pos.x) || !Number.isFinite(pos.y)) return fail('零件目前沒有有效位置。');
      c[key] = {id:p.id,type:'floating',x:pos.x,y:pos.y};
    }
    for (const key of ['pinLocks','physicalMotor','motorType','motorMount','motorCarrier','motorMountPoint','mountLocatorPoint','phaseOffset','servoStart','servoEnd','assemblyMobility','assemblyType','frameSeparate']) delete c[key];
    localHoles(c).forEach(h=>h.type='floating');
    if (c.type === 'bar') c.isInput = false;
    if (c.type === 'triangle') {
      const cross = (c.p2.x-c.p1.x)*(c.p3.y-c.p1.y)-(c.p2.y-c.p1.y)*(c.p3.x-c.p1.x);
      c.sign = cross < 0 ? -1 : 1;
      if (c.shape === 'jaw') c.jawTurnSign = c.jawTurnSign || -Math.sign(cross) || 1;
    }
  }
  const outlines = source.flatMap(c => copyMemberGeometry(c,sourceParams,settings).outlines.flat());
  const xs = outlines.map(p=>p.x), ys = outlines.map(p=>p.y);
  const minX=Math.min(...xs), maxX=Math.max(...xs), minY=Math.min(...ys), maxY=Math.max(...ys);
  if (![minX,maxX,minY,maxY].every(Number.isFinite)) return fail('無法取得零件外形。');
  const move = p => mode === 'mirror-x' ? {x:2*maxX+16-p.x,y:p.y}
    : mode === 'mirror-y' ? {x:p.x,y:2*minY-16-p.y} : {x:p.x+maxX-minX+16,y:p.y};
  const existingTokens = new Set([...Object.keys(params), ...modules.map(m=>m.id)]);
  for (const c of comps) {
    existingTokens.add(c.id);
    pointKeysFor(c).forEach(k => { if(c[k])existingTokens.add(c[k].id); });
    (c.holes || []).forEach(h=>existingTokens.add(h.id));
    (c.standardBlank?.mountHoles || []).forEach(h=>existingTokens.add(h.id));
  }
  // 沿用模組插入的唯一 ID／孔／參數重編；不建立新的設計或安裝關係。
  const result = instantiateTemplate({comps:source,params:sourceParams}, {counter,existingTokens,place:source[0].p1});
  result.comps.forEach((c,i) => {
    if (members[i].moduleId) c.moduleId = members[i].moduleId;
    else delete c.moduleId;
    pointKeysFor(c).forEach(k => Object.assign(c[k],move(c[k])));
    if (mode !== 'copy') {
      if (c.type === 'triangle') c.sign *= -1;
      if(c.type==='bar')localHoles(c).forEach(h=>h.v*=-1);
      if (c.jawTurnSign) c.jawTurnSign *= -1;
      for (const v of [...(c.vertices || []), ...(c.outlinePoints || [])]) if (!v.solve && Number.isFinite(v.v)) v.v *= -1;
      if (c.barFusion) c.barFusion.points.forEach(p=>{p.y *= -1;});
    }
  });
  if (root) {
    const check = inspectBarFusionData(result.comps,result.comps.find(c=>c.barFusion),result.params);
    if (!check.ok) return fail(check.reason);
  }
  return {ok:true,source,sourceParams,comps:result.comps,params:result.params,counter:result.counter,
    selectedId:result.comps[members.findIndex(c=>c.id===id)].id,mode,memberIds:members.map(c=>c.id)};
}

const MODE_TEXT = {copy: '複製', 'mirror-x': '左右鏡射', 'mirror-y': '上下鏡射'};

/** 複製／鏡射的規劃（SDD-OPERATION-PIPELINE O4；M1：在馬達零件形狀上規劃）：只複製零件本體（新編號、不與任何零件相接、放在原件旁邊），其餘照舊交給 planMemberCopy。
 *  work={comps,params,modules,counter}；回傳 runEdit 的規劃結果，另帶 selectedId（副本裡對應被選零件的那一個）。 */
export function planCopyParts(work, {id, mode = 'copy', positions = {}, settings = {}}) {
  const plan = planMemberCopy({comps: work.comps, params: work.params, modules: work.modules || [], counter: work.counter, id, positions, mode, settings});
  if (!plan.ok) return {ok: false, message: plan.reason};
  const original = work.comps.find(c => c.id === id), many = plan.comps.length > 1;
  const name = `「${partName(original)}」`, what = mode === 'copy' ? `已複製${name}` : `已建立${name}的${MODE_TEXT[mode]}副本`;
  const motor = work.comps.some(c => isMotorPart(c) && plan.memberIds.includes(c.drives?.body));   // 馬達是獨立零件，不在被複製的零件裡，所以不會多出一顆
  const message = `${what}${many ? `（整片 ${plan.comps.length} 段一起）` : ''}，副本放在原件旁邊並已選取；沒有和任何零件相接。${motor ? '馬達沒有一起複製，副本不會自己轉。' : ''}`;
  return {ok: true, comps: [...work.comps, ...plan.comps], params: {...work.params, ...plan.params}, message, selectedId: plan.selectedId,
    clearSelection: false, pruneRefs: false, after: S => { S.counter = plan.counter; }};
}

/** 今日形狀進出的版本（直接呼叫規劃函式的測試用）。 */
export const planCopy = onParts(planCopyParts);

/** 複製對話框按「確認新增」：走共用編輯流程（一致性檢查、一次復原、一行回饋）。回傳 ''＝已套用；否則是要顯示在對話框裡的原因。
 *  host={S,transient,pushUndo,pause,rebuild,draw}（呼叫端的 rebuild 可順便選取副本、置中）。 */
export function commitCopy(host, {id, mode, positions, settings}) {
  let said = '';
  const applied = runEdit({name: '複製', shape: 'parts', host: {...host, transient: m => { said = m; }}, plan: work => planCopyParts(work, {id, mode, positions, settings})});
  if (!applied) return said || '複製沒有完成，作品沒有改動。';
  host.transient(said);
  return '';
}

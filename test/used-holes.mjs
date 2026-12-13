// 標準孔格件只開「用到的孔」：每個內建範例中，真正連接的點／孔都仍輸出，未使用的格孔不輸出；
// 「全部格孔」切換、保存往返、畫布隱藏與連接後出現都走同一個 used-holes 判定。
import assert from 'node:assert/strict';
import {BLOCK_EXAMPLES,loadUnitStarts} from '../js/blocks/examples.js';
import {normalizeSnapshot,toSnapshot} from '../js/blocks/schema.js';
import {buildPartGeometryCatalog} from '../js/blocks/part-geometry.js';
import {prepareScopedExport} from '../js/blocks/export-scope.js';
import {readDxf} from '../js/blocks/dxf-nest.js';
import {buildPlan} from '../js/blocks/build-plan.js';
import {FABRICATION_DEFAULTS} from '../js/blocks/fabrication-profile.js';
import {machinedComps,undrilledIds,isHoleUsed} from '../js/blocks/used-holes.js';
import {buildRelations} from '../js/blocks/relations.js';
import {makeStandardBlank,resizeStandardBlank,standardGearHoles} from '../js/blocks/standard-blank.js';
import {exportLinksAsDxf,inspectGearExport} from '../js/blocks/exporters.js';
import {pointCoords} from '../js/blocks/model.js';
import {drillCounts,setStandardDrill} from '../js/blocks/standard-drill-ui.js';
import {check,report} from './_harness.mjs';

await loadUnitStarts();
const K=['p1','p2','p3'],OWN=['id','p1','p2','p3','holes','standardBlank'];
const local=(a,b)=>{const t=Math.atan2(b.y-a.y,b.x-a.x),c=Math.cos(t),s=Math.sin(t);return p=>({x:(p.x-a.x)*c+(p.y-a.y)*s,y:-(p.x-a.x)*s+(p.y-a.y)*c});};
const inPoly=(p,r)=>{let h=false;for(let i=0,j=r.length-1;i<r.length;j=i++)if((r[i].y>p.y)!==(r[j].y>p.y)&&p.x<(r[j].x-r[i].x)*(p.y-r[i].y)/(r[j].y-r[i].y)+r[i].x)h=!h;return h;};
// 共用實例的識別對照與 3D 選面組立的板角局部定錨（p1/p2、base、face-part-* 的 output.at）不是實體連接；全部格孔是明確加工要求，榫接仍可避讓未連接孔。
// 獨立參考：以 JSON 字串搜尋其他零件／模組／本件非孔欄位，不共用 used-holes 的走訪程式。
const connected=(s,c,p)=>{
  const mods=s.modules||[],face=mods.some(m=>m?.mount?.face);
  const facePlate=c?.type==='triangle'&&c.standardBlank?.kind==='plate'&&(p?.id===c.p1?.id||p?.id===c.p2?.id)&&p.type==='fixed'&&face;
  const cleanMods=mods.map(({designInstance,base,outputs,...m})=>({
    ...m,
    ...(face&&(!m.mount||m.mount.face)?{}:{base}),
    ...(Array.isArray(outputs)?{outputs:outputs.map(o=>o&&String(o.id||'').startsWith('face-part-')&&o.body&&!mods.some(x=>x?.mount&&!x.mount.face&&x.mount.to?.module===m.id&&x.mount.to?.output===o.id)?{...o,at:undefined}:o)}:{})
  }));
  const others=JSON.stringify([s.comps.filter(o=>o!==c),cleanMods]),own=JSON.stringify(Object.fromEntries(Object.entries(c).filter(([k])=>!OWN.includes(k)))),q=JSON.stringify(p.id);
  return (!facePlate&&['fixed','motor','linear'].includes(p.type))||!!p.physicalMotor||others.includes(q)||own.includes(q);
};
const rows=[];let examples=0,connectedChecked=0;
for(const e of BLOCK_EXAMPLES){
  const s=normalizeSnapshot(e.snapshot);if(!s?.comps.some(c=>c.standardBlank))continue;examples++;
  const fabrication=s.fabrication || structuredClone(FABRICATION_DEFAULTS);
  const cat=buildPartGeometryCatalog({comps:s.comps,modules:s.modules,params:s.params,fabrication});
  // 2026-11-09 積木化後模組範例也有標準桿：逐一設計分頁（根＋各模組）收集檔案。
  const files=[undefined,...(s.modules||[]).map(m=>m.id)].flatMap(focus=>{try{return prepareScopedExport({...s,topo:s,fabrication,exportSettings:FABRICATION_DEFAULTS.export},{scope:'design',...(focus?{focus}:{})},'dxf').files;}catch(err){if(/沒有零件/.test(err.message))return [];throw err;}});
  for(const c of s.comps.filter(c=>c.standardBlank)){
    const part=cat.parts[c.id];assert.ok(part,`${e.id}/${c.id} has fabrication geometry`);
    const home=cat.homePoints,move=local(home[c.p1.id],home[c.p2.id]);
    const points=[...K.filter(k=>c[k]).map(k=>c[k]),...c.holes || []],used=points.filter(p=>connected(s,c,p));
    for(const p of used){
      const at=move(home[p.id]);connectedChecked++;
      assert.ok(part.holes.some(h=>Math.hypot(h.x-at.x,h.y-at.y)<.05)||part.cutouts.some(k=>inPoly(at,k.points)),`${e.id}/${c.id}: connected ${p.id} must stay drilled`);
    }
    const lattice=part.holes.filter(h=>Math.abs(h.r-1.6)<1e-6&&(!h.layer||h.layer==='HOLE'));
    for(const h of lattice)assert.ok(c.standardBlank.drill==='all'||used.some(p=>{const at=move(home[p.id]);return Math.hypot(h.x-at.x,h.y-at.y)<.05;}),`${e.id}/${c.id}: exported grid hole at ${h.x},${h.y} is connected`);
    const file=files.find(f=>f.sourceIds.includes(c.id));assert.ok(file,`${e.id}/${c.id} DXF file`);
    const circles=readDxf(file.text).entities.filter(x=>x.type==='CIRCLE').length;
    assert.equal(circles,part.holes.length,`${e.id}/${c.id}: DXF and 3D/STEP catalog drill the same holes`);
    rows.push(`${e.id}/${c.id}: ${points.length} 格位 → ${part.holes.length} 孔`);
  }
  // 製作包零件清單使用同一判定（孔圖層計數）。
  const plan=buildPlan({comps:s.comps,modules:s.modules,params:s.params,exportSettings:{...fabrication.export,drive:fabrication.drive},fabrication});
  for(const c of s.comps.filter(c=>c.standardBlank)){const p=plan.parts.find(p=>p.compId===c.id);if(p?.holeLayers)assert.equal(Object.values(p.holeLayers).reduce((a,b)=>a+b,0),cat.parts[c.id].holes.length,`${e.id}/${c.id} build plan hole count`);}
}
check('每個含標準件的內建範例：連接點都輸出、輸出的格孔都有連接',examples>=16&&connectedChecked>0,`${examples} 例、${connectedChecked} 個連接點`);
console.log(rows.join('\n'));

// 一般桿件／板件不變；已加工的副本不再重算。
{const s=normalizeSnapshot(BLOCK_EXAMPLES.find(e=>e.id==='servo-plate-fourbar').snapshot),m=machinedComps(s.comps,s.modules,s.params);
 check('非標準零件保持原物件',s.comps.every((c,i)=>c.standardBlank||m[i]===c));
 check('加工檢視可重複套用',machinedComps(m).every((c,i)=>c===m[i]));
 check('作品本身不被修改',s.comps.every(c=>!c.drilled&&!c.undrilled));}

// 畫布：未用孔淡化（data-unused）；連上後變實心，拆掉又淡化。
{const made=makeStandardBlank({kind:'plate',columns:8,rows:5,origin:{x:0,y:0}}),plate=made.comp,params={...made.params};
 const hole=plate.holes.find(h=>h.u===16&&h.v===8),bar={id:'Bar1',type:'bar',p1:{id:'Q1',type:'fixed',x:-40,y:8},p2:{id:'Q2',type:'floating',x:16,y:8},lenParam:'L1'};params.L1=56;
 let hidden=undrilledIds([plate,bar],[],params);
 check('未連接的板：所有格孔與板角都淡化',hidden.size===40&&hidden.has(hole.id)&&hidden.has(plate.p1.id));
 const joined={...bar,p2:{...bar.p2,id:hole.id}};hidden=undrilledIds([plate,joined],[],params);
 check('桿端放到淡化格孔（同一 id）後該孔變實心',!hidden.has(hole.id)&&hidden.size===39);
 const files=[];exportLinksAsDxf([plate,joined],pointCoords([plate,joined]),params,{},[],null,(text,name)=>files.push({text,name}));
 const circles=readDxf(files.find(f=>f.name.startsWith(plate.id)).text).entities.filter(x=>x.type==='CIRCLE');
 check('匯出只有那一個連接孔',circles.length===1&&Math.abs(circles[0].x??0)>=0);
 check('拆開後又淡化',undrilledIds([plate,bar],[],params).has(hole.id));
 check('孤立格孔不算連接（軌跡點／負載在作品頂層，不列入判定）',!isHoleUsed(plate,hole,[plate],{modules:[]}));
 // 「全部格孔」：只存非預設值、保存往返、畫布全顯示、輸出全部格位。
 const all=structuredClone(plate);setStandardDrill(all,'all');
 check('切到全部格孔：畫布全實心、輸出全開',undrilledIds([all],[],params).size===0&&drillCounts({comps:[all],modules:[],topo:{params}},all).drilled===40);
 check('預設計數：只開用到的孔',drillCounts({comps:[plate,joined],modules:[],topo:{params}},plate).drilled===1);
 const snap=c=>normalizeSnapshot(JSON.parse(JSON.stringify(toSnapshot([c],{params},1)))).comps[0];
 check('保存往返保留 drill=all',snap(all).standardBlank.drill==='all');
 check('舊檔沒有欄位＝預設只開用到的孔',!('drill' in snap(plate).standardBlank));
 const odd=structuredClone(plate);odd.standardBlank.drill='some';check('未知值不保存',!('drill' in snap(odd).standardBlank));
 setStandardDrill(all,'used');check('切回預設會刪除欄位',!('drill' in all.standardBlank));}

// 針筒接在標準桿的格孔（以 u,v 參照、不共用 id）也算連接。
{const made=makeStandardBlank({kind:'bar',columns:6,origin:{x:0,y:0}}),bar=made.comp,h=bar.holes.find(h=>h.u===16);
 const syringe={id:'Syr',type:'syringe',a:{componentId:bar.id,u:16,v:0},b:{componentId:'X',u:0,v:0}};
 check('針筒接合點的格孔保留',isHoleUsed(bar,h,[bar,syringe],{params:made.params})&&!isHoleUsed(bar,bar.holes.find(h=>h.u===24),[bar,syringe],{params:made.params}));}
// Integration with retained physical clamp holes: an unused drilled hole cannot disappear.
{const made=makeStandardBlank({kind:'bar',columns:6}),bar=made.comp,h=bar.holes.find(h=>h.u===16);h.manufactured=true;
 check('已鑽孔不因沒有連接而省略',machinedComps([bar],[],made.params)[0].holes.some(p=>p.id===h.id)&&!undrilledIds([bar],[],made.params).has(h.id));
 const all=structuredClone(bar);setStandardDrill(all,'all');const resized=resizeStandardBlank(all,made.params,'g',48,{comps:[all]});
 check('改尺寸保留全部格孔選項',resized.ok&&resized.comp.standardBlank.drill==='all');
 check('縮小不能刪除已鑽孔',!resizeStandardBlank(bar,made.params,'g',8,{comps:[bar]}).ok);
 const moduleBar=makeStandardBlank({kind:'bar',columns:6}),port=moduleBar.comp.holes.find(h=>h.u===24);
 check('縮小不能刪除模組引用孔',!resizeStandardBlank(moduleBar.comp,moduleBar.params,'g',16,{comps:[moduleBar.comp],modules:[{id:'M',output:port.id}]}).ok);
}
// 共用實例（designInstance.map）的識別對照表不是實體連接：副本板件不可因此把未用格孔全數鑽開。
{const src=makeStandardBlank({kind:'plate',columns:6,rows:4,n:1,origin:{x:0,y:0}}),copy=makeStandardBlank({kind:'plate',columns:6,rows:4,n:2,origin:{x:80,y:0}});
 src.comp.moduleId='M1';copy.comp.moduleId='M2';
 src.comp.p1.type=src.comp.p2.type='fixed';copy.comp.p1.type=copy.comp.p2.type='fixed';
 const map=Object.fromEntries(src.comp.holes.map((h,i)=>[h.id,copy.comp.holes[i].id]));
 const modules=[{id:'M1',name:'原板'},{id:'M2',name:'副本板',designInstance:{sourceId:'M1',map}}];
 const comps=[src.comp,copy.comp],params={...src.params,...copy.params};
 const drilled=machinedComps(comps,modules,params);
 const rel=buildRelations({comps,modules,params});
 check('共享實例未用格孔不因 designInstance.map 誤鑽開',drilled[0].holes.length===0&&drilled[1].holes.length===0&&undrilledIds(comps,modules,params).has(copy.comp.holes[0].id));
 check('relations.holeRoles 與 used-holes 對共享實例未用格孔判定一致',!rel.holeRoles(copy.comp.id,copy.comp.holes[0].id).machining);
 // 3D 選面組立：底座與子模組標準板的未用固定角點 p1/p2（含 module.base）及 face-part-* 輸出索引 at 僅為定位參考，不應鑽孔；有接零件才開孔。
 const rotor=makeStandardBlank({kind:'plate',columns:6,rows:4,n:3,origin:{x:160,y:0}});
 rotor.comp.moduleId='M1';
 const faceMod=[
  {id:'M1',name:'底座',base:src.comp.p1.id,outputs:[{id:`face-part-${rotor.comp.id}`,name:'旋轉台',at:rotor.comp.p1.id,body:{kind:'triangle',id:rotor.comp.id}}]},
  {id:'M2',name:'選面立板',base:copy.comp.p1.id,mount:{to:{module:'M1',output:`face-part-${rotor.comp.id}`},face:{version:2,childPart:copy.comp.id}}}
 ];
 const faceComps=[src.comp,copy.comp,rotor.comp],faceParams={...params,...rotor.params};
 const faceDrilled=machinedComps(faceComps,faceMod,faceParams);
 const faceRel=buildRelations({comps:faceComps,modules:faceMod,params:faceParams});
 check('3D 選面組立的底座與子標準板未用固定角點 p1/p2 均不鑽孔',faceDrilled[0].undrilled.includes('p1')&&faceDrilled[0].undrilled.includes('p2')&&faceDrilled[1].undrilled.includes('p1')&&faceDrilled[1].undrilled.includes('p2')&&!faceRel.holeRoles(src.comp.id,src.comp.p1.id).machining&&!faceRel.holeRoles(copy.comp.id,copy.comp.p1.id).machining);
 check('3D 選面輸出 face-part-* 的 output.at 不誤鑽浮動標準板角點 p1',faceDrilled[2].undrilled.includes('p1')&&!faceRel.holeRoles(rotor.comp.id,rotor.comp.p1.id).machining);
 const pinMod=[{id:'M1',name:'2D底座',outputs:[{id:'out1',at:rotor.comp.p1.id,body:{kind:'triangle',id:rotor.comp.id}}]},{id:'M2',name:'2D掛載',base:copy.comp.p1.id,mount:{to:{module:'M1',output:'out1'}}}];
 check('傳統 2D 銷軸安裝的 output.at 仍維持鑽孔',!machinedComps(faceComps,pinMod,faceParams)[2].undrilled.includes('p1'));
 const joinedBar={id:'JoinBar',type:'bar',moduleId:'M2',p1:{id:copy.comp.p1.id,type:'fixed',x:80,y:0},p2:{id:'JB2',type:'floating',x:120,y:0},lenParam:'LJB'};
 const faceJoined=machinedComps([...faceComps,joinedBar],faceMod,{...faceParams,LJB:40});
 check('3D 選面組立子標準板若角點真的有接連桿仍正常鑽孔',!faceJoined[1].undrilled.includes('p1')&&faceJoined[1].undrilled.includes('p2'));
}
// 標準齒輪固定 8 mm 孔陣（16T 模數 4＝12 孔）：預設僅開實體用孔、未共用 p2 不出 PIN_HOLE；「全部格孔」輸出 12 孔且 (16,0) 不重複圓。
{const holes=standardGearHoles({id:'Gear1',teeth:16,module:4});
 check('16T 模數 4 標準齒輪固定 12 孔對稱分布',holes.length===12&&holes.some(h=>h.u===16&&h.v===0)&&holes.some(h=>h.u===-16&&h.v===8)&&holes.every(h=>h.u%8===0&&h.v%8===0));
 check('12T 模數 4 小齒輪 0 外孔（僅軸心）',standardGearHoles({id:'Gear2',teeth:12,module:4}).length===0);
 const gear={type:'gear',id:'Gear1',p1:{id:'GC1',type:'fixed',x:0,y:0},p2:{id:'GP1',type:'floating',x:16,y:0},radiusParam:'GR1',pinRadius:16,teeth:16,module:4,phase:0,standardBlank:{kind:'gear'},holes};
 const params={GR1:32,L1:16};
 const bareDrilled=machinedComps([gear],[],params);
 const bareGeo=inspectGearExport(bareDrilled[0],params,{},bareDrilled);
 check('標準齒輪無外接零件時預設僅開軸心孔、0 腹板孔且 0 PIN_HOLE',bareDrilled[0].holes.length===0&&bareDrilled[0].undrilled.includes('p2')&&bareGeo.holes.length===1&&bareGeo.holes[0].layer==='CENTER_HOLE');
 const hA=holes.find(h=>h.u===-16&&h.v===8),hB=holes.find(h=>h.u===-16&&h.v===-8);
 const jaw={type:'bar',id:'Bar1',p1:{id:hA.id,type:'floating',x:-16,y:8},p2:{id:hB.id,type:'floating',x:-16,y:-8},lenParam:'L1'};
 const pinnedComps=[gear,jaw],pinnedDrilled=machinedComps(pinnedComps,[],params);
 const pinnedGeo=inspectGearExport(pinnedDrilled[0],params,{},pinnedDrilled);
 check('標準齒輪接上 2 支夾指插銷後開 1 軸心＋2 腹板孔且仍 0 PIN_HOLE',pinnedDrilled[0].holes.length===2&&pinnedGeo.holes.length===3&&!pinnedGeo.holes.some(h=>h.layer==='PIN_HOLE'));
 check('標準齒輪側欄計數僅計腹板標準孔（2／12）',drillCounts({comps:pinnedComps,modules:[],topo:{params}},gear).drilled===2&&drillCounts({comps:pinnedComps,modules:[],topo:{params}},gear).total===12);
 const allGear=structuredClone(gear);setStandardDrill(allGear,'all');
 const allComps=[allGear,jaw],allDrilled=machinedComps(allComps,[],params);
 const allGeo=inspectGearExport(allDrilled[0],params,{},allDrilled);
 const at16_0=allGeo.holes.filter(h=>Math.hypot(h.x-16,h.y)<0.1);
 check('標準齒輪切「全部格孔」開 1 軸心＋12 腹板孔、0 PIN_HOLE 且 (16,0) 不重複',allGeo.holes.length===13&&!allGeo.holes.some(h=>h.layer==='PIN_HOLE')&&at16_0.length===1);
 const roundtrip=normalizeSnapshot(JSON.parse(JSON.stringify(toSnapshot([allGear],{params},1)))).comps[0];
 check('標準齒輪 standardBlank 與 drill=all 保存重開不遺失',roundtrip.standardBlank?.kind==='gear'&&roundtrip.standardBlank?.drill==='all'&&roundtrip.holes.length===12);
 const relAll=buildRelations({comps:allComps,modules:[],params});
 check('relations.holeRoles 對未共用標準齒輪 p2 即使 drill=all 仍不標示加工',!relAll.holeRoles(allGear.id,allGear.p2.id).machining);
}
report('used-holes');

import './legacy-fourbar-lift.mjs';   // 沿用積木化前的升降臂（見該檔）
import {legacyFrameStock} from './legacy-frame-stock.mjs';
import {builtinTemplate,instantiateTemplate} from '../../js/blocks/module-ops.js';
import {realMountExamples} from '../../js/blocks/face-mate-examples.js';
import {buildFacePlacement} from '../../js/blocks/face-placement.js';
import {mountFacePlacement} from '../../js/blocks/face-mount.js';
import {FABRICATION_DEFAULTS} from '../../js/blocks/fabrication-profile.js';
// t：子模組底板（cnc 板材）厚度；預設 4（沿用範例的 3D 參考板厚），宿主桿用預設棍厚 3 mm。
export function f1AssemblyFixture({mounted=true,t=4}={}) {
// 預設 t＝4：碰撞見證點與件數是依舊預設 18×4 mm 板材算出的世界座標，所以明確指定舊板材（不依預設棍寬／板厚）。
const {hosts,children}=realMountExamples(t===4?{stock:{widthMm:18,thicknessMm:4,material:'unspecified'}}:{}),h=hosts[0],c=children[0];
const normalChild=instantiateTemplate(builtinTemplate('gear-gripper'),{counter:2,place:{x:0,y:0},usedMotorIds:['1']});
if(t===4)normalChild.comps.forEach(k=>{if((k.type==='bar'||k.type==='triangle')&&!k.stock)k.stock={widthMm:18,thicknessMm:4,material:'unspecified'};});
c.instance=normalChild;
const f={comps:[...h.instance.comps,...c.instance.comps],modules:[h.instance.module,c.instance.module],params:{...h.instance.params,...c.instance.params}};
if(t===4){
 legacyFrameStock(f.comps);
 // The placement reference must describe the same frozen hull and thickness;
 // keeping the template's newer grid box would leave a stale mating plane.
 c.surface=buildMountSurfaces({comps:c.instance.comps,modules:[c.instance.module],moduleId:c.instance.module.id,params:c.instance.params,thicknessMm:t}).surfaces.find(s=>s.kind==='frame');
 const center=Object.fromEntries(['x','y','z'].map(k=>[k,(c.surface.box.min[k]+c.surface.box.max[k])/2]));
 c.box={min:Object.fromEntries(['x','y','z'].map(k=>[k,c.surface.box.min[k]-center[k]])),max:Object.fromEntries(['x','y','z'].map(k=>[k,c.surface.box.max[k]-center[k]]))};
}
f.modules[0].faceParts={part:h.surface.compId,face:'back'};
f.modules[1].faceParts={part:'frame',face:'bottom'};
const fabrication=structuredClone(FABRICATION_DEFAULTS);fabrication.cnc.stockThicknessMm=t;
// 碰撞見證點依舊預設算出：MG995 線槽固定為 2026-11-28 改預設前的 8×4 mm。
Object.assign(fabrication.mg995Mount,{cableNotchWidthMm:8,cableNotchDepthMm:4});
const selection={hostFace:'back',childFace:'bottom',alignU:0,alignV:0,offsetU:0,offsetV:0,gap:0,quarterTurns:1,brackets:{enabled:true,offsets:{},childPart:'frame'}};
const record=buildFacePlacement({host:h,child:c,selection}).record;
const face={version:1,childPart:'frame',...record.transform,selection:record.selection,hostThicknessMm:t===4?4:3,childThicknessMm:t};
if(mounted)f.modules[1].mount=mountFacePlacement(f.comps,f.modules,c.surface.moduleId,{hostId:h.surface.moduleId,outputId:h.surface.outputId,face},f.params).mount;
return {...f,fabrication};
}

const requireFixture=(ok,message)=>{if(!ok)throw Error(message || 'Invalid nested performance fixture');};
import {buildMountSurfaces} from '../../js/blocks/mount-surfaces.js';
export function f1NestedFixture(t=4){
const nested=f1AssemblyFixture({t});
nested.comps.unshift({type:'bar',id:'BaseBar',moduleId:'Base',p1:{id:'Base0',type:'fixed',x:-180,y:0},p2:{id:'Base1',type:'fixed',x:180,y:0},stock:{widthMm:150,thicknessMm:4}});
nested.modules.unshift({id:'Base',name:'基座',base:'Base0',outputs:[{id:'out',at:'Base0',body:{kind:'bar',id:'BaseBar'}}]});
const hostSurface=buildMountSurfaces({...nested,moduleId:'Base',drilling:true,thicknessMm:t}).surfaces.find(s=>s.kind==='output');
const childSurface=buildMountSurfaces({...nested,moduleId:nested.modules[1].id,drilling:true,thicknessMm:t}).surfaces.find(s=>s.kind==='frame');
const ref=surface=>({surface,box:{min:Object.fromEntries(['x','y','z'].map(k=>[k,surface.box.min[k]-(surface.box.min[k]+surface.box.max[k])/2])),max:Object.fromEntries(['x','y','z'].map(k=>[k,surface.box.max[k]-(surface.box.min[k]+surface.box.max[k])/2]))}});
const selection={hostFace:'top',childFace:'bottom',quarterTurns:1,alignU:0,alignV:0,offsetU:0,offsetV:0,gap:0};
const placement=buildFacePlacement({host:ref(hostSurface),child:ref(childSurface),selection});requireFixture(placement.ok,placement.reason);
const face={version:1,childPart:'frame',...placement.record.transform,selection:placement.record.selection,hostThicknessMm:t,childThicknessMm:t};
const mounted=mountFacePlacement(nested.comps,nested.modules,nested.modules[1].id,{hostId:'Base',outputId:'out',face},nested.params);requireFixture(mounted.ok,mounted.reason);nested.modules[1].mount=mounted.mount;
return nested;
}

import {buildFaceCandidate} from './face-candidate.js';
import {normalizeBoxPanel} from '../plugins/box-maker/box-contract.js';
export function lapCandidate(source,hostId,childId,x,y,gap){
 const fail=reason=>({ok:false,reason}),work=structuredClone(source);
 const panels=[hostId,childId].map(id=>work.comps.find(c=>c.moduleId===id&&c.boxPanel?.role==='sheet'));
 if(hostId===childId||panels.some(c=>!c))return fail('請選兩個不同設計的自由板。');
 const [a,b]=panels.map(c=>c.boxPanel.settings);
 if(a.widthMm!==b.widthMm)return fail('兩片板的寬度須相同，底緣才能齊平。');
 if(![gap,x,y].every(Number.isFinite)||gap<0||gap>Math.min(a.thicknessMm,b.thicknessMm)/4)return fail('請核對位置，間隙不可超過薄板厚度的四分之一。');
 if(panels.some(c=>c.holes?.length||c.standardBlank||c.motorMount||c.boxPanel.settings.lap||c.boxPanel.cuts||c.boxPanel.shape||c.boxPanel.openings||work.comps.some(o=>o!==c&&o.moduleId===c.moduleId)))return fail('請使用兩片獨立、無孔且尚未開槽的自由板。');
 if(work.modules.some(m=>m.id===childId&&m.mount||[hostId,childId].includes(m.mount?.to?.module)))return fail('請先解除原有接合。');
 a.lap={at:x,width:b.thicknessMm+gap,gap,upper:true};
 b.lap={at:y,width:a.thicknessMm+gap,gap,upper:false};
 if(panels.some(c=>!normalizeBoxPanel(c.boxPanel)))return fail('槽口超出板邊，請把交叉位置往內移。');
 // Child X runs along host Z, both Y axes point up. Place its left face y mm before the host midplane.
 return buildFaceCandidate(work,{childId,hostEndpoint:{moduleId:hostId,partId:panels[0].id},childEndpoint:{partId:panels[1].id},
  selection:{hostFace:'top',childFace:'left',alignU:0,alignV:0,offsetU:x-a.lengthMm/2,offsetV:0,quarterTurns:3,gap:0,
   faceRelations:[{kind:'mate',hostFaces:['top'],childFaces:['left'],offsetMm:-a.thicknessMm/2-y}]}});
}

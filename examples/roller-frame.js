import {makeStandardBlank} from '../js/blocks/standard-blank.js';
import {buildFaceCandidate} from '../js/blocks/face-candidate.js';
import {TAB_NUT_DEFAULTS} from '../js/blocks/tab-nut-geometry.js';
import {normalizeSnapshot,toSnapshot} from '../js/blocks/schema.js';
import {storedProject} from '../js/blocks/project-envelope.js';
import {prepareScopedExport} from '../js/blocks/export-scope.js';
import {buildNestedDxf} from '../js/blocks/dxf-nest.js';

export function frame(g,pitch=17,bore=22.1,pilot=11.5){
  const length=g.h+54,depth=g.guide+28;
  const w={kind:'blocks',v:1,counter:3,projectName:'垂直輸送架',comps:[],modules:[],assemblyMembers:[],params:{theta:0}};
  for(let i=0;i<3;i++){
    const id='Mod'+(i+1),name=['導引背板','左軸板','右軸板'][i];
    const b=makeStandardBlank({kind:'plate',lengthMm:length-13,heightMm:(i?depth:229)-13,n:i+1});
    if(!b.ok)throw Error(b.message);
    const c=b.comp;
    c.name=name;c.moduleId=id;c.p1.type=c.p2.type='fixed';
    if(i){
      const v=g.guide-6.5;
      for(let j=0;j<g.count;j++)for(const dy of [-16,0,16]){
        const u=27+g.first+j*g.step-6.5,diameter=dy?3.4:12;
        c.holes=c.holes.filter(h=>Math.hypot(h.u-u,h.v-v-dy)>diameter/2+2.6);
        c.holes.push({id:c.id+'_shaft'+j+'_'+(dy+16),u,v:v+dy,diameter,manufactured:true,type:'floating'});
      }
    }
    w.comps.push(c);Object.assign(w.params,b.params);
    w.modules.push({id,name,base:c.p1.id,outputs:[],mount:null});
    w.assemblyMembers.push(id);
  }
  for(const key of ['d','h','rpm','count','diameter','strands','gap','pitch','bore','pilot']){
    w.params['roller_'+key]=({...g,pitch,bore,pilot})[key];
  }
  let work=normalizeSnapshot(w);
  for(let i=2;i<=3;i++){
    const result=buildFaceCandidate(work,{childId:'Mod'+i,hostEndpoint:{moduleId:'Mod1',partId:'Blank1'},childEndpoint:{partId:'Blank'+i},selection:{hostFace:'top',childFace:'back',alignU:0,alignV:0,offsetU:0,offsetV:i===2?-89:89,gap:0,quarterTurns:0,fastener:{...TAB_NUT_DEFAULTS,contactMode:'actual',setCount:2}}});
    if(!result.ok)throw Error(result.reason);
    work=result.work;
  }
  const file=storedProject(toSnapshot(work.comps,work,3,{...work,projectName:w.projectName}));
  return file;
}
export function plates(file){
 const w=normalizeSnapshot(file);
 const parts=prepareScopedExport({...w,topo:{params:w.params},exportSettings:w.fabrication?.export||{}},{scope:'assembly'},'dxf');
 if(!parts.files?.length)throw Error(parts.reason||'板件無法輸出');
 return buildNestedDxf(parts.files,{sheetW:800,sheetH:700,baseName:'roller-frame'}).text.replace(/undefined/g,'HOLE');
}

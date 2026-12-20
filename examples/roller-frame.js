import {layout,rearOverlap as rear,upperDrive,motorClearance,layerBolts} from './roller-layout.js';
import {makeStandardBlank} from '../js/blocks/standard-blank.js';
import {buildFaceCandidate} from '../js/blocks/face-candidate.js';
import {TAB_NUT_DEFAULTS} from '../js/blocks/tab-nut-geometry.js';
import {normalizeSnapshot,toSnapshot} from '../js/blocks/schema.js';
import {storedProject} from '../js/blocks/project-envelope.js';
import {prepareScopedExport} from '../js/blocks/export-scope.js';
import {buildNestedDxf} from '../js/blocks/dxf-nest.js';
import {setLiftState} from '../js/blocks/lift-state.js';

export function frame(g,pitch=17,bore=22,pilot=11.5,pins=false){
  // Rear chassis overlap is measured from the outer face of the 3 mm guide.
  const stock=3,shoulder=rear+stock;
  const length=g.h+54,depth=shoulder+g.guide+28;
  if(!Number.isFinite(bore)||bore<22||bore>22.5)throw Error('608ZZ 軸承孔徑須在 22 至 22.5 mm');
  if(motorClearance(g)<=0)throw Error('後送路徑會碰到馬達，請縮小球徑或調整軸距');
  const w={kind:'blocks',v:1,counter:5,projectName:'垂直輸送架',comps:[],modules:[],assemblyMembers:[],params:{theta:0,roller_rear:rear,roller_upper:1,roller_exit:1,roller_layers:2}};
  for(let i=0;i<5;i++){
    const id='Mod'+(i+1),name=['導引背板','左內板','右內板','左外板','右外板'][i];
    const b=makeStandardBlank({kind:'plate',lengthMm:(i?length:g.guideLength)-13,heightMm:(i?depth:175)-13,n:i+1});
    if(!b.ok)throw Error(b.message);
    const c=b.comp;
    c.name=name;c.moduleId=id;c.p1.type=c.p2.type='fixed';
    // The final off-grid row on the guide would cross the nut pockets.
    if(!i)c.holes=c.holes.filter(h=>h.v%8===0);
    if(i){
      const v=shoulder+g.guide-6.5;
      // Keep the sprocket and chain corridor free of optional assembly pins.
      // Real bearing, motor and joining holes are drilled separately below.
      const keepout=g.pitchRadius+4;
      c.holes=c.holes.filter(h=>Math.abs(h.v-v)>keepout);
      function drill(id,u,v,diameter){
        c.holes=c.holes.filter(h=>Math.hypot(h.u-u,h.v-v)>diameter/2+2.6);
        c.holes.push({id:c.id+id,u,v,diameter,manufactured:true,type:'floating'});
      }
      for(let j=0;j<g.count;j++)drill('_bearing'+j,20.5+g.first+j*g.step,v,bore);
      const drive=upperDrive(g,pitch);
      if(i%2===(drive.side>0?1:0))drive.holes.forEach((hole,k)=>{
        drill('_drive'+k,20.5+hole.y,v-hole.x,i<3&&k===0?pilot:hole.diameter);
      });
      // Through bolts clear the outer chain paths and the upper motor.
      layerBolts(g).forEach(({x,y},k)=>drill('_layer'+k,20.5+y,v-x,3.4));
      if(i>2){
        const inset=TAB_NUT_DEFAULTS.tabPitchMm/2+1.5*TAB_NUT_DEFAULTS.tabWidthMm+3;
        for(const [k,u] of [inset,g.guideLength-inset].entries())drill('_access'+k,u-6.5,rear-5,9);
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
    const result=buildFaceCandidate(work,{childId:'Mod'+i,hostEndpoint:{moduleId:'Mod1',partId:'Blank1'},childEndpoint:{partId:'Blank'+i},selection:{hostFace:i===2?'back':'front',childFace:i===2?'bottom':'top',alignU:0,alignV:0,offsetU:(i===2?1:-1)*(length-g.guideLength)/2,offsetV:depth/2-rear-stock/2,gap:0,quarterTurns:i===2?0:2,fastener:{...TAB_NUT_DEFAULTS,contactMode:'actual',setCount:2}}});
    if(!result.ok)throw Error(result.reason);
    work=result.work;
  }
  for(let i=4;i<=5;i++){
    const host=i-2;
    const result=buildFaceCandidate(work,{childId:'Mod'+i,hostEndpoint:{moduleId:'Mod'+host,partId:'Blank'+host},childEndpoint:{partId:'Blank'+i},selection:{hostFace:i===4?'top':'bottom',childFace:i===4?'bottom':'top',alignU:0,alignV:0,offsetU:0,offsetV:0,gap:0,quarterTurns:0,
      ...(pins?{pin:{hostHole:`Blank${host}_layer0`,childHole:`Blank${i}_layer0`,locked:true,diameterMm:3}}:{})}});
    if(!result.ok)throw Error(result.reason);
    work=result.work;
  }
  const file=storedProject(toSnapshot(work.comps,work,5,{...work,projectName:w.projectName}));
  return file;
}
// The built-in example: each outer plate is held by one locked layer pin, and the shafts,
// drive and ball are installed through the same per-conveyor state as a hand-built one.
export function exampleFrame(){
  const work=normalizeSnapshot(frame(layout(),17,22,11.5,true));
  for(const key of Object.keys(work.params))if(key.startsWith('roller_'))delete work.params[key];
  setLiftState(work.comps,work.params,'Blank1',15,3);
  return storedProject(toSnapshot(work.comps,work,5,work));
}
export function plates(file){
 const w=normalizeSnapshot(file);
 const parts=prepareScopedExport({...w,topo:{params:w.params},exportSettings:w.fabrication?.export||{}},{scope:'assembly'},'dxf');
 if(!parts.files?.length)throw Error(parts.reason||'板件無法輸出');
 return buildNestedDxf(parts.files,{sheetW:800,sheetH:700,baseName:'roller-frame'}).text.replace(/(\n8\r?\n)undefined(?=\r?\n)/g,'$1HOLE');
}

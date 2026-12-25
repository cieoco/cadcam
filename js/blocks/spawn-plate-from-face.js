import {slotProblem} from './module-slots.js';
import {selectableMountSurfaces} from './mount-surfaces.js';
import {faceBoundaryEdges} from './face-edge-relations.js';
import {boxFaces} from './face-mate.js';
import {placedModuleAxes,placedFaceSelection} from './face-placement-direction.js';
import {buildFaceCandidate,faceCandidateModel,validateFaceCandidate} from './face-candidate.js';
import {makeStandardBlank,BLANK_HOLE_LIMIT} from './standard-blank.js';
import {prepareDesignPlacement} from './design-placement.js';
import {assemblyWork,mergeAssemblyWork,changeAssemblyMembership} from './assembly-membership.js';

const sides=['front','back','left','right'];
const opposite={front:'back',back:'front',left:'right',right:'left',top:'bottom',bottom:'top'};
const broad=face=>face==='top'||face==='bottom';
const thickness=source=>source.fabrication?.cnc?.stockThicknessMm ?? source.stockMm ?? 3;
const fail=reason=>({ok:false,reason});

export function spawnPlateSurfaces(source,hostId){
  const active=assemblyWork(source.comps,source.modules,source.topo);
  if(!active.comps.some(c=>c.moduleId===hostId && (c.type==='anchor'||c.type==='triangle'||c.type==='rack'||c.type==='bar'&&c.shape!=='disk')))return [];
  const surfaces=selectableMountSurfaces({...active,moduleId:hostId,params:source.topo.params,fabrication:source.fabrication,
    thicknessMm:thickness(source),exportSettings:source.exportSettings || {}});
  return surfaces.flatMap(s=>{
    if(s.kind==='frame'&&!s.edges.length || active.comps.some(c=>c.id===s.compId && c.shape==='disk'))return [];
    const edgeLengths={},edgeRanges={};
    for(const face of sides){
      // The extruded side also has thickness edges; only the in-plane
      // contour segment is the length the new plate should follow.
      const edges=faceBoundaryEdges(s,face).filter(e=>Math.abs(e.direction.z)<1e-6);
      // A six-face reference identifies one side, not two disconnected
      // collinear regions. Offer only a single continuous material interval.
      const axis=face==='front'||face==='back'?'x':'y';
      const intervals=edges.filter(e=>e.key.endsWith('/0')).map(e=>[Math.min(e.a[axis],e.b[axis]),Math.max(e.a[axis],e.b[axis])]).sort((a,b)=>a[0]-b[0]);
      if(!intervals.length)continue;
      const [start,firstEnd]=intervals[0];
      let end=firstEnd,continuous=true;
      for(const [lo,hi] of intervals.slice(1)){
        if(lo>end+1e-5){continuous=false;break;}
        end=Math.max(end,hi);
      }
      if(continuous){edgeLengths[face]=end-start;edgeRanges[face]=[start,end];}
    }
    const straightFaces=Object.keys(edgeLengths);
    return straightFaces.length?[{...s,straightFaces,edgeLengths,edgeRanges}]:[];
  });
}

const referenceEdge=(surface,face)=>broad(face)
  ?surface.straightFaces.reduce((best,k)=>surface.edgeLengths[k]>surface.edgeLengths[best]?k:best)
  :face;

export function spawnPlateDefaults(source,surface,face){
  const edge=referenceEdge(surface,face),margin=8-thickness(source)/2;
  return {columns:Math.max(3,Math.round((surface.edgeLengths[edge]-2*margin)/8)+1),rows:6,
    mode:broad(face)?'parallel':'upright',align:'center',flip:false};
}

function positioning(surface,face,{mode,align,flip}){
  const edge=referenceEdge(surface,face),acrossX=edge==='front'||edge==='back';
  const start=acrossX?'left':'back',end=opposite[start];
  const wide=face==='bottom'?'bottom':'top';
  const hostWide=mode==='parallel' && flip?opposite[wide]:wide;
  // Define the three physical axes before solving. The long direction always
  // points from the host's lower coordinate to its higher coordinate.
  const hostFaces=boxFaces(surface.box);
  const n=id=>{const p=hostFaces.find(f=>f.id===id).n;return [p.x,p.y,p.z];};
  const x=n(end),out=n(edge),up=n(hostWide),dot=(a,b)=>a.reduce((v,k,i)=>v+k*b[i],0);
  const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
  const relations=[];
  const relation=(kind,h,c)=>relations.push({kind,hostFaces:[h],childFaces:[c],offsetMm:0});
  let normal;
  if(mode==='upright'){
    normal=cross(x,up);
    const outer=dot(normal,out)>0?'top':'bottom';
    if(flip){
      relation('mate',edge,opposite[outer]);
      relation('flush',opposite[wide],'back');
    }else{
      relation('mate',wide,'back');
      relation('flush',edge,outer);
    }
  }else{
    normal=up;
    relation('mate',hostWide,'bottom');
    const next=dot(cross(up,x),out)>0?'front':'back';
    if(broad(face))relations.push({kind:'center',hostFaces:[edge,opposite[edge]],childFaces:['front','back'],offsetMm:0});
    else relation('flush',edge,next);
  }
  const axis=acrossX?'x':'y';
  const lo=surface.box.min[axis],hi=surface.box.max[axis];
  const [from,to]=mode==='parallel'&&broad(face)?[lo,hi]:surface.edgeRanges[edge];
  if(align==='center'){
    // The first face in the center relation is the negative axis.
    relations.push({kind:'center',hostFaces:[start,end],childFaces:['left','right'],offsetMm:(lo+hi-from-to)/2});
  }else{
    relation('flush',align==='start'?start:end,align==='start'?'left':'right');
    relations.at(-1).offsetMm=align==='start'?lo-from:to-hi;
  }
  const desiredY=cross(normal,x);
  // Center relations constrain lines but not their signs. Pick the matching
  // seed quarter turn so changing from start to center never reverses a plate.
  const chosen={hostFace:relations[0].hostFaces[0],childFace:relations[0].childFaces[0]};
  const seed=placedFaceSelection('xy',[x,desiredY,normal],chosen.hostFace,chosen.childFace);
  return {normal,selection:{...chosen,alignU:0,alignV:0,offsetU:0,offsetV:0,gap:0,quarterTurns:seed.quarterTurns,faceRelations:relations}};
}

export async function buildSpawnPlateCandidate(source,{surface,face,columns,rows,mode,align,flip},pose={}){
  const full=slotProblem(source);if(full)return fail(full);
  if(!surface?.straightFaces?.length || !broad(face)&&!surface.straightFaces.includes(face))return fail('僅支援從直線板面／板邊建立新板。');
  if(!Number.isInteger(columns)||!Number.isInteger(rows)||columns<3||rows<2)return fail('長度至少 3 孔，高度至少 2 孔，請輸入整數。');
  if(columns*rows>BLANK_HOLE_LIMIT)return fail(`每片最多 ${BLANK_HOLE_LIMIT} 孔，請減少孔數。`);
  if(!['upright','parallel'].includes(mode)||!['center','start','end'].includes(align))return fail('請重新選擇方向與對齊位置。');
  const stockMm=thickness(source);
  if(!(stockMm>0&&stockMm<16))return fail('目前板厚無法保留標準板的孔格邊距。');
  const active=assemblyWork(source.comps,source.modules,source.topo);
  if(!active.modules.some(m=>m.id===surface.moduleId))return fail('承接板已離開組立。');
  let n=(source.counter || 0)+1;
  const tokens=new Set([...source.modules,...source.comps].map(x=>x.id));
  while(tokens.has('Blank'+n)||tokens.has('Mod'+n)||Object.hasOwn(source.topo.params,'Blank'+n+'.G'))n++;
  const blank=makeStandardBlank({kind:'plate',columns,rows,n});
  if(!blank.ok)return fail(blank.message);
  const moduleId='Mod'+n,partId=blank.comp.id;
  const {normal,selection}=positioning(surface,face,{mode,align,flip});
  const basis=placedModuleAxes({...active,params:source.topo.params},surface.moduleId);
  const worldNormal=[0,1,2].map(i=>Math.abs(normal.reduce((sum,v,j)=>sum+v*basis[j][i],0)));
  const placementPlane=['yz','xz','xy'][worldNormal.indexOf(Math.max(...worldNormal))];
  const comp={...blank.comp,moduleId,stock:{...blank.comp.stock,thicknessMm:stockMm}};
  const mod={id:moduleId,name:'新板 '+n,outputs:[],mount:null,placementPlane};
  const topo={...source.topo,params:{...source.topo.params,...blank.params}};
  const prepared=prepareDesignPlacement({comps:[...active.comps,comp],modules:[...active.modules,mod],topo},moduleId);
  if(!prepared.ok)return fail(prepared.reason||prepared.message);
  const hostEndpoint=surface.kind==='frame'?{moduleId:surface.moduleId,frameEdge:surface.edges[0].edge}
    :{moduleId:surface.moduleId,partId:surface.compId,outputId:surface.outputId};
  const candidate=buildFaceCandidate({...source,...prepared,stockMm,includeSpareFrames:true},{childId:moduleId,hostEndpoint,childEndpoint:{partId},selection});
  if(!candidate.ok)return fail(candidate.reason);
  const scene=faceCandidateModel(candidate,pose);
  const checked=await validateFaceCandidate(candidate,pose,undefined,scene);
  if(!checked.saveable)return fail(checked.reason || '目前姿態無法完成材料核對。');
  const merged=mergeAssemblyWork(source.comps,source.modules,source.topo,candidate.work);
  const membership=changeAssemblyMembership(merged.comps,merged.modules,topo,moduleId,true);
  // Face candidates are immutable. The normal editor mutates committed parts.
  const work=structuredClone({...merged,topo:{...topo,assemblyMembers:membership.members},counter:n});
  const spanMm=(columns-1)*8,widthSpanMm=(rows-1)*8;
  return {ok:true,moduleId,partId,model:checked.model,work,validation:checked.validation,spanMm,widthSpanMm,
    lengthMm:spanMm+16-stockMm,widthMm:widthSpanMm+16-stockMm};
}

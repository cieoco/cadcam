import {planActuatorPlateHoles} from './actuator-plate-holes.js';
import {BLANK_HOLE_LIMIT} from './standard-blank.js';
import {holeWorld,holeSide} from '../core/local-holes.js';
import {TX,TY,getScale,worldFromEvent} from './view.js';

export function drillCandidate(source,plate,{x,y,d,count,pitch,vertical}){
  const fail=message=>({ok:false,message});
  if(![x,y,d,count,pitch].every(Number.isFinite)||d<.5||d>22.5||!Number.isInteger(count)||count<1||
    count+(plate.holes?.length||0)+(plate.standardBlank.mountHoles?.length||0)>BLANK_HOLE_LIMIT)
    return fail('請核對位置、孔徑（0.5 至 22.5 mm）及孔數');
  if(count>1&&pitch<d+1)return fail('相鄰孔需保留 1 mm 材料');
  const offset=plate.stock.widthMm/2;
  const ids=new Set(source.comps.flatMap(c=>[...(c.holes||[]),...(c.standardBlank?.mountHoles||[])].map(h=>h.id)));
  const added=[];
  let serial=0;
  for(let i=0;i<count;i++){
    let id;
    do{id=plate.id+'_drill'+(++serial)}while(ids.has(id));
    added.push({id,u:x-offset+(vertical?0:pitch*i),v:y-offset+(vertical?pitch*i:0),diameter:d,type:'floating',manufactured:true});
  }
  const comps=source.comps.map(c=>c===plate?{...c,holes:[...(c.holes||[]),...added]}:c);
  const result=planActuatorPlateHoles({...source,comps});
  return {...result,added};
}

export function drillEditor(row,S,blocks,comp){
  const svg=document.getElementById('stageSvg');
  let editor=document.getElementById('plateDrills');
  if(editor&&(editor.owner!==comp||!row||row.hidden)){editor.cleanup();editor=null}
  if(!svg||!row||row.hidden||comp?.standardBlank?.kind!=='plate'||comp.isInput)return;
  if(editor){editor.paint();return}
  const box=document.createElement('details');
  box.id='plateDrills';box.owner=comp;
  box.innerHTML='<summary>自訂加工孔</summary><small>從 A 角外緣量起（mm）。點板面定位，數值可細調。</small>';
  const fields={};
  for(const [k,name,val] of [['x','長向位置',24],['y','寬向位置',24],['d','孔徑',3.2],['count','孔數',1],['pitch','孔距',8]]){
    const label=document.createElement('label'),input=document.createElement('input');
    label.textContent=name;input.type='number';input.step=k==='count'?'1':'any';input.value=val;
    input.setAttribute('aria-label',name);fields[k]=input;label.append(input);box.append(label);
  }
  const axis=document.createElement('select'),apply=document.createElement('button'),note=document.createElement('small');
  axis.add(new Option('沿長向','u'));axis.add(new Option('沿寬向','v'));axis.setAttribute('aria-label','排列方向');
  apply.textContent='套用加工孔';apply.className='tool-btn';apply.type='button';
  note.setAttribute('role','status');box.append(axis,apply,note);row.after(box);
  const marks=document.createElementNS(svg.namespaceURI,'g');
  marks.style.pointerEvents='none';
  function candidate(){
    const opts=Object.fromEntries(Object.entries(fields).map(([k,f])=>[k,f.valueAsNumber]));
    return drillCandidate({comps:S.comps,modules:S.modules,params:S.topo.params,fabrication:S.fabrication},comp,{...opts,vertical:axis.value==='v'});
  }
  function paint(){
    marks.remove();
    if(!box.open)return;
    const r=candidate();
    apply.disabled=!r.ok;note.textContent=r.ok?'':r.message;
    marks.replaceChildren();
    for(const h of r.added||[]){
      const p=holeWorld(comp,h),circle=document.createElementNS(svg.namespaceURI,'circle');
      for(const [k,v] of Object.entries({cx:TX(p.x),cy:TY(p.y),r:getScale()*h.diameter/2,stroke:r.ok?'#007788':'#bc2929',fill:'#009baa33'}))circle.setAttribute(k,v);
      marks.append(circle);
    }
    svg.append(marks);
  }
  function pick(e){
    if(!svg.contains(e.target)||!box.open||!box.getClientRects().length||e.button!==0)return;
    const p=worldFromEvent(svg,e),a=comp.p1,b=comp.p2,L=Math.hypot(b.x-a.x,b.y-a.y);
    if(!p||!L)return;
    const dx=(b.x-a.x)/L,dy=(b.y-a.y)/L,m=comp.stock.widthMm/2;
    const x=(p.x-a.x)*dx+(p.y-a.y)*dy+m,y=((p.y-a.y)*dx-(p.x-a.x)*dy)*holeSide(comp)+m;
    if(x<0||x>L+2*m||y<0||y>S.topo.params[comp.r1Param]+2*m)return;
    e.stopImmediatePropagation();e.preventDefault();
    fields.x.value=Math.round(x);fields.y.value=Math.round(y);paint();
  }
  box.cleanup=()=>{window.removeEventListener('pointerdown',pick,true);marks.remove();box.remove()};
  box.paint=paint;box.ontoggle=box.oninput=paint;
  window.addEventListener('pointerdown',pick,true);
  apply.onclick=()=>{
    if(!S.comps.includes(comp)||S.selectedTriangleId!==comp.id)return;
    const r=candidate();
    if(!r.ok){paint();return}
    const next=r.comps.find(c=>c.id===comp.id);
    blocks.pause();blocks.pushUndo();
    comp.holes=next.holes;comp.standardBlank=next.standardBlank;
    box.open=false;marks.remove();
    blocks.rebuild();blocks.scheduleAutosave();blocks.draw();
  };
}

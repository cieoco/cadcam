import {lapCandidate} from './sheet-lap.js';
import {validateFaceCandidate} from './face-candidate.js';
import {assemblyRoles} from './assembly-roles.js';
import {unmountModule} from './module-operations.js';

export function sheetOptions(root,mod,S,active,h,btn){
 // 盒、托板、櫃體與支架的組合／取下／抽拉（panel products）。
 import('../plugins/panel-products/join-ui.js').then(m=>{if(root.isConnected)m.joinOptions(root,mod,S,active,h,btn);});
 const sheets=active.comps.filter(c=>c.boxPanel?.role==='sheet');
 const selected=sheets.find(c=>c.moduleId===mod.id);
 if(!selected){import('../plugins/box-maker/drawer-ui.js').then(m=>{if(root.isConnected)m.drawerOptions(root,mod,S,active,h,btn);});import('../plugins/box-maker/rack-ui.js').then(m=>{if(root.isConnected)m.rackOptions(root,mod,S,active,h,btn);});return;}
 const lap=c=>c.boxPanel.settings.lap;
 const current=lap(selected);
 const child=current?.upper?active.modules.find(m=>m.mount?.to.module===mod.id&&sheets.some(c=>c.moduleId===m.id&&lap(c)?.upper===false)):mod;
 const peers=sheets.filter(c=>c!==selected&&(current?c.moduleId===(current.upper?child?.id:mod.mount?.to.module):!lap(c)));
 if(!peers.length||!child||mod.mount&&!current)return;
 const text=(tag,value)=>{const t=document.createElement(tag);t.textContent=value;return t;};
 const open=btn(current?'調整十字插接':'十字插接','primary',()=>{
  open.hidden=true;
  const form=document.createElement('div');root.append(form);
  const other=document.createElement('select');
  other.setAttribute('aria-label','交叉板');
  for(const c of peers)other.add(new Option(h.displayName(c.moduleId),c.moduleId));
  if(peers.length>1)form.append(other);
  const area=document.createElement('div');form.append(area);
  other.onchange=()=>{
   area.replaceChildren();
   const peer=peers.find(c=>c.moduleId===other.value);
   const hostFirst=current?current.upper:mod.id===assemblyRoles(active.modules).root;
   const [host,moving]=hostFirst?[selected,peer]:[peer,selected];
   const a=host.boxPanel.settings,b=moving.boxPanel.settings;
   const note=text('p','拖動交叉點，或輸入各板自左端起的距離（mm）。');
   area.append(note);
   const graph=document.createElementNS('http://www.w3.org/2000/svg','svg');
   graph.style.cssText='width:100%;height:160px;display:block;touch-action:none;cursor:crosshair';
   graph.setAttribute('viewBox','0 0 240 160');
   graph.setAttribute('aria-label','十字插接位置');
   graph.innerHTML='<path stroke="#258262" stroke-width="9"/><path stroke="#3876c8" stroke-width="9"/><circle r="19" fill="#ffffff99" stroke="#16436b" stroke-width="2"/>';
   area.append(graph);
   function field(name,v){
    const label=text('label',name),input=document.createElement('input');
    input.type='number';input.step='any';input.value=v;input.style.cssText='width:100%;min-height:44px';input.oninput=draw;
    label.append(input);area.append(label);return input;
   }
   const x=field(h.displayName(host.moduleId)+' · 上開槽',a.lap?.at??a.lengthMm/2);
   const y=field(h.displayName(moving.moduleId)+' · 下開槽',b.lap?.at??b.lengthMm/2);
   const gap=field('配合總間隙',a.lap?.gap??.15);
   const status=text('p','');status.setAttribute('role','status');area.append(status);
   const save=btn(current?'套用修改':'接上','primary',async()=>{
    const before=JSON.stringify([S.comps,S.modules,S.topo.params]);
    let work={comps:S.comps,modules:S.modules,params:S.topo.params,fabrication:S.fabrication,assemblyMembers:S.topo.assemblyMembers};
    if(current)work={...work,...unmountModule(work.comps,work.modules,moving.moduleId,work.params)};
    save.disabled=true;
    try{
     const draft=lapCandidate(work,host.moduleId,moving.moduleId,x.valueAsNumber,y.valueAsNumber,gap.valueAsNumber);
     if(!draft.ok){status.textContent=draft.reason;return;}
     const r=await validateFaceCandidate(draft);
     if(!save.isConnected||before!==JSON.stringify([S.comps,S.modules,S.topo.params]))return;
     if(!r.saveable||r.validation.status!=='pass'){status.textContent=r.reason||'請核對板件位置與材料干涉。';return;}
     h.apply(structuredClone(r.work),'十字插接完成');
    }catch(e){status.textContent=e.message;}finally{save.disabled=false;}
   });
   area.append(save,btn('取消','',()=>{form.remove();open.hidden=false;}));
   function draw(){
    const u=x.valueAsNumber,v=y.valueAsNumber,c=gap.valueAsNumber;
    const px=24+192*u/a.lengthMm,py=24+112*v/b.lengthMm;
    const [line1,line2,dot]=graph.children;
    if(Number.isFinite(px+py)){
     line1.setAttribute('d','M24 '+py+'h192');line2.setAttribute('d','M'+px+' 24v112');
     dot.setAttribute('cx',px);dot.setAttribute('cy',py);
    }
    save.disabled=![u,v,c].every(Number.isFinite)||c<0||c>Math.min(a.thicknessMm,b.thicknessMm)/4||Math.min(u,a.lengthMm-u)<=(b.thicknessMm+c)/2||Math.min(v,b.lengthMm-v)<=(a.thicknessMm+c)/2||a.widthMm!==b.widthMm;
    status.textContent=a.widthMm!==b.widthMm?'兩片自由板的寬度須相同。':save.disabled?'交叉位置或間隙超出範圍。':'槽深各 '+a.widthMm/2+' mm';
   }
   let start;
   graph.onpointerdown=e=>{start=[x.value,y.value,e.clientX,e.clientY];graph.setPointerCapture(e.pointerId);};
   graph.onpointermove=e=>{
    if(!start||!graph.hasPointerCapture(e.pointerId))return;
    const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(graph.getScreenCTM().inverse());
    if(Math.abs(e.clientX-start[2])>3)x.value=Math.round((p.x-24)*a.lengthMm/192);
    if(Math.abs(e.clientY-start[3])>3)y.value=Math.round((p.y-24)*b.lengthMm/112);
    draw();
   };
   graph.onpointercancel=()=>{if(start){[x.value,y.value]=start;draw();}start=null;};
   graph.onpointerup=()=>{start=null;};draw();
  };
  other.onchange();
 });
 root.append(open);
}

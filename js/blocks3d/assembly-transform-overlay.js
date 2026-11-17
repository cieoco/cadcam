const xyz=['x','y','z'],add=(a,b,t=1)=>Object.fromEntries(xyz.map(k=>[k,a[k]+b[k]*t]));
const cross=(a,b)=>({x:a.y*b.z-a.z*b.y,y:a.z*b.x-a.x*b.z,z:a.x*b.y-a.y*b.x});
const unit=v=>{const n=Math.hypot(v.x,v.y,v.z)||1;return Object.fromEntries(xyz.map(k=>[k,v[k]/n]));};
/** Screen-sized thin handles. Pointer capture belongs to the handle, never the camera. */
export function createAssemblyTransformOverlay(viewer,{change,read,begin=()=>{},end=()=>{},onSelect=()=>{}}){
 const NS='http://www.w3.org/2000/svg',el=t=>document.createElementNS(NS,t),root=el('svg');
 root.setAttribute('aria-label','移動與旋轉零件');root.style.cssText='position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:7;overflow:hidden';viewer.canvas.parentElement.append(root);
 let target=null,drag=null,items=[],disposed=false,selected=null;
 const attr=(e,values)=>Object.entries(values).forEach(([k,v])=>e.setAttribute(k,String(v)));
 function emphasize(){for(const item of items){const active=item.key===selected;attr(item.group,{'aria-current':active?'true':'false','data-selected':active?'true':'false'});attr(item.lines[1],{'stroke-width':active?4.5:2.5,'stroke-opacity':active?1:.45});if(item.arrow)attr(item.arrow,{'stroke-width':active?4.5:2.5,'stroke-opacity':active?1:.55});attr(item.text,{'font-weight':active?800:400,'font-size':active?14:12});}}
 function select(key){if(disposed||selected===key)return;selected=key;emphasize();onSelect(key);}
 const project=p=>viewer.project(p);
 const location=e=>({x:e.clientX,y:e.clientY});
 function angle(p,item){const a=item.screenU,b=item.screenV,c=item.center,dx=p.x-c.x,dy=p.y-c.y,det=a.x*b.y-a.y*b.x;return Math.abs(det)<.03?null:Math.atan2((a.x*dy-a.y*dx)/det,(dx*b.y-dy*b.x)/det);}
 function draw(){
  if(!target||disposed||drag)return;
  const rect=root.getBoundingClientRect(),c=project(target.origin);if(!c){root.style.visibility='hidden';return;}root.style.visibility='visible';
  items.forEach((item,index)=>{
   const axis=unit(item.axis),q=project(add(target.origin,axis)),d=q?{x:q.x-c.x,y:q.y-c.y}:null,len=d&&Math.hypot(d.x,d.y);
   item.center=c;
   if(!item.rotation){
    item.group.style.visibility=len>.1?'visible':'hidden';if(!(len>.1))return;
    item.screenAxis=d;const radius=78+index*5,a={x:c.x+d.x/len*25,y:c.y+d.y/len*25},b={x:c.x+d.x/len*radius,y:c.y+d.y/len*radius};
    for(const line of item.lines)attr(line,{x1:a.x-rect.left,y1:a.y-rect.top,x2:b.x-rect.left,y2:b.y-rect.top});
    const ux=d.x/len,uy=d.y/len;attr(item.arrow,{d:`M${b.x-rect.left-ux*11-uy*5},${b.y-rect.top-uy*11+ux*5} L${b.x-rect.left},${b.y-rect.top} L${b.x-rect.left-ux*11+uy*5},${b.y-rect.top-uy*11-ux*5}`});
    attr(item.text,{x:b.x-rect.left+7,y:b.y-rect.top-6});
   }else{
    const u=unit(cross(axis,Math.abs(axis.z)<.8?{x:0,y:0,z:1}:{x:0,y:1,z:0})),v=cross(axis,u),pu=project(add(target.origin,u)),pv=project(add(target.origin,v));
    if(!pu||!pv)return;item.screenU={x:pu.x-c.x,y:pu.y-c.y};item.screenV={x:pv.x-c.x,y:pv.y-c.y};
    const scale=(52+index*7)/Math.max(Math.hypot(item.screenU.x,item.screenU.y),Math.hypot(item.screenV.x,item.screenV.y),.1);
    item.group.style.visibility=Math.abs(item.screenU.x*item.screenV.y-item.screenU.y*item.screenV.x)>.03?'visible':'hidden';
    const points=Array.from({length:65},(_,i)=>{const t=i*Math.PI/32;return project(add(add(target.origin,u,scale*Math.cos(t)),v,scale*Math.sin(t)));});
    const path=points.every(Boolean)?points.map((p,i)=>`${i?'L':'M'}${p.x-rect.left},${p.y-rect.top}`).join(' '):'';
    for(const line of item.lines)attr(line,{d:path});const p=points[8];if(p)attr(item.text,{x:p.x-rect.left+5,y:p.y-rect.top-5});
   }
  });
 }
 function finish(e,cancel=false){if(!drag||e.pointerId!==drag.id)return;e.stopPropagation();const old=drag;drag=null;if(old.moved){if(cancel)change(old.item.key,old.value);end(cancel);}draw();}
 function build(){
  root.replaceChildren();items=[];if(!target)return;
  for(const [index,field]of target.fields.entries()){
   const group=el('g'),text=el('text'),color=['#238bd2','#0a947c','#be7c24'][index%3],item={...field,group,text,lines:[]};
   attr(group,{role:'slider',tabindex:0,'aria-label':field.label,'aria-valuenow':read(field.key)});group.style.cssText='pointer-events:visiblePainted;touch-action:none;cursor:grab';
   const shape=field.rotation?'path':'line';for(const [width,stroke,opacity]of [[24,'transparent',1],[2.5,color,.6]]){const line=el(shape);attr(line,{fill:'none',stroke,'stroke-width':width,'stroke-opacity':opacity});group.append(line);item.lines.push(line);}
   if(!field.rotation){item.arrow=el('path');attr(item.arrow,{fill:'none',stroke:color,'stroke-width':2.5,'stroke-opacity':.7});group.append(item.arrow);}
   attr(text,{fill:color,'font-size':12,stroke:'white','stroke-width':2,'paint-order':'stroke'});text.textContent=field.short || field.label;group.append(text);
   group.onpointerdown=e=>{if(e.button>0||drag)return;e.preventDefault();e.stopPropagation();select(item.key);begin();const start=location(e),a=item.rotation?angle(start,item):null;if(item.rotation&&a===null)return;drag={id:e.pointerId,item,value:read(item.key),start,lastAngle:a,total:0};group.setPointerCapture(e.pointerId);};
   group.onpointermove=e=>{if(!drag||e.pointerId!==drag.id)return;e.preventDefault();e.stopPropagation();const p=location(e),d=drag;let delta;
    if(item.rotation){const a=angle(p,item);if(a===null)return;let step=a-d.lastAngle;while(step>Math.PI)step-=2*Math.PI;while(step< -Math.PI)step+=2*Math.PI;d.total+=step;d.lastAngle=a;delta=d.total*180/Math.PI;}
    else{const a=item.screenAxis;delta=((p.x-d.start.x)*a.x+(p.y-d.start.y)*a.y)/(a.x*a.x+a.y*a.y);}
    if(Math.hypot(p.x-d.start.x,p.y-d.start.y)>3){d.moved=true;change(item.key,Math.max(item.min ?? -Infinity,Math.round(d.value+delta)));}
   };
   group.onpointerup=e=>finish(e);group.onpointercancel=e=>finish(e,true);group.onlostpointercapture=e=>{if(drag)finish(e,true);};
   group.onclick=e=>{e.stopPropagation();select(item.key);};
   group.onfocus=()=>select(item.key);
   group.onkeydown=e=>{if(!['ArrowLeft','ArrowDown','ArrowRight','ArrowUp'].includes(e.key))return;e.preventDefault();e.stopPropagation();select(item.key);begin();change(item.key,Math.max(item.min ?? -Infinity,read(item.key)+(['ArrowRight','ArrowUp'].includes(e.key)?1:-1)));end(false);};
   root.append(group);items.push(item);
  }
  // Rotation hit bands must not cover the shorter translation arrows.
  for(const item of [...items.filter(i=>i.rotation),...items.filter(i=>!i.rotation)])root.append(item.group);
  emphasize();draw();
 }
 const unsubscribe=viewer.subscribeProjection?.(draw);
 return {select,set(value){target=value;if(!drag)build();},dispose(){disposed=true;drag=null;unsubscribe?.();root.remove();}};
}

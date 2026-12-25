/** Open edge cuts, item label and product table (SDD-PANEL-PRODUCT-LIBRARY 5b). Loaded on
 * demand: it registers itself with box-contract.js, which rejects these fields until then. */
import {fingerOutline} from './finger-geometry.js';
import {boxPanelSize,registerPanelCuts} from './box-contract.js';
import {normalizeShape,shapeRings} from './panel-shape.js';

/** Orthogonal ring minus rectangles [x0,y0,x1,y1]: one ring in the same direction (CCW), or
 * null when the cuts leave a hole, a second piece, a point contact or a smaller bounding box. */
export function cutRing(ring,rects){
 const range=key=>[Math.min(...ring.map(p=>p[key])),Math.max(...ring.map(p=>p[key]))];
 const [x0,x1]=range('x'),[y0,y1]=range('y');
 const axis=(key,i,lo,hi)=>[...ring.map(p=>p[key]),...rects.flatMap(r=>[r[i],r[i+2]]).filter(v=>v>lo&&v<hi)].sort((a,b)=>a-b).filter((v,k,a)=>!k||v-a[k-1]>1e-7);
 const xs=axis('x',0,x0,x1),ys=axis('y',1,y0,y1),nx=xs.length-1,ny=ys.length-1,row=nx+1,full=new Uint8Array(nx*ny),next=new Map();
 // Even-odd fill of the original outline, one row of cells at a time.
 for(let j=0;j<ny;j++){
  const y=(ys[j]+ys[j+1])/2,walls=[];
  ring.forEach((a,i)=>{const b=ring[(i+1)%ring.length];if((a.y>y)!==(b.y>y))walls.push(a.x);});
  for(let i=0;i<nx;i++){
   const x=(xs[i]+xs[i+1])/2;
   full[j*nx+i]=walls.filter(v=>v>x).length%2&&!rects.some(([a,b,c,d])=>x>a&&x<c&&y>b&&y<d)?1:0;
  }
 }
 const solid=(i,j)=>i>=0&&j>=0&&i<nx&&j<ny&&full[j*nx+i];
 let touching=false;
 const edge=(a,b)=>{touching||=next.has(a);next.set(a,b);};
 for(let j=0;j<ny;j++)for(let i=0;i<nx;i++)if(solid(i,j)){
  const p=j*row+i;
  if(!solid(i,j-1))edge(p,p+1);
  if(!solid(i+1,j))edge(p+1,p+row+1);
  if(!solid(i,j+1))edge(p+row+1,p+row);
  if(!solid(i-1,j))edge(p+row,p);
 }
 const point=k=>({x:xs[k%row],y:ys[Math.floor(k/row)]});
 // Keep the original first vertex where it survives.
 const first=[...next.keys()].find(k=>Math.hypot(point(k).x-ring[0].x,point(k).y-ring[0].y)<1e-7)??next.keys().next().value;
 const out=[];
 for(let k=first;out.length<next.size;){out.push(point(k));k=next.get(k);if(k===first)break;}
 if(touching||!out.length||out.length!==next.size)return null;
 const spans=(key,lo,hi)=>out.some(p=>p[key]-lo<1e-7)&&out.some(p=>hi-p[key]<1e-7);
 if(!spans('x',x0,x1)||!spans('y',y0,y1))return null;
 return out.filter((b,i)=>{const a=out.at(i-1),c=out[(i+1)%out.length];return (a.x!==b.x||b.x!==c.x)&&(a.y!==b.y||b.y!==c.y);});
}

const cache=new Map();
/** Panel-centred outline of a saved panel; cached because every read revalidates it. */
function outline(p){
 const key=JSON.stringify([p.role,p.settings,p.cuts]);
 if(!cache.has(key)){
  const {length,width}=boxPanelSize(p),x=length/2,y=width/2;
  const ring=p.role==='sheet'?[{x:-x,y:-y},{x,y:-y},{x,y},{x:-x,y}]:fingerOutline(p.settings,p.role);
  if(cache.size>99)cache.clear();
  cache.set(key,cutRing(ring,p.cuts.map(c=>[c.x,c.y,c.x+c.w,c.y+c.h])));
 }
 return cache.get(key);
}

/** Adds the optional fields to a normalized panel; anything invalid rejects the whole panel. */
function extras({cuts,item,product,shape,openings},out){
 if(out.role!=='sheet'&&(out.settings.jointKind!=='finger'||!['base','front','back','left','right'].includes(out.role)))return null;
 if(cuts!==undefined){
  if(out.settings.lap||!Array.isArray(cuts)||!cuts.length||cuts.length>64||cuts.some(c=>!c||![c.x,c.y,c.w,c.h].every(Number.isFinite)||c.w<=0||c.h<=0||typeof c.src!=='string'||!/^\w[\w.-]*$/.test(c.src)))return null;
  out.cuts=cuts.map(({x,y,w,h,src})=>({x,y,w,h,src}));
 }
 if(shape!==undefined||openings!==undefined){
  // Free outline: loose panels only, never mixed with edge cuts.
  const own=out.role==='sheet'&&!out.settings.lap&&cuts===undefined&&normalizeShape({shape,openings},boxPanelSize(out));
  if(!own)return null;
  Object.assign(out,own);
 }
 if(item!==undefined){
  if(typeof item!=='string'||!/^\w[\w-]{0,15}$/.test(item))return null;
  out.item=item;
 }
 if(product!==undefined){
  const s=product?.settings;
  if(!['stack','cabinet','rack','napkin','tote','bin'].includes(product?.kind)||!s||typeof s!=='object'||Array.isArray(s)||Object.keys(s).length>40||!Object.values(s).every(Number.isFinite))return null;
  out.product={kind:product.kind,settings:{...s}};
 }
 return !out.cuts||outline(out)?out:null;
}

const shapes=new Map();
/** Outline and openings of a free panel, cached like the edge cuts. */
function geometry(p){
 const size=boxPanelSize(p),key=JSON.stringify([size,p.shape,p.openings]);
 if(!shapes.has(key)){if(shapes.size>99)shapes.clear();shapes.set(key,shapeRings(p,size));}
 return shapes.get(key);
}

/** Axle rule for joint cuts: drop those whose source is on the other side of a detached branch. */
function unmount(comps,branch){
 // A locating plate cannot leave while the upper box still sits on it.
 const held=comps.some(c=>branch.has(c.id)&&['locL','locR'].includes(c.boxPanel?.item)&&comps.some(o=>!branch.has(o.id)&&o.boxPanel?.item==='upper'&&o.boxPanel.cuts?.some(q=>q.src===c.id)));
 if(held)return {reason:'請先提走上盒，再拆定位板。'};
 return comps.map(c=>{
  const cuts=c.boxPanel?.cuts,keep=cuts?.filter(q=>branch.has(c.id)===branch.has(q.src));
  if(!cuts||keep.length===cuts.length)return c;
  const copy=structuredClone(c);
  if(keep.length)copy.boxPanel.cuts=keep;
  else delete copy.boxPanel.cuts;
  return copy;
 });
}
registerPanelCuts({extras,outline,unmount,geometry});

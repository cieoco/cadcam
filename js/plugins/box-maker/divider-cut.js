/** The cutter centre reaches the half-depth line. Its radius clears the two
 * inside corners beyond that line without widening the fit along the slot. */
export function dividerCut(outline,diameter){
 const xs=outline.map(p=>p.x),ys=outline.map(p=>p.y);
 const l=Math.min(...xs),r=Math.max(...xs),b=Math.min(...ys),t=Math.max(...ys);
 const inner=outline.filter(p=>p.y>b&&p.y<t);
 if(outline.length!==8||inner.length!==2||!Number.isFinite(diameter)||diameter<=0)return {ok:false,error:'隔板輪廓或刀徑無效。'};
 const a=Math.min(...inner.map(p=>p.x)),z=Math.max(...inner.map(p=>p.x)),w=z-a;
 const up=outline.filter(p=>Math.abs(p.y-t)<1e-4).length===4;
 const h=t-b,rad=diameter/2,depth=h/2;
 const fmt=n=>Number(n.toFixed(4));
 if(w<diameter-1e-7)return {ok:false,error:'插槽寬 '+fmt(w)+' mm，差 '+fmt(diameter-w)+' mm。請選較小刀具或雷射切割。'};
 if(depth<=rad||a<=l||z>=r||inner.some(p=>Math.abs(p.y-b-depth)>.0001))return {ok:false,error:'槽底避空會破邊或半深槽位置不符。'};
 const path=[[l-rad,-rad],[r+rad,-rad],[r+rad,h+rad],[z-rad,h+rad],[z-rad,depth],[a+rad,depth],[a+rad,h+rad],[l-rad,h+rad]];
 const ref=[[l,0],[r,0],[r,h],[z,h]];
 for(const [x,start] of [[z-rad,0],[a+rad,18]]){
  for(let i=start;i<=start+18;i++)ref.push([x+rad*Math.cos(i*Math.PI/36),depth-rad*Math.sin(i*Math.PI/36)]);
 }
 ref.push([a,h],[l,h]);
 const map=ring=>(up?ring:ring.reverse()).map(([x,y])=>({x,y:up?b+y:t-y})).filter((p,i,v)=>!i||Math.hypot(p.x-v[i-1].x,p.y-v[i-1].y)>1e-7);
 return {ok:true,path:map(path),outline:map(ref),minWeb:Math.min(depth-rad,a-l,r-z)};
}

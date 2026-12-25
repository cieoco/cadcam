/** Shared shapes of the through-tenon products (docs/SDD-PANEL-TENON.md). */
import {addSheet,setShape} from './common.js';

export const rect=(x,y,w,h)=>[{x:x-w/2,y:y-h/2},{x:x+w/2,y:y-h/2},{x:x+w/2,y:y+h/2},{x:x-w/2,y:y+h/2}];
/** A board with a body of l×w and tenons of depth T: `ends` on both short edges and `feet` on the
 * lower edge, each [{at,size}] measured from the body centre. Returns its size, ring and the
 * height of the body centre in panel coordinates. */
export function tenonBoard({l,w,T,ends=[],feet=[]}){
 const mid=feet.length?T/2:0,x=l/2,lo=mid-w/2,hi=mid+w/2,by=(a,b)=>a.at-b.at,ring=[{x:-x,y:lo}];
 for(const f of [...feet].sort(by))ring.push({x:f.at-f.size/2,y:lo},{x:f.at-f.size/2,y:lo-T},{x:f.at+f.size/2,y:lo-T},{x:f.at+f.size/2,y:lo});
 ring.push({x,y:lo});
 for(const e of [...ends].sort(by))ring.push({x,y:mid+e.at-e.size/2},{x:x+T,y:mid+e.at-e.size/2},{x:x+T,y:mid+e.at+e.size/2},{x,y:mid+e.at+e.size/2});
 ring.push({x,y:hi},{x:-x,y:hi});
 for(const e of [...ends].sort(by).reverse())ring.push({x:-x,y:mid+e.at+e.size/2},{x:-x-T,y:mid+e.at+e.size/2},{x:-x-T,y:mid+e.at-e.size/2},{x:-x,y:mid+e.at-e.size/2});
 return {l:l+(ends.length?2*T:0),w:w+(feet.length?T:0),shape:ring,mid};
}
/** One shaped panel as its own design. */
export function addShaped(work,{item,l,w,t,shape,openings,color},{ids,origin}){
 const made=addSheet(work,{item,l,w,t,ids,origin,color});if(!made.ok)return made;
 const shaped=setShape(work,made.comp.id,{shape,openings});
 return shaped.ok?made:shaped;
}

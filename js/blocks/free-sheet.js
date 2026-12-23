/** Free rectangular stock. The two end points are drawing references, never holes. */
export function makeSheet({n=1,origin,lengthMm:l,heightMm:w,thicknessMm:t}){
 if(![l,w,t].every(Number.isFinite)||Math.min(l,w)<8||Math.max(l,w)>10000||t<2.5||t>3.5)return {ok:false,message:'長、寬須為 8–10000 mm，厚度 2.5–3.5 mm。'};
 const id='Blank'+n,lenParam=id+'.G',p=(k,u)=>({id:id+'.'+k,type:'fixed',x:origin.x+u,y:origin.y+w/2});
 const comp={id,type:'bar',name:'自由板',p1:p('A',0),p2:p('B',l),fixedLen:true,frameSeparate:true,lenParam,snapLength:false,color:'#27ae60',holes:[],
  stock:{widthMm:w,thicknessMm:t,material:'unspecified'},boxPanel:{v:1,role:'sheet',settings:{lengthMm:l,widthMm:w,thicknessMm:t}}};
 return {ok:true,comp,params:{[lenParam]:l},holeCount:0};
}

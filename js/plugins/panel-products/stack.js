/** 03 stackable boxes: two finger boxes and two removable locating plates across the seam. */
import {addBox,fingerSettings,setProduct,upright,finite,fail,emptyWork} from './common.js';
import {joinStack} from './joins.js';

export const DEFAULTS=Object.freeze({l:120,w:80,h1:50,h2:50,t:3,c:.15,o:10,d:20,y:0,plateT:3,upper:1});
export const normalize=(settings={})=>({...DEFAULTS,...settings});
export function error(p){
 const bad=finite(p,Object.keys(DEFAULTS));
 if(bad)return `請輸入有效數值：${bad}。`;
 if(p.c<0||p.c>1)return '配合總間隙須為 0–1 mm。';
 if(p.plateT<2.5||p.plateT>3.5)return '定位板厚須為 2.5–3.5 mm。';
 if(p.o<3||p.o>40)return '定位板露出量須為 3–40 mm。';
 const max=Math.min(p.h1,p.h2)-2;
 if(p.d<8||p.d>max)return `定位板跨入深度須為 8–${max} mm。`;
 if(2*p.o+p.c>=p.l)return '定位板露出量過大，左右定位板會相碰。';
 return '';
}
export function buildStack(settings,{ids={},origin={x:0,y:0}}={}){
 const p=normalize(settings),problem=error(p);if(problem)return fail(problem);
 const work=emptyWork(p.t),lower=addBox(work,fingerSettings({...p,h:p.h1}),'lower',{ids,origin});if(!lower.ok)return lower;
 setProduct(lower.comp,'stack',{...p,upper:0});
 upright(work,lower.comp);
 const root=lower.comp.id;
 if(!p.upper)return {ok:true,work,rootPart:root,settings:p};
 const upper=addBox(work,fingerSettings({...p,h:p.h2}),'upper',{ids,origin});if(!upper.ok)return upper;
 const joined=joinStack(work,{lowerRoot:root,upperRoot:upper.comp.id,settings:p,ids});
 return joined.ok?{ok:true,work:joined.work,rootPart:root,settings:p}:joined;
}

/** Outlines and fabrication files of every panel in a product work. */
import {boxToolPath} from '../box-maker/box-machining.js';
import {buildNestedDxf} from '../../blocks/dxf-nest.js';
import {faceFileExportData} from '../../blocks/face-export-core.js';
import {tabNutPartGeometry} from '../../blocks/tab-nut-plan.js';
import {svgForFrameGeometry,dxfForFrameGeometry} from '../../blocks/exporters.js';

function panelGeometry(work){
 const data=faceFileExportData(work);
 return work.comps.filter(c=>c.boxPanel).map(comp=>{
  const g=tabNutPartGeometry(data.extras,comp,{local:true}),name=work.modules.find(m=>m.id===comp.moduleId)?.name || comp.id;
  if(!g)throw Error(`${name}：板件幾何遺失`);
  return {comp,name,g};
 });
}
/** Panels side by side in rows of at most `wrap` mm, for viewing; not machine nesting. */
export function productLayout(work,options,wrap=560){
 const cnc=options?.method==='cnc',geometry={outlines:[],holes:[],cutouts:[]},panels=[];
 let x=0,y=0,row=0,width=0;
 for(const {comp,name,g} of panelGeometry(work)){
  let outlines=g.outlines;
  if(cnc)try{outlines=[boxToolPath(comp.boxPanel,g.outlines[0],options.toolDiameterMm,g.cutouts.map(c=>c.points)).outline];}catch(e){throw Error(e.message.replace(/^[^（]*(?=（刀徑)/,name));}
  const points=outlines.flat(),xs=points.map(p=>p.x),ys=points.map(p=>p.y),w=Math.max(...xs)-Math.min(...xs),h=Math.max(...ys)-Math.min(...ys);
  if(x&&x+w>wrap){x=0;y+=row+18;row=0;}
  const move=p=>({x:x+p.x-Math.min(...xs),y:y+p.y-Math.min(...ys)}),part={name,x,y,width:w,height:h,outlines:outlines.map(r=>r.map(move)),holes:g.holes.map(o=>({...o,...move(o)})),cutouts:g.cutouts.map(c=>({...c,points:c.points.map(move)}))};
  panels.push(part);for(const key of ['outlines','holes','cutouts'])geometry[key].push(...part[key]);
  x+=w+16;row=Math.max(row,h);width=Math.max(width,x-16);
 }
 return {panels,geometry,width,height:y+row+12};
}
/** DXF is nested cutting data (CNC tool paths checked per panel); SVG is the nominal outlines. */
export function productFile(work,format,options){
 if(format==='svg')return svgForFrameGeometry(productLayout(work).geometry,options.method==='cnc'?'REFERENCE ONLY - NO TOOLPATH':'NO KERF COMPENSATION');
 const files=panelGeometry(work).map(({comp,name,g})=>({name:comp.id+'.dxf',label:name,text:dxfForFrameGeometry(g,comp.id),boxPanel:comp.boxPanel,thicknessMm:comp.stock.thicknessMm,sourceIds:[comp.id]}));
 return buildNestedDxf(files,options).text;
}

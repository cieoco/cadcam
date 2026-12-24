// SDD-PANEL-PRODUCT-LIBRARY 5b：共用開口切口 cuts、product／item 與切口刀路。
import {check,report} from './_harness.mjs';
import '../js/plugins/box-maker/panel-cuts.js';
import {normalizeBoxPanel,boxPanelGeometry} from '../js/plugins/box-maker/box-contract.js';
import {fingerOutline} from '../js/plugins/box-maker/finger-geometry.js';
import {fingerCut} from '../js/plugins/box-maker/finger-cut.js';
import {panelCut} from '../js/plugins/box-maker/panel-cut.js';
import {normalizeSnapshot} from '../js/blocks/schema.js';
import {storedProject,readStoredProject} from '../js/blocks/project-envelope.js';
import {unmountModule,instantiateComposite} from '../js/blocks/module-operations.js';
import {planDeleteParts} from '../js/blocks/delete-part.js';
import {dxfForFrameGeometry} from '../js/blocks/exporters.js';
import {buildNestedDxf} from '../js/blocks/dxf-nest.js';

const box={jointKind:'finger',lengthMm:120,widthMm:80,heightMm:50,thicknessMm:3,clearanceMm:0};
const sheet=(cuts,extra={})=>({v:1,role:'sheet',settings:{lengthMm:100,widthMm:40,thicknessMm:3},...(cuts?{cuts}:{}),...extra});
const cut=(x,y,w,h,src='S1')=>({x,y,w,h,src});
const comp=(id,boxPanel,i=0)=>({type:'bar',id,color:'#3498db',moduleId:'M'+id,lenParam:'L'+id,boxPanel,
  p1:{id:id+'a',type:'fixed',x:0,y:i*100},p2:{id:id+'b',type:'floating',x:100,y:i*100}});
const outline=panel=>boxPanelGeometry({boxPanel:panel})?.outlines[0];
const area=r=>r.reduce((s,a,i)=>{const b=r[(i+1)%r.length];return s+(a.x*b.y-b.x*a.y)/2;},0);
const has=(r,x,y)=>r.some(p=>Math.abs(p.x-x)<1e-6&&Math.abs(p.y-y)<1e-6);

// 輪廓
{
  const corner=outline(sheet([cut(40,10,10,10)]));
  check('矩形角落缺口',corner?.length===6&&Math.abs(area(corner)-3900)<1e-6&&has(corner,90,10)&&has(corner,90,20));
  const slot=outline(sheet([cut(-5,5,4,15)]));
  check('邊緣槽',slot?.length===8&&Math.abs(area(slot)-3940)<1e-6&&has(slot,45,5)&&has(slot,49,5));
  const base={v:1,role:'base',rootPart:'B',settings:box};
  const plain=outline(normalizeBoxPanel(base));
  // 底板前緣中央的指榫凹口（深 3）再向內加深。
  const notch=fingerOutline(normalizeBoxPanel(base).settings,'base').filter(p=>Math.abs(p.y+40)<1e-6);
  const [a,b]=[notch[0].x,notch[1].x];
  const joined=outline({...base,cuts:[cut(a,-40,b-a,6,'B')]});
  check('與指榫凹口相連的切口',joined&&Math.abs(area(plain)-area(joined)-(b-a)*6)<1e-6&&joined.length===plain.length);
  for(const [name,cuts] of [['封閉孔',[cut(-5,-5,10,10)]],['切成兩塊',[cut(-2,-20,4,40)]],['外包縮小',[cut(-50,-20,100,5)]],
    ['點接觸',[cut(-10,10,10,10),cut(0,0,10,10)]]])check(name+'被拒',normalizeBoxPanel(sheet(cuts))===null);
  const bad=[[],[cut(0,10,0,10)],[cut(NaN,10,1,10)],[cut(0,10,1,10,'a b')],Array.from({length:65},()=>cut(0,10,1,10))];
  check('不合法欄位整筆拒絕',bad.every(c=>normalizeBoxPanel(sheet(c))===null)&&
    normalizeBoxPanel(sheet(null,{item:'a b'}))===null&&normalizeBoxPanel(sheet(null,{product:{kind:'x',settings:{}}}))===null&&
    normalizeBoxPanel(sheet(null,{product:{kind:'rack',settings:{a:'1'}}}))===null&&
    normalizeBoxPanel({...sheet([cut(0,10,1,10)]),settings:{lengthMm:100,widthMm:40,thicknessMm:3,lap:{at:50,width:3,gap:0,upper:true}}})===null);
  const full=sheet([cut(0,10,4,10)],{item:'deck',product:{kind:'rack',settings:{o:10}}});
  check('cuts／item／product 正規化保存',JSON.stringify(normalizeBoxPanel(full))===JSON.stringify(full));
  check('無欄位時輸出不變',JSON.stringify(normalizeBoxPanel(sheet()))===JSON.stringify(sheet())&&
    JSON.stringify(outline(sheet()))===JSON.stringify([{x:0,y:-20},{x:100,y:-20},{x:100,y:20},{x:0,y:20}])&&
    JSON.stringify(plain)===JSON.stringify(fingerOutline(normalizeBoxPanel(base).settings,'base').map(({x,y})=>({x:x+63,y}))));
}

// 存讀、拆下、複製、刪除
const module=(id,to)=>({id:'M'+id,name:id,base:id+'a',outputs:[],mount:to?{to:{module:'M'+to},face:{childPart:id,selection:{}},home:{}}:null});
const owners={R:[cut(0,10,4,10,'B')],B:[cut(0,10,4,10,'A'),cut(20,10,4,10,'R')],A:[cut(0,10,4,10,'B'),cut(20,10,4,10,'A')]};
const work={kind:'blocks',v:1,comps:Object.entries(owners).map(([id,c],i)=>comp(id,sheet(c),i)),
  modules:[module('R'),module('B','R'),module('A','B')],params:{LR:100,LB:100,LA:100}};
const srcs=comps=>Object.fromEntries(comps.map(c=>[c.id,(c.boxPanel.cuts||[]).map(q=>q.src).join('')]));
{
  const free={...work,modules:work.modules.map(m=>({...m,mount:null}))};
  const norm=normalizeSnapshot(structuredClone(free));
  check('normalizeSnapshot 來回保留切口',JSON.stringify(srcs(norm?.comps||[]))===JSON.stringify(srcs(work.comps))&&
    JSON.stringify(normalizeSnapshot({...structuredClone(norm),kind:'blocks',v:1,fabrication:undefined})?.comps)===JSON.stringify(norm.comps));
  const gone=structuredClone(free);gone.comps[0].boxPanel.cuts[0].src='Nope';
  check('src 指向不存在零件即拒絕',normalizeSnapshot(gone)===null);
  const saved={kind:'blocks',v:1,...norm},stored=storedProject(saved);
  check('envelope 要求 box-cuts-v1 並可讀回',stored.requires?.includes('box-cuts-v1')&&readStoredProject(stored)===saved);
  for(const extra of [{item:'deck'},{product:{kind:'stack',settings:{}}}])
    check('僅含 '+Object.keys(extra)[0]+' 也要求能力',storedProject({comps:[comp('S',sheet(null,extra))]}).requires?.includes('box-cuts-v1'));
  const before=JSON.stringify(work);
  const offA=unmountModule(work.comps,work.modules,'MA',work.params);
  check('拆 A 只清 A–B 的切口',offA.ok&&JSON.stringify(srcs(offA.comps))===JSON.stringify({R:'B',B:'R',A:'A'}));
  const offB=unmountModule(work.comps,work.modules,'MB',work.params);
  check('拆 B 分支保留 A–B、清除 B–根',JSON.stringify(srcs(offB.comps))===JSON.stringify({R:'',B:'A',A:'BA'})&&!('cuts' in offB.comps[0].boxPanel));
  check('拆下不改輸入',JSON.stringify(work)===before);
  const copy=instantiateComposite({kind:'blocks-composite',comps:work.comps,modules:work.modules,params:work.params},{counter:0});
  const ids=copy.comps.map(c=>c.id);
  check('複製時 src 隨零件改名',ids.every(id=>/_\d+$/.test(id))&&copy.comps.every((c,i)=>c.boxPanel.cuts.every((q,j)=>
    q.src===ids[work.comps.findIndex(o=>o.id===work.comps[i].boxPanel.cuts[j].src)])));
  for(const id of ['A','R']){
    const r=planDeleteParts(work,{part:work.comps.find(c=>c.id===id)});
    check(id+' 有接合切口時拒絕刪除',!r.ok&&r.message==='請先在組立拆下這片板的接合。');
  }
}

// 刀路：以獨立取樣核對掃掠，不使用實作的距離函式。
const ring=list=>list.map(([x,y])=>({x,y}));
const slotted=w=>ring([[0,0],[40,0],[40,30],[18+w,30],[18+w,20],[18,20],[18,30],[0,30]]);
const distance=(p,a,b)=>{const x=b.x-a.x,y=b.y-a.y,l=x*x+y*y,t=l?Math.max(0,Math.min(1,((p.x-a.x)*x+(p.y-a.y)*y)/l)):0;return Math.hypot(p.x-a.x-t*x,p.y-a.y-t*y);};
const swept=(p,path)=>Math.min(...path.map((a,i)=>distance(p,a,path[(i+1)%path.length])));
const inside=(p,r)=>{let v=false;r.forEach((a,i)=>{const b=r[(i+1)%r.length];if((a.y>p.y)!==(b.y>p.y)&&p.x<(b.x-a.x)*(p.y-a.y)/(b.y-a.y)+a.x)v=!v;});return v;};
function intrusions(nominal,path,d,floor){
  const r=d/2,concave=nominal.filter((p,i)=>{const a=nominal.at(i-1),b=nominal[(i+1)%nominal.length];return (p.x-a.x)*(b.y-p.y)-(p.y-a.y)*(b.x-p.x)<0;});
  let bad=0;
  for(let x=0.03;x<40;x+=0.11)for(let y=0.03;y<30;y+=0.11){
    const p={x,y};
    if(!inside(p,nominal)||swept(p,path)>r-1e-3)continue;
    if(concave.some(c=>Math.hypot(x-c.x,y-c.y)<d))continue;
    if(floor&&x>floor.x0&&x<floor.x1&&y<floor.y&&y>floor.y-r-1e-6)continue;
    bad++;
  }
  return bad;
}
{
  const narrow=panelCut(slotted(3.15),3.175);
  check('3.15 槽配 3.175 刀拒絕',!narrow.ok&&narrow.error==='槽寬 3.15 mm 小於刀徑 3.175 mm，差 0.025 mm。可選較小刀具或雷射切割。',narrow.error);
  for(const [w,d] of [[3.175,3.175],[3.35,3.175],[4,3.175],[3.15,2],[10,3.175]]){
    const nominal=slotted(w),r=panelCut(nominal,d),name=`槽寬 ${w} 刀徑 ${d}`;
    if(!r.ok){check(name+' 可行',false,r.error);continue;}
    const wide=w>d*Math.SQRT2,floor={x0:18,x1:18+w,y:20};
    check(name+' 不侵入應保留材料',r.minWeb>0&&intrusions(nominal,r.path,d,wide?null:floor)===0);
    // 對件直角：兩側壁、槽底與兩個底角都要掃到。
    const mate=[];
    for(let y=20;y<=30;y+=0.2)mate.push({x:18,y},{x:18+w,y});
    for(let k=0;k<=50;k++)mate.push({x:18+w*k/50,y:20});
    check(name+' 槽底可容對件直角',mate.every(p=>swept(p,r.path)<=d/2+1e-7));
    check(name+' 參考輪廓貼合掃掠邊界',r.outline.every(p=>Math.abs(swept(p,r.path)-d/2)<1e-6));
    if(!wide)check(name+' 槽底加深一個刀半徑',Math.abs(Math.min(...r.path.filter(p=>p.x>18&&p.x<18+w).map(p=>p.y))-20)<1e-7&&has(r.outline,18+d/2,20-d/2));
  }
  const thin=ring([[0,0],[40,0],[40,30],[22,30],[22,1],[18,1],[18,30],[0,30]]);
  check('加深後無留料即失敗',!panelCut(thin,3.175).ok);
  const tee=ring([[15,0],[25,0],[25,20],[40,20],[40,30],[0,30],[0,20],[15,20]]);
  const t=panelCut(tee,3.175);
  check('T 形輪廓沿用指接避空',t.ok&&JSON.stringify(t)===JSON.stringify(fingerCut(tee,3.175))&&intrusions(tee,t.path,3.175)===0,t.error);
}

// DXF 排版：含切口的指接板與自由板
{
  const panels=[{v:1,role:'base',rootPart:'B',settings:box,cuts:[cut(-10,-43,3.35,15,'B')]},sheet([cut(0,8,3.35,12)])].map(p=>normalizeBoxPanel(p));
  const files=panels.map((boxPanel,i)=>({name:`p${i}.dxf`,sourceIds:['p'+i],boxPanel,
    text:dxfForFrameGeometry({...boxPanelGeometry({boxPanel}),holes:[],cutouts:[]},'p'+i)}));
  for(const [method,toolDiameterMm] of [['laser'],['cnc',3.175],['cnc',2]]){
    const r=buildNestedDxf(files,{method,toolDiameterMm});
    check(`DXF 排版 ${method} ${toolDiameterMm||''}`,r.separate&&r.parts.length===2&&!r.fallback.length&&r.text.includes(method==='cnc'?'CNC_ONLINE':'CUT'));
  }
  let message='';
  try{buildNestedDxf(files.slice(1).map(f=>({...f,boxPanel:normalizeBoxPanel(sheet([cut(0,8,3,12)]))})).map(f=>({...f,text:dxfForFrameGeometry({...boxPanelGeometry(f),holes:[],cutouts:[]},'n')})),{method:'cnc',toolDiameterMm:3.175});}catch(e){message=e.message;}
  check('排版拒絕訊息含板名與槽寬',message.startsWith('自由板（刀徑 3.175 mm）槽寬 3 mm'),message);
}
report('panel-cuts');

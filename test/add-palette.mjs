// 常用入口精簡後仍保留所有新增動作；電腦與手機使用同一份清單。
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {ADD_SECTIONS,COMMANDS} from '../js/blocks/ui-commands.js';
let pass=0;const ok=(c,m)=>{assert.ok(c,m);pass++;console.log('PASS',m);};
ok(ADD_SECTIONS.map(s=>s.label).join()==='零件,連接,動力,傳動,加入模組','工具箱四頁，加入模組收在最下面（2026-12-29 使用者確認）');
const add=COMMANDS.filter(c=>c.group==='add');
const order={parts:'plate,bar,lshape,arms,disk',join:'pin,anchor,rail',power:'motor,servo,syringe,linear',drive:'gearPair,rackPinion,chain,wheel',modules:''};
for(const [sec,ids] of Object.entries(order))ok(add.filter(c=>c.section===sec).map(c=>c.id).join()===ids,`分類 ${sec} 的項目與順序正確`);
ok(Object.values(order).every(v=>v.split(',').length<=5),'每頁最多 5 個，不用捲動');
ok(['myRobot','ballCar','props'].every(id=>COMMANDS.find(c=>c.id===id)?.group==='project'),'整車與道具不是零件，放在「專案」');
// 道具與收納：七種盒櫃都還在，比賽道具排前面。
{const src=readFileSync(new URL('../js/blocks/prop-picker.js',import.meta.url),'utf8'),kinds=[...src.matchAll(/\['(\w+)','[^']+','[^']+'\]/g)].map(m=>m[1]);
 ok(kinds.join()==='tote,bin,organizer,stack,cabinet,rack,napkin'&&src.indexOf('比賽道具')<src.indexOf('日常收納'),'七種盒櫃作品都選得到');}
// 現在只建議一件事：空的 → 一件 → 接起來 → 底座 → 馬達 → 播放。
{globalThis.document??={getElementById:()=>null,querySelectorAll:()=>[],querySelector:()=>null};
 const {suggestNext}=await import('../js/blocks/creation-palette.js');
 const bar=(id,a,b,type='floating')=>({id,type:'bar',p1:{id:a,type},p2:{id:b,type:'floating'}}),step=x=>suggestNext(x).command;
 ok(step({parts:[]})==='plate','空白時建議放一片板');
 ok(step({parts:[bar('L1','a','b')]})==='bar','只有一件時建議加下一件');
 ok(step({parts:[bar('L1','a','b'),bar('L2','c','d')]})==='pin','兩件沒接在一起時建議插銷');
 ok(step({parts:[bar('L1','a','b'),bar('L2','b','d')]})==='frame','接好但沒有固定時建議設底座');
 ok(step({parts:[bar('L1','a','b','fixed'),bar('L2','b','d')]})==='motor','有底座沒動力時建議馬達');
 ok(step({parts:[bar('L1','a','b','fixed'),bar('L2','b','d')],driven:true,ready:true})==='play','有動力且狀態就緒才建議播放');
 const wait=suggestNext({parts:[bar('L1','a','b')],driven:true,status:'還太鬆'});ok(!wait.command&&wait.text==='還太鬆','還不能動時照實說原因，不給按鈕');
 ok(COMMANDS.some(c=>c.id==='pin')&&['plate','bar','pin','motor'].every(id=>add.some(c=>c.id===id)),'建議的工具都在工具箱裡');}
// 教學頁與提示寫的路徑必須真的存在。
const {readdirSync}=await import('node:fs'),root=new URL('../',import.meta.url),labels=ADD_SECTIONS.map(s=>s.label);
const pages=[...readdirSync(root).filter(f=>/^teaching.*\.html$/.test(f)),'examples/index.json','js/blocks/unit-start-examples.js','js/blocks/torque-ui.js'],stale=[];
for(const f of pages){const t=readFileSync(new URL(f,root),'utf8');if(/專用機件|動力與傳動|箱體與傢俱|從成品開始/.test(t))stale.push(f);
  for(const [,sec,item] of t.matchAll(/新增 → ([^ →「」<，。]+) →\s?「?([^ →「」<，。；：（]+)/g))if(labels.includes(sec)&&sec!=='加入模組'){const c=add.find(c=>c.label.startsWith(item.slice(0,2)));if(!c||ADD_SECTIONS.find(s=>s.id===c.section).label!==sec)stale.push(`${f}：${sec} → ${item}`);}}
ok(!stale.length,'教學與提示的選單路徑都對得上 '+stale.join('；'));
ok(add.length===16&&new Set(add.map(c=>c.id)).size===16&&new Set(add.map(c=>JSON.stringify([c.run,c.args||[]]))).size===16,'16個零件工具完整、同一指令參數不重複');
ok(!add.some(c=>['window.blocks.pickLinkTool','window.blocks.startDrawPolygon'].includes(c.run)),'新增選單不再有自由畫桿／自訂板件／三角板／折線桿');
ok(add.every(c=>c.run!=='window.blocks.openPowerMenu'),'不再先點「動力來源」再選');
ok(add.every(c=>ADD_SECTIONS.some(s=>s.id===c.section)),'所有新增指令都有分類');
const html=readFileSync(new URL('../blocks.html',import.meta.url),'utf8');
ok(!/id="linkMenuToggle"/.test(html)&&!/onclick="window\.blocks\.openLinkMenu\(\)"/.test(html),'拿掉「連桿 ▾」下拉選單');
ok(!/<summary>傳動<\/summary><div class="creation-items"><button[^>]*startDrawRail/.test(html),'滑軌不再放在傳動區');
ok(/data-add-sections/.test(html),'新增面板由分類清單產生（電腦左側＝手機新增分頁）');
console.log(`add-palette: ${pass} passed`);

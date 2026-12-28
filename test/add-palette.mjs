// 常用入口精簡後仍保留所有新增動作；電腦與手機使用同一份清單。
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {ADD_SECTIONS,COMMANDS} from '../js/blocks/ui-commands.js';
let pass=0;const ok=(c,m)=>{assert.ok(c,m);pass++;console.log('PASS',m);};
ok(ADD_SECTIONS.map(s=>s.label).join()==='機器人,加入模組,基本結構,動力,傳動與輪子,支點與滑軌,外掛：盒櫃與收納','以機器人為主，盒櫃是外掛、放最後（2026-12-28 使用者確認）');
ok(ADD_SECTIONS.every(s=>typeof s.hint==='string'&&s.hint.length>0&&s.hint.length<=16),'每個分類有一句短說明');
ok(ADD_SECTIONS.filter(s=>s.primary).map(s=>s.id).join()==='common'&&!ADD_SECTIONS.some(s=>s.open),'常用直接顯示，其餘預設收合');
const add=COMMANDS.filter(c=>c.group==='add');
const order={robot:'myRobot,ballCar',plugin:'organizer,stack,cabinet,rack,napkin,tote,bin',modules:'',common:'bar,plate,lshape,arms,pin',power:'motor,servo,syringe,linear',drive:'gearPair,rackPinion,chain,wheel,disk',support:'anchor,rail'};
for(const [sec,ids] of Object.entries(order))ok(add.filter(c=>c.section===sec).map(c=>c.id).join()===ids,`分類 ${sec} 的項目與順序正確`);
// 教學頁與提示寫的路徑必須真的存在。
const {readdirSync}=await import('node:fs'),root=new URL('../',import.meta.url),labels=ADD_SECTIONS.map(s=>s.label);
const pages=[...readdirSync(root).filter(f=>/^teaching.*\.html$/.test(f)),'examples/index.json','js/blocks/unit-start-examples.js','js/blocks/torque-ui.js'],stale=[];
for(const f of pages){const t=readFileSync(new URL(f,root),'utf8');if(/專用機件|動力與傳動|箱體與傢俱|從成品開始/.test(t))stale.push(f);
  for(const [,sec,item] of t.matchAll(/新增 → ([^ →「」<，。]+) →\s?「?([^ →「」<，。；：（]+)/g))if(labels.includes(sec)&&sec!=='加入模組'){const c=add.find(c=>c.label.startsWith(item.slice(0,2)));if(!c||ADD_SECTIONS.find(s=>s.id===c.section).label!==sec)stale.push(`${f}：${sec} → ${item}`);}}
ok(!stale.length,'教學與提示的選單路徑都對得上 '+stale.join('；'));
ok(add.length===25&&new Set(add.map(c=>c.id)).size===25&&new Set(add.map(c=>JSON.stringify([c.run,c.args||[]]))).size===25,'25個新增動作完整、同一指令參數不重複');
ok(!add.some(c=>['window.blocks.pickLinkTool','window.blocks.startDrawPolygon'].includes(c.run)),'新增選單不再有自由畫桿／自訂板件／三角板／折線桿');
ok(add.every(c=>c.run!=='window.blocks.openPowerMenu'),'不再先點「動力來源」再選');
ok(add.every(c=>ADD_SECTIONS.some(s=>s.id===c.section)),'所有新增指令都有分類');
const html=readFileSync(new URL('../blocks.html',import.meta.url),'utf8');
ok(!/id="linkMenuToggle"/.test(html)&&!/onclick="window\.blocks\.openLinkMenu\(\)"/.test(html),'拿掉「連桿 ▾」下拉選單');
ok(!/<summary>傳動<\/summary><div class="creation-items"><button[^>]*startDrawRail/.test(html),'滑軌不再放在傳動區');
ok(/data-add-sections/.test(html),'新增面板由分類清單產生（電腦左側＝手機新增分頁）');
console.log(`add-palette: ${pass} passed`);

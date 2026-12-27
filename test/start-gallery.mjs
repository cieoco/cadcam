// 參考「電路板外殼生成器」：第一次開啟時顯示「你的機構，從這裡開始」功能範例卡（有縮圖），之後可從「說明 → 功能範例」再開。
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {START_CARDS,pickStartCard,shouldShowStartGallery} from '../js/blocks/start-gallery.js';
import {getExample,loadUnitStarts} from '../js/blocks/examples.js';
import {COMMANDS} from '../js/blocks/ui-commands.js';
import {startupSize} from '../tools/startup-size.mjs';
let pass=0;const ok=(c,m)=>{assert.ok(c,m);pass++;console.log('PASS',m);};
await loadUnitStarts();
ok(Array.isArray(START_CARDS)&&START_CARDS.length>=5&&START_CARDS.length<=8,`${START_CARDS.length} 張功能範例卡`);
ok(START_CARDS.every((c,i)=>c.n===i+1&&c.title&&c.title.length<=10&&c.text&&c.text.length<=44),'每張卡有編號、短標題（≤10 字）與一兩句說明（≤44 字）');
ok(START_CARDS.every(c=>existsSync(new URL('../'+c.image,import.meta.url))&&/\.(webp|png|jpg)$/.test(c.image)),'每張卡都有縮圖檔');
ok(START_CARDS.every(c=>(c.example&&(getExample(c.example)||existsSync(new URL(`../examples/${c.example}.json`,import.meta.url))))||(c.command&&COMMANDS.some(x=>x.id===c.command))),'每張卡都開到真實範例或指令');
// 依機器人的功能分卡，順序固定；盒櫃是外掛，不放進來（2026-12-28 使用者確認）。
ok(START_CARDS.map(c=>c.title.split('：')[0]).join()==='整車,底盤,進料,升降,手臂,夾爪,發射,從空白放第一根桿','依功能分卡：整車、底盤、進料、升降、手臂、夾爪、發射、空白');
const listed=new Map(JSON.parse(readFileSync(new URL('../examples/index.json',import.meta.url),'utf8')).examples.map(e=>[e.id,e]));
ok(START_CARDS.filter(c=>!c.blank).every(c=>c.view3d&&listed.has(c.example)&&listed.get(c.example).task!=='panels'),'每張功能卡都是現行的機器人積木範例');
{const seen=[];const run={requestExample:(id,after)=>seen.push([id,typeof after]),runCommand(){},hasWork:()=>true,startBar(){},showAssembly(){}};
 pickStartCard(START_CARDS[1],run);pickStartCard(START_CARDS.at(-1),run);ok(JSON.stringify(seen)==='[["four-wheel-box-chassis","function"],["empty-challenge","undefined"]]','功能卡載入後先看整台；空白卡留在設計頁');}
ok(!START_CARDS.some(c=>c.command==='boxMaker'),'不再提供卡榫盒子入口');
ok(shouldShowStartGallery({seen:false,urlExample:null,hasWork:false})===true,'第一次開、空白：顯示');
ok(shouldShowStartGallery({seen:true,urlExample:null,hasWork:false})===false,'看過就不再自動顯示');
ok(shouldShowStartGallery({seen:false,urlExample:'gear-pair',hasWork:false})===false,'從連結開範例時不擋');
ok(shouldShowStartGallery({seen:false,urlExample:null,hasWork:true})===false,'已有作品（自動存檔）時不擋');
const c=COMMANDS.find(x=>x.id==='startGallery');
ok(c&&c.group==='help'&&/功能範例/.test(c.label),'「說明 → 功能範例」可再打開');
ok(!startupSize().paths.includes('js/blocks/start-gallery.js'),'功能範例用到才載入');
console.log(`start-gallery: ${pass} passed`);

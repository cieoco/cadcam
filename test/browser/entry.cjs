/** 從首頁進入：四步工作台出現前，看不到舊的設計頁；設計作品與課程連結照舊直接進設計。環境變數同 my-robot.cjs。 */
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');const assert=require('node:assert/strict');const base=process.env.TEST_URL||'http://127.0.0.1:8000';
(async()=>{const b=await chromium.launch(process.env.CHROMIUM?{args:['--use-gl=swiftshader']}:{channel:'msedge'});
 const open=async(path,seed)=>{const c=await b.newContext({viewport:{width:1000,height:640}}),p=await c.newPage();p.setDefaultTimeout(60000);
  if(seed){await p.goto(base+'/teaching.html');await p.evaluate(s=>localStorage.setItem('cadcam.blocks.autosave',s),seed);}
  await p.addInitScript(()=>{window.seen=[];const t=setInterval(()=>{const bar=document.querySelector('.appbar');if(!bar)return;const vis=getComputedStyle(bar).visibility==='visible',step=!!document.querySelector('#stagePanel .sg-go');window.seen.push([vis,step]);if(window.seen.length>400)clearInterval(t);},20);});
  await p.goto(base+path);return p;};
 const robot=async(p,name)=>{await p.locator('#stagePanel .sg-go').waitFor();await p.waitForTimeout(200);const s=await p.evaluate(()=>window.seen);assert.ok(s.some(([v,k])=>v&&k),name);assert.ok(!s.some(([v,k])=>v&&!k),`${name}：四步出現前露出了設計頁`);assert.equal(await p.evaluate(()=>'boot' in document.documentElement.dataset),false);console.log('PASS',name);};
 let p=await open('/');await robot(p,'第一次打開');await p.waitForTimeout(1500);const saved=await p.evaluate(()=>{window.blocks.scheduleAutosave?.();return new Promise(r=>setTimeout(()=>r(localStorage.getItem('cadcam.blocks.autosave')),1500));});
 if(saved)await robot(await open('/',saved),'接續機器人');
 for(const u of ['/?start=design','/?example=slider-crank']){p=await open(u);assert.equal(await p.evaluate(()=>'boot' in document.documentElement.dataset),false);await p.locator('#stageSvg').waitFor();console.log('PASS',u);}
 const parts=JSON.stringify(await p.evaluate(async()=>{const m=await import('./js/blocks/examples.js');return m.BLOCK_EXAMPLES[0].snapshot;}));p=await open('/',parts);assert.equal(await p.evaluate(()=>'boot' in document.documentElement.dataset),false);await p.locator('#entryStrip').waitFor();console.log('PASS 只有零件的舊作品');
 await b.close();})().catch(e=>{console.error(e);process.exit(1);});

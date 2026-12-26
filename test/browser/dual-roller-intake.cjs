// 雙滾輪進料：載入無誤報、連續播放、點滾輪改外徑、復原。
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const base=(process.env.TEST_URL||'http://127.0.0.1:8196')+'/blocks.html',shots=process.env.SHOT_DIR;
(async()=>{
 const browser=await chromium.launch(process.env.CHROMIUM?{args:['--use-gl=swiftshader']}:{channel:'msedge'});
 try{
  for(const width of [1320,390]){
   const mobile=width<500,errors=[],context=await browser.newContext({viewport:{width,height:850},hasTouch:mobile,isMobile:mobile});
   const page=await context.newPage();page.setDefaultTimeout(20000);page.on('pageerror',e=>errors.push(e.message));
   await page.goto(base+'?example=dual-roller-intake');await page.getByRole('button',{name:'載入此範例'}).click();await page.getByText('已載入：雙滾輪進料').waitFor();await page.waitForTimeout(1200);
   assert.equal(await page.getByText('端點沒有落在孔上').count(),0,'no false alarm');
   // 左滾輪的邊緣附近：避開孔與馬達
   const box=await page.evaluate(()=>[...document.querySelectorAll('svg circle,svg path,svg polygon,svg ellipse')].filter(e=>/f59e0b/i.test((e.getAttribute('fill')||'')+(e.getAttribute('stroke')||''))).map(e=>e.getBoundingClientRect()).filter(r=>r.width>40).sort((a,b)=>a.x-b.x).map(r=>[r.x+r.width*.28,r.y+r.height*.2])[0]);
   assert(box,'roller drawn');await page[mobile?'touchscreen':'mouse'][mobile?'tap':'click'](...box);await page.waitForTimeout(600);
   const choice=page.getByRole('button',{name:/整個「左滾輪/});if(await choice.count())await choice.first().click();await page.waitForTimeout(500);
   const d=page.locator('#diskDiameterInput');if(!await d.isVisible())await page.locator('[data-tab=edit]').tap();
   assert.equal(await d.inputValue(),'53');await d.fill('47');await d.press('Enter');await page.waitForTimeout(500);assert.equal(await d.inputValue(),'47');
   if(shots)await page.screenshot({path:`${shots}/roller-edit-${width}.png`});
   await page.evaluate(()=>window.blocks.undo());await page.waitForTimeout(600);
   const sizes=await page.evaluate(()=>[...document.querySelectorAll('svg circle,svg path,svg polygon,svg ellipse')].filter(e=>/f59e0b/i.test((e.getAttribute('fill')||'')+(e.getAttribute('stroke')||''))).map(e=>Math.round(e.getBoundingClientRect().width)).filter(w=>w>40));
   assert(sizes.length>=2&&Math.max(...sizes)-Math.min(...sizes)<=1,'undo restores equal rollers '+sizes);
   await page.locator('#playBtn').click();const seen=[];for(let i=0;i<10;i++){await page.waitForTimeout(150);seen.push(await page.locator('#thetaVal').textContent());}await page.locator('#playBtn').click();
   assert(new Set(seen).size>5,'plays '+seen);assert.deepEqual(errors,[]);await context.close();console.log(width,'PASS load, no false alarm, edit roller, undo, play');
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});

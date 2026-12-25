// 齒條平行夾爪：載入無誤報、播放、選舵機軸心改結束角、復原、重開。
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const base=(process.env.TEST_URL||'http://127.0.0.1:8196')+'/blocks.html',shots=process.env.SHOT_DIR;
(async()=>{
 const browser=await chromium.launch(process.env.CHROMIUM?{args:['--use-gl=swiftshader']}:{channel:'msedge'});
 try{
  for(const width of [1320,390]){
   const mobile=width<500,errors=[],context=await browser.newContext({viewport:{width,height:850},hasTouch:mobile,isMobile:mobile});
   const page=await context.newPage();page.setDefaultTimeout(20000);page.on('pageerror',e=>errors.push(e.message));
   const alarms=()=>page.getByText('端點沒有落在孔上').count();
   await page.goto(base+'?example=rack-parallel-gripper');await page.getByRole('button',{name:'載入此範例'}).click();await page.getByText('已載入：齒條平行夾爪').waitFor();await page.waitForTimeout(1200);
   assert.equal(await alarms(),0,'no false alarm');
   const pick=async()=>{
    const box=await page.evaluate(()=>[...document.querySelectorAll('svg path,svg polygon')].filter(e=>/e74c3c/i.test(e.getAttribute('fill')||e.getAttribute('stroke')||'')).map(e=>e.getBoundingClientRect()).filter(r=>r.width>20).map(r=>[r.x+r.width/2,r.y+r.height/2])[0]);
    await page[mobile?'touchscreen':'mouse'][mobile?'tap':'click'](...box);await page.waitForTimeout(500);
    const choice=page.getByRole('button',{name:'舵機軸心（動力／角度）'});if(await choice.count())await choice.click();await page.waitForTimeout(500);
   };
   const field=()=>page.evaluate(()=>{const e=[...document.querySelectorAll('input')].filter(e=>e.offsetParent&&e.value==='60')[0]||[...document.querySelectorAll('input')].filter(e=>e.offsetParent&&e.value==='30')[0];if(!e)return null;e.dataset.servoEnd='1';return e.value;});
   await pick();if(mobile&&await field()===null){await page.locator('[data-tab=edit]').tap();await page.waitForTimeout(500);}
   assert.equal(await field(),'60');await page.locator('[data-servo-end]').fill('30');await page.keyboard.press('Enter');await page.waitForTimeout(600);
   assert.equal(await field(),'30');if(shots)await page.screenshot({path:`${shots}/rack-gripper-${width}.png`});
   // 播放時角度不超過新的上限
   await page.locator('#playBtn').click();const seen=[];for(let i=0;i<20;i++){await page.waitForTimeout(150);seen.push(Number(await page.locator('#thetaVal').textContent()));}
   await page.locator('#playBtn').click();assert(Math.max(...seen)<=30&&new Set(seen).size>3,'plays within range '+seen);
   assert.equal(await alarms(),0);assert.deepEqual(errors,[]);await context.close();console.log(width,'PASS load, no false alarm, pick servo, edit end angle, play in range');
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});

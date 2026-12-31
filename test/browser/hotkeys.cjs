/** 工作台鍵盤與縮放：Ctrl+Z／Ctrl+Y、Delete、F、打字時不搶鍵、滾輪朝游標放大。環境變數同 my-robot.cjs；鍵盤只測桌機寬度。 */
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const {place:place1}=require('./_place.cjs');
const base=process.env.TEST_URL||'http://127.0.0.1:8000';
(async()=>{
 const browser=await chromium.launch(process.env.CHROMIUM?{args:['--use-gl=swiftshader']}:{channel:'msedge'}),p=await browser.newPage({viewport:{width:1320,height:900}}),errors=[];p.setDefaultTimeout(60000);p.on('pageerror',e=>errors.push(e.message));
 await p.route('**/js/blocks/app.js*',async r=>{const a=await r.fetch();await r.fulfill({response:a,body:(await a.text()).replace('window.blocks = {','window.__api = robotApi; window.blocks = {')});});
 const hit=s=>p.locator(s).first().click(),idle=async()=>{await p.waitForTimeout(500);await p.locator('#stagePanel:not(.mr-busy)').waitFor();await p.waitForTimeout(800);await place1(p);};
 const fns=()=>p.evaluate(async()=>{const {S}=await import('/js/blocks/state.js');return [Object.entries(S.topo.robot.slots).filter(([,v])=>v.length).map(([k])=>k).join(),S.undoStack.length];}),press=async k=>{await p.keyboard.press(k);await idle();};
 await p.goto(base+'/blocks.html');await p.locator('#stagePanel .sg-go').waitFor();await hit('#stagePanel .sg-go');await hit('[data-module=four-wheel-box-chassis]');await idle();
 await hit('#stageNav [data-step="1"]');await hit('.sg-add summary');await hit('[data-add=arm]');await p.waitForTimeout(400);await hit('#stagePanel [data-module=parallel-arm]');await idle();
 await hit('#stageNav [data-step="3"]');await p.waitForTimeout(800);assert.equal((await fns())[0],'chassis,arm');
 // 沒選東西時 Delete 不動；選到手臂才拿掉
 await p.keyboard.press('Escape');await press('Delete');assert.equal((await fns())[0],'chassis,arm','沒選到就不刪');
 await hit('.sg-row[data-fn=chassis] button');await press('Delete');assert.equal((await fns())[0],'arm','和「拿掉」按鈕相同');await press('Control+z');assert.equal((await fns())[0],'chassis,arm','車體刪了也能一步復原');
 await hit('.sg-row[data-fn=arm] button');const u=(await fns())[1];await press('Delete');assert.deepEqual(await fns(),['chassis',u+1],'拿掉手臂，一步復原');
 await press('Control+z');assert.deepEqual(await fns(),['chassis,arm',u],'Ctrl+Z 裝回來');await press('Control+y');assert.equal((await fns())[0],'chassis','Ctrl+Y 重做');
 await press('Control+z');await press('Control+Shift+z');assert.equal((await fns())[0],'chassis','Ctrl+Shift+Z 重做');await press('Control+z');assert.equal((await fns())[0],'chassis,arm');
 // 正在打的數字：按鍵留給欄位；沒有未送出的字才復原作品
 await hit('.sg-row[data-fn=arm] button');await hit('.sg-acts [data-act=edit]');const field=p.locator('.sz-field input[type=number]').first();await field.waitFor();const before=await fns();await field.click();await p.keyboard.type('1');await press('Control+z');await press('Delete');await press('f');assert.deepEqual(await fns(),before,'打字中不動作品');await hit('.sg-acts [data-act=edit]');await p.waitForTimeout(400);
 // 對話框開著不動
 await p.evaluate(()=>document.getElementById('helpDialog').showModal());assert.match(await p.locator('#helpDialog').innerText(),/Ctrl\+Z 復原/);await p.keyboard.press('Control+z');await p.waitForTimeout(500);assert.deepEqual(await fns(),before,'說明視窗開著時不復原');await p.evaluate(()=>document.getElementById('helpDialog').close());
 // 滾輪朝游標：游標下的那一點放大後仍在游標附近；F 回到看全部
 const pose=()=>p.evaluate(()=>window.__api.viewer().getCameraPose()),dist=q=>Math.hypot(...q.position.map((v,i)=>v-q.target[i])),box=await p.locator('#view3d canvas').boundingBox(),at=[box.x+box.width*.72,box.y+box.height*.35];
 await p.mouse.move(box.x+20,box.y+box.height-20);await p.evaluate(()=>document.activeElement?.blur());await p.keyboard.press('f');await p.waitForTimeout(1500);const home=await pose();
 await p.mouse.move(...at);for(let i=0;i<4;i++){await p.mouse.wheel(0,-240);await p.waitForTimeout(150);}await p.waitForTimeout(1200);const near=await pose();
 assert(dist(near)<dist(home)*.8,'有放大');const shift=Math.hypot(...near.target.map((v,i)=>v-home.target[i]));assert(shift>5,`朝游標放大時中心會移過去（${shift.toFixed(1)} mm）`);
 await p.keyboard.press('f');await p.waitForTimeout(1500);const back=await pose();assert(Math.abs(dist(back)-dist(home))<dist(home)*.05,'F 回到看全部');
 assert.deepEqual(errors,[]);console.log('PASS hotkeys');await browser.close();
})().catch(e=>{console.error(e);process.exit(1);});

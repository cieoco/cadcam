/** 排空間：上視與側視、拖曳與數值同一結果、重疊標紅與差值、電控與底盤推算、一次復原。環境變數同 machine-summary.cjs。 */
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const {place:place1}=require('./_place.cjs');
const base=process.env.TEST_URL||'http://127.0.0.1:8000',shots=process.env.SHOT_DIR;
(async()=>{
 const browser=await chromium.launch(process.env.CHROMIUM?{args:['--use-gl=swiftshader']}:{channel:'msedge'});
 for(const width of [1320,390]){
  const mobile=width<700,page=await browser.newPage({viewport:{width,height:mobile?844:900},hasTouch:mobile,isMobile:mobile}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>m.type()==='error'&&!/WebGL|Failed to load/.test(m.text())&&errors.push(m.text()));page.setDefaultTimeout(60000);
  const hit=s=>mobile?page.locator(s).first().tap():page.locator(s).first().click(),shot=n=>shots?page.screenshot({path:`${shots}/space-${n}-${width}.png`}):0;
  await page.addInitScript(()=>localStorage.setItem('blocks.start','design'));
  await page.goto(base+'/blocks.html');await page.waitForTimeout(1500);await page.evaluate(()=>window.blocks.openRobot());
  const idle=async()=>{await page.waitForTimeout(250);await page.locator('#stagePanel:not(.mr-busy)').waitFor();await page.waitForTimeout(400);await place1(page);},step=n=>hit(`#stageNav [data-step="${n}"]`);
  const pick=async(fn,id)=>{await step(1);if(await page.locator(`.sg-list>.sg-row[data-fn=${fn}]`).count()){await hit(`.sg-list>.sg-row[data-fn=${fn}] button`);await hit('.sg-sel [data-act=swap]');await page.waitForTimeout(300);}else{if(!await page.locator('.sg-add').evaluate(e=>e.open))await hit('.sg-add summary');await hit(`[data-add=${fn}]`);}await hit(`#stagePanel [data-module=${id}]`);await idle();};
  await pick('chassis','four-wheel-box-chassis');await pick('arm','swap-tool-arm');
  await page.evaluate(async()=>{const m=await import('/js/blocks/my-robot-ui.js');m.space({busy:()=>false,notify(){},pause(){}},true);});await page.locator('.space .sp-item').first().waitFor();
  const text=()=>page.locator('.sp-issues').innerText(),spec=()=>page.locator('[data-sp="chassis/cols"]').inputValue();
  assert.match(await text(),/底盤要跟著改/);assert.equal(await spec(),'261','電控放得下的最小車長（二板主控用轉接托板）');await shot('auto');
  assert.match(await page.locator('.space').innerText(),/待量：重量[^]*待量：總高、重量/);
  // 換較大的電池：底盤變長
  await page.locator('[data-sp="el/battery"]').selectOption('battery-3s');assert.ok(Number(await spec())>261);assert.match(await text(),/12\.6 V/);
  await page.locator('[data-sp="el/battery"]').selectOption('battery-2s-compact');
  // 拖曳與數值同一結果
  const arm=await page.locator('.sp-item').first().getAttribute('data-item'),x=page.locator(`[data-sp="${arm}/x"]`),y=page.locator(`[data-sp="${arm}/y"]`);await x.fill('0');await x.blur();
  const h=page.locator(`[data-dimension-handle="${arm}"]`);await h.scrollIntoViewIfNeeded();const b=await h.locator('circle').nth(1).boundingBox(),k=await page.locator('.space svg').first().evaluate(s=>s.getScreenCTM().a),cx=b.x+b.width/2,cy=b.y+b.height/2;
  await page.mouse.move(cx,cy);await page.mouse.down();await page.mouse.move(cx+8*k,cy,{steps:3});await page.mouse.move(cx+17*k,cy-9*k,{steps:4});await page.mouse.up();
  assert.deepEqual([await x.inputValue(),await y.inputValue()],['16','8'],'拖曳以 8 mm 為一格');
  await page.locator('[data-sp="chassis/lock"]').check();await y.fill('60');await y.blur();assert.match(await text(),/座板超出頂板左側 [\d.]+ mm/);assert.ok(await page.locator('.sp-item.bad').count());await shot('red');
  await page.getByRole('button',{name:'全部自動排'}).click();await page.locator('[data-sp="chassis/lock"]').uncheck();assert.equal(await page.locator('.sp-item.bad').count(),0);
  // 鎖定太小的底盤：回報差值與做法
  await page.locator('[data-sp="chassis/cols"]').fill('205');await page.locator('[data-sp="chassis/cols"]').blur();assert.match(await text(),/超出艙內前緣 54\.5 mm/);assert.match(await text(),/解除鎖定/);
  await page.locator('[data-sp="chassis/lock"]').uncheck();assert.equal(await spec(),'261');
  const undo=await page.evaluate(async()=>(await import('/js/blocks/state.js')).S.undoStack.length);
  await page.getByRole('button',{name:'儲存配置'}).click();await page.locator('dialog.my-robot').waitFor({state:'detached'});
  const saved=await page.evaluate(async()=>{const {S}=await import('/js/blocks/state.js');return {n:S.undoStack.length,robot:S.topo.robot};});assert.equal(saved.n,undo+1,'一次復原');assert.equal(saved.robot.electronics.kit,'two');assert.ok(Object.keys(saved.robot.space.place).length>=4);
  await page.waitForTimeout(1200);await page.reload();await page.waitForTimeout(2500);assert.deepEqual(await page.evaluate(async()=>(await import('/js/blocks/state.js')).S.topo.robot.space),saved.robot.space,'重開後配置還在');
  assert.deepEqual(errors,[]);console.log('PASS',width);await page.close();
 }
 await browser.close();
})().catch(e=>{console.error(e);process.exit(1);});

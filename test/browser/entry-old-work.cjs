/** 上次開著的是只有零件的作品：開啟時說明一次，可做成機器人（認得車體）、從空白開始或留在設計頁；課程頁不顯示。環境變數同 my-robot.cjs。 */
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const base=process.env.TEST_URL||'http://127.0.0.1:8000',shots=process.env.SHOT_DIR;
(async()=>{
 const browser=await chromium.launch(process.env.CHROMIUM?{args:['--use-gl=swiftshader']}:{channel:'msedge'});
 for(const width of [1320,390]){
  const mobile=width<700,c=await browser.newContext({viewport:{width,height:mobile?844:900},hasTouch:mobile,isMobile:mobile}),p=await c.newPage(),errors=[];p.setDefaultTimeout(60000);p.on('pageerror',e=>errors.push(e.message));p.on('dialog',d=>d.accept());
  const state=()=>p.evaluate(async()=>{const {S}=await import('/js/blocks/state.js');return {mode:S.mode,slots:S.topo.robot?.slots||null,comps:S.comps.length};}),strip=p.locator('#entryStrip'),hit=async t=>{const b=strip.getByRole('button',{name:t});mobile?await b.tap():await b.click();};
  await p.goto(base+'/blocks.html');await p.locator('#stagePanel .sg-go').waitFor();assert.equal(await strip.count(),0,'空白開始時不出現');
  await p.evaluate(()=>window.blocks.loadExample('mecanum-chassis'));await p.waitForTimeout(3000);await p.reload();await strip.waitFor();await p.waitForTimeout(1200);
  assert.match(await strip.innerText(),/固定底盤/);assert.deepEqual([(await state()).mode,(await state()).slots],['design',null],'不自動改作品');if(shots)await p.screenshot({path:`${shots}/entry-old-${width}.png`});
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  await hit('留在這裡');assert.equal(await strip.count(),0);assert.equal((await state()).mode,'design');
  await p.reload();await strip.waitFor();await hit('做成機器人');await p.locator('#stagePanel .sg-go').waitFor();await p.waitForTimeout(1500);
  const s=await state();assert.equal(s.mode,'bench');assert.equal(s.slots.chassis.length,1,'認得車體');assert.equal(await p.locator('#stageNav [aria-current=step]').getAttribute('data-step'),'1');assert.equal(await strip.count(),0);if(shots)await p.screenshot({path:`${shots}/entry-robot-${width}.png`});
  await p.evaluate(()=>window.blocks.undo());await p.waitForTimeout(600);assert.equal((await state()).slots,null,'一次復原');
  await p.waitForTimeout(1200);await p.reload();await strip.waitFor();await hit('從空白開始');await p.locator('#stagePanel .sg-go').waitFor();await p.waitForTimeout(600);assert.deepEqual([(await state()).comps,(await state()).slots],[0,{chassis:[]}]);
  await p.evaluate(()=>window.blocks.undo());await p.waitForTimeout(400);assert.deepEqual([(await state()).comps,(await state()).slots],[2,null],'一次復原就拿得回來');
  // 設計頁清空也回四步；上方的「做機器人」一直都在，進四步後收起
  await p.evaluate(()=>window.blocks.setMode('design'));await p.waitForTimeout(500);assert.ok(await p.locator('#toRobot').isVisible());assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);if(shots)await p.screenshot({path:`${shots}/entry-button-${width}.png`});
  await p.evaluate(()=>window.blocks.confirmClearAll());await p.locator('#stagePanel .sg-go').waitFor();await p.waitForTimeout(500);assert.equal((await state()).mode,'bench');assert.equal(await p.locator('#toRobot').isVisible(),false);
  await p.evaluate(()=>window.blocks.drawMechanism());await p.waitForTimeout(600);assert.equal((await state()).mode,'design');mobile?await p.locator('#toRobot').tap():await p.locator('#toRobot').click();await p.locator('#stagePanel .sg-go').waitFor();assert.deepEqual((await state()).slots,{chassis:[]});
  await p.evaluate(()=>window.blocks.loadExample('mecanum-chassis'));await p.waitForTimeout(2500);
  await p.waitForTimeout(1200);await p.goto(base+'/blocks.html?start=design');await p.waitForTimeout(2500);assert.equal(await strip.count(),0,'課程連結不顯示');
  assert.deepEqual(errors,[]);console.log('PASS',width);await c.close();
 }
 await browser.close();
})().catch(e=>{console.error(e);process.exit(1);});

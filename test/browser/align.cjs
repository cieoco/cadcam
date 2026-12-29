/** 對齊按鈕：電控卡片的貼邊、置中、和別塊對齊，結果寫在卡片裡、一次復原；組立的機構與排空間視窗也有，拖曳有輔助線。環境變數同 my-robot.cjs。 */
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const base=process.env.TEST_URL||'http://127.0.0.1:8000',shots=process.env.SHOT_DIR;
(async()=>{
 const browser=await chromium.launch(process.env.CHROMIUM?{args:['--use-gl=swiftshader']}:{channel:'msedge'});
 for(const width of [1320,390]){
  const mobile=width<700,p=await browser.newPage({viewport:{width,height:mobile?844:900},hasTouch:mobile,isMobile:mobile}),errors=[];p.setDefaultTimeout(60000);p.on('pageerror',e=>errors.push(e.message));
  const tap=async l=>{mobile?await l.tap():await l.click();},hit=s=>tap(p.locator(s).first()),idle=async()=>{await p.waitForTimeout(700);await p.locator('#stagePanel:not(.mr-busy)').waitFor();await p.waitForTimeout(900);},shot=n=>shots?p.screenshot({path:`${shots}/align-${n}-${width}.png`}):0;
  const place=k=>p.evaluate(async k=>{const {S}=await import('/js/blocks/state.js');const q=S.topo.robot.space.place[k];return q&&{x:q.x,y:q.y,z:q.z};},k),card=n=>p.locator('.sg-spot').filter({has:p.locator('b',{hasText:n})}).first(),said=n=>card(n).locator('[data-said]').innerText();
  await p.goto(base+'/blocks.html');await p.locator('#stagePanel .sg-go').waitFor();await hit('#stagePanel .sg-go');await hit('[data-module=mecanum-chassis]');await idle();
  await p.evaluate(()=>window.blocks.stage(2,'electronics'));await p.waitForTimeout(800);for(const t of ['三板','3 串完整版']){await tap(p.locator('#stagePanel .sg-card',{hasText:t}).first());await idle();}
  assert.match(await card('底盤板 DRIVE').innerText(),/原有的 4 孔/);
  await tap(card('底盤板 DRIVE').locator('[data-align="y/mid"]'));await idle();assert.equal(await said('底盤板 DRIVE'),'已左右置中。');assert.equal((await place('board-drive')).y,0);await card('底盤板 DRIVE').scrollIntoViewIfNeeded();await shot('card');
  await p.evaluate(()=>window.blocks.undo());await p.waitForTimeout(900);assert.equal((await place('board-drive')).y,-28.4,'一次復原');
  await tap(card('主控 R2').locator('[data-align="x/hi"]'));await idle();assert.match(await said('主控 R2'),/離邊 3 mm/);
  const sel=card('主控 R2').locator('.sg-align-with select'),v=(await sel.locator('option').evaluateAll(l=>l.map(o=>[o.value,o.textContent]))).find(o=>/前後對齊「底盤板 DRIVE」/.test(o[1]))[0];await sel.selectOption(v);await idle();assert.match(await said('主控 R2'),/和「底盤板 DRIVE」前後對齊/);assert.equal((await place('board-r2')).x,12.1);
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  if(!mobile){   // 組立的機構、排空間視窗與拖曳輔助線
   await p.evaluate(()=>localStorage.clear());await p.goto('about:blank');await p.goto(base+'/blocks.html');await p.locator('#stagePanel .sg-go').waitFor();await hit('#stagePanel .sg-go');await hit('[data-module=four-wheel-box-chassis]');await idle();
   await hit('#stageNav [data-step="1"]');await hit('.sg-add summary');await hit('[data-add=arm]');await p.waitForTimeout(400);await hit('#stagePanel [data-module=swap-tool-arm]');await idle();
   await hit('#stageNav [data-step="3"]');await p.waitForTimeout(500);const row=p.locator('#stagePanel .sg-row[data-fn=arm]');await p.waitForTimeout(3500);if(!await row.locator('.sg-align').count())await tap(row.locator('button').first());await row.locator('[data-align="y/hi"]').waitFor();await tap(row.locator('[data-align="y/hi"]'));await idle();assert.match(await row.locator('[data-said]').innerText(),/貼左|離邊/);await shot('arm');
   await tap(row.getByRole('button',{name:/上視圖/}));const handle=p.locator('.space [data-dimension-handle]').first();await handle.waitFor();await p.waitForTimeout(800);const b=await handle.locator('circle').nth(1).boundingBox(),k=await p.locator('.space svg').first().evaluate(s=>s.getScreenCTM().a),y=Number(await p.locator('[data-sp$="/y"]').first().inputValue()),cx=b.x+b.width/2,cy=b.y+b.height/2;
   await p.mouse.move(cx,cy);await p.mouse.down();await p.mouse.move(cx+3*k,cy+4,{steps:2});await p.mouse.move(cx+3*k,cy+(y+2)*k,{steps:4});await p.waitForTimeout(200);assert.ok(await p.locator('.space .sp-guide').count()>=2,'有輔助線');await shot('drag');await p.mouse.up();await p.waitForTimeout(400);assert.equal(await p.locator('[data-sp$="/y"]').first().inputValue(),'0','吸到正中');
   await tap(p.locator('.space .sp-align button',{hasText:'貼右'}).first());await p.waitForTimeout(400);assert.ok(Number(await p.locator('[data-sp$="/y"]').first().inputValue())<0);
  }
  assert.deepEqual(errors,[]);console.log('PASS',width);await p.close();
 }
 await browser.close();
})().catch(e=>{console.error(e);process.exit(1);});

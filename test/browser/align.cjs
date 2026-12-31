/** 對齊按鈕：電控卡片的貼邊、置中、和別塊對齊，結果寫在卡片裡、一次復原；組立的機構與排空間視窗也有，拖曳有輔助線。環境變數同 my-robot.cjs。 */
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const {place:place1}=require('./_place.cjs');
const base=process.env.TEST_URL||'http://127.0.0.1:8000',shots=process.env.SHOT_DIR;
(async()=>{
 const browser=await chromium.launch(process.env.CHROMIUM?{args:['--use-gl=swiftshader']}:{channel:'msedge'});
 for(const width of [1320,390]){
  const mobile=width<700,p=await browser.newPage({viewport:{width,height:mobile?844:900},hasTouch:mobile,isMobile:mobile}),errors=[];p.setDefaultTimeout(60000);p.on('pageerror',e=>errors.push(e.message));
  const tap=async l=>{mobile?await l.tap():await l.click();},hit=s=>tap(p.locator(s).first()),idle=async()=>{await p.waitForTimeout(700);await p.locator('#stagePanel:not(.mr-busy)').waitFor();await p.waitForTimeout(900);await place1(p);},shot=n=>shots?p.screenshot({path:`${shots}/align-${n}-${width}.png`}):0;
  const place=k=>p.evaluate(async k=>{const {S}=await import('/js/blocks/state.js');const q=S.topo.robot.space.place[k];return q&&{x:q.x,y:q.y,z:q.z};},k),ids={'底盤板 DRIVE':'drive','主控 R2':'r2'},card=()=>p.locator('.sg-sel'),said=()=>card().locator('[data-said]').innerText(),choose=async n=>{await hit(`.sg-row[data-board=${ids[n]}] button`);await p.waitForTimeout(300);if(!await p.locator('.sg-fine').evaluate(d=>d.open))await hit('.sg-fine summary');await p.locator('.sg-fine .sg-align').waitFor();};
  await p.goto(base+'/blocks.html');await p.locator('#stagePanel .sg-go').waitFor();await hit('#stagePanel .sg-go');await hit('[data-module=mecanum-chassis]');await idle();
  await p.evaluate(()=>window.blocks.stage(2,'electronics'));await p.waitForTimeout(800);for(const t of ['三板','3 串完整版']){await tap(p.locator('#stagePanel .sg-card',{hasText:t}).first());if(/板$/.test(t))await tap(p.locator('[data-act=boards]'));await idle();}
  await choose('底盤板 DRIVE');assert.match(await card().innerText(),/原有的 4 孔/);
  await tap(card('底盤板 DRIVE').locator('[data-align="y/mid"]'));await idle();assert.equal(await said('底盤板 DRIVE'),'已左右置中。');assert.equal((await place('board-drive')).y,0);await card('底盤板 DRIVE').scrollIntoViewIfNeeded();await shot('card');
  await p.evaluate(()=>window.blocks.undo());await p.waitForTimeout(900);assert.equal((await place('board-drive')).y,-28.4,'一次復原');
  // 上下：用原有 4 孔時降不下去並說原因；置中後可以貼底板，數字欄位同步，標準可回去
  const drive=card('底盤板 DRIVE'),stand=()=>p.evaluate(async()=>{const {S}=await import('/js/blocks/state.js');const b=S.topo.robot.space.boards.find(q=>q.id==='drive');return [b.stand,b.z];});
  await tap(drive.locator('[data-align="up/lo"]'));await p.waitForTimeout(500);assert.match(await said('底盤板 DRIVE'),/橫管.*置中/);
  await tap(drive.locator('[data-align="y/mid"]'));await idle();await tap(drive.locator('[data-align="up/lo"]'));await idle();assert.match(await said('底盤板 DRIVE'),/銅柱 18 mm.*離底板 5\.4 mm/);assert.deepEqual(await stand(),[18,-16]);assert.equal((await place('board-drive')).y,0,'只改高度，位置不動');
  assert.equal(await drive.locator('[data-key="stand/board-drive"]').inputValue(),'18');if(!mobile){await hit('summary:has-text("視角")');await hit('.vp-content button[data-view=front]');await p.waitForTimeout(900);await hit('summary:has-text("視角")');}await drive.locator('[data-align="up/lo"]').scrollIntoViewIfNeeded();await shot('low');
  await drive.locator('[data-key="stand/board-drive"]').fill('25');await drive.locator('[data-key="stand/board-drive"]').blur();await idle();assert.deepEqual(await stand(),[25,-9]);await tap(drive.locator('[data-align="up/std"]'));await idle();assert.deepEqual(await stand(),[20,-14]);
  await choose('主控 R2');await tap(card().locator('[data-align="up/lo"]'));await idle();assert.match(await said('主控 R2'),/離立板 5\.4 mm/);
  await choose('底盤板 DRIVE');await tap(drive.getByRole('button',{name:/回預設/}));await idle();assert.equal((await stand())[1],-6);
  await choose('主控 R2');await tap(card().locator('[data-align="x/hi"]'));await idle();assert.match(await said('主控 R2'),/離邊 3 mm/);
await card('主控 R2').locator('[data-key="base/x"]').selectOption('mid|board-drive|mid');await p.waitForTimeout(600);await card('主控 R2').locator('[data-key="dist/x"]').fill('0');await card('主控 R2').locator('[data-key="dist/x"]').blur();await idle();assert.match(await said('主控 R2'),/前後中心離「底盤板 DRIVE」前後中心/);assert.equal((await place('board-r2')).x,12.1);
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  if(!mobile){   // 組立的機構、排空間視窗與拖曳輔助線
   await p.evaluate(()=>localStorage.clear());await p.goto('about:blank');await p.goto(base+'/blocks.html');await p.locator('#stagePanel .sg-go').waitFor();await hit('#stagePanel .sg-go');await hit('[data-module=four-wheel-box-chassis]');await idle();
   await hit('#stageNav [data-step="1"]');await hit('.sg-add summary');await hit('[data-add=arm]');await p.waitForTimeout(400);await hit('#stagePanel [data-module=swap-tool-arm]');await idle();
   await hit('#stageNav [data-step="3"]');await p.waitForTimeout(500);const row=card();await hit('.sg-row[data-fn=arm] button');if(!await p.locator('.sg-fine').evaluate(d=>d.open))await hit('.sg-fine summary');await row.locator('[data-align="y/hi"]').waitFor();await tap(row.locator('[data-align="y/hi"]'));await idle();assert.match(await row.locator('[data-said]').innerText(),/貼左|離邊/);await shot('arm');
   await tap(row.getByRole('button',{name:/上視圖/}));const handle=p.locator('.space [data-dimension-handle]').first();await handle.waitFor();await p.waitForTimeout(800);const b=await handle.locator('circle').nth(1).boundingBox(),k=await p.locator('.space svg').first().evaluate(s=>s.getScreenCTM().a),y=Number(await p.locator('[data-sp$="/y"]').first().inputValue()),cx=b.x+b.width/2,cy=b.y+b.height/2;
   await p.mouse.move(cx,cy);await p.mouse.down();await p.mouse.move(cx+3*k,cy+4,{steps:2});await p.mouse.move(cx+3*k,cy+(y+2)*k,{steps:4});await p.waitForTimeout(200);assert.ok(await p.locator('.space .sp-guide').count()>=2,'有輔助線');await shot('drag');await p.mouse.up();await p.waitForTimeout(400);assert.equal(await p.locator('[data-sp$="/y"]').first().inputValue(),'0','吸到正中');
   await tap(p.locator('.space .sp-align button',{hasText:'貼右'}).first());await p.waitForTimeout(400);assert.ok(Number(await p.locator('[data-sp$="/y"]').first().inputValue())<0);
  }
  assert.deepEqual(errors,[]);console.log('PASS',width);await p.close();
 }
 await browser.close();
})().catch(e=>{console.error(e);process.exit(1);});

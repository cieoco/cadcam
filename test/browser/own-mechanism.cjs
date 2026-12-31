/** 自己設計一支手臂：全程照畫面提示做，不放大、不進選單，從放板到裝上車、模擬、復原、重開、輸出。環境變數同 my-robot.cjs。 */
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright'),assert=require('node:assert/strict'),{place}=require('./_place.cjs');
const base=process.env.TEST_URL||'http://127.0.0.1:8000',shots=process.env.SHOT_DIR;
(async()=>{
 const browser=await chromium.launch(process.env.CHROMIUM?{args:['--use-gl=swiftshader']}:{channel:'msedge'});
 for(const width of (process.env.WIDTHS||'1320,390').split(',').map(Number)){
  const mobile=width<700,page=await browser.newPage({viewport:{width,height:mobile?844:900},hasTouch:mobile,isMobile:mobile}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(60000);
  const hit=s=>mobile?page.locator(s).first().tap():page.locator(s).first().click(),shot=n=>shots?page.screenshot({path:`${shots}/own-${n}-${width}.png`}):0;
  const idle=async()=>{await page.waitForTimeout(300);await page.locator('#stagePanel:not(.mr-busy)').waitFor();await page.waitForTimeout(500);};
  const now=()=>page.locator('#creationTitle').innerText(),next=()=>page.locator('#creationGo').innerText();
  const act=async()=>{if(!await page.locator('#creationGo').isVisible()){await hit('.mobile-tab[data-tab="build"]');await page.waitForTimeout(400);}await hit('#creationGo');await page.waitForTimeout(700);};
  const parts=()=>page.evaluate(async()=>{const {S}=await import('/js/blocks/state.js'),{pointCoords}=await import('/js/blocks/model.js'),V=await import('/js/blocks/view.js'),m=document.querySelector('#stageSvg').getScreenCTM(),mine=S.comps.filter(c=>c.standardBlank&&(!c.moduleId||c.moduleId===S.designFocus)),pc=pointCoords(mine),at=id=>{const p=pc[id],q=new DOMPoint(V.TX(p.x),V.TY(p.y)).matrixTransform(m);return {id,x:q.x,y:q.y,wx:p.x,wy:p.y};};return mine.map(c=>({id:c.id,type:c.type,name:c.name,fixed:c.p1.type,motor:c.p1.physicalMotor||c.physicalMotor,ends:[c.p1.id,c.p2.id].map(at),holes:(c.holes||[]).map(h=>at(h.id))}));});
  const tap=async p=>{if(mobile)await page.touchscreen.tap(p.x,p.y);else{await page.mouse.move(p.x,p.y);await page.mouse.click(p.x,p.y);}await page.waitForTimeout(700);};
  await page.goto(base+'/blocks.html');await page.locator('#stagePanel .sg-go').waitFor();await hit('#stagePanel .sg-go');await hit('[data-module=four-wheel-box-chassis]');await idle();await place(page);await idle();
  await hit('#stageNav [data-step="1"]');await hit('.sg-add summary');await hit('[data-add=arm]');await page.waitForTimeout(400);
  await page.getByRole('button',{name:'＋ 自己畫一個'}).click();await page.waitForFunction(()=>document.body.dataset.mode!=='bench');await page.waitForTimeout(800);
  // 放板、放桿：按「放到畫布」就放好；第二件不疊在第一件上
  for(const n of [1,2]){await act();if(mobile){await hit('[data-blank-place]');await page.waitForTimeout(400);const q=await page.evaluate(async()=>{const {S}=await import('/js/blocks/state.js'),V=await import('/js/blocks/view.js'),o=S.standardBlankDraft.origin,m=document.querySelector('#stageSvg').getScreenCTM(),p=new DOMPoint(V.TX(o.x+4),V.TY(o.y)).matrixTransform(m);return {x:p.x,y:p.y};});await tap(q);}else await hit('[data-blank-place]');await page.waitForTimeout(600);assert.equal((await parts()).length,n,'放好第 '+n+' 件');}
  let [plate,bar]=await parts();assert.equal(plate.type,'triangle');assert.ok(!bar.ends.some(e=>[...plate.ends,...plate.holes].some(h=>Math.hypot(h.wx-e.wx,h.wy-e.wy)<4)),'桿子沒有疊在板子的孔上');
  // 點板子中間（孔與孔之間）選得到整片板
  if(!mobile){const a=plate.holes[20],b=plate.holes[21];await tap({x:(a.x+b.x)/2,y:a.y+Math.abs(b.x-a.x)/2});assert.equal(await page.evaluate(async()=>(await import('/js/blocks/state.js')).S.selectedTriangleId),plate.id,'預設大小就選得到整片板');}
  assert.equal(await now(),'把兩件接起來');await act();[plate,bar]=await parts();const mid=plate.holes.reduce((m,h)=>{const cx=plate.holes.reduce((s,q)=>s+q.wx,0)/plate.holes.length,cy=plate.holes.reduce((s,q)=>s+q.wy,0)/plate.holes.length,d=q=>Math.hypot(q.wx-cx,q.wy-cy);return d(h)<d(m)?h:m;});
  await tap(bar.ends[0]);await tap(mid);await shot('pin');
  assert.equal(await now(),'決定哪一片不動');assert.match(await next(),/矩形板材/,'直接建議最大的那片板');await act();assert.equal((await parts()).find(p=>p.type==='triangle').fixed,'fixed');
  assert.equal(await next(),'裝舵機');await act();[plate,bar]=await parts();await tap(bar.ends[0]);await shot('servo');
  const panel=page.locator('#motorInstallation');assert.match(await panel.innerText(),/帶動「孔格桿件」[\s\S]*外殼固定在「矩形板材」/,'先建議怎麼裝');const ok=panel.getByRole('button',{name:'確認安裝'});assert.ok(await ok.isEnabled(),'建議的裝法放得下');mobile?await ok.tap():await ok.click();await page.waitForTimeout(1200);
  assert.ok((await parts()).find(p=>p.type==='bar').motor,'桿子有動力');assert.equal(await now(),'看它怎麼動');await shot('done');
  await hit('#stageDraw .sg-go');await page.waitForFunction(()=>document.body.dataset.mode==='bench');await idle();assert.equal(await page.locator('#motorInstallationCanvas').count(),0,'平面圖沒有留在 3D 上');
  await place(page);await idle();const slot=()=>page.evaluate(async()=>{const {S}=await import('/js/blocks/state.js'),id=S.topo.robot.slots.arm.at(-1),m=S.modules.find(m=>m.id===id);return {mount:!!m?.mount,n:S.modules.length,undo:S.undoStack.length};});
  const made=await slot();assert.ok(made.mount,'自己設計的手臂裝上車了 '+await page.locator('#stagePanel').innerText());await shot('car');
  await page.waitForTimeout(1500);await page.reload();await page.locator('#stagePanel .sg-go').waitFor();await page.waitForTimeout(2500);assert.ok((await slot()).mount,'重開後還在車上');
  assert.deepEqual(errors,[]);console.log('PASS',width);await page.close();
 }
 await browser.close();
})().catch(e=>{console.error(e);process.exit(1);});

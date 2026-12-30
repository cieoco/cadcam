/** 引用的機構改尺寸：卡片裡改數字、3D 先看、套用才改並重新裝車、看得到和原範例差在哪、回得去、一次復原；逐件改壞會警告。環境變數同 my-robot.cjs。 */
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const {place:place1}=require('./_place.cjs');
const base=process.env.TEST_URL||'http://127.0.0.1:8000',shots=process.env.SHOT_DIR;
(async()=>{
 const browser=await chromium.launch(process.env.CHROMIUM?{args:['--use-gl=swiftshader']}:{channel:'msedge'});
 for(const width of (process.env.WIDTH?[Number(process.env.WIDTH)]:[1320,390])){
  const mobile=width<700,p=await browser.newPage({viewport:{width,height:mobile?844:900},hasTouch:mobile,isMobile:mobile}),errors=[];p.setDefaultTimeout(60000);p.on('pageerror',e=>errors.push(e.message));
  const hit=async s=>{const l=p.locator(s).first();mobile?await l.tap():await l.click();},idle=async()=>{await p.waitForTimeout(700);await p.locator('#stagePanel:not(.mr-busy)').waitFor();await p.waitForTimeout(1200);await place1(p);},shot=n=>shots?p.screenshot({path:`${shots}/resize-${n}-${width}.png`}):0;
  const add=async(fn,id)=>{await hit('#stageNav [data-step="1"]');await hit('.sg-add summary');await hit(`[data-add=${fn}]`);await p.waitForTimeout(400);await hit(`#stagePanel [data-module=${id}]`);await idle();};
  const state=()=>p.evaluate(async()=>{const {S}=await import('/js/blocks/state.js'),{groupsOf}=await import('/js/blocks/my-robot.js'),g=groupsOf(S.modules,S.topo.robot,'arm')[0],bar=S.comps.find(c=>c.name==='下連桿（平行）'),up=S.comps.find(c=>c.name==='上連桿（主動）'),claw=groupsOf(S.modules,S.topo.robot,'gripper')[0];return {len:S.topo.params[bar.lenParam],up:S.topo.params[up.gParam],on:!!S.modules.find(m=>m.id===g.root).mount,claw:g.ids.includes(S.modules.find(m=>m.id===claw?.root)?.mount?.to?.module),undo:S.undoStack.length};});
  const set=async(id,v)=>{const i=p.locator(`[data-key="size/${id}"]`);await i.fill(String(v));await i.blur();};
  await p.goto(base+'/blocks.html');await p.locator('#stagePanel .sg-go').waitFor();await hit('#stagePanel .sg-go');await hit('[data-module=four-wheel-box-chassis]');await idle();await add('arm','parallel-arm');await add('gripper','fused-gear-gripper');
  await hit('#stageNav [data-step="3"]');await p.waitForTimeout(800);await hit('.sg-row[data-fn=arm] button');const s0=await state();assert.deepEqual([s0.len,s0.on,s0.claw],[136,true,true]);
  await hit('.sg-acts [data-act=edit]');await p.locator('.sg-size .sz-field').first().waitFor();await p.waitForFunction(()=>/往前伸 \d+/.test(document.querySelector('.sz-facts')?.innerText||''));assert.equal(await p.locator('[data-size=apply]').isDisabled(),true,'沒改就不能套用');
  await set('link',168);await p.waitForFunction(()=>/往前伸 \d+ → \d+/.test(document.querySelector('.sz-facts').innerText));const facts=await p.locator('.sz-facts').innerText();assert.match(facts,/約變成 81%/);assert.match(facts,/一直保持水平/);assert.deepEqual(await state(),s0,'先看，還沒改');await p.waitForTimeout(500);await shot('look');
  await p.locator('.sz-facts').scrollIntoViewIfNeeded();await hit('[data-size=apply]');await idle();let s=await state();assert.deepEqual([s.len,s.up,s.on,s.claw,s.undo],[168,152,true,true,s0.undo+1],JSON.stringify(s));
  await p.waitForFunction(()=>/和原範例不同：臂長 136 → 168 mm/.test(document.querySelector('.sg-sel').innerText));await shot('done');
  // 回到原尺寸
  await hit('.sg-acts [data-act=edit]');await p.locator('[data-size=base]:not([disabled])').waitFor();await hit('[data-size=base]');await p.waitForFunction(()=>!document.querySelector('[data-size=apply]').disabled);await hit('[data-size=apply]');await idle();s=await state();assert.equal(s.len,136);await p.evaluate(()=>window.blocks.undo());await p.waitForTimeout(1200);assert.equal((await state()).len,168,'一次復原');
  // 取消不改
  await hit('.sg-row[data-fn=arm] button');await hit('.sg-acts [data-act=edit]');await p.locator('.sg-size .sz-field').first().waitFor();await set('up',152);await p.waitForTimeout(1500);await hit('[data-size=cancel]');assert.equal(await p.locator('.sg-size').count(),0);assert.equal((await state()).len,168);
  // 逐件改壞：回到組立會重新裝好並警告
  await hit('.sg-acts [data-act=edit]');await p.locator('.sg-size [data-size=parts]').waitFor();await hit('.sg-size [data-size=parts]');await p.waitForTimeout(1200);assert.equal(await p.evaluate(async()=>(await import('/js/blocks/state.js')).S.mode),'design');
  await p.evaluate(async()=>{const {S}=await import('/js/blocks/state.js'),{planResize}=await import('/js/blocks/resize-plan.js'),c=S.comps.find(c=>c.name==='下連桿（平行）'),q=planResize({comps:S.comps,modules:S.modules,params:S.topo.params,fabrication:S.fabrication},{componentId:c.id,id:'g',raw:200,exact:true,topo:S.topo});window.blocks.pushUndo();S.comps=q.comps;S.modules=q.modules;S.topo.params=q.params;window.blocks.rebuild();window.blocks.draw();});
  await p.evaluate(()=>window.blocks.stage(3));await idle();await hit('.sg-row[data-fn=arm] button');await p.waitForFunction(()=>/上連桿 168 mm、下連桿 200 mm 不等長/.test(document.querySelector('.sg-sel').innerText));await shot('broken');
  await hit('.sg-acts [data-act=edit]');await p.locator('.sg-size').waitFor();assert.match(await p.locator('.sg-size').innerText(),/已逐件改過，不能再整組改/);
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);assert.deepEqual(errors,[]);console.log('PASS',width);await p.close();
 }
 await browser.close();
})().catch(e=>{console.error(e);process.exit(1);});

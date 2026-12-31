/** 手臂換成「平行連桿舉臂」：從舊手臂直接換過來、貼著車頭、夾爪留在末端、模擬不互撞、Blockly 板可裝上。環境變數同 my-robot.cjs。 */
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const {place:place1}=require('./_place.cjs');
const base=process.env.TEST_URL||'http://127.0.0.1:8000',shots=process.env.SHOT_DIR;
(async()=>{
 const browser=await chromium.launch(process.env.CHROMIUM?{args:['--use-gl=swiftshader']}:{channel:'msedge'});
 for(const [width,chassis] of [[1320,'mecanum-chassis'],[390,'four-wheel-box-chassis']]){
  const mobile=width<700,p=await browser.newPage({viewport:{width,height:mobile?844:900},hasTouch:mobile,isMobile:mobile}),errors=[];
  p.setDefaultTimeout(120000);p.on('pageerror',e=>errors.push(e.message));p.on('response',r=>{if(/media\/modules/.test(r.url())&&!r.ok())errors.push('404 '+r.url());});
  const hit=s=>mobile?p.locator(s).first().tap():p.locator(s).first().click(),idle=async()=>{await p.waitForTimeout(700);await p.locator('#stagePanel:not(.mr-busy)').waitFor();await p.waitForTimeout(2000);await place1(p);},shot=n=>shots?p.screenshot({path:`${shots}/parallel-${n}-${width}.png`}):0;
  const add=async(fn,id)=>{await p.evaluate(()=>window.blocks.stage(1));await p.waitForTimeout(600);if(await p.locator(`[data-add=${fn}]`).count()){await hit('.sg-add summary');await hit(`[data-add=${fn}]`);}else await p.evaluate(fn=>window.blocks.stage(2,fn),fn);await p.waitForTimeout(500);await hit(`#stagePanel [data-module=${id}]`);await idle();};
  const read=()=>p.evaluate(async()=>{const {S}=await import('/js/blocks/state.js'),{groupsOf}=await import('/js/blocks/my-robot.js'),r=S.topo.robot,arm=groupsOf(S.modules,r,'arm')[0],claw=groupsOf(S.modules,r,'gripper')[0],to=id=>S.modules.find(m=>m.id===id)?.mount?.to?.module;return {arm:arm?.name,n:groupsOf(S.modules,r,'arm').length,zone:r.space.place[arm?.root]?.zone,on:!!to(arm?.root),claw:arm?.ids.includes(to(claw?.root)),blockly:r.space.place['board-blockly']?.zone};});
  await p.goto(base+'/blocks.html');await p.locator('#stagePanel .sg-go').waitFor();await hit('#stagePanel .sg-go');await hit(`[data-module=${chassis}]`);await idle();
  await add('arm','swap-tool-arm');await add('gripper','fused-gear-gripper');
  await p.evaluate(()=>window.blocks.stage(2,'arm'));await p.waitForTimeout(600);assert.match(await p.locator('#stagePanel .sg-card').first().innerText(),/平行連桿舉臂/,'排在第一個');await shot('pick');
  await hit('#stagePanel [data-module=parallel-arm]');await idle();const r=await read();assert.deepEqual([r.arm,r.n,r.zone,r.on,r.claw],['平行連桿舉臂',1,'front',true,true],JSON.stringify(r));await shot('on');
  await p.evaluate(()=>window.blocks.stage(2,'electronics'));await p.waitForTimeout(800);await hit('[data-kit=three]');await hit('[data-act=boards]');await idle();await hit('.sg-row[data-board=blockly] button');await hit('.sg-fine summary');await p.locator('[data-key="zone/board-blockly"]').selectOption('on:arm');await idle();assert.equal((await read()).blockly,'on');
  await p.evaluate(()=>window.blocks.stage(3));await p.waitForTimeout(1500);const go=p.locator('#stagePanel button',{hasText:'模擬'}).first();mobile?await go.tap():await go.click();await p.locator('#stagePanel',{hasText:/個姿勢/}).waitFor();assert.match(await p.locator('#stagePanel').innerText(),/沒有互撞/);await shot('sim');
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);assert.deepEqual(errors,[]);console.log('PASS',width);await p.close();
 }
 await browser.close();
})().catch(e=>{console.error(e);process.exit(1);});

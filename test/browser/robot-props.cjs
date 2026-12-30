/** 比賽道具：規劃填球與籃子、結果與 3D、換夾爪時的提示、組立只留一行、復原與重開。環境變數同 my-robot.cjs。 */
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const {place:place1}=require('./_place.cjs');
const base=process.env.TEST_URL||'http://127.0.0.1:8000',shots=process.env.SHOT_DIR;
(async()=>{
 const browser=await chromium.launch(process.env.CHROMIUM?{args:['--use-gl=swiftshader']}:{channel:'msedge'});
 for(const width of [1320,390]){
  const mobile=width<700,p=await browser.newPage({viewport:{width,height:mobile?844:900},hasTouch:mobile,isMobile:mobile}),errors=[];p.setDefaultTimeout(60000);p.on('pageerror',e=>errors.push(e.message));
  const hit=s=>mobile?p.locator(s).first().tap():p.locator(s).first().click(),idle=async()=>{await p.waitForTimeout(700);await p.locator('#stagePanel:not(.mr-busy)').waitFor();await p.waitForTimeout(900);await place1(p);},shot=n=>shots?p.screenshot({path:`${shots}/props-${n}-${width}.png`}):0;
  const fill=async(k,v)=>{const i=p.locator(`[data-key="prop/${k}"]`);await i.fill(v);await i.blur();await p.waitForTimeout(300);},kinds=()=>p.locator('.sg-props [data-prop]').evaluateAll(l=>l.map(n=>`${n.dataset.prop}:${n.classList.contains('ok')?1:n.classList.contains('bad')?0:'-'}`).join()),ready=()=>p.waitForFunction(()=>/夾得住|夾不住/.test(document.querySelector('#stagePanel')?.innerText||''));
  const saved=()=>p.evaluate(async()=>(await import('/js/blocks/state.js')).S.topo.robot.props);
  await p.goto(base+'/blocks.html');await p.locator('#stagePanel .sg-go').waitFor();
  // 還沒有車：先說明，不擋
  await fill('ballMm','42');assert.equal(await kinds(),'chassis:-');
  await hit('#stagePanel .sg-go');await hit('[data-module=four-wheel-box-chassis]');await idle();
  for(const [f,m] of [['arm','swap-tool-arm'],['gripper','fused-gear-gripper']]){await hit('#stageNav [data-step="1"]');await hit('.sg-add summary');await hit(`[data-add=${f}]`);await p.waitForTimeout(400);
   if(f==='gripper')assert.match(await p.locator('#stagePanel [data-module=rack-parallel-gripper]').innerText(),/可夾到 66 mm/);
   await hit(`#stagePanel [data-module=${m}]`);await idle();}
  await hit('#stageNav [data-step="1"]');await fill('rimMm','150');await fill('openMm','160');await ready();assert.equal(await kinds(),'grip:1,pick:1,drop:1');await p.waitForTimeout(900);await shot('ok');
  // 反例：籃口太高、球太大
  await fill('rimMm','400');assert.equal(await kinds(),'grip:1,pick:1,drop:0');assert.match(await p.locator('[data-prop=drop]').innerText(),/差 2\d\d mm/);
  await fill('ballMm','120');await ready();assert.equal(await kinds(),'grip:0');assert.match(await p.locator('[data-prop=grip]').innerText(),/雙齒輪蟹爪|蟹爪/);await p.locator('[data-prop=grip]').scrollIntoViewIfNeeded();await shot('big');
  await p.evaluate(()=>window.blocks.stage(2,'gripper'));await p.waitForTimeout(600);assert.match(await p.locator('#stagePanel [data-module=rack-parallel-gripper]').innerText(),/夾不住 120 mm 的球/);
  // 一次復原回到前一個數字
  await p.evaluate(()=>window.blocks.undo());await p.waitForTimeout(500);assert.deepEqual(await saved(),{ballMm:42,rimMm:400,openMm:160});
  await hit('#stageNav [data-step="1"]');await fill('rimMm','150');await hit('#stageNav [data-step="3"]');await p.locator('[data-prop=all]').waitFor();assert.match(await p.locator('[data-prop=all]').innerText(),/夾得住、拿得到、放得進/);
  // 模擬時球跟著夾爪走，不影響互撞檢查與整車尺寸
  await hit('#simBar .sim-go');await p.waitForTimeout(3500);await shot('sim');await p.waitForFunction(()=>/沒有互撞|撞到/.test(document.querySelector('#stagePanel')?.innerText||''),null,{timeout:120000});assert.match(await p.locator('#stagePanel').innerText(),/沒有互撞/);
  await p.waitForTimeout(1500);await p.reload();await p.locator('#stagePanel .sg-body').waitFor();await p.waitForTimeout(2500);assert.deepEqual(await saved(),{ballMm:42,rimMm:150,openMm:160},'重開後還在');
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);assert.deepEqual(errors,[]);console.log('PASS',width);await p.close();
 }
 await browser.close();
})().catch(e=>{console.error(e);process.exit(1);});

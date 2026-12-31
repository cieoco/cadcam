/** 電控：選「三板」整組一起裝上（含 Blockly 與 3 串電源板）；Blockly 板可以增減，放不下會說明而且車子不變。環境變數同 my-robot.cjs。 */
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const {place:place1}=require('./_place.cjs');
const base=process.env.TEST_URL||'http://127.0.0.1:8000',shots=process.env.SHOT_DIR;
(async()=>{
 const browser=await chromium.launch(process.env.CHROMIUM?{args:['--use-gl=swiftshader']}:{channel:'msedge'});
 for(const width of [1320,390]){
  const mobile=width<700,p=await browser.newPage({viewport:{width,height:mobile?844:900},hasTouch:mobile,isMobile:mobile}),errors=[];
  p.setDefaultTimeout(60000);p.on('pageerror',e=>errors.push(e.message));p.on('response',r=>{if(/media\/boards/.test(r.url())&&!r.ok())errors.push('404 '+r.url());});
  const hit=s=>mobile?p.locator(s).first().tap():p.locator(s).first().click(),idle=async()=>{await p.waitForTimeout(700);await p.locator('#stagePanel:not(.mr-busy)').waitFor();await p.waitForTimeout(1200);await place1(p);},shot=n=>shots?p.screenshot({path:`${shots}/blockly-${n}-${width}.png`}):0;
  const boards=()=>p.evaluate(async()=>{const {S}=await import('/js/blocks/state.js');return (S.topo.robot.space.boards||[]).map(b=>b.id).join();});
  await p.goto(base+'/blocks.html');await p.locator('#stagePanel .sg-go').waitFor();await hit('#stagePanel .sg-go');await hit('[data-module=mecanum-chassis]');await idle();
  await p.evaluate(()=>window.blocks.stage(2,'electronics'));await p.waitForTimeout(800);
  await hit('[data-kit=three]');await hit('[data-act=boards]');await idle();assert.equal(await boards(),'r2,drive,blockly,battery-3s','選三板就整組裝上');await shot('three');
  for(const n of [2,3]){await hit('[data-blockly=more]');await p.waitForFunction(n=>document.querySelector('.sg-count b')?.innerText.includes(`${n} 塊`),n);await idle();assert.match(await p.locator('.sg-count b').innerText(),new RegExp(`${n} 塊`));}
  assert.equal(await boards(),'r2,drive,blockly,blockly-2,blockly-3,battery-3s');assert.match(await p.locator('#stagePanel').innerText(),/第 3 塊 0x38/);await shot('many');
  await p.locator('.sg-row[data-board=blockly-2] button').click();await p.waitForTimeout(1500);const face=p.locator('.sg-face[data-board=blockly-2]');await face.locator('summary').scrollIntoViewIfNeeded();mobile?await face.locator('summary').tap():await face.locator('summary').click();await face.locator('ol li').first().waitFor();await p.waitForTimeout(900);await shot('face');mobile?await face.locator('summary').tap():await face.locator('summary').click();await p.waitForTimeout(500);
  await hit('[data-blockly=more]');await p.locator('[data-said]').waitFor();await idle();assert.match(await p.locator('[data-said]').innerText(),/放不下 4 塊.*維持 3 塊/);assert.equal(await boards(),'r2,drive,blockly,blockly-2,blockly-3,battery-3s','放不下時不變');await shot('full');
  await hit('[data-blockly=less]');await idle();assert.equal(await boards(),'r2,drive,blockly,blockly-2,battery-3s');await p.evaluate(()=>window.blocks.undo());await p.waitForTimeout(900);assert.equal(await boards(),'r2,drive,blockly,blockly-2,blockly-3,battery-3s','一次復原');
  await hit('[data-battery=battery-2s]');await idle();await hit('[data-kit=two]');await hit('[data-act=boards]');await idle();assert.equal(await boards(),'host-direct,blockly,battery-2s','換二板：一塊 Blockly，選過的電池不換');assert.equal(await p.locator('[data-blockly=more]').isDisabled(),true);
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);assert.deepEqual(errors,[]);console.log('PASS',width);await p.close();
 }
 await browser.close();
})().catch(e=>{console.error(e);process.exit(1);});

/** 電控：Blockly 板裝到手臂上（鎖在它自己的板）、移動手臂時一起走、換位置與方向、車體滿了自動改裝到機構、拿掉手臂時回車體。環境變數同 my-robot.cjs。 */
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const {place:place1}=require('./_place.cjs');
const base=process.env.TEST_URL||'http://127.0.0.1:8000',shots=process.env.SHOT_DIR;
(async()=>{
 const browser=await chromium.launch(process.env.CHROMIUM?{args:['--use-gl=swiftshader']}:{channel:'msedge'});
 for(const width of [1320,390]){
  const mobile=width<700,p=await browser.newPage({viewport:{width,height:mobile?844:900},hasTouch:mobile,isMobile:mobile}),errors=[];
  p.setDefaultTimeout(60000);p.on('pageerror',e=>errors.push(e.message));
  const hit=s=>mobile?p.locator(s).first().tap():p.locator(s).first().click(),idle=async()=>{await p.waitForTimeout(700);await p.locator('#stagePanel:not(.mr-busy)').waitFor();await p.waitForTimeout(2500);await place1(p);},shot=n=>shots?p.screenshot({path:`${shots}/carry-${n}-${width}.png`}):0;
  const read=id=>p.evaluate(async id=>{const {S}=await import('/js/blocks/state.js'),b=(S.topo.robot.space.boards||[]).find(q=>q.id===id),c=b&&S.comps.find(q=>q.id===b.part),own=c&&Object.entries(S.topo.robot.slots).find(([,v])=>v.includes(c.moduleId))?.[0];return b?{own:own||'electronics',on:S.topo.robot.space.place['board-'+id].zone,a:S.topo.robot.space.place['board-'+id].a,turn:S.topo.robot.space.place['board-'+id].turn}:null;},id);
  const at=id=>p.evaluate(id=>{const b=(window.__model3d?.()||{brackets:[]}).brackets.find(q=>q.board===id);return b?.center||null;},id);
  await p.goto(base+'/blocks.html');await p.locator('#stagePanel .sg-go').waitFor();await hit('#stagePanel .sg-go');await hit('[data-module=mecanum-chassis]');await idle();
  await p.evaluate(()=>window.blocks.stage(1));await p.waitForTimeout(600);await hit('.sg-add summary');await hit('[data-add=arm]');await p.waitForTimeout(500);await hit('#stagePanel [data-module=geared-lift-arm]');await idle();
  await p.evaluate(()=>window.blocks.stage(2,'electronics'));await p.waitForTimeout(800);await hit('[data-kit=three]');await hit('[data-act=boards]');await idle();
  const board=async id=>{await hit(`.sg-row[data-board=${id}] button`);await p.waitForTimeout(300);if(!await p.locator('.sg-fine').evaluate(d=>d.open))await hit('.sg-fine summary');await p.waitForTimeout(300);};await board('blockly');const zone=p.locator('[data-key="zone/board-blockly"]');await zone.waitFor();assert.ok((await zone.locator('option').allInnerTexts()).some(t=>/手臂/.test(t)),'位置可以選手臂');
  await zone.selectOption('on:arm');await idle();let b=await read('blockly');assert.deepEqual([b.own,b.on],['arm','on'],'鎖在手臂自己的板上');
  await p.locator('[data-carried=blockly]').scrollIntoViewIfNeeded();assert.match(await p.locator('[data-carried=blockly]').innerText(),/一起走/);await shot('arm');
  assert.match(await p.locator('#stagePanel').innerText(),/只要從車體拉 I²C 和電源線過去/);
  const was=b.a,a=p.locator('[data-key="a/board-blockly"]');await a.fill(String((was+1)*8));await a.press('Enter');await idle();b=await read('blockly');assert.equal(b.a,was+1,'照輸入的方向移一格');assert.match(await p.locator('[data-carried=blockly] [data-said]').innerText(),/最近能鎖的孔位/);
  await p.locator('[data-carried=blockly] button[aria-label$="轉 90°"]').click();await idle();const c=await read('blockly');assert.ok(c.turn!==b.turn||await p.locator('[data-carried=blockly] [data-said]').count(),'轉方向，或說明不能轉');
  await p.locator('[data-carried=blockly] button[aria-label$="回預設位置"]').click();await idle();assert.equal((await read('blockly')).a,was);
  // 再加：車體放得下就放車體，滿了改裝到機構
  for(let n=2;n<=3;n++){await hit('[data-blockly=more]');await idle();}
  assert.equal((await read('blockly')).own,'arm');assert.ok(await read('blockly-2'),'第 2 塊放得下');await shot('more');
  // 拿掉手臂：板子回車體；一次復原
  await p.evaluate(()=>window.blocks.stage(2,'arm'));await p.waitForTimeout(600);await p.locator('.sg-sel [data-act=drop]').click();await p.waitForTimeout(6000);b=await read('blockly');assert.ok(b&&b.on!=='on','回到車體：'+JSON.stringify(b));
  await p.evaluate(()=>window.blocks.undo());await p.waitForTimeout(1500);assert.equal((await read('blockly')).own,'arm','復原');
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);assert.deepEqual(errors,[]);console.log('PASS',width);await p.close();
 }
 await browser.close();
})().catch(e=>{console.error(e);process.exit(1);});

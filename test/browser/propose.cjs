/** 先建議、確認才放下：選了機構先看到半透明的預覽，沒按「放這裡」就不會裝上；能轉方向、能點別的面、能先放旁邊再回來；放入到裝上是一次復原。環境變數同 my-robot.cjs。 */
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const base=process.env.TEST_URL||'http://127.0.0.1:8000',shots=process.env.SHOT_DIR;
(async()=>{
 const browser=await chromium.launch(process.env.CHROMIUM?{args:['--use-gl=swiftshader']}:{channel:'msedge'});
 for(const width of (process.env.WIDTH?[Number(process.env.WIDTH)]:[1320,390])){
  const mobile=width<700,p=await browser.newPage({viewport:{width,height:mobile?844:900},hasTouch:mobile,isMobile:mobile}),errors=[];p.setDefaultTimeout(60000);p.on('pageerror',e=>errors.push(e.message));
  const hit=async s=>{const l=p.locator(s).first();mobile?await l.tap():await l.click();},idle=async()=>{await p.waitForTimeout(700);await p.locator('#stagePanel:not(.mr-busy)').waitFor();await p.waitForTimeout(1200);},shot=n=>shots?p.screenshot({path:`${shots}/propose-${n}-${width}.png`}):0,bar=()=>p.locator('#pickBar span').innerText();
  const arm=()=>p.evaluate(async()=>{const {S}=await import('/js/blocks/state.js'),{groupsOf}=await import('/js/blocks/my-robot.js');const g=groupsOf(S.modules,S.topo.robot,'arm')[0];if(!g)return null;const m=S.modules.find(m=>m.id===g.root);return {on:!!m.mount,place:S.topo.robot.space?.place?.[g.root]||null,undo:S.undoStack.length};});
  const wait=re=>p.waitForFunction(t=>new RegExp(t).test(document.querySelector('#pickBar span')?.innerText||''),re.source);
  await p.goto(base+'/blocks.html');await p.locator('#stagePanel .sg-go').waitFor();await hit('#stagePanel .sg-go');await hit('[data-module=four-wheel-chassis]');await idle();
  await hit('#stageNav [data-step="1"]');await hit('.sg-add summary');await hit('[data-add=arm]');await p.waitForTimeout(400);const n0=await p.evaluate(async()=>(await import('/js/blocks/state.js')).S.undoStack.length);
  await hit('#stagePanel [data-module=vex-iq-armbot-sixbar-arm]');await idle();await wait(/建議放在頂板，朝車頭/);let a=await arm();assert.equal(a.on,false,'還沒確認就不裝上');assert.equal(a.place.wait,true);await p.waitForTimeout(1500);await shot('ask');
  assert.equal(await p.locator('#pickBar .go').isVisible(),true);assert.equal(await p.locator('#stagePanel .sg-go').innerText(),'放這裡','左邊的主要按鈕也是同一件事');
  if(!mobile){const v=await p.locator('#view3d').boundingBox();let seen=0;for(const f of [.25,.35,.45,.55])for(const g of [.35,.5,.65]){await p.mouse.move(v.x+v.width*f,v.y+v.height*g);await p.waitForTimeout(200);if(/^(放到|對齊|不能)/.test(await bar()))seen++;assert.equal(await p.locator('#pickBar .go').isVisible(),true,'滑到別處時「放這裡」還在');}assert.ok(seen>0);await p.mouse.move(5,300);await wait(/建議放在頂板/);}
  // 轉方向：先看，還沒放
  await hit('#pickBar .spin');await wait(/放到頂板，朝左邊|不能放到頂板/);await hit('#pickBar .spin');await wait(/放到頂板，朝車尾/);await p.waitForTimeout(500);await shot('turn');assert.equal((await arm()).on,false);
  // 先放旁邊，再回來
  await hit('#pickBar .stop');await p.waitForTimeout(800);assert.match(await p.locator('.sg-row[data-fn=arm]').innerText(),mobile?/手臂/:/還沒裝上|已裝/);assert.equal((await arm()).on,false);assert.match(await p.locator('#stagePanel .sg-go').innerText(),/把「.+」裝上/);
  await hit('#stagePanel .sg-go');await wait(/建議放在頂板/);await p.waitForTimeout(600);
  await hit('#pickBar .spin');await hit('#pickBar .spin');await wait(/放到頂板，朝車尾/);await hit('#pickBar .go');await idle();a=await arm();assert.equal(a.on,true,'按了才裝上');assert.equal(a.place.turn,2);assert.equal(a.place.wait,undefined);await shot('placed');
  await hit('.sg-fine summary');await p.locator('[data-key="pos/turn"]').selectOption('0');await idle();assert.equal((await arm()).place.turn,0,'精確調整也能改朝向');
  // 照建議放：放入到裝上一次復原
  for(let i=0;i<4&&await arm();i++){await p.evaluate(()=>window.blocks.undo());await p.waitForTimeout(900);}
  assert.equal(await arm(),null);await hit('.sg-row[data-fn=arm] button');await p.evaluate(()=>window.blocks.stage(2,'arm'));await p.waitForTimeout(500);await hit('#stagePanel [data-module=swap-tool-arm]');await idle();await wait(/建議放在頂板/);await p.waitForTimeout(500);await hit('#stagePanel .sg-go');await idle();a=await arm();assert.equal(a.on,true);const n1=a.undo;await p.evaluate(()=>window.blocks.undo());await p.waitForTimeout(900);assert.equal(await arm(),null,'一次復原就回到放入之前');
  // 自己挑：點頂板上的別處
  await p.evaluate(()=>window.blocks.stage(2,'arm'));await p.waitForTimeout(500);await hit('#stagePanel [data-module=swap-tool-arm]');await idle();await wait(/建議放在/);await p.waitForFunction(()=>document.querySelector('#pickLines [data-face=plate-top]'));await p.waitForTimeout(800);
  const spot=(u,v)=>p.evaluate(([u,v])=>{const h=document.getElementById('view3d').getBoundingClientRect(),q=document.querySelector('#pickLines [data-face=plate-top]').getAttribute('d').match(/-?[\d.]+/g).map(Number),m=k=>(q[k]*(1-u)+q[2+k]*u)*(1-v)+(q[6+k]*(1-u)+q[4+k]*u)*v;return [h.x+m(0),h.y+m(1)];},[u,v]);
  let picked=false;for(const [u,v] of [[.12,.3],[.2,.7],[.85,.3],[.85,.75],[.3,.2]]){const q=await spot(u,v);if(mobile)await p.touchscreen.tap(...q);else await p.mouse.move(...q);await p.waitForTimeout(500);if(!/^放到頂板/.test(await bar()))continue;await shot('pick');if(mobile)await hit('#pickBar .go');else await p.mouse.click(...q);await idle();picked=true;break;}
  assert.ok(picked,'可以自己點位置');a=await arm();assert.equal(a.on,true);assert.ok(a.place.x!==0||a.place.y!==0,JSON.stringify(a.place));
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);assert.deepEqual(errors,[]);console.log('PASS',width);await p.close();
 }
 await browser.close();
})().catch(e=>{console.error(e);process.exit(1);});

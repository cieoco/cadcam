/** 電控的實際板面：卡片與 3D 用真的板圖、打開「看板面與接頭」有編號、3D 轉到正面、關掉回整車。環境變數同 my-robot.cjs。 */
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const {place:place1}=require('./_place.cjs');
const base=process.env.TEST_URL||'http://127.0.0.1:8000',shots=process.env.SHOT_DIR;
(async()=>{
 const browser=await chromium.launch(process.env.CHROMIUM?{args:['--use-gl=swiftshader']}:{channel:'msedge'});
 for(const [width,chassis,battery,ids] of [[1320,'four-wheel-box-chassis','2 串完整版',['blockly','battery-2s']],[390,'mecanum-chassis','3 串完整版',['r2','drive','battery-3s']]]){
  const mobile=width<700,p=await browser.newPage({viewport:{width,height:mobile?844:900},hasTouch:mobile,isMobile:mobile}),errors=[],got=new Set();
  p.setDefaultTimeout(60000);p.on('pageerror',e=>errors.push(e.message));p.on('response',r=>{const m=/media\/boards\/(.+)\.webp/.exec(r.url());if(m)r.ok()?got.add(m[1]):errors.push('404 '+m[1]);});
  const hit=s=>mobile?p.locator(s).first().tap():p.locator(s).first().click(),idle=async()=>{await p.waitForTimeout(700);await p.locator('#stagePanel:not(.mr-busy)').waitFor();await p.waitForTimeout(900);await place1(p);},shot=n=>shots?p.screenshot({path:`${shots}/board-${n}-${width}.png`}):0;
  await p.goto(base+'/blocks.html');await p.locator('#stagePanel .sg-go').waitFor();await hit('#stagePanel .sg-go');await hit(`[data-module=${chassis}]`);await idle();
  if(!mobile){await hit('#stageNav [data-step="1"]');await hit('.sg-add summary');await hit('[data-add=arm]');await p.waitForTimeout(400);await hit('#stagePanel [data-module=swap-tool-arm]');await idle();}   // 有手臂才需要 Blockly 板
  await p.evaluate(()=>window.blocks.stage(2,'electronics'));await p.waitForTimeout(800);
  for(const t of [mobile?'三板':'二板',battery]){const c=p.locator('#stagePanel .sg-card',{hasText:t}).first();mobile?await c.tap():await c.click();if(/板$/.test(t))await hit('[data-act=boards]');await idle();}
  assert.ok(await p.locator('.sg-card image').count()>=8,'卡片是真的板圖');await p.waitForTimeout(1200);await shot('all');
  const pose=()=>p.evaluate(async()=>{const {S}=await import('/js/blocks/state.js');return S.topo.robot.space.boards.map(b=>b.id);});
  const placed=await pose(),open=ids.filter(id=>placed.includes(id));assert.ok(open.length>=2,'板子都放進車體：'+placed.join());
  for(const id of open){const row=p.locator(`.sg-row[data-board=${id}] button`);mobile?await row.tap():await row.click();await p.waitForTimeout(400);const s=p.locator(`.sg-face[data-board=${id}] summary`);mobile?await s.tap():await s.click();await p.locator(`.sg-face[data-board=${id}] ol li`).first().waitFor();await p.waitForTimeout(1200);
   assert.equal(await p.locator('.sg-face[open]').count(),1,'一次只開一塊');assert.equal(await p.locator(`.sg-face[data-board=${id}] circle`).count(),await p.locator(`.sg-face[data-board=${id}] li`).count());assert.equal(await p.locator('.board-tag').count(),0,'看板面時收起標籤');assert.ok(got.has(id)&&got.has(id+'-back'),'3D 載入正反面');await shot(id);}
  const last=p.locator(`.sg-face[data-board=${open.at(-1)}] summary`);mobile?await last.tap():await last.click();await p.waitForTimeout(900);assert.ok(await p.locator('.board-tag').count()>=2,'關掉後標籤回來');
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);assert.deepEqual(errors,[]);console.log('PASS',width,open.join());await p.close();
 }
 await browser.close();
})().catch(e=>{console.error(e);process.exit(1);});

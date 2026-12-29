/** 「CNC 加工」：製作步驟開啟 → 切不了先擋下 → 找小刀 → 看刀路 → 下載 G-code。環境變數同 my-robot.cjs。 */
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict'),fs=require('node:fs');
const base=process.env.TEST_URL||'http://127.0.0.1:8000',shots=process.env.SHOT_DIR;
(async()=>{
 const browser=await chromium.launch(process.env.CHROMIUM?{args:['--use-gl=swiftshader']}:{channel:'msedge'});
 for(const width of [1320,390]){
  const mobile=width<700,p=await browser.newPage({viewport:{width,height:mobile?844:900},hasTouch:mobile,isMobile:mobile,acceptDownloads:true}),errors=[];
  p.setDefaultTimeout(120000);p.on('pageerror',e=>errors.push(e.message));const shot=n=>shots?p.screenshot({path:`${shots}/cnc-${n}-${width}.png`}):0,hit=l=>mobile?l.tap():l.click();
  await p.goto(base+'/blocks.html');await p.locator('#stagePanel .sg-go').waitFor();await hit(p.locator('#stagePanel .sg-go'));await hit(p.locator('[data-module=four-wheel-box-chassis]').first());await p.waitForTimeout(700);await p.locator('#stagePanel:not(.mr-busy)').waitFor();await p.waitForTimeout(2500);
  await p.evaluate(()=>window.blocks.stage(4));await p.waitForTimeout(800);await shot('stage');await hit(p.getByRole('button',{name:'CNC 加工（G-code）…'}));
  const d=p.locator('#cncDialog');await d.locator('.bad').waitFor();assert.equal(await d.locator('.cn-go').count(),0,'切不了就沒有下載鈕');await shot('blocked');
  await hit(d.getByRole('button',{name:'幫我找合適的小刀'}));await d.locator('.ok').waitFor();assert.ok(Number(await d.getByLabel('小刀刀徑（0＝不用）').inputValue())>0);const n=await d.locator('.cn-go').count();assert.ok(n>=2);await shot('ready');
  const [got]=await Promise.all([p.waitForEvent('download'),hit(d.locator('.cn-go').first())]);const nc=fs.readFileSync(await got.path(),'utf8');assert.match(got.suggestedFilename(),/^sheet1-1-T[\d.]+mm\.nc$/);assert.match(nc,/G21[\s\S]*G90[\s\S]*M3 S10000[\s\S]*M5\r\nM2/);assert.doesNotMatch(nc,/NaN/);
  await d.getByLabel('控制器').selectOption('mach3');await p.waitForTimeout(1500);const [m3]=await Promise.all([p.waitForEvent('download'),hit(d.locator('.cn-go').last())]);assert.match(fs.readFileSync(await m3.path(),'utf8'),/MACH3[\s\S]*M30/);
  await d.getByLabel('主刀刀徑（mm）').fill('');await d.locator('.bad').waitFor();assert.equal(await d.locator('.cn-go').count(),0,'刀徑空白要擋下');await d.getByLabel('主刀刀徑（mm）').fill('3.175');await d.locator('.ok').waitFor();
  assert.equal(await p.evaluate(()=>{const q=document.querySelector('#cncDialog');return q.scrollWidth>q.clientWidth||[...q.querySelectorAll('button')].some(b=>b.scrollWidth>b.clientWidth+1);}),false);
  await hit(d.getByRole('button',{name:'關閉'}));assert.equal(await d.count(),0);assert.deepEqual(errors,[]);console.log('PASS',width);await p.close();
 }
 await browser.close();
})().catch(e=>{console.error(e);process.exit(1);});

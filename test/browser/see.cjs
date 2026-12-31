/** 變透明：選到的車體或機構一鍵變透明、點得到後面的零件、不存進作品、全部恢復。環境變數同 my-robot.cjs。 */
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const {place:place1}=require('./_place.cjs');
const base=process.env.TEST_URL||'http://127.0.0.1:8000',shots=process.env.SHOT_DIR;
(async()=>{
 const browser=await chromium.launch(process.env.CHROMIUM?{args:['--use-gl=swiftshader']}:{channel:'msedge'});
 for(const width of (process.env.WIDTH?[Number(process.env.WIDTH)]:[1320,390])){
  const mobile=width<700,p=await browser.newPage({viewport:{width,height:mobile?844:900},hasTouch:mobile,isMobile:mobile}),errors=[];p.setDefaultTimeout(60000);p.on('pageerror',e=>errors.push(e.message));
  const hit=async s=>{const l=p.locator(s).first();mobile?await l.tap():await l.click();},idle=async()=>{await p.waitForTimeout(700);await p.locator('#stagePanel:not(.mr-busy)').waitFor();await p.waitForTimeout(1200);await place1(p);},shot=n=>shots?p.screenshot({path:`${shots}/see-${n}-${width}.png`}):0;
  // 每個功能的板片有幾片透明、幾片不透明
  const look=()=>p.evaluate(async()=>{const {S}=await import('/js/blocks/state.js'),{owners}=await import('/js/blocks/my-robot.js'),own=owners(S.modules,S.topo.robot),out={};for(const q of window.__api.model().materialParts){const c=S.comps.find(c=>c.id===q.partId)||S.comps.find(c=>c.id===String(q.partId).split('/')[0]);if(!c||c.wheelWidthMm!==undefined)continue;const k=own.get(c.moduleId)||'';(out[k]||=[0,0])[q.xray?0:1]++;}return out;}),undo=()=>p.evaluate(async()=>{const {S}=await import('/js/blocks/state.js');return [S.undoStack.length,JSON.stringify(S.topo.robot)];});
  await p.route('**/js/blocks/app.js*',async r=>{const a=await r.fetch();await r.fulfill({response:a,body:(await a.text()).replace('window.blocks = {','window.__api = robotApi; window.blocks = {')});});   // 測試要看 3D 模型，只在這裡露出
  await p.goto(base+'/blocks.html');await p.locator('#stagePanel .sg-go').waitFor();await hit('#stagePanel .sg-go');await hit('[data-module=four-wheel-box-chassis]');await idle();
  await hit('#stageNav [data-step="1"]');await hit('.sg-add summary');await hit('[data-add=arm]');await p.waitForTimeout(400);await hit('#stagePanel [data-module=parallel-arm]');await idle();
  await hit('#stageNav [data-step="3"]');await p.waitForTimeout(800);await hit('.sg-row[data-fn=chassis] button');let l=await look();assert.equal(l.chassis[0]+l.arm[0],0);const u0=await undo();
  await hit('.sg-acts [data-act=see]');await p.waitForTimeout(700);l=await look();assert.equal(l.chassis[1],0,'車體全透明');assert.equal(l.arm[0],0,'手臂不變');assert.equal(await p.locator('.sg-acts [data-act=see]').getAttribute('aria-pressed'),'true');assert.match(await p.locator('.sg-acts [data-act=see]').innerText(),/恢復/);await shot('chassis');
  await hit('.sg-row[data-fn=arm] button');await hit('.sg-acts [data-act=see]');await p.waitForTimeout(700);l=await look();assert.equal(l.arm[1]+l.chassis[1],0,'兩個都透明');await shot('both');assert.deepEqual(await undo(),u0,'不存進作品、不算一步復原');
  await hit('.sg-acts [data-act=see]');await p.waitForTimeout(500);l=await look();assert.equal(l.arm[0],0);assert.equal(l.chassis[1],0,'只恢復手臂');
  await hit('.sg-acts [data-act=all]');await p.waitForTimeout(500);l=await look();assert.equal(l.arm[0]+l.chassis[0],0,'全部恢復');assert.equal(await p.locator('.sg-acts [data-act=all]').count(),0);
  // 手臂變透明後，點手臂擋住的地方會選到後面的車體
  const spot=()=>p.evaluate(async()=>{const {S}=await import('/js/blocks/state.js'),{owners}=await import('/js/blocks/my-robot.js'),own=owners(S.modules,S.topo.robot),v=window.__api.viewer(),box=document.querySelector('#view3d canvas').getBoundingClientRect();for(let y=box.top+60;y<box.bottom-90;y+=7)for(let x=box.left+40;x<box.right-40;x+=7){if(document.elementFromPoint(x,y)?.tagName!=='CANVAS')continue;const k=v.partsAt(x,y)||[],f=[...new Set((k.ids||[]).map(id=>own.get((S.comps.find(c=>c.id===id)||S.comps.find(c=>c.id===String(id).split('/')[0]))?.moduleId)))].filter(Boolean);if(f[0]==='arm'&&f[1]==='chassis')return [x,y];}return null;});
  const at=await spot();assert(at,'找得到手臂擋住車體的位置');const tap=async()=>{mobile?await p.touchscreen.tap(...at):await p.mouse.click(...at);await p.waitForTimeout(900);},who=()=>p.evaluate(()=>document.querySelector('.sg-row[data-fn=chassis]')?.hasAttribute('data-open')?'chassis':document.querySelector('.sg-row[data-fn=arm]')?.hasAttribute('data-open')?'arm':document.querySelector('.sg-sel h3')?.textContent);
  await tap();assert.equal(await p.locator('.sg-sel h3').innerText().then(t=>/舉臂|手臂/.test(t)),true,'原本選到手臂');await hit('.sg-acts [data-act=see]');await p.waitForTimeout(700);await tap();assert.match(await p.locator('.sg-sel').innerText(),/整台車的底座/,'穿過透明的手臂選到車體 '+await who());
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);assert.deepEqual(errors,[]);console.log('PASS',width);await p.close();
 }
 await browser.close();
})().catch(e=>{console.error(e);process.exit(1);});

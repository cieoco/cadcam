/** 進入與零件工具箱：每次都從空白四步開始 → 只畫機構 → 建議一件事 → 只做道具 → 重開回到上次那一步。環境變數同 my-robot.cjs。 */
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const base=process.env.TEST_URL||'http://127.0.0.1:8000',shots=process.env.SHOT_DIR;
(async()=>{
 const browser=await chromium.launch(process.env.CHROMIUM?{args:['--use-gl=swiftshader']}:{channel:'msedge'});
 for(const width of [1320,390]){
  const mobile=width<700,errors=[],open=async(path='/blocks.html')=>{const c=await browser.newContext({viewport:{width,height:mobile?844:860},hasTouch:mobile,isMobile:mobile}),p=await c.newPage();p.setDefaultTimeout(40000);p.on('pageerror',e=>errors.push(e.message));await p.goto(base+path);return p;};
  const hit=(p,s)=>mobile?p.locator(s).first().tap():p.locator(s).first().click(),shot=(p,n)=>shots?p.screenshot({path:`${shots}/entry-${n}-${width}.png`}):0;
  const state=p=>p.evaluate(async()=>{const {S}=await import('/js/blocks/state.js');return {robot:S.topo.robot,name:S.topo.projectName,comps:S.comps.length,mode:S.mode};});
  const robotPage=p=>p.locator('#stagePanel .sg-go').waitFor(),cue=p=>p.locator('#creationTitle').textContent();

  // 以前來過也一樣：空白的四步，不是零件頁
  let p=await open();await robotPage(p);await p.evaluate(()=>localStorage.setItem('blocks.startGallerySeen','1'));await p.waitForTimeout(1200);await p.reload();await robotPage(p);
  assert.match(await p.locator('.sg-top h2').innerText(),/決定要做什麼/);await shot(p,'plan');
  // 只畫機構：收掉空白的機器人，工具箱四頁，每頁不超過 5 個
  await p.getByRole('button',{name:'只畫機構'}).click();await p.locator('#creationGo').waitFor();let s=await state(p);assert.equal(s.robot,undefined);assert.ok(!s.name,'名稱 '+s.name);assert.equal(await p.locator('#stageNav').isVisible(),false);
  assert.deepEqual(await p.locator('.add-tabs button').allInnerTexts(),['零件','連接','動力','傳動']);
  for(const [tab,n] of [['join',3],['power',4],['drive',4],['parts',5]]){await hit(p,`[data-add-tab=${tab}]`);assert.equal(await p.locator('.add-page:visible .block').count(),n,tab);}
  assert.match(await cue(p),/先放一片板/);await shot(p,'tools');
  // 現在只建議一件事，頁籤不會自己跳
  await p.evaluate(()=>window.blocks.addLink());await p.waitForTimeout(500);assert.match(await cue(p),/加下一件/);
  await p.evaluate(()=>window.blocks.addLink());await p.waitForTimeout(500);assert.match(await cue(p),/接起來/);assert.equal(await p.locator('[data-add-tab=parts]').getAttribute('aria-pressed'),'true');assert.equal(await p.locator('[data-add-tab=join].next').count(),1);
  if(!mobile){assert.equal(await p.locator('#creationGo').innerText(),'拿插銷');await shot(p,'two');await p.locator('#creationGo').click();assert.equal(await p.locator('[data-add-tab=join]').getAttribute('aria-pressed'),'true');assert.equal(await p.locator('#stageSvg[data-pin-picking]').count(),1,'真的拿起插銷');}
  await p.waitForTimeout(1200);await p.reload();await p.waitForTimeout(2500);s=await state(p);assert.equal(s.robot,undefined,'只有零件的作品留在設計頁');assert.equal(s.comps,2);await p.context().close();

  // 只做道具：七種都在，視窗看得清楚，做完不留下空白的機器人
  p=await open();await robotPage(p);await p.getByRole('button',{name:'只做道具'}).click();await p.locator('.prop-card').first().waitFor();assert.equal(await p.locator('.prop-card').count(),7);await shot(p,'props');
  await hit(p,'[data-prop=bin]');await p.locator('.box-confirm:enabled').waitFor();
  const contrast=await p.evaluate(()=>{const lum=c=>{const v=c.match(/[\d.]+/g).slice(0,3).map(x=>{x/=255;return x<=.03928?x/12.92:((x+.055)/1.055)**2.4;});return .2126*v[0]+.7152*v[1]+.0722*v[2];},d=document.querySelector('dialog[open]');
   return [d.querySelector('h2'),...d.querySelectorAll('input[type=number],select,button')].filter(e=>e.offsetWidth&&!e.disabled).map(e=>{let b=e,bg;do{bg=getComputedStyle(b).backgroundColor;b=b.parentElement;}while(/, 0\)$|transparent/.test(bg)&&b);const [x,y]=[lum(getComputedStyle(e).color),lum(bg)].sort((m,n)=>n-m);return [e.textContent.trim().slice(0,12)||e.tagName,(x+.05)/(y+.05)];}).filter(([,r])=>r<4.5);});
  assert.deepEqual(contrast,[],'視窗的字看得清楚');await shot(p,'bin');
  await hit(p,'.box-confirm');await p.locator('dialog[open]').waitFor({state:'detached'});await p.waitForTimeout(800);s=await state(p);assert.equal(s.robot,undefined);assert.ok(s.comps>=5);await p.context().close();

  // 有車體的機器人：重開回到上次那一步，不會停在畫零件的頁面
  p=await open();await robotPage(p);await hit(p,'#stagePanel .sg-go');await hit(p,'#stagePanel [data-module=four-wheel-box-chassis]');await p.waitForTimeout(600);await p.locator('#stagePanel:not(.mr-busy)').waitFor();await p.waitForTimeout(800);
  assert.equal(await p.getByRole('button',{name:'只畫機構'}).count(),0);await hit(p,'#stageNav [data-step="4"]');await p.waitForTimeout(1500);await p.reload();await robotPage(p);
  assert.equal(await p.locator('#stageNav [aria-current=step]').getAttribute('data-step'),'4');assert.equal((await state(p)).mode,'bench');await p.context().close();

  // 課程連結直接開設計頁
  p=await open('/blocks.html?start=design');await p.locator('.tray').waitFor({state:'attached'});await p.waitForTimeout(1500);assert.equal((await state(p)).robot,undefined);assert.equal(await p.locator('#stagePanel').count(),0);
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,'沒有橫向溢出');await p.context().close();
  assert.deepEqual(errors,[]);console.log('PASS',width);
 }
 await browser.close();
})().catch(e=>{console.error(e);process.exit(1);});

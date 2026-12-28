/** 機器人優先的新增選單，以及組立畫面的整車資訊列。CHROMIUM=1、TEST_URL、PLAYWRIGHT_MODULE、SHOT_DIR 同其他腳本。 */
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const base=process.env.TEST_URL||'http://127.0.0.1:8000',shots=process.env.SHOT_DIR;
(async()=>{
 const browser=await chromium.launch(process.env.CHROMIUM?{args:['--use-gl=swiftshader']}:{channel:'msedge'});
 for(const width of [1320,390]){
  const mobile=width<700,page=await browser.newPage({viewport:{width,height:mobile?844:900},hasTouch:mobile,isMobile:mobile}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(40000);
  const hit=s=>mobile?page.locator(s).first().tap():page.locator(s).first().click();
  await page.addInitScript(()=>localStorage.setItem('blocks.startGallerySeen','1'));
  await page.goto(base+'/blocks.html');await page.waitForTimeout(2000);
  if(mobile)await hit('[data-tab=build]');
  if(!await page.locator('[data-add-section=robot] summary').isVisible())await hit('#creationTools > summary');
  const text=await page.locator('.creation-sections').innerText();
  for(const id of ['organizer','stack','cabinet','rack','napkin','tote','bin'])assert.equal(await page.locator(`[data-command=${id}]`).isVisible(),false,'外掛預設收合：'+id);
  assert.ok(text.indexOf('機器人')<text.indexOf('外掛'),'機器人在前、外掛在後');
  await hit('[data-add-section=robot] summary');await hit('[data-command=ballCar]');
  await page.waitForFunction(()=>document.querySelector('.car-confirm')&&!document.querySelector('.car-confirm').disabled);
  await hit('.car-confirm');await page.locator('dialog.car-maker').waitFor({state:'detached'});
  const bar=page.locator('.machine-summary');await bar.waitFor();
  const line=await bar.locator('summary').innerText();
  assert.match(line.replace(/\s+/g," "),/長 324\.5 330 寬 205 210 高 74 80/);assert.match(line,/約 56\d g/);assert.match(line,/重心高 36\.7 mm/);
  assert.ok(!line.includes('超出'),'剛建立的車在設定的最大外形內');
  if(shots)await page.screenshot({path:`${shots}/summary-${width}.png`});
  // 不遮住播放列與視角按鈕
  const over=await page.evaluate(()=>{const a=document.querySelector('.machine-summary').getBoundingClientRect();return ['.controls','.view-presets','#benchPanel','#benchList'].filter(s=>{const e=document.querySelector(s);if(!e||!e.offsetParent)return false;const b=e.getBoundingClientRect();return b.width&&a.left<b.right-1&&b.left<a.right-1&&a.top<b.bottom-1&&b.top<a.bottom-1;});});
  assert.deepEqual(over,[],'資訊列遮住：'+over);
  await hit('.machine-summary > summary');
  const field=page.locator('[data-limit=lengthMm]');await field.fill('312.5');await field.press('Enter');
  await page.waitForFunction(()=>/長度超出 12 mm/.test(document.querySelector('.machine-summary summary').textContent));
  if(shots)await page.screenshot({path:`${shots}/summary-open-${width}.png`});
  await page.waitForTimeout(1200);await page.reload();await page.waitForTimeout(3000);
  await page.evaluate(()=>window.blocks.setMode('bench'));
  await page.waitForFunction(()=>/長度超出 12 mm/.test(document.querySelector('.machine-summary summary')?.textContent||''));
  await page.evaluate(()=>window.blocks.togglePlay());await page.waitForTimeout(1200);await page.evaluate(()=>window.blocks.pause());await page.waitForTimeout(800);
  assert.match(await bar.locator('summary').innerText(),/約 56\d g/,'播放後重量不變');
  await page.evaluate(()=>window.blocks.setMode('design'));await page.waitForTimeout(500);
  assert.equal(await bar.isVisible(),false,'設計頁不顯示');
  assert.deepEqual(errors,[]);console.log('PASS',width,line.replace(/\n/g,'｜'));await page.close();
 }
 await browser.close();
})().catch(e=>{console.error(e);process.exit(1);});

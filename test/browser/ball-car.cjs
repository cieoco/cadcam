// 撿球車（由上到下）：從空白填任務到加入作品、改寬重算、拖曳、復原、重開、逐片改過後不覆蓋。
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const base=(process.env.TEST_URL||'http://127.0.0.1:8196')+'/blocks.html',shots=process.env.SHOT_DIR;
(async()=>{
 const browser=await chromium.launch(process.env.CHROMIUM?{args:['--use-gl=swiftshader']}:{channel:'msedge'});
 try{
  for(const width of [1320,390]){
   const mobile=width<500,errors=[],context=await browser.newContext({viewport:{width,height:850},hasTouch:mobile,isMobile:mobile});
   const page=await context.newPage();page.setDefaultTimeout(30000);page.on('pageerror',e=>errors.push(e.message));
   const shot=async n=>{if(shots)await page.screenshot({path:`${shots}/ball-car-${n}-${width}.png`});};
   const work=()=>page.evaluate(()=>{const s=JSON.parse(localStorage.getItem('cadcam.blocks.autosave')||'null');const w=s?.project||s;return w&&{mods:w.modules?.length||0,disks:(w.comps||[]).filter(c=>c.shape==='disk'&&!c.wheelWidthMm).map(c=>c.diameterMm)};});
   const dialog=page.locator('dialog.car-maker'),ready=()=>page.waitForFunction(()=>{const b=document.querySelector('.car-maker .car-confirm');return b&&!b.disabled;});
   const open=()=>page.evaluate(()=>window.blocks.openBoxMaker('ballCar'));
   await page.goto(base);await page.waitForFunction(()=>window.blocks?.openBoxMaker);await page.waitForTimeout(800);
   await page.evaluate(()=>document.querySelectorAll('dialog[open]').forEach(d=>d.close()));
   assert(await page.evaluate(()=>[...document.querySelectorAll('button,.block')].some(b=>b.textContent.includes('撿球車'))),'command is listed');

   const t0=Date.now();await page.evaluate(()=>[...document.querySelectorAll('button,.block')].filter(b=>b.textContent.includes('撿球車')).at(-1).click());   // 走選單按鈕本身
   await dialog.waitFor();await ready();
   await page.getByLabel('最大車寬（mm）').fill('180');await page.getByText('最小車寬 197 mm，還差 17 mm').waitFor();assert(await page.locator('.car-confirm').isDisabled());
   await page.getByLabel('最大車寬（mm）').fill('210');await ready();
   const wide=await dialog.locator('.car-body').evaluate(e=>e.scrollWidth-e.clientWidth);assert(wide<=1,'no sideways scroll '+wide);await shot('dialog');
   await page.locator('.car-confirm').click();await dialog.waitFor({state:'detached'});await page.waitForTimeout(1500);await shot('work');
   console.log(width,'blank to car',((Date.now()-t0)/1000).toFixed(1)+'s');
   let w=await work();assert.equal(w.mods,5);assert.deepEqual(w.disks,[53,53]);

   // 再開：認得這台車，直接改寬
   await open();await page.getByRole('heading',{name:'修改撿球車'}).waitFor();await ready();
   assert.equal(await page.getByLabel('最大車寬（mm）').inputValue(),'205');
   await page.getByLabel('最大車長（mm）').fill('330');await page.getByLabel('最大車寬（mm）').fill('235');await page.locator('[data-part=rows]').selectOption('20');await page.locator('[data-part=cells]').selectOption('13');
   await page.getByText('205 → 229').waitFor();await ready();await page.locator('.car-confirm').click();await dialog.waitFor({state:'detached'});await page.waitForTimeout(1200);
   w=await work();assert.equal(w.mods,5);assert.deepEqual(w.disks,[61,61]);
   await page.evaluate(()=>window.blocks.undo());await page.waitForTimeout(1200);w=await work();assert.deepEqual(w.disks,[53,53],'one undo restores');

   // 拖曳車寬把手；取消不寫入
   await open();await ready();await page.getByLabel('最大車寬（mm）').fill('235');await ready();
   const knob=page.locator('[data-dimension-handle=car-rows]');await knob.scrollIntoViewIfNeeded();const b=await knob.boundingBox();
   await page.mouse.move(b.x+b.width/2,b.y+b.height/2);await page.mouse.down();await page.mouse.move(b.x+b.width/2,b.y+b.height/2-60,{steps:6});await page.mouse.up();await page.waitForTimeout(300);
   assert.notEqual(await page.locator('[data-part=rows]').inputValue(),'17','drag changes rows');await page.locator('.car-maker footer [data-close]').click();await page.waitForTimeout(400);
   w=await work();assert.deepEqual(w.disks,[53,53],'cancel writes nothing');

   // 重新整理後仍認得
   await page.reload();await page.waitForFunction(()=>window.blocks?.openBoxMaker);await page.waitForTimeout(2500);
   w=await work();assert.equal(w?.mods,5,'autosave restored');await open();await page.getByRole('heading',{name:'修改撿球車'}).waitFor();await ready();
   await page.getByRole('button',{name:'另加一台'}).click();await ready();await page.locator('.car-confirm').click();await dialog.waitFor({state:'detached'});await page.waitForTimeout(1200);
   w=await work();assert.equal(w.mods,10);assert.deepEqual(errors,[]);await shot('two');await context.close();
   console.log(width,'PASS create, shortage reason, resize, undo, drag, cancel, reload, second car');
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});

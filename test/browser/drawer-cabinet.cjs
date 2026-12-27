// 抽屜櫃：範例開啟、滑桿／數值／3D 拖拉、復原、拆放、改櫃體、從空白建立、加工檔、保存重開。
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const base=(process.env.TEST_URL||'http://127.0.0.1:8196')+'/blocks.html';
const shots=process.env.SHOT_DIR;
(async()=>{
 const browser=await chromium.launch(process.env.CHROMIUM?{args:['--use-gl=swiftshader']}:{channel:'msedge'});
 try{
  for(const width of [1320,390]){
   const mobile=width<500,context=await browser.newContext({viewport:{width,height:850},hasTouch:mobile,isMobile:mobile});
   await context.addInitScript(()=>localStorage.setItem('blocks.startGallerySeen','1'));
   const page=await context.newPage(),errors=[];page.setDefaultTimeout(30000);page.on('pageerror',e=>errors.push(e.message));
   const hit=l=>l[mobile?'tap':'click'](),click=s=>hit(page.locator(s).first());
   const snap=()=>page.evaluate(()=>blocks.gripperPilot.snapshot());
   const shot=async n=>{if(shots)await page.screenshot({path:`${shots}/${n}-${width}.png`});};
   const face=async name=>{const s=await snap();return s.modules.find(m=>m.name===name).mount?.face.selection;};
   const open=async n=>{const f=await face(`抽屜 ${n}・底板`);return f?Number((-f.offsetV-2).toFixed(4)):null;};
   const until=async(n,v)=>{for(let i=0;i<60;i++){if(await open(n)===v)return;await page.waitForTimeout(100);}assert.equal(await open(n),v);};
   const pick=async name=>{await hit(page.locator('.mate-tree-row').filter({hasText:name}).first());await page.locator('[data-drawer]').waitFor();};
   // 1 範例
   await page.goto(base+'?example=drawer-cabinet&gripperPilot=1');
   await page.getByRole('button',{name:'載入此範例',exact:true}).click();
   await page.locator('.example-entry-dialog').waitFor({state:'detached'});
   assert.equal((await snap()).modules.length,15);
   await click('#modeBtnBench');
   // 2 點前板就能控制整個抽屜；上層不影響下層
   const wall=page.locator('.mate-tree-row').filter({hasText:'抽屜 2・前板'}).first();
   await page.locator('.mate-tree-row').first().waitFor();assert.equal(await wall.isVisible(),false,'牆板預設收合');
   await hit(page.locator('.mate-tree-row').filter({hasText:'抽屜 2・底板'}).locator('.mate-tree-toggle'));
   await pick('抽屜 2・前板');
   assert.equal(await page.locator('#mateFixChoices').count(),0,'抽屜不列固定五金');
   await page.locator('[aria-label="抽屜拉出量（mm）"]').fill('28.5');await page.keyboard.press('Tab');
   await until(2,28.5);assert.equal(await open(1),0);
   await pick('抽屜 2・底板');
   await page.locator('[aria-label="抽屜拉出量（mm）"]').fill('80');await page.keyboard.press('Tab');
   await page.getByText(/拉出量請輸入 0–56 mm/).waitFor();assert.equal(await open(2),28.5);
   await hit(page.locator('[data-drawer]').getByRole('button',{name:'拉到底'}));await until(2,56);
   await page.waitForTimeout(800);await shot('open');
   await page.evaluate(()=>blocks.undo());await until(2,28.5);
   await page.evaluate(()=>blocks.redo());await until(2,56);
   // 3 滑桿
   await pick('抽屜 1・底板');
   await page.locator('[aria-label="拖曳拉出抽屜"]').evaluate(i=>{i.value='20';i.dispatchEvent(new Event('input'));i.dispatchEvent(new Event('change'));});
   await until(1,20);assert.equal(await open(2),56);
   // 4 拆下再放回
   await hit(page.locator('#mateDetach'));
   await hit(page.getByRole('button',{name:'整組拆下（保留子件接合）'}));
   await page.getByRole('button',{name:'放入第 1 層',exact:true}).waitFor();
   assert.equal(await page.getByRole('button',{name:'第 2 層已有抽屜'}).isDisabled(),true);
   await hit(page.getByRole('button',{name:'放入第 1 層',exact:true}));await until(1,0);
   assert.equal((await snap()).comps.length,15);
   // 5 改櫃體：太窄說明少多少；加寬後抽屜保留拉出量
   const before=await snap();
   await hit(page.locator('.mate-tree-row').filter({hasText:'櫃頂板'}).first());
   await click('#mateEdit');await page.waitForTimeout(1200);await shot('design');
   if(!await page.locator('#boxEditButton').isVisible()){const r=await page.locator('#stageSvg').first().boundingBox();await page[mobile?'touchscreen':'mouse'][mobile?'tap':'click'](r.x+r.width/2+20,r.y+r.height/2+(mobile?-80:40));await page.waitForTimeout(600);}
   if(!await page.locator('#boxEditButton').isVisible()&&mobile){await shot('design2');await click('[data-tab=edit]');await page.waitForTimeout(500);const more=page.locator('summary').filter({hasText:'更多調整'}).first();if(!await page.locator('#boxEditButton').isVisible()&&await more.isVisible())await hit(more);}
   await shot('design2');await click('#boxEditButton');
   const cab=page.locator('dialog.cabinet-maker'),boxDialog=page.locator('dialog.box-maker');
   await cab.or(boxDialog).first().waitFor();
   if(await boxDialog.count())throw Error('選到櫃體板件時應開啟抽屜櫃視窗');
   await cab.locator('.cabinet-confirm:enabled').waitFor();
   await cab.locator('[data-cabinet=lengthMm]').fill('120');
   await cab.getByText(/少 6 mm/).waitFor();assert.equal(await cab.locator('.cabinet-confirm').isDisabled(),true);
   await cab.locator('[data-cabinet=lengthMm]').fill('140.5');await cab.locator('.cabinet-confirm:enabled').waitFor();
   await shot('cabinet-edit');
   await hit(cab.locator('.cabinet-confirm'));await cab.waitFor({state:'detached'});
   const after=await snap();
   assert.equal(after.comps.find(c=>c.boxPanel.role==='top').boxPanel.settings.lengthMm,140.5);
   assert.equal(await open(2),56);
   assert.deepEqual(after.comps.filter(c=>c.boxPanel.settings.jointKind==='finger').map(c=>c.boxPanel),before.comps.filter(c=>c.boxPanel.settings.jointKind==='finger').map(c=>c.boxPanel));
   assert.deepEqual(errors,[]);
   await context.close();

   // 6 一般網址：從空白建立、拖尺寸、下載、保存重開
   const fresh=await browser.newContext({viewport:{width,height:850},hasTouch:mobile,isMobile:mobile});
   await fresh.addInitScript(()=>localStorage.setItem('blocks.startGallerySeen','1'));
   const tab=await fresh.newPage();tab.setDefaultTimeout(30000);tab.on('pageerror',e=>errors.push(e.message));
   const tap=async l=>{l=(typeof l==='string'?tab.locator(l):l).first();await l[mobile?'tap':'click']();};
   await tab.goto(base);await tab.waitForTimeout(1500);
   if(mobile)await tap('[data-tab=build]');
   await tab.locator('[data-add-section=product] summary').waitFor({state:'attached'});
   if(!await tab.locator('[data-add-section=product] summary').isVisible())await tap('#creationTools > summary');
   await tap('[data-add-section=product] summary');await tap('[data-command=organizer]');await tap('dialog.shell-maker [data-inner]');
   await tap('dialog.box-maker [data-cabinet]');
   const d=tab.locator('dialog.cabinet-maker'),ready=()=>d.locator('.cabinet-confirm:enabled').waitFor();
   await ready();await d.getByText(/櫃外 寬 134 × 深 90 × 高 121 mm/).waitFor();
   await d.getByText(/插槽寬 3\.15 mm，差 0\.025 mm/).waitFor();assert.equal(await d.locator('[data-file=dxf]').isDisabled(),true);
   if(shots)await tab.screenshot({path:`${shots}/create-${width}.png`});
   const down=async()=>{await d.locator('[data-file=dxf]:enabled').waitFor();await d.locator('[data-file=dxf]').scrollIntoViewIfNeeded();const [f]=await Promise.all([tab.waitForEvent('download'),tap(d.locator('[data-file=dxf]'))]);return fs.readFileSync(await f.path(),'utf8');};
   const count=(t,layer)=>t.split('\n'+layer+'\n').length-1;
   await d.locator('[data-tool]').fill('2');assert.equal(count(await down(),'CNC_ONLINE'),15);
   await d.locator('[data-method]').selectOption('laser');assert.equal(count(await down(),'CUT'),15);
   await d.locator('[data-method]').selectOption('cnc');
   // 拖曳櫃高把手，數值欄同步取整
   const handle=d.locator('[data-dimension-handle="cabinet-heightMm"] circle').first();await handle.scrollIntoViewIfNeeded();
   const b=await handle.boundingBox(),x=b.x+b.width/2,y=b.y+b.height/2;
   await tab.mouse.move(x,y);await tab.mouse.down();await tab.mouse.move(x,y-30,{steps:5});await tab.mouse.up();await ready();
   const tall=Number(await d.locator('[data-cabinet=heightMm]').inputValue());assert(tall>56&&Number.isInteger(tall),'drag height '+tall);
   await d.locator('[data-drawer=lengthMm]').fill('130');await d.getByText(/抽屜外寬 136 mm.*少 8 mm/).waitFor();
   await tap(d.locator('[data-fit]'));await ready();assert.equal(await d.locator('[data-cabinet=lengthMm]').inputValue(),'138');assert.equal(await d.locator('[data-cabinet=heightMm]').inputValue(),'56');
   await tap(d.locator('.cabinet-confirm'));await d.waitFor({state:'detached'});await tab.waitForTimeout(2500);
   const stored=()=>tab.evaluate(()=>Object.values(localStorage).filter(v=>v.includes('box-cabinet-v1')).length);
   assert(await stored()>0,'saved with cabinet capability');
   await tab.reload();await tab.waitForTimeout(2500);await tap('#modeBtnBench');
   await tap(tab.locator('.mate-tree-row').filter({hasText:'抽屜 2・底板'}));await tab.locator('[data-drawer="2"]').waitFor();
   assert.equal(await tab.locator('.mate-tree-row').count(),15);
   assert.deepEqual(errors,[]);await fresh.close();
   console.log(width,'PASS example, type, limit, undo/redo, slider, detach/insert, resize, create, exports, drag, reload');
  }
 }finally{await browser.close();}
})();

// 工具架：範例、A／B 互換、復原、拆裝、改工具孔、從空白建立、加工檔、保存重開。
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const base=(process.env.TEST_URL||'http://127.0.0.1:8196')+'/blocks.html';
const shots=process.env.SHOT_DIR;
(async()=>{
 const browser=await chromium.launch(process.env.CHROMIUM?{args:['--use-gl=swiftshader']}:{channel:'msedge'});
 try{
  for(const width of [1320,390]){
   const mobile=width<500,options={viewport:{width,height:850},hasTouch:mobile,isMobile:mobile},errors=[];
   const start=async()=>{const c=await browser.newContext(options);await c.addInitScript(()=>localStorage.setItem('blocks.startGallerySeen','1'));const p=await c.newPage();p.setDefaultTimeout(30000);p.on('pageerror',e=>errors.push(e.message));return [c,p];};
   const [context,page]=await start(),hit=l=>l[mobile?'tap':'click']();
   const shot=async n=>{if(shots)await page.screenshot({path:`${shots}/${n}-${width}.png`});};
   const row=name=>page.locator('.mate-tree-row').filter({hasText:name}).first(),plate=p=>page.locator(`[data-rack-plate="${p}"]`);
   const button=name=>page.getByRole('button',{name,exact:true});
   await page.goto(base+'?example=modular-tool-rack&gripperPilot=1');
   await button('載入此範例').click();await page.locator('.example-entry-dialog').waitFor({state:'detached'});
   assert.equal((await page.evaluate(()=>blocks.gripperPilot.snapshot())).modules.length,11);
   await hit(page.locator('#modeBtnBench'));await hit(row('工具托板'));await plate('B').waitFor();
   assert.equal(await page.locator('#mateFixChoices').count(),0,'托板不列固定五金');
   await page.waitForTimeout(1500);await shot('rack-start');
   // 互換一次、一次復原、重做
   await hit(button('移到 A 位，與盒用托板互換'));await plate('A').waitFor();
   await page.waitForTimeout(1500);await shot('rack-swapped');
   await page.evaluate(()=>blocks.undo());await hit(row('工具托板'));await plate('B').waitFor();
   await page.evaluate(()=>blocks.redo());await hit(row('工具托板'));await plate('A').waitFor();
   // 拆下工具托板：A 空著、B 已占用
   await hit(page.locator('#mateDetach'));
   const whole=button('整組拆下（保留子件接合）');if(await whole.count())await hit(whole);
   await button('插入 A 位').waitFor();assert.equal(await button('B 位已有盒用托板').isDisabled(),true);
   await hit(button('插入 A 位'));await plate('A').waitFor();
   // 收納盒拆下再放回
   await hit(row('收納盒・底板'));await hit(page.locator('#mateDetach'));await hit(button('整組拆下（保留子件接合）'));
   await hit(button('放上盒用托板'));
   await page.waitForFunction(()=>{const s=blocks.gripperPilot.snapshot();return !!s.modules.find(m=>m.name==='收納盒・底板').mount;});
   // 改工具孔
   await hit(row('工具托板'));await hit(page.locator('#mateEdit'));await page.waitForTimeout(1200);
   if(!await page.locator('#boxEditButton').isVisible()){const r=await page.locator('#stageSvg').boundingBox();await page[mobile?'touchscreen':'mouse'][mobile?'tap':'click'](r.x+r.width/2+8,r.y+r.height/2+(mobile?-80:60));await page.waitForTimeout(600);}
   if(mobile&&!await page.locator('#boxEditButton').isVisible())await hit(page.locator('[data-tab=edit]').first());
   await shot('rack-design');await hit(page.locator('#boxEditButton'));
   const d=page.locator('dialog.cabinet-maker');await d.locator('.cabinet-confirm:enabled').waitFor();
   await d.locator('[data-cabinet=toolMm]').fill('20');await d.locator('[data-cabinet=toolCount]').fill('6');
   await d.getByText(/工具孔留料 .*至少要 4 mm/).waitFor();assert.equal(await d.locator('.cabinet-confirm').isDisabled(),true);
   await d.locator('[data-cabinet=toolMm]').fill('12');await d.locator('[data-cabinet=toolCount]').fill('3');await d.locator('.cabinet-confirm:enabled').waitFor();
   await hit(d.locator('.cabinet-confirm'));await d.waitFor({state:'detached'});
   const after=await page.evaluate(()=>blocks.gripperPilot.snapshot());
   assert.equal(after.comps.find(c=>c.boxPanel.role==='tray').boxPanel.settings.toolCount,3);
   await hit(page.locator('#modeBtnBench'));await hit(row('工具托板'));await plate('A').waitFor();
   await context.close();

   // 從空白建立
   const [fresh,tab]=await start(),tap=l=>(typeof l==='string'?tab.locator(l):l).first()[mobile?'tap':'click']();
   await tab.goto(base);await tab.waitForTimeout(1500);
   if(mobile)await tap('[data-tab=build]');
   await tab.locator('[data-add-section=product] summary').waitFor({state:'attached'});
   if(!await tab.locator('[data-add-section=product] summary').isVisible())await tap('#creationTools > summary');
   await tap('[data-add-section=product] summary');await tap('[data-command=organizer]');await tap('dialog.shell-maker [data-inner]');await tap('dialog.box-maker [data-rack]');
   const n=tab.locator('dialog.cabinet-maker'),ready=()=>n.locator('.cabinet-confirm:enabled').waitFor();await ready();
   await n.getByText(/架外 寬 134 × 深 92 × 高 177 mm/).waitFor();await n.getByText(/工具孔依實際工具直徑填寫後才會開/).waitFor();
   await n.getByText(/架左側板.*差 0\.025 mm/).waitFor();
   if(shots)await tab.screenshot({path:`${shots}/rack-create-${width}.png`});
   await n.locator('[data-cabinet=toolMm]').fill('9.5');await n.locator('[data-cabinet=toolCount]').fill('4');await n.locator('[data-tool]').fill('2');await ready();
   await n.locator('[data-file=dxf]:enabled').waitFor();
   const [file]=await Promise.all([tab.waitForEvent('download'),tap(n.locator('[data-file=dxf]'))]),text=fs.readFileSync(await file.path(),'utf8');
   assert.equal(text.split('\nCNC_ONLINE\n').length-1,11);assert.equal((text.match(/\n40\r?\n4\.75/g)||[]).length,4,'four tool holes');
   await n.locator('[data-cabinet=lengthMm]').fill('120');await n.getByText(/收納盒外寬 126 mm.*少 6 mm/).waitFor();
   await tap(n.locator('[data-fit]'));await ready();
   assert.equal(await n.locator('[data-cabinet=toolCount]').inputValue(),'4','推算不改工具孔');
   await tap(n.locator('.cabinet-confirm'));await n.waitFor({state:'detached'});await tab.waitForTimeout(2500);
   assert(await tab.evaluate(()=>Object.values(localStorage).some(v=>v.includes('box-rack-v1'))),'saved with rack capability');
   await tab.reload();await tab.waitForTimeout(2500);await tap('#modeBtnBench');await tap(tab.locator('.mate-tree-row').filter({hasText:'工具托板'}));await tab.locator('[data-rack-plate="B"]').waitFor();
   assert.deepEqual(errors,[]);await fresh.close();
   console.log(width,'PASS example, swap, undo/redo, detach/insert, box reseat, tool holes, create, export, fit, reload');
  }
 }finally{await browser.close();}
})();

const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const url=(process.env.TEST_URL||'http://127.0.0.1:8196')+'/blocks.html?gripperPilot=1';
const shots=process.env.SHOT_DIR;
(async()=>{
 const browser=await chromium.launch(process.env.CHROMIUM?{args:['--use-gl=swiftshader']}:{channel:'msedge'});
 try{
  for(const width of [1320,390]){
   const mobile=width<500,page=await browser.newPage({viewport:{width,height:850},hasTouch:mobile,isMobile:mobile});await page.addInitScript(()=>localStorage.setItem('blocks.start','design'));
   page.setDefaultTimeout(30000);
   const errors=[];
   page.on('pageerror',e=>errors.push(e.message));
   const snapshot=()=>page.evaluate(()=>blocks.gripperPilot.snapshot());
   const click=async selector=>page.locator(selector)[mobile?'tap':'click']();
   const ready=()=>page.locator('.box-confirm:enabled').waitFor();
   const shot=async name=>{if(shots)await page.screenshot({path:`${shots}/${name}-${width}.png`});};
   const settings=async()=>(await snapshot()).comps[0].boxPanel.settings;
   const download=async()=>{const [file]=await Promise.all([page.waitForEvent('download'),click('[data-file=dxf]')]);return fs.readFileSync(await file.path(),'utf8');};
   const count=(text,layer)=>text.split('\n'+layer+'\n').length-1;
   await page.goto(url);
   
   await page.locator('[data-command=props]').first().waitFor({state:'attached'});
   await click(':is([data-tab=project],[data-command-menu=project]>summary):visible');await click('[data-fold=works]>summary:visible');await click('[data-command=props]:visible');
   await click('[data-prop=organizer]');await click('dialog.shell-maker [data-inner]');
   await ready();
   await click('[data-divider]');
   await ready();
   await click('[data-view=flat]');
   await ready();
   assert.equal(await page.locator('[data-divider-value=thicknessMm]').inputValue(),'3');
   // 輸入偏心位置
   await page.locator('[data-divider-value=x]').fill('70');
   await ready();
   // 拖曳長隔板中心線
   const drag=async(key,dx,dy)=>{
    const handle=page.locator(`[data-dimension-handle="box-divider-${key}"] circle`).first();
    await handle.scrollIntoViewIfNeeded();
    const box=await handle.boundingBox(),x=box.x+box.width/2,y=box.y+box.height/2;
    assert(box.width>=43 && box.height>=43,'44px touch target');
    assert(await page.evaluate(({x,y,key})=>document.elementFromPoint(x,y)?.closest('[data-dimension-handle]')?.dataset.dimensionHandle==='box-divider-'+key,{x,y,key}),'handle can be hit');
    if(mobile){
     const cdp=await page.context().newCDPSession(page);
     const touch=(type,points)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:points});
     await touch('touchStart',[{x,y}]);
     for(let i=1;i<=4;i++)await touch('touchMove',[{x:x+dx*i/4,y:y+dy*i/4}]);
     await touch('touchEnd',[]);
     await cdp.detach();
    }else{
     await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x+dx,y+dy,{steps:4});await page.mouse.up();
    }
    await ready();
   };
   await shot('before-drag');
   await drag('y',0,-15);
   assert(Number(await page.locator('[data-divider-value=y]').inputValue())>40,'drag moved y');
   await drag('x',15,0);
   assert(Number(await page.locator('[data-divider-value=x]').inputValue())>70,'drag moved x');
   await page.locator('[data-divider-value=x]').fill('70');
   await ready();
   await page.locator('[data-divider-value=y]').fill('32');
   await ready();
   await shot('flat');
   // 超出範圍：不可確認
   await page.locator('[data-divider-value=x]').fill('1');
   await page.locator('.box-confirm:disabled').waitFor();
   await page.locator('[data-divider-value=x]').fill('70');
   await ready();
   const fabrication=page.locator('[data-fabrication] button');
   if(await fabrication.isVisible())await click('[data-fabrication] button');
   await page.locator('[data-tool]').fill('2');
   await page.locator('[data-file=dxf]:enabled').waitFor();
   assert.equal(count(await download(),'CNC_ONLINE'),7);
   await page.locator('[data-tool]').fill('3.175');
   const messages=[];page.on('dialog',d=>{messages.push(d.message());d.dismiss();});
   await page.waitForTimeout(800);
   await shot('reject-3175');
   const rejected=await page.locator('dialog.box-maker').innerText();
   assert(/3\.15/.test(rejected),'3.15 rejection shown: '+rejected.slice(-300));
   await page.getByText('隔板板厚與配合',{exact:true}).click();
   await page.locator('[data-divider-value=thicknessMm]').fill('3.2');
   await ready();
   await page.locator('[data-file=dxf]:enabled').waitFor();
   assert.equal(count(await download(),'CNC_ONLINE'),7);
   await page.locator('[data-method]').selectOption('laser');
   assert.equal(count(await download(),'CUT'),7);
   await click('[data-view=assembled]');
   await ready();
   await shot('assembled');
   await click('.box-confirm');
   await page.locator('dialog.box-maker').waitFor({state:'detached'});
   assert.equal((await snapshot()).comps.length,7);
   assert.equal((await settings()).divider.x,70);
   assert.equal((await settings()).divider.y,32);
   await shot('placed');
   await page.evaluate(()=>blocks.undo());
   assert.equal((await snapshot()).comps.length,0);
   await page.evaluate(()=>blocks.redo());
   assert.equal((await snapshot()).comps.length,7);
   // 重開：gripperPilot 不存檔，改用一般網址加入、重新整理後讀回
   const normal=url.split('?')[0],fresh=await browser.newContext({viewport:{width,height:850},hasTouch:mobile,isMobile:mobile});
   await fresh.addInitScript(()=>localStorage.setItem('blocks.start','design'));const tab=await fresh.newPage();tab.setDefaultTimeout(30000);tab.on('pageerror',e=>errors.push(e.message));
   const tap=async selector=>tab.locator(selector).first()[mobile?'tap':'click']();
   const stored=()=>tab.evaluate(()=>Object.values(localStorage).filter(v=>v.includes('box-divider-v1')).length);
   await tab.goto(normal);await tab.waitForTimeout(2500);
   const gallery=tab.locator('dialog[open]');if(await gallery.count())await tab.keyboard.press('Escape');
   
   await tab.locator('[data-command=props]').first().waitFor({state:'attached'});
   await tap(':is([data-tab=project],[data-command-menu=project]>summary):visible');await tap('[data-fold=works]>summary:visible');await tap('[data-command=props]:visible');await tap('[data-prop=organizer]');await tap('dialog.shell-maker [data-inner]');
   await tab.locator('.box-confirm:enabled').waitFor();await tap('[data-divider]');
   await tab.locator('.box-confirm:enabled').waitFor();await tap('.box-confirm');
   await tab.locator('dialog.box-maker').waitFor({state:'detached'});await tab.waitForTimeout(2500);
   assert(await stored()>0,'autosaved with divider capability');
   await tab.reload();await tab.waitForTimeout(3000);
   if(await gallery.count())await tab.keyboard.press('Escape');
   // 重新讀回後開啟盒體編輯，隔板仍勾選；取消勾選回到五片
   
   await tab.locator('[data-command=props]').first().waitFor({state:'attached'});
   await tap(':is([data-tab=project],[data-command-menu=project]>summary):visible');await tap('[data-fold=works]>summary:visible');await tap('[data-command=props]:visible');await tap('[data-prop=organizer]');await tap('dialog.shell-maker [data-inner]');
   await tab.locator('.box-confirm:enabled').waitFor();
   const options=await tab.locator('select[aria-label="編輯盒體"] option').count();
   assert.equal(options,2,'reloaded box is editable');
   await tab.locator('select[aria-label="編輯盒體"]').selectOption({index:1});
   await tab.locator('.box-confirm:enabled').waitFor();
   assert(await tab.locator('[data-divider]').isChecked(),'divider restored');
   await tap('[data-divider]');await tab.locator('.box-confirm:enabled').waitFor();await tap('.box-confirm');
   await tab.locator('dialog.box-maker').waitFor({state:'detached'});await tab.waitForTimeout(2500);
   assert.equal(await stored(),0,'five panel project no longer needs divider capability');
   await fresh.close();
   assert.deepEqual(errors,[]);
   console.log(width,'PASS enable, type, drag, range block, CNC2, reject 3.15, 3.35 at 3.175, laser, add 7, undo/redo, reload, remove divider');
   await page.close();
  }
 }finally{await browser.close()}
})();

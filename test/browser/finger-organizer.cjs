const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const url=(process.env.TEST_URL||'http://127.0.0.1:8196')+'/blocks.html?gripperPilot=1';
(async()=>{
 const browser=await chromium.launch(process.env.CHROMIUM?{args:['--use-gl=swiftshader']}:{channel:'msedge'});
 try{
  for(const width of [1320,390]){
   const page=await browser.newPage({viewport:{width,height:850},hasTouch:width<500,isMobile:width<500});await page.addInitScript(()=>localStorage.setItem('blocks.start','design'));
   page.setDefaultTimeout(8000);
   const errors=[];
   page.on('pageerror',e=>errors.push(e.message));
   const snapshot=()=>page.evaluate(()=>blocks.gripperPilot.snapshot());
   const click=async selector=>page.locator(selector)[width<500?'tap':'click']();
   await page.goto(url);
   
   await page.locator('[data-command=props]').first().waitFor({state:'attached'});
   await click(':is([data-tab=project],[data-command-menu=project]>summary):visible');await click('[data-fold=works]>summary:visible');await click('[data-command=props]:visible');
   await click('[data-prop=organizer]');await click('dialog.shell-maker [data-inner]');
   await page.locator('.box-confirm:enabled').waitFor();
   assert.equal(await page.locator('[data-joint-kind]').inputValue(),'finger');
   await page.locator('#box-lengthMm').fill('120.5');
   await click('[data-view=flat]');
   await page.locator('.box-confirm:enabled').waitFor();
   await page.getByText('接頭與底板設定',{exact:true}).click();
   await page.locator('[data-segment=length]').fill('51');
   await page.locator('[data-fabrication] button').waitFor();
   assert(await page.locator('[data-file=dxf]').isDisabled());
   await click('[data-fabrication] button');
   await page.locator('[data-file=dxf]:enabled').waitFor();
   for(const d of ['3.175','2','laser']){
    if(d==='laser')await page.locator('[data-method]').selectOption('laser');
    else await page.locator('[data-tool]').fill(d);
    const [download]=await Promise.all([page.waitForEvent('download'),click('[data-file=dxf]')]);
    const text=fs.readFileSync(await download.path(),'utf8');
    assert.equal(text.split('\n'+(d==='laser'?'CUT':'CNC_ONLINE')+'\n').length-1,5);
   }
   await click('.box-confirm');
   await page.locator('dialog.box-maker').waitFor({state:'detached'});
   const work=await snapshot();
   assert.equal(work.comps.length,5);
   assert.equal(work.comps[0].boxPanel.settings.lengthMm,120.5);
   assert.equal(work.fabrication.cnc.toolDiameterMm,2);
   await page.evaluate(()=>blocks.undo());
   assert.equal((await snapshot()).comps.length,0);
   await page.evaluate(()=>blocks.redo());
   assert.equal((await snapshot()).comps.length,5);
   assert.deepEqual(errors,[]);
   console.log(width,'PASS add, revise, download CNC 3.175 / 2 / laser, undo, redo');
   await page.close();
  }
 }finally{await browser.close()}
})();

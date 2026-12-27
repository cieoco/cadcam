// 由外框開始：預設即可加入、點面、拖層線、切用途、改外框、修改既有作品、下載、保存重開。記錄操作數與時間。
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const base=(process.env.TEST_URL||'http://127.0.0.1:8196')+'/blocks.html';
const shots=process.env.SHOT_DIR;
(async()=>{
 const browser=await chromium.launch(process.env.CHROMIUM?{args:['--use-gl=swiftshader']}:{channel:'msedge'});
 try{
  for(const width of [1320,390]){
   const mobile=width<500,errors=[],context=await browser.newContext({viewport:{width,height:850},hasTouch:mobile,isMobile:mobile});
   await context.addInitScript(()=>localStorage.setItem('blocks.startGallerySeen','1'));
   const page=await context.newPage();page.setDefaultTimeout(30000);page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>{errors.push('dialog: '+d.message());d.dismiss();});
   let actions=0;const hit=l=>{actions++;l=typeof l==='string'?page.locator(l).first():l;return l[mobile?'tap':'click']();};
   const shot=async n=>{if(shots)await page.screenshot({path:`${shots}/${n}-${width}.png`});};
   const d=page.locator('dialog.shell-maker'),ready=()=>d.locator('.shell-confirm:enabled').waitFor(),layer=i=>d.locator(`[data-layer="${i}"]`);
   const enter=async()=>{
    if(mobile)await hit('[data-tab=build]');
    await page.locator('[data-add-section=product] summary').waitFor({state:'attached'});
   if(!await page.locator('[data-add-section=product] summary').isVisible())await hit('#creationTools > summary');
    if(!await page.locator('[data-command=organizer]').isVisible())await hit('[data-add-section=product] summary');
    await hit('[data-command=organizer]');await ready();
   };
   const drag=async(key,dx,dy)=>{const h=d.locator(`[data-dimension-handle="${key}"] circle`).first();await h.scrollIntoViewIfNeeded();const b=await h.boundingBox(),x=b.x+b.width/2,y=b.y+b.height/2;await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x+dx,y+dy,{steps:5});await page.mouse.up();await ready();};
   const rows=()=>page.locator('.mate-tree-row').count();
   // 1 從空白做出兩層抽屜櫃
   await page.goto(base);await page.waitForTimeout(1500);
   const start=Date.now();actions=0;await enter();
   await d.getByText(/15 片板，外形 134 × 90 × 121 mm/).waitFor();
   await shot('shell-start');await hit(d.locator('.shell-confirm'));await d.waitFor({state:'detached'});
   const seconds=(Date.now()-start)/1000;console.log(width,`抽屜櫃：${actions} 次點按，自動操作 ${seconds.toFixed(1)} 秒`);assert(seconds<60);
   await page.locator('.mate-tree-row').first().waitFor();assert.equal(await rows(),15);
   // 2 修改既有作品：組立選任一片板 → 修改整組尺寸
   await hit(page.locator('.mate-tree-row').filter({hasText:'抽屜 2・底板'}).locator('.mate-tree-toggle'));
   await hit(page.locator('.mate-tree-row').filter({hasText:'抽屜 2・前板'}).first());
   await hit('#boxGroupEdit');await ready();assert.equal(await d.locator('h2').innerText(),'修改外框作品');
   await d.locator('[data-shell=widthMm]').fill('150');await d.getByText(/第 1 層抽屜外形 126 × 86 × 53 → 142 × 86 × 53 mm/).waitFor();await ready();
   await drag('shell-line-1',0,mobile?-7:-25);const low=Number(await layer(1).locator('input').inputValue()),high=Number(await layer(2).locator('input').inputValue());
   assert(low>56&&Math.abs(low+high-112)<.02,`layer drag ${low}/${high}`);
   await layer(1).locator('input').fill('62.5');await page.keyboard.press('Tab');await ready();assert.equal(await layer(2).locator('input').inputValue(),'49.5');
   await layer(1).locator('input').fill('110');await page.keyboard.press('Tab');await d.getByText(/第 1 層淨高可用 15–97 mm/).waitFor();
   await hit(d.locator('[data-cell="2"]'));await ready();await d.getByText(/移除抽屜「抽屜 2・底板」/).waitFor();assert.equal(await layer(2).locator('select').first().inputValue(),'open');
   await shot('shell-edit');await hit(d.locator('.shell-confirm'));await d.waitFor({state:'detached'});
   await page.waitForTimeout(1500);assert.equal(await rows(),10);await shot('shell-bench');
   await page.evaluate(()=>blocks.undo());await page.waitForTimeout(1000);assert.equal(await rows(),15);
   await page.evaluate(()=>blocks.redo());await page.waitForTimeout(1000);assert.equal(await rows(),10);
   // 3 保存重開後仍可拉抽屜
   await page.waitForTimeout(1500);assert(await page.evaluate(()=>Object.values(localStorage).some(v=>v.includes('box-shell-v1'))),'saved');
   await page.reload();await page.waitForTimeout(2500);await hit('#modeBtnBench');await hit(page.locator('.mate-tree-row').filter({hasText:'抽屜 1・底板'}).first());
   await page.locator('[data-drawer="1"]').getByRole('button',{name:'拉到底'})[mobile?'tap':'click']();await page.getByText('抽屜拉出 56 mm').first().waitFor();
   await context.close();

   // 4 形狀、必敗例與加工
   const fresh=await browser.newContext({viewport:{width,height:850},hasTouch:mobile,isMobile:mobile});await fresh.addInitScript(()=>localStorage.setItem('blocks.startGallerySeen','1'));
   const tab=await fresh.newPage();tab.setDefaultTimeout(30000);tab.on('pageerror',e=>errors.push(e.message));
   const n=tab.locator('dialog.shell-maker'),tap=l=>(typeof l==='string'?tab.locator(l).first():l)[mobile?'tap':'click'](),ok=()=>n.locator('.shell-confirm:enabled').waitFor();
   await tab.goto(base);await tab.waitForTimeout(1500);if(mobile)await tap('[data-tab=build]');
   await tab.locator('[data-add-section=product] summary').waitFor({state:'attached'});
   if(!await tab.locator('[data-add-section=product] summary').isVisible())await tap('#creationTools > summary');
   await tap('[data-add-section=product] summary');await tap('[data-command=organizer]');await ok();
   await tap(n.locator('[data-iso-face=top]'));await n.getByText(/左右容易歪斜/).waitFor();assert.equal(await n.locator('.shell-confirm').isDisabled(),true);
   await tap(n.locator('[data-iso-face=top]'));await ok();
   await tap(n.locator('[data-iso-face=right]'));await n.getByText(/左面、右面與底面要承接其他板/).waitFor();
   await tap(n.locator('[data-face=back]'));await n.getByText('形狀：前開櫃').waitFor();await ok();await n.getByText(/16 片板/).waitFor();
   if(shots)await tab.screenshot({path:`${shots}/shell-front-${width}.png`});
   // 三層三抽屜：21＋1 片，仍可加入
   await tap(n.locator('[data-add]'));await n.locator('[data-shell=heightMm]').fill('180');await ok();
   await n.locator('[data-layer="3"] select').first().selectOption('drawer');await n.getByText(/22 片板，外形 134 × 90 × 180 mm/).waitFor();await ok();
   if(shots)await tab.screenshot({path:`${shots}/shell-three-${width}.png`});
   for(let i=0;i<3;i++)await tap(n.locator('[data-add]'));assert.equal(await n.locator('[data-add]').isDisabled(),true,'最多六層');
   await n.getByText(/至少要 25 mm/).waitFor();assert.equal(await n.locator('.shell-confirm').isDisabled(),true);
   for(let i=6;i>3;i--)await tap(n.locator(`[data-layer="${i}"] button`));await ok();
   await n.locator('[data-tool]').fill('2');await n.locator('[data-file=dxf]:enabled').waitFor();
   const [file]=await Promise.all([tab.waitForEvent('download'),tap(n.locator('[data-file=dxf]'))]);assert.equal(fs.readFileSync(await file.path(),'utf8').split('\nCNC_ONLINE\n').length-1,22);
   await tap(n.locator('[data-face=front]'));await n.getByText(/六面全封閉/).waitFor();await tap(n.locator('[data-face=top]'));await n.getByText('形狀：開口盒').waitFor();await n.getByText(/內部是 128 × 84 × 177 mm.*高 25–120/).waitFor();
   await n.locator('[data-shell=heightMm]').fill('100');await ok();await n.getByText(/5 片板，外形 134 × 90 × 100 mm/).waitFor();
   if(shots)await tab.screenshot({path:`${shots}/shell-box-${width}.png`});
   // 改回三抽屜櫃加入作品，量開啟與拉抽屜的反應
   await tap(n.locator('[data-face=front]'));await tap(n.locator('[data-face=top]'));await n.locator('[data-shell=heightMm]').fill('180');await n.getByText('形狀：前開櫃').waitFor();await ok();
   await tap(n.locator('.shell-confirm'));await n.waitFor({state:'detached'});await tab.locator('.mate-tree-row').first().waitFor();assert.equal(await tab.locator('.mate-tree-row').count(),22);
   assert.equal(await tab.locator('.mate-tree-row:visible').count(),10,'清單只列櫃體七片與三個抽屜');
   await tap(tab.locator('.mate-tree-row').filter({hasText:'抽屜 3・底板'}).first());const t0=Date.now();
   await tap(tab.locator('[data-drawer="3"]').getByRole('button',{name:'拉到底'}));await tab.getByText(/抽屜拉出 5/).first().waitFor();console.log(width,`22 片時拉出抽屜 ${Date.now()-t0} ms`);
   await tab.waitForTimeout(2000);if(shots)await tab.screenshot({path:`${shots}/shell-three-bench-${width}.png`});
   await tab.reload();await tab.waitForTimeout(2500);await tap('#modeBtnBench');await tab.locator('.mate-tree-row').first().waitFor();assert.equal(await tab.locator('.mate-tree-row').count(),22,'重開不少片');
   assert.deepEqual(errors,[]);await fresh.close();
   console.log(width,'PASS create, edit, drag line, type, toggle, undo/redo, reload, faces, limits, export');
  }
 }finally{await browser.close();}
})();

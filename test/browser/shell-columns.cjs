// 左右分格：選格數、點格切用途、拖直線、自動對齊、數值、必敗例、加入、拉右格抽屜、修改、一句話、重開。
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const base=(process.env.TEST_URL||'http://127.0.0.1:8196')+'/blocks.html',shots=process.env.SHOT_DIR;
(async()=>{
 const browser=await chromium.launch(process.env.CHROMIUM?{args:['--use-gl=swiftshader']}:{channel:'msedge'});
 try{
  for(const width of [1320,390]){
   const mobile=width<500,errors=[],context=await browser.newContext({viewport:{width,height:850},hasTouch:mobile,isMobile:mobile});
   await context.addInitScript(()=>localStorage.setItem('blocks.startGallerySeen','1'));
   const page=await context.newPage();page.setDefaultTimeout(30000);page.on('pageerror',e=>errors.push(e.message));
   const hit=l=>(typeof l==='string'?page.locator(l).first():l)[mobile?'tap':'click'](),d=page.locator('dialog.shell-maker'),ready=()=>d.locator('.shell-confirm:enabled').waitFor(),shot=async n=>{if(shots)await page.screenshot({path:`${shots}/${n}-${width}.png`});};
   const col=(i,j)=>d.locator(`[data-col="${i}-${j}"]`),wide=async(i,j)=>Number(await col(i,j).locator('input').inputValue()),rows=()=>page.locator('.mate-tree-row').count();
   const parts=(i,n)=>d.locator(`[data-layer="${i}"] select`).nth(1).selectOption(String(n));
   const drag=async(key,dx)=>{const h=d.locator(`[data-dimension-handle="${key}"] circle`).first();await h.scrollIntoViewIfNeeded();const b=await h.boundingBox(),x=b.x+b.width/2,y=b.y+b.height/2;await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x+dx,y,{steps:6});await page.mouse.up();await page.waitForTimeout(400);};
   await page.goto(base);await page.waitForTimeout(1500);if(mobile)await hit('[data-tab=build]');await page.locator('[data-add-section=product] summary').waitFor({state:'attached'});
   if(!await page.locator('[data-add-section=product] summary').isVisible())await hit('#creationTools > summary');
   await hit('[data-add-section=product] summary');await hit('[data-command=organizer]');await ready();
   await d.locator('[data-shell=widthMm]').fill('300');await d.locator('[data-shell=depthMm]').fill('150');await ready();
   // 下層分兩格：左抽屜、右開放
   await parts(1,2);await d.getByText(/16 片板/).waitFor();await ready();assert.equal(await wide(1,1),145.5);
   await hit(d.locator('[data-cell="1-2"]'));await d.getByText(/第 1 層右格抽屜/).waitFor();await ready();await d.getByText(/21 片板/).waitFor();
   await parts(2,2);await ready();
   // 上層隔板拖開，再拖近下層時自動對齊
   await drag('shell-bar-2-1',mobile?12:40);await ready();const moved=await wide(2,1);assert(moved>160,'moved '+moved);
   await drag('shell-bar-2-1',mobile?-10:-36);await ready();assert.equal(await wide(2,1),145.5,'snaps to the divider below');
   // 數值太近會說明
   await col(2,1).locator('input').fill('150');await page.keyboard.press('Tab');await d.getByText(/隔板只差 4\.5 mm/).waitFor();assert.equal(await d.locator('.shell-confirm').isDisabled(),true);
   await col(2,1).locator('input').fill('200');await page.keyboard.press('Tab');await ready();assert.equal(await wide(2,2),91);
   await col(2,1).locator('input').fill('290');await page.keyboard.press('Tab');await d.getByText(/第 2 層左格淨寬可用 15–276 mm/).waitFor();
   await shot('cols');await hit(d.locator('.shell-confirm'));await d.waitFor({state:'detached'});await page.locator('.mate-tree-row').first().waitFor();assert.equal(await rows(),22);
   // 右格抽屜可獨立拉出，左格不動
   await hit(page.locator('.mate-tree-row').filter({hasText:'抽屜 2・底板'}).first());await page.getByText('第 1 層右格 · 拉出量（mm）').waitFor();await hit(page.locator('[data-drawer]').getByRole('button',{name:'拉到底'}));await page.getByText(/抽屜拉出 11/).first().waitFor();
   await page.waitForTimeout(1500);await shot('cols-bench');
   // 修改：一句話改成每層兩個抽屜
   await hit('#boxGroupEdit');await ready();await d.locator('[data-brief]').fill('兩層，每層兩個抽屜');await hit(d.locator('[data-read]'));await d.getByText(/27 片板/).waitFor();await ready();
   await hit(d.locator('.shell-confirm'));await d.waitFor({state:'detached'});await page.waitForTimeout(1500);assert.equal(await rows(),27);
   await page.evaluate(()=>blocks.undo());await page.waitForTimeout(800);assert.equal(await rows(),22);
   await page.waitForTimeout(1500);await page.reload();await page.waitForTimeout(2500);await hit('#modeBtnBench');await page.locator('.mate-tree-row').first().waitFor();assert.equal(await rows(),22);
   assert(await page.evaluate(()=>Object.values(localStorage).some(v=>v.includes('box-shell-cols-v1'))));
   assert.deepEqual(errors,[]);await context.close();
   console.log(width,'PASS split, toggle, drag, snap, type, limits, bench drawer, sentence edit, undo, reload');
  }
 }finally{await browser.close();}
})();

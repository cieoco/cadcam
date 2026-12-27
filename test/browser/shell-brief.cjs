// 文字描述與 AI 回覆：讀句、假設說明、複製提示、貼回覆、壞輸入不改候選、修改既有作品；全程不連外。
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const origin=process.env.TEST_URL||'http://127.0.0.1:8196',shots=process.env.SHOT_DIR;
(async()=>{
 const browser=await chromium.launch(process.env.CHROMIUM?{args:['--use-gl=swiftshader']}:{channel:'msedge'});
 try{
  for(const width of [1320,390]){
   const mobile=width<500,errors=[],outside=[],context=await browser.newContext({viewport:{width,height:850},hasTouch:mobile,isMobile:mobile,permissions:['clipboard-read','clipboard-write']});
   await context.addInitScript(()=>localStorage.setItem('blocks.startGallerySeen','1'));
   const page=await context.newPage();page.setDefaultTimeout(30000);page.on('pageerror',e=>errors.push(e.message));
   const hit=l=>(typeof l==='string'?page.locator(l).first():l)[mobile?'tap':'click'](),d=page.locator('dialog.shell-maker'),ready=()=>d.locator('.shell-confirm:enabled').waitFor(),note=d.locator('[data-brief-note]');
   const read=async t=>{await d.locator('[data-brief]').fill(t);await hit(d.locator('[data-read]'));},value=k=>d.locator(`[data-shell=${k}]`).inputValue();
   await page.goto(origin+'/blocks.html');await page.waitForTimeout(1500);page.on('request',r=>{if(!r.url().startsWith(origin)&&!/^(data|blob):/.test(r.url()))outside.push(r.url());});
   if(mobile)await hit('[data-tab=build]');await page.locator('[data-add-section=product] summary').waitFor({state:'attached'});
   if(!await page.locator('[data-add-section=product] summary').isVisible())await hit('#creationTools > summary');
   await hit('[data-add-section=product] summary');await hit('[data-command=organizer]');await ready();
   // 一句話
   await read('寬 30 深 20 高 36，三個抽屜，前面打開');await d.getByText(/22 片板，外形 300 × 200 × 360 mm/).waitFor();await ready();
   assert.match(await note.innerText(),/讀到：外寬 300 mm.*替您假設：.*公分/);
   if(shots)await page.screenshot({path:`${shots}/brief-${width}.png`});
   // 看不懂時不改目前候選
   await read('幫我做得漂亮一點');await d.getByText(/沒有套用：沒有讀到尺寸/).waitFor();assert.equal(await value('widthMm'),'300');assert.equal(await d.locator('.shell-confirm').isEnabled(),true);
   await read('兩層三個抽屜');await d.getByText(/沒有套用：寫了 2 層/).waitFor();assert.equal(await d.locator('[data-layer]').count(),3);
   // 只改一項
   await read('高改成 25 公分');await d.getByText(/外形 300 × 200 × 250 mm/).waitFor();await ready();
   // 複製給 AI 再貼回覆
   await d.locator('[data-brief]').fill('放三本 A5 筆記本和文具');await hit(d.locator('[data-copy]'));await d.getByText(/已複製。貼到您用的 AI/).waitFor();
   const prompt=await page.evaluate(()=>navigator.clipboard.readText());assert(prompt.includes('放三本 A5 筆記本和文具')&&prompt.includes('"heightMm":250')&&prompt.includes('cadcam-shell-v1'));
   await read('好的，這是結果：\n```json\n{"format":"cadcam-shell-v1","widthMm":240,"depthMm":170,"heightMm":200,"open":["front"],"layers":[{"use":"drawer","clearMm":60},{"use":"open"}]}\n```');
   await d.getByText(/已讀取 AI 的回覆/).waitFor();await d.getByText(/外形 240 × 170 × 200 mm/).waitFor();await ready();assert.equal(await d.locator('[data-layer="1"] input').inputValue(),'60');assert.equal(await d.locator('[data-layer="2"] select').first().inputValue(),'open');
   await read('{"widthMm":900,"doors":2}');await d.getByText(/沒有套用：.*doors.*超出範圍|沒有套用：.*超出範圍/).waitFor();assert.equal(await value('widthMm'),'240');
   await hit(d.locator('.shell-confirm'));await d.waitFor({state:'detached'});await page.locator('.mate-tree-row').first().waitFor();assert.equal(await page.locator('.mate-tree-row').count(),11);
   // 修改既有作品：抽屜沿用同一組
   await hit(page.locator('.mate-tree-row').filter({hasText:'抽屜 1・底板'}).first());await hit('#boxGroupEdit');await ready();
   await read('兩個抽屜');await d.getByText(/16 片板/).waitFor();await ready();await hit(d.locator('.shell-confirm'));await d.waitFor({state:'detached'});await page.waitForTimeout(1500);assert.equal(await page.locator('.mate-tree-row').count(),16);
   await page.evaluate(()=>blocks.undo());await page.waitForTimeout(800);assert.equal(await page.locator('.mate-tree-row').count(),11);
   assert.deepEqual(errors,[]);assert.deepEqual(outside,[],'沒有連外');await context.close();
   console.log(width,'PASS sentence, assumptions, bad input, partial change, copy prompt, AI reply, edit, undo, no network');
  }
 }finally{await browser.close();}
})();

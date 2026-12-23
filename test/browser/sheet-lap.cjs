const {chromium}=require(process.env.PLAYWRIGHT_MODULE);
const assert=require('node:assert/strict');
(async()=>{const browser=await chromium.launch({channel:'msedge'});
try{
for(const width of [1340,390]){
const p=await browser.newPage({viewport:{width,height:900},hasTouch:width<500,isMobile:width<500});
p.setDefaultTimeout(3200);p.on('pageerror',e=>console.log('ERR',e.message));p.on('dialog',d=>d.accept());
await p.goto('http://127.0.0.1:8196/blocks.html');
await p.waitForFunction(()=>window.blocks?.designDebug);
await p.waitForTimeout(1200);if(await p.locator('dialog[open]').count())await p.keyboard.press('Escape');
const snap=()=>p.evaluate(async()=>{const {S}=await import(document.querySelector('script[type=importmap]')?JSON.parse(document.querySelector('script[type=importmap]').textContent).imports['./js/blocks/state.js']:'/js/blocks/state.js');return {comps:S.comps}}),click=s=>p.locator(s).click(),txt=()=>p.locator('body').innerText();
for(const length of ['119.5','79.5']){
 if(length==='79.5'){await p.getByText('＋ 新設計',{exact:true}).click();await p.waitForTimeout(450);}
 if(width<500)await click('[data-tab=build]');
 if(!await p.locator('[data-command=plate]').isVisible())await click('#creationTools summary');
 await click('[data-command=plate]');await p.waitForTimeout(230);await p.getByLabel('無孔自由板').check();
 for(const [key,v]of Object.entries({lengthMm:length,heightMm:'45',thicknessMm:'3.2'}))await p.locator('[data-blank-mm='+key+']').fill(v);
 await p.locator('[data-blank-mm=thicknessMm]').press('Enter');
 assert.equal((await snap()).comps.at(-1).boxPanel.role,'sheet');
}
await click('#modeBtnBench');await p.waitForTimeout(550);
for(const id of ['Mod1','Mod2']){await click('[data-design-source='+id+']');await p.getByText('確認放入',{exact:true}).click();await p.waitForTimeout(450);}
const hit=name=>p.getByText(name,{exact:true}).click();
await hit('十字插接'); await p.getByLabel(/上開槽/).fill('69.75');await p.getByLabel(/下開槽/).fill('31.75');await hit('接上');await p.waitForTimeout(600);

assert.equal((await snap()).comps[1].boxPanel.settings.lap.at,31.75);
await hit('調整十字插接');
const graph=p.getByLabel('十字插接位置');
await graph.scrollIntoViewIfNeeded();
const pt=await graph.evaluate(g=>{const m=g.getScreenCTM(),c=g.querySelector('circle');const v=new DOMPoint(+c.getAttribute('cx'),+c.getAttribute('cy')).matrixTransform(m);return {x:v.x,y:v.y,dx:m.a*18}});
await p.mouse.move(pt.x,pt.y);await p.mouse.down();await p.mouse.move(pt.x+pt.dx,pt.y,{steps:5});await p.mouse.up();
assert.equal(await p.getByLabel(/上開槽/).inputValue(),'81');
assert.equal(await p.getByLabel(/下開槽/).inputValue(),'31.75');
await p.getByLabel(/上開槽/).fill('1');
assert(await p.getByText('套用修改',{exact:true}).isDisabled());
await p.locator('.bench-btn').filter({hasText:/^取消$/}).click();
assert.equal((await snap()).comps[0].boxPanel.settings.lap.at,69.75);
await hit('調整十字插接');
await p.getByLabel(/上開槽/).fill('55.5');await hit('套用修改');
await p.waitForTimeout(400);assert.equal((await snap()).comps[0].boxPanel.settings.lap.at,55.5);
await p.evaluate(()=>blocks.undo());await p.waitForTimeout(300);
assert.equal((await snap()).comps[0].boxPanel.settings.lap.at,69.75);
await p.evaluate(()=>blocks.redo());await p.waitForTimeout(300);
assert.equal((await snap()).comps[0].boxPanel.settings.lap.at,55.5);
await click('#mateDetach');await p.getByText(/整組拆下/).click();
await p.waitForTimeout(300);assert((await snap()).comps.every(c=>!c.boxPanel.settings.lap));
await hit('十字插接');await hit('接上');await p.waitForTimeout(400);assert((await snap()).comps.every(c=>c.boxPanel.settings.lap));
await p.waitForTimeout(2300);await p.reload();await p.waitForTimeout(1400);await p.waitForFunction(()=>window.blocks?.designDebug);
assert((await snap()).comps.length===2&&(await snap()).comps.every(c=>c.boxPanel.settings.lap));
console.log(width,'PASS');await p.close();
}}finally{await browser.close()}})()

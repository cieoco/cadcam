// Actual rendered pixels identify the target; interaction uses mouse/touch, not a test selection API.
const assert=require('node:assert/strict'),fs=require('node:fs/promises');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const output='output/preview-edit';
async function pixel(page,part){
 const canvas=page.locator('#view3d canvas');
 const screenshot=await canvas.screenshot();
 const point=await canvas.evaluate(async (target,{src,part})=>{
  const img=new Image();img.src=src;await img.decode();
  const buffer=document.createElement('canvas');
  const w=buffer.width=img.width,h=buffer.height=img.height;
  const ctx=buffer.getContext('2d');ctx.drawImage(img,0,0);
  const data=ctx.getImageData(0,0,w,h).data;
  const at=(x,y)=>{
   const i=4*(y*w+x),r=data[i],g=data[i+1],b=data[i+2];
   return part==='arm'?r>80&&r>g*1.25&&g>b*1.5:g>r+9&&b>r+6&&g>=b&&r>70;
  };
  const points=[];let sx=0,sy=0;
  for(let y=3;y<h-3;y++)for(let x=3;x<w-3;x++){
   if(at(x,y)&&at(x-2,y)&&at(x+2,y)&&at(x,y-2)&&at(x,y+2)){points.push({x,y});sx+=x;sy+=y;}
  }
  if(points.length<=5)return null;
  const cx=sx/points.length,cy=sy/points.length,box=target.getBoundingClientRect();
  const dist=p=>Math.hypot(p.x-cx,p.y-cy);
  const p=points.reduce((a,b)=>dist(a)<dist(b)?a:b);
  return {x:box.x+p.x*box.width/w,y:box.y+p.y*box.height/h};
 },{src:'data:image/png;base64,'+screenshot.toString('base64'),part});
 assert.ok(point,part+' has a visible interior touch point');
 return point;
}
const base=process.env.TEST_URL;
assert.ok(base,'TEST_URL is required');
(async()=>{
 await fs.mkdir(output,{recursive:true});
 const browser=await chromium.launch(process.env.CHROMIUM?{args:['--use-gl=swiftshader']}:{channel:'msedge'});const results=[];
 try{for(const viewport of [{width:1280,height:900},{width:390,height:844},{width:360,height:640}]){
  const mobile=viewport.width<500,context=await browser.newContext({viewport,isMobile:mobile,hasTouch:mobile}),page=await context.newPage(),errors=[];
  page.setDefaultTimeout(60000);page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
  await page.goto(base+'/blocks.html?start=design');
  await page.waitForFunction(()=>window.blocks);
  assert.equal(await page.evaluate(()=>blocks.loadExample('hydraulic-h01')),true);
  await page.locator('#syringeControls').waitFor();
  const state=()=>page.evaluate(async()=>{const {S}=await import('./js/blocks/state.js');return {comps:S.comps,params:S.topo.params,undo:S.undoStack.length,selected:S.selectedLinkId};});
  const baseline=await state();
  const enter=async()=>{await page.evaluate(()=>window.blocks.toggle3D());await page.locator('#view3d canvas').waitFor({state:'visible'});await page.waitForTimeout(1200);};
  await enter();let p=await pixel(page,'arm');
  // Moving out and back remains a camera gesture, not a tap.
  await page.mouse.move(p.x,p.y);await page.mouse.down();await page.mouse.move(p.x+40,p.y,{steps:5});await page.mouse.move(p.x,p.y,{steps:5});await page.mouse.up();
  assert.ok(await page.locator('#view3d').isVisible());assert.deepEqual(await state(),baseline);
  if(mobile){
   const cdp=await context.newCDPSession(page);
   await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:p.x,y:p.y}]});
   await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:p.x,y:p.y},{x:p.x+35,y:p.y+35}]});
   await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[{x:p.x,y:p.y}]});
   await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
   assert.ok(await page.locator('#view3d').isVisible());
   await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:p.x,y:p.y}]});
   await cdp.send('Input.dispatchTouchEvent',{type:'touchCancel',touchPoints:[]});await cdp.detach();
   assert.ok(await page.locator('#view3d').isVisible());
  }
  p=await pixel(page,'arm');await page.screenshot({path:`${output}/${viewport.width}-before-pick.png`});
  if(mobile)await page.touchscreen.tap(p.x,p.y);else await page.mouse.click(p.x,p.y);
  await page.locator('#view3d').waitFor({state:'hidden'});
  const selected=await state();assert.equal(selected.selected,'H1Arm');assert.deepEqual({...selected,selected:baseline.selected},baseline);
  const expandSheet=async()=>{
   if(mobile&&await page.evaluate(()=>(document.body.dataset.sheet||'collapsed')==='collapsed'))await page.locator('#sheetMore').click();
  };
  await expandSheet();
  await page.locator('#memberDimensionInput').waitFor();
  assert.equal(Number(await page.locator('#memberDimensionInput').inputValue()),baseline.params.H1Arm);
  assert.equal(await page.locator('#lenEditor input[type=range]').count(),0,'member editor no longer duplicates the graphical dimension with a range slider');
  await page.screenshot({path:`${output}/${viewport.width}-selected.png`});
  // The original dimension setter still owns validation, undo and persistence.
  await page.locator('#memberDimensionInput').fill('84');await page.locator('#memberDimensionInput').press('Tab');
  const edited=await state();assert.equal(edited.params.H1Arm,84);assert.equal(edited.undo,baseline.undo+1);
  await page.evaluate(()=>window.blocks.undo());const restored=await state();
  assert.deepEqual(restored.params,baseline.params);assert.deepEqual(restored.comps,baseline.comps);assert.equal(restored.undo,baseline.undo);
  await enter();p=await pixel(page,'syringe');
  if(mobile)await page.touchscreen.tap(p.x,p.y);else await page.mouse.click(p.x,p.y);
  await page.locator('#view3d').waitFor({state:'hidden'});
  await page.locator('#syringeEditor').waitFor({state:'attached'});
  await expandSheet();
  await page.locator('#syringeEditor').waitFor({state:'visible'});
  const beforeCancel=await state();assert.deepEqual(beforeCancel.comps,baseline.comps);
  await page.locator('#syringeEditor').getByRole('button',{name:'完成',exact:true}).click();
  await page.locator('#syringeEditor').waitFor({state:'hidden'});assert.deepEqual(await state(),beforeCancel);
  await page.screenshot({path:`${output}/${viewport.width}-after-cancel.png`});
  assert.deepEqual(errors,[]);results.push({viewport,pick:true,drag:true,multitouch:mobile,dimensionUndo:true,syringeCancel:true,errors});await context.close();
 }}finally{await browser.close();}
 await fs.writeFile(`${output}/results.json`,JSON.stringify(results,null,2));console.log(JSON.stringify(results));
})().catch(e=>{console.error(e);process.exitCode=1;});

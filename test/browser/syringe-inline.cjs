const assert=require('node:assert/strict'),fs=require('node:fs/promises');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const base=process.env.TEST_URL;
assert.ok(base,'TEST_URL is required');
(async()=>{
 const output='output/syringe-inline';await fs.mkdir(output,{recursive:true});
 const browser=await chromium.launch(process.env.CHROMIUM?{args:['--use-gl=swiftshader']}:{channel:'msedge'});const results=[];
 try{for(const viewport of [{width:1280,height:900},{width:390,height:844},{width:360,height:640},{width:844,height:390}]){
  console.log('viewport',viewport);const mobile=viewport.width<500,context=await browser.newContext({viewport,isMobile:mobile,hasTouch:mobile}),page=await context.newPage(),errors=[];let asks=0;
  page.setDefaultTimeout(60000);page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>{errors.push(d.message());return d.dismiss();});
  await page.goto(base+'/blocks.html?start=design&gripperPilot=1');
  await page.waitForFunction(()=>window.blocks?.gripperPilot);
  assert.equal(await page.evaluate(()=>blocks.loadExample('hydraulic-h07')),true);
  await page.locator('#syringeControls').waitFor();
  const snapshot=()=>page.evaluate(()=>JSON.stringify(blocks.gripperPilot.snapshot()));
  const undoCount=()=>page.evaluate(async()=>{const {S}=await import('./js/blocks/state.js');return S.undoStack.length;});
  const baseline=await snapshot(),count=await undoCount();
  // Click the visible syringe itself, not a test-only action.
  const editor=page.locator('#syringeEditor'),settings=page.getByRole('button',{name:'針筒設定',exact:true});
  const body=page.locator('#stageSvg [data-syringe] line[stroke="#d6e9e5"]');
  if(mobile)await page.locator('#sheetBar').waitFor();
  await body.waitFor({state:'attached'});
  const settle=()=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
  await settle();
  // input.js gives nodes within 24 CSS pixels priority over a touch on the barrel.
  const barrelPoint=()=>body.evaluate(async(line,mobile)=>{
   const {getScale,worldFromScreen}=await import('./js/blocks/view.js');
   const {nearestNodeId}=await import('./js/blocks/tools.js');
   const matrix=line.getScreenCTM(),length=line.getTotalLength();
   for(let i=0;i<=18;i++){
    const q=line.getPointAtLength(length*(.5+(i%2?1:-1)*Math.ceil(i/2)*.05));
    const client=q.matrixTransform(matrix),x=Math.round(client.x),y=Math.round(client.y);
    if(document.elementFromPoint(x,y)!==line)continue;
    if(mobile&&nearestNodeId(worldFromScreen(q.x,q.y),[],26/(matrix.a*getScale())))continue;
    return {x,y};
   }
  },mobile);
  let point=await barrelPoint();
  for(let i=0;mobile&&!point&&i<10;i++){
   const box=await body.boundingBox();
   await page.mouse.move(box.x+box.width/2,box.y+box.height/2);
   await page.mouse.wheel(0,-100);
   await settle();
   point=await barrelPoint();
  }
  assert.ok(point,'visible syringe barrel clear of joint touch targets');
  if(mobile)await page.touchscreen.tap(point.x,point.y);else await page.mouse.click(point.x,point.y);
  // A canvas tap can collapse the sheet on pointerup after the barrel opens the editor.
  const expandSheet=async()=>{
   await settle();
   if(mobile&&await page.evaluate(()=>(document.body.dataset.sheet||'collapsed')==='collapsed'))await page.locator('#sheetMore').click();
  };
  const waitForEditor=async()=>{
   await editor.waitFor({state:'attached'});await expandSheet();await editor.waitFor();
   await settle();
  };
  await waitForEditor();
  assert.equal(await page.locator('#syringeInstallation[open]').count(),0);assert.equal(await page.locator('#syringeEditor svg,#syringeEditor input[type=range]').count(),0);
  assert.equal(await snapshot(),baseline);
  const precise=editor.locator('summary',{hasText:'位置與角度數值'}),more=editor.locator('summary',{hasText:'連接與其他設定'});
  const expand=async summary=>{if(!await summary.evaluate(n=>n.parentElement.open))await summary.click();};
  const numbers=async()=>{
   if(!await editor.isVisible())await settings.click();
   await waitForEditor();
   await expand(precise);
  };
  await numbers();
  const x=editor.getByRole('textbox',{name:'位置 X (mm)',exact:true}),oldX=await x.inputValue();
  const review=async accept=>{
   await expandSheet();
   // 移孔在面板內預覽，確認前不得寫入作品或增加復原步數。
   assert.match(await editor.locator('[role=status]').innerText(),/固定孔將依候選位置更新/);
   assert.equal(await snapshot(),baseline);assert.equal(await undoCount(),count);asks++;
   await editor.getByRole('button',{name:accept?'確認套用':'取消修改',exact:true}).click();
  };
  const undo=async(initialCount=count)=>{
   assert.notEqual(await snapshot(),baseline);assert.equal(await undoCount(),initialCount+1);
   await page.evaluate(()=>blocks.undo());assert.equal(await snapshot(),baseline);assert.equal(await undoCount(),initialCount);
  };
  await x.fill('-');await x.press('Escape');assert.equal(await snapshot(),baseline);assert.equal(await undoCount(),count);
  const moveX=async()=>{await x.fill(String(Number(oldX)+8));await x.press('Tab');};
  await moveX();await review(false);assert.equal(await snapshot(),baseline);assert.equal(await undoCount(),count);
  assert.equal(await x.inputValue(),oldX,'declined holes restore the displayed number');
  await moveX();await review(true);assert.equal(Number(await x.inputValue()),Number(oldX)+8);await undo();
  await numbers();
  const angle=editor.getByRole('textbox',{name:'方向 (°)',exact:true});
  await angle.fill('1');await angle.press('Tab');await review(true);await undo();
  await page.locator('#syringeControls input[type=range]').focus();await page.keyboard.press('ArrowRight');
  assert.equal(await editor.getByText('關閉（不套用）').count(),0,'stroke does not require review');await undo();
  await numbers();
  // Drag previews share the numbers. Moving mounting holes also requires confirmation after release.
  const handle=()=>page.locator('[data-dimension-handle="syringe-position"] circle').first();
  const center=async()=>{const r=await handle().boundingBox();assert.ok(r&&r.width>=43);return {x:r.x+r.width/2,y:r.y+r.height/2};};
  await page.screenshot({path:`${output}/${viewport.width}-before-drag.png`});let p=await center();console.log('handle',p);const controls=await page.locator('.controls').boundingBox();if(mobile)assert.ok(p.y+22<controls.y,'handle remains above playback toolbar');
  const cdp=mobile?await context.newCDPSession(page):null;
  const start=async p=>{if(mobile)await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[p]});else{await page.mouse.move(p.x,p.y);await page.mouse.down();}};
  const move=async p=>{if(mobile)await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[p]});else await page.mouse.move(p.x,p.y,{steps:5});};
  const end=async()=>mobile?cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]}):page.mouse.up();
  await start(p);await move({x:p.x+12,y:p.y-12});await page.waitForTimeout(100);assert.equal(await snapshot(),baseline);assert.notEqual(await x.inputValue(),oldX);
  if(mobile)await cdp.send('Input.dispatchTouchEvent',{type:'touchCancel',touchPoints:[]});else{await page.keyboard.press('Escape');await page.mouse.up();}
  assert.equal(await snapshot(),baseline);assert.equal(await x.inputValue(),oldX);
  p=await center();await start(p);await move({x:p.x+8,y:p.y-8});await end();await review(true);assert.notEqual(await snapshot(),baseline);assert.equal(await undoCount(),count+1);
  const moved=await snapshot();await undo();
  await page.evaluate(s=>blocks.gripperPilot.reopen(JSON.parse(s)),moved);assert.equal(await snapshot(),moved);await page.evaluate(s=>blocks.gripperPilot.reopen(JSON.parse(s)),baseline);
  if(!await editor.isVisible())await settings.click();
  await waitForEditor();
  if(mobile){p=await center();await start(p);await move({x:p.x+8,y:p.y-8});await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:p.x+8,y:p.y-8},{x:p.x+50,y:p.y-8}]});await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});assert.equal(await snapshot(),baseline);await cdp.detach();}
  await numbers();
  // Exact invalid positions cannot be silently clamped into a different mounting location.
  await x.fill('99999');await x.press('Tab');assert.equal(await snapshot(),baseline);assert.ok((await page.locator('#syringeEditor [role=status]').innerText()).length);await x.fill(oldX);await x.press('Tab');
  await expand(more);const offset=page.getByRole('spinbutton',{name:'固定環距筒尾 (mm)',exact:true});
  const reopenedCount=await undoCount();
  await offset.fill('45');await offset.press('Tab');assert.equal(await editor.getByText('關閉（不套用）').count(),0,'barrel through clamp does not relocate holes');assert.equal(JSON.parse(await snapshot()).comps.find(c=>c.type==='syringe').installation.barrelOffsetMm,45);await undo(reopenedCount);
  await numbers();await expand(more);await page.waitForTimeout(100);await page.screenshot({path:`${output}/${viewport.width}x${viewport.height}-after.png`});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  await editor.getByRole('button',{name:'完成',exact:true}).click();assert.equal(await page.locator('[data-dimension-handle^="syringe-"]').count(),0);
  await settings.click();await editor.waitFor();await page.evaluate(()=>blocks.selectLink('H7Turn'));assert.ok(!(await page.locator('#syringeEditor').isVisible()),'selection changes close prior editor');
  assert.deepEqual(errors,[]);results.push({viewport,review:asks,touch:mobile,cancel:true,undo:true,reopen:true,errors});await context.close();
 }}finally{await browser.close();}
 await fs.writeFile(`${output}/results.json`,JSON.stringify(results,null,2));console.log(JSON.stringify(results));
})().catch(e=>{console.error(e);process.exitCode=1;});

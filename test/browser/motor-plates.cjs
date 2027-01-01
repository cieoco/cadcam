// TT／N20 標準板：載入範例 → 播放 → 輸出孔數、固定孔不可點、安裝面板（2D／3D）、數值／拖拉／精確輸入、跨設計安裝。
const assert=require('node:assert/strict'),fs=require('node:fs/promises');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const base=process.env.TEST_URL;
assert.ok(base,'TEST_URL is required');
const output='output/tt-n20-plates/browser';
(async()=>{
 await fs.mkdir(output,{recursive:true});
 const browser=await chromium.launch(process.env.CHROMIUM?{args:['--use-gl=swiftshader']}:{channel:'msedge'});
 const results=[],clickableMounts=[];
 try{for(const width of [1280,390]){
  const mobile=width<500,context=await browser.newContext({viewport:{width,height:mobile?844:900},isMobile:mobile,hasTouch:mobile}),page=await context.newPage(),errors=[];
  page.setDefaultTimeout(60000);page.on('dialog',d=>d.accept());page.on('pageerror',e=>errors.push(e.message));
  for(const type of['tt','n20']){
   console.log('motor plate',width,type);
   await page.goto(`${base}/blocks.html?gripperPilot=1&example=motor-plate-${type}`);
   await page.getByRole('button',{name:'載入此範例',exact:true}).click();
   await page.waitForFunction(()=>blocks.gripperPilot.snapshot().comps.some(c=>c.isInput));
   const snap=()=>page.evaluate(()=>blocks.gripperPilot.snapshot());
   // 同時核對驅動角與畫布上各輸出孔的相對位置，排除只改變視角。
   const hornPose=()=>page.locator('#stageSvg [data-output-horn] circle').evaluateAll(nodes=>{
    const pts=nodes.map(n=>[n.cx.baseVal.value,n.cy.baseVal.value]);
    return pts.slice(1).map(([x,y])=>Math.atan2(y-pts[0][1],x-pts[0][0]));
   });
   const startPose=await hornPose();
   assert.ok(startPose.length);
   await page.locator('#playBtn').click();
   await page.waitForFunction(async()=>Math.abs((await import('./js/blocks/state.js')).S.theta)>1);
   await page.locator('#playBtn').click();
   assert.notDeepEqual(await hornPose(),startPose,'播放後輸出孔應繞軸移動');
   const before=await snap(),input=before.comps.find(c=>c.isInput),axis=input.p1.id;
   await page.evaluate(()=>blocks.fitView());
   // 輸出孔數：TT 三孔、N20 五孔
   assert.equal(await page.locator(`[data-output-horn="${input.id}"] circle`).count(),type==='tt'?3:5);
   // 輪轂／軸孔圈是裝飾圖形，不是畫布上的連接目標（沒有 data-id）
   assert.equal(await page.locator(`[data-output-horn="${input.id}"] circle[data-id]`).count(),0,'hub holes are decorative, not connection targets');
   // 固定孔不能點：輸出板上每個被佔用的格孔只保留在 standardBlank.mountHoles，
   // 不再屬於可連接的 holes；model.js 仍把 mountHoles 寫進 pointCoords 以供 drive-drag.js
   // 排除判斷（見 js/blocks/drive-drag.js:126），因此改以作品資料檢查「不是連接目標」的語意。
   const parked=(cId,hId)=>page.evaluate(([cId,hId])=>{
    const c=window.blocks.gripperPilot.snapshot().comps.find(x=>x.id===cId);
    return !!c&&(c.holes||[]).every(h=>h.id!==hId)&&(c.standardBlank?.mountHoles||[]).some(h=>h.id===hId);
   },[cId,hId]);
   for(const h of input.standardBlank.mountHoles)assert.ok(await parked(input.id,h.id),`parked hole ${h.id} stays in mountHoles, not holes`);
   await page.screenshot({path:`${output}/${type}-main-${width}.png`});
   // pin-ui.js 在 capture 階段攔截點擊；SVG data-id 命中不代表該孔能插銷。
   // 精確選孔也涵蓋被面板遮住的孔。軸心可重選，鄰近合法孔可能落在吸附範圍內。
   const hits=await page.evaluate(async axis=>{
    const {S}=await import('./js/blocks/state.js');
    const boards=blocks.gripperPilot.snapshot().comps.filter(c=>c.standardBlank?.mountHoles?.length);
    const ids=new Set(boards.flatMap(c=>c.standardBlank.mountHoles.map(h=>h.id)).filter(id=>id!==axis));
    if(!ids.size)throw Error('範例缺少固定孔');
    const found=new Set();
    await blocks.startPin();
    const body=document.querySelector('#pinEditor [aria-label="第一個積木"]');
    for(const c of boards){
     body.value=c.id;
     body.dispatchEvent(new Event('change'));
     const holes=document.querySelector('#pinEditor [aria-label="第一個孔"]').options;
     if(!holes.length)throw Error(c.id+' 缺少可選孔');
     for(const option of holes)if(ids.has(option.value))found.add(option.value);
    }
    const svg=document.querySelector('#stageSvg');
    for(const id of ids){
     const node=svg.querySelector('[data-id="'+CSS.escape(id)+'"]');
     if(!node)continue;
     const r=node.getBoundingClientRect();
     node.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,cancelable:true,
      pointerType:navigator.maxTouchPoints?'touch':'mouse',clientX:r.x+r.width/2,clientY:r.y+r.height/2}));
     // 成功選取第一孔時面板切換為第二孔。每次都從第一孔開始，避免真的接合。
     if(document.querySelector('#pinEditor [aria-label="第二個孔"]')){
      if(ids.has(S.selectedNodeId))found.add(S.selectedNodeId);
      await blocks.startPin();
     }
    }
    return [...found];
   },axis);
   await page.keyboard.press('Escape');
   await page.locator('#stageSvg[data-pin-picking]').waitFor({state:'detached'});
   if(hits.length)clickableMounts.push({width,example:type,ids:hits});
   const panel=page.locator('#motorInstallation'),canvas=page.locator('#motorInstallationCanvas');
   const button=name=>panel.getByRole('button',{name,exact:true});
   const expand=name=>panel.locator('summary').filter({hasText:name}).click();
   // 安裝預覽疊在主畫布上。軸心仍可重選，固定孔不能成為點選目標。
   const checkTargets=async()=>{
    await canvas.locator(`[data-actuator-end="${axis}"]`).first().waitFor();
    for(const c of before.comps)for(const h of c.standardBlank?.mountHoles||[]){
     if(h.id!==axis)assert.equal(await canvas.locator(`[data-actuator-end="${h.id}"]`).count(),0,h.id);
    }
   };
   // 安裝面板：軸心保留、取消後作品不變；3D 可切換
   const install=async()=>{await page.evaluate(id=>blocks.configureMotorMount(id),axis);await panel.waitFor();await expand('試動、尺寸與檢查');};
   await install();
   await checkTargets();
   assert.equal(await panel.getByLabel('軸心位置',{exact:true}).inputValue(),axis);
   await button('正面').click();
   await page.screenshot({path:`${output}/${type}-install-2d-${width}.png`});
   await button('查看 3D').click();
   await panel.locator('.install-three canvas').waitFor();
   await page.waitForTimeout(250);
   await page.screenshot({path:`${output}/${type}-install-3d-${width}.png`});
   await button('取消').click();
   assert.deepEqual(await snap(),before);
   // 儲存安裝：N20 需通過孔距驗證才能儲存；TT 直接選正面；兩者儲存後 id 順序不變，一次復原回起點
   await install();
   if(type==='n20'){
    await expand('N20 試作孔規格（mm）');
    const hole=panel.getByLabel('前座螺絲清孔',{exact:true});
    await hole.fill('-1');await hole.press('Tab');
    await button('正面').click();
    assert.ok(await button('儲存安裝').isDisabled());
    assert.deepEqual(await snap(),before);
    await hole.fill('1.8');await hole.press('Tab');
    await panel.getByLabel('凸台讓位孔',{exact:true}).fill('4.3');
    await panel.getByLabel('凸台讓位孔',{exact:true}).press('Tab');
    assert.ok(await button('儲存安裝').isEnabled());
    await page.screenshot({path:`${output}/n20-settings-${width}.png`});
   }else await button('正面').click();
   await button('儲存安裝').click();
   await page.locator('#motorInstallation').waitFor({state:'detached'});
   const changed=await snap();
   assert.equal(changed.comps.find(c=>c.isInput).motorMount.face,'front');
   if(type==='n20')assert.equal(changed.fabrication.n20Mount.bossDiameterMm,4.3);
   assert.deepEqual(changed.comps.map(c=>c.id),before.comps.map(c=>c.id));
   await page.evaluate(()=>blocks.undo());
   assert.deepEqual(await snap(),before);
   // 共用數值編輯：改尺寸數值與圖上拖曳改出同一候選；精確小數可以存進作品並重開
   const select=async()=>{
    await page.evaluate(id=>blocks.selectLink(id),input.id);
    if(await page.locator('.mobile-tab[data-tab="edit"]').isVisible())await page.locator('.mobile-tab[data-tab="edit"]').click();
    if(await page.locator('#sheetMore').isVisible()&&await page.locator('body').getAttribute('data-sheet')!=='full')await page.locator('#sheetMore').click();
   };
   await select();
   await page.locator('[data-blank-edit="g"]').fill('8');await page.locator('[data-blank-edit="g"]').press('Tab');
   await page.waitForFunction(()=>blocks.gripperPilot.snapshot().params.ServoArmLen===56);
   const numeric=await snap();
   await page.evaluate(()=>blocks.undo());
   assert.deepEqual(await snap(),before);
   await select();
   if(await page.locator('#sheetMore').isVisible())await page.evaluate(async()=>{(await import('./js/blocks/mobile-workspace.js')).setSheet('collapsed')});
   await page.evaluate(()=>blocks.fitView());
   await page.waitForTimeout(120);
   const box=await page.locator('[data-dimension-handle="member-length"] circle').last().boundingBox();
   const d=await page.evaluate(async()=>{const s=(await import('./js/blocks/state.js')).S,V=await import('./js/blocks/view.js'),c=s.comps.find(c=>c.isInput),rad=(s.theta+(c.phaseOffset||0))*Math.PI/180,scale=8*V.getScale()*document.querySelector('#stageSvg').getScreenCTM().a;return {x:Math.cos(rad)*scale,y:-Math.sin(rad)*scale}});
   assert.ok(box);
   await page.mouse.move(box.x+box.width/2,box.y+box.height/2);
   await page.mouse.down();
   await page.mouse.move(box.x+box.width/2+d.x,box.y+box.height/2+d.y,{steps:8});
   await page.mouse.up();
   await page.waitForFunction(()=>blocks.gripperPilot.snapshot().params.ServoArmLen===56);
   assert.deepEqual(await snap(),numeric);
   await page.evaluate(()=>blocks.undo());
   assert.deepEqual(await snap(),before);
   await select();
   await page.locator('#memberDimensionInput').fill('56.3');
   await page.locator('#memberDimensionInput').press('Tab');
   await page.waitForFunction(()=>blocks.gripperPilot.snapshot().params.ServoArmLen===56.3);
   const precise=await snap();
   await page.evaluate(s=>blocks.gripperPilot.reopen(JSON.parse(JSON.stringify(s))),precise);
   assert.deepEqual(await snap(),precise);
   await page.evaluate(()=>blocks.fitView());
   await page.screenshot({path:`${output}/${type}-edited-${width}.png`});
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   // 桌機 N20：兩個設計同時存在時，改試作規格只動本設計；取消不入作品、儲存後另一設計與板件 id 都不變。
   if(width===1280&&type==='n20'){
    const a=await snap(),b=JSON.parse(JSON.stringify(a).replaceAll('Servo','Other').replaceAll('Blank1','Blank2'));
    for(const c of b.comps){c.moduleId='OtherDesign';if(c.isInput){c.physicalMotor=c.p1.physicalMotor='2';c.motorMount.motor='2';}}
    const both={...a,comps:[...a.comps,...b.comps],params:{...a.params,...b.params},modules:[{id:'OtherDesign',name:'第二設計',base:'OtherAxis',outputs:[]}]};
    await page.evaluate(s=>blocks.gripperPilot.reopen(s),both);
    await page.evaluate(()=>blocks.setDesignFocus('#root'));
    const original=await snap();
    await install();
    await expand('N20 試作孔規格（mm）');
    await panel.getByLabel('前座雙孔距',{exact:true}).fill('13');
    await panel.getByLabel('前座雙孔距',{exact:true}).press('Tab');
    await button('取消').click();
    assert.deepEqual(await snap(),original);
    await install();
    await expand('N20 試作孔規格（mm）');
    await panel.getByLabel('前座雙孔距',{exact:true}).fill('13');
    await panel.getByLabel('前座雙孔距',{exact:true}).press('Tab');
    await button('儲存安裝').click();
    await page.locator('#motorInstallation').waitFor({state:'detached'});
    const full=await snap();
    assert.equal(full.fabrication.n20Mount.screwSpacingMm,13);
    assert.equal(full.comps.filter(c=>c.type==='triangle'&&c.standardBlank.mountHoles.length===3).length,2);
    assert.deepEqual(full.comps.map(c=>c.id),original.comps.map(c=>c.id));
    assert.deepEqual(full.modules,original.modules);
    assert.deepEqual(full.comps.find(c=>c.id==='OtherArm'),original.comps.find(c=>c.id==='OtherArm'));
    await page.evaluate(()=>blocks.undo());
    assert.deepEqual(await snap(),original);
    await fs.writeFile(`${output}/cross-design.json`,JSON.stringify({cancel:true,wholeWorkRepartition:true,unchangedOtherOutput:true,idOrder:true,modules:true,oneUndo:true},null,2));
   }
   results.push({width,type,playback:true,hardware2d:true,noGhost:!hits.length,installer2d3d:true,axisReopen:true,cancel:true,profileCommit:type==='n20'?true:null,invalidRemainsBlocked:type==='n20'?true:null,frontBack:true,oneUndo:true,numericDragSame:true,preciseSaveReopen:true,selection:'existing component selection API',drag:mobile?'mouse pointer on mobile viewport':'mouse'});
   await fs.writeFile(`${output}/results-${width}.json`,JSON.stringify(results.filter(r=>r.width===width),null,2));
  }
  assert.deepEqual(errors,[]);await context.close();
 }}finally{await browser.close();}
 assert.deepEqual(clickableMounts,[],'停用的固定孔不可在主畫布點選');
 await fs.writeFile(`${output}/results.json`,JSON.stringify(results,null,2));
 console.log(results.length+' TT/N20 UI cases passed');
})().catch(e=>{console.error(e);process.exitCode=1;});

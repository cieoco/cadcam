// 輸出孔標準板：載入範例 → 播放 → 輸出孔數、固定孔不可點、安裝面板（2D／3D）、共用數值改板件主尺寸、復原與 JSON 重開。
const assert=require('node:assert/strict'),fs=require('node:fs/promises');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const base=process.env.TEST_URL;
assert.ok(base,'TEST_URL is required');
const output='output/servo-output-plate/browser';
(async()=>{
 await fs.mkdir(output,{recursive:true});
 const browser=await chromium.launch(process.env.CHROMIUM?{args:['--use-gl=swiftshader']}:{channel:'msedge'});
 const results=[],clickableMounts=[];
 try{for(const viewport of [{width:1280,height:900},{width:390,height:844}]){
  const mobile=viewport.width<500,context=await browser.newContext({viewport,isMobile:mobile,hasTouch:mobile}),page=await context.newPage(),errors=[];
  page.setDefaultTimeout(60000);page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
  for(const id of['servo-plate-arm','servo-plate-fourbar']){
   console.log('servo plate',viewport.width,id);
   await page.goto(`${base}/blocks.html?gripperPilot=1&example=${id}`);
   await page.getByRole('button',{name:'載入此範例',exact:true}).click();
   await page.waitForFunction(()=>window.blocks?.gripperPilot?.snapshot().comps.some(c=>c.standardBlank?.mountHoles));
   // 同時核對驅動角與畫布上各輸出孔的相對位置，排除只改變視角。
   const hornPose=()=>page.locator('#stageSvg [data-output-horn] circle').evaluateAll(nodes=>{
    const pts=nodes.map(n=>[n.cx.baseVal.value,n.cy.baseVal.value]);
    return pts.slice(1).map(([x,y])=>Math.atan2(y-pts[0][1],x-pts[0][0]));
   });
   const startPose=await hornPose();
   assert.ok(startPose.length);
   await page.locator('#playBtn').click();
   await page.waitForFunction(async()=>Math.abs((await import('./js/blocks/state.js')).S.theta)>.1);
   await page.locator('#playBtn').click();
   assert.notDeepEqual(await hornPose(),startPose,'播放後輸出孔應繞軸移動');
   const snap=()=>page.evaluate(()=>blocks.gripperPilot.snapshot()),before=await snap();
   const plate=before.comps.find(c=>c.standardBlank?.mountHoles),input=before.comps.find(c=>c.isInput),axis=input.motorMount.center;
   await page.evaluate(()=>blocks.fitView());
   const occupied=plate.standardBlank.mountHoles.find(h=>h.id!==axis);
   // 輸出孔數：軸後 8 mm、五個舵盤孔
   assert.equal(input.standardBlank.rearMm,8);
   assert.equal(await page.locator(`[data-output-horn="${input.id}"] circle`).count(),5);
   // 舵盤螺絲圈是裝飾圖形，不是畫布上的連接目標（沒有 data-id）
   assert.equal(await page.locator(`[data-output-horn="${input.id}"] circle[data-id]`).count(),0,'horn screw circles are decorative, not connection targets');
   // 固定孔不能點：輸出板與承載板上被佔用的格孔只保留在 standardBlank.mountHoles，
   // 不再屬於可連接的 holes；目前 model.js 仍把 mountHoles 寫進 pointCoords 以供 drive-drag.js
   // 排除判斷（見 js/blocks/drive-drag.js:126），因此改以作品資料檢查「不是連接目標」的語意。
   const parked=(cId,hId)=>page.evaluate(([cId,hId])=>{
    const c=window.blocks.gripperPilot.snapshot().comps.find(x=>x.id===cId);
    return !!c&&(c.holes||[]).every(h=>h.id!==hId)&&(c.standardBlank?.mountHoles||[]).some(h=>h.id===hId);
   },[cId,hId]);
   assert.ok(await parked(input.id,input.standardBlank.mountHoles[0].id),'output-board parked hole stays in mountHoles, not holes');
   assert.ok(await parked(plate.id,occupied.id),'cut grid hole stays in mountHoles, not holes');
   await page.screenshot({path:`${output}/${id}-${viewport.width}.png`});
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
   if(hits.length)clickableMounts.push({width:viewport.width,example:id,ids:hits});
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
   // 安裝面板：原來的軸心保留；致動元件與承載板能同時呈現
   await page.evaluate(id=>blocks.configureMotorMount(id),axis);
   await page.locator('#motorInstallation').waitFor();
   assert.equal(await page.locator(`#motorInstallationCanvas [data-actuator-part="${input.id}"]`).evaluate(n=>n.tagName),'path');
   assert.equal(await page.locator(`#motorInstallationCanvas [data-output-horn="${input.id}"]`).count(),5);
   await checkTargets();
   await expand('連接與安裝方式');
   const loc=panel.getByLabel('軸心位置',{exact:true});
   assert.equal(await loc.inputValue(),axis,'reopening retains the occupied axis reference');
   assert.ok(await page.locator('#motorInstallationCanvas [data-actuator-part="ServoPlate"]').count());
   await page.screenshot({path:`${output}/${id}-install-${viewport.width}.png`});
   // 本體轉向 180°：arm 的反向超出板外需擋下加工；fourbar 可以儲存，隨後復原
   await button('本體轉向 180°').click();
   if(id==='servo-plate-arm'){
    // assembly 允許保留加工待修正的候選，越界仍必須明示，嚴格加工核對必須拒絕。
    assert.match(await panel.locator('.install-error').innerText(),/座板無法容納/);
    const strict=await page.evaluate(async()=>{
     const {planActuatorPlateHoles}=await import('./js/blocks/actuator-plate-holes.js');
     const work=structuredClone(blocks.gripperPilot.snapshot());
     work.comps.find(c=>c.isInput).motorMount.reversed=false;
     return planActuatorPlateHoles(work);
    });
    assert.equal(strict.ok,false);
    assert.match(strict.message,/座板無法容納/);
    await button('取消').click();
   }else{
    await button('儲存安裝').click();
    assert.equal((await snap()).comps.find(c=>c.isInput).motorMount.reversed,false);
    await page.evaluate(()=>blocks.undo());
   }
   assert.deepEqual(await snap(),before);
   // 3D 檢視：重開同一個軸心、切到 3D、取消後作品不變
   await page.evaluate(id=>blocks.configureMotorMount(id),axis);
   await page.locator('#motorInstallation').waitFor();
   await expand('試動、尺寸與檢查');
   await button('查看 3D').click();
   await panel.locator('.install-three canvas').waitFor();
   await page.screenshot({path:`${output}/${id}-install-3d-${viewport.width}.png`});
   await button('取消').click();
   assert.deepEqual(await snap(),before);
   // 共用數值編輯：改板件底邊只影響尺寸、現有輸出座保留在候選裡；復原回起點，重開 JSON 復原到編輯版本
   await page.evaluate(c=>blocks.selectModuleTarget(c),plate);
   if(await page.locator('.mobile-tab[data-tab="edit"]').isVisible())await page.locator('.mobile-tab[data-tab="edit"]').click();
   if(await page.locator('#sheetMore').isVisible()&&await page.locator('body').getAttribute('data-sheet')!=='full')await page.locator('#sheetMore').click();
   const baseG=before.params[plate.gParam];
   await page.locator('[data-blank-edit="g"]').fill(String(baseG/8+2));
   await page.locator('[data-blank-edit="g"]').press('Tab');
   await page.waitForFunction(([key,n])=>blocks.gripperPilot.snapshot().params[key]===n,[plate.gParam,baseG+8]);
   const edited=await snap();
   assert.equal(edited.comps.find(c=>c.id===plate.id).standardBlank.mountHoles.length,20);
   await page.evaluate(()=>blocks.undo());
   assert.deepEqual(await snap(),before);
   await page.evaluate(s=>blocks.gripperPilot.reopen(JSON.parse(JSON.stringify(s))),edited);
   assert.deepEqual(await snap(),edited);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   results.push({viewport,id,realBoard:true,playback:true,noGhostGridHole:!hits.length,reopenAxis:true,installationCancel:true,invalidRejected:true,install3d:true,sizeNumeric:true,undo:true,jsonReopen:true,errors:[...errors]});
   await fs.writeFile(`${output}/results-${viewport.width}.json`,JSON.stringify(results.filter(r=>r.viewport.width===viewport.width),null,2));
  }
  assert.deepEqual(errors,[]);await context.close();
 }}finally{await browser.close();}
 assert.deepEqual(clickableMounts,[],'停用的固定孔不可在主畫布點選');
 await fs.writeFile(`${output}/results.json`,JSON.stringify(results,null,2));
 console.log(results.length+' plate UI cases passed');
})().catch(e=>{console.error(e);process.exitCode=1;});

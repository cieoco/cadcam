/** 我的機器人從空白到組立：夾取車、撿球車、投球車。含換一個機構、一次復原、停止、重開、播放、分享與輸出。環境變數同 machine-summary.cjs。 */
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const base=process.env.TEST_URL||'http://127.0.0.1:8000',shots=process.env.SHOT_DIR,only=process.env.WIDTH;
const CARS=[
 {name:'夾取車',fns:['arm','gripper','electronics'],picks:[['chassis','four-wheel-box-chassis'],['arm','swap-tool-arm'],['gripper','fused-gear-gripper']],kit:'two',battery:'battery-2s-compact',limit:[480,250,360]},
 {name:'撿球車',fns:['intake','electronics'],picks:[['chassis','four-wheel-box-chassis'],['intake','dual-roller-intake']],kit:'two',battery:'battery-2s-compact',limit:[400,250,120]},
 {name:'投球車',fns:['intake','shooter','electronics'],picks:[['chassis','four-wheel-box-chassis'],['intake','dual-roller-intake'],['shooter','flywheel-hood']],kit:'three',battery:'battery-3s-compact',limit:[450,300,320]}
];
(async()=>{
 const browser=await chromium.launch(process.env.CHROMIUM?{args:['--use-gl=swiftshader']}:{channel:'msedge'});
 for(const width of [1320,390].filter(w=>!only||w===Number(only)))for(const car of CARS){
  const mobile=width<700,page=await browser.newPage({viewport:{width,height:mobile?844:900},hasTouch:mobile,isMobile:mobile}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>m.type()==='error'&&!/WebGL|Failed to load/.test(m.text())&&errors.push(m.text()));page.setDefaultTimeout(90000);
  const hit=s=>mobile?page.locator(s).first().tap():page.locator(s).first().click(),press=n=>page.getByRole('button',{name:n,exact:true}).click(),gone=()=>page.locator('dialog.my-robot').waitFor({state:'detached'});
  const shot=n=>shots?page.screenshot({path:`${shots}/${car.name}-${n}-${width}.png`}):0;
  const state=()=>page.evaluate(async()=>{const {S}=await import('/js/blocks/state.js'),{groupsOf}=await import('/js/blocks/my-robot.js'),r=S.topo.robot,g=f=>groupsOf(S.modules,r,f).find(x=>!/^tray-/.test(S.modules.find(m=>m.id===x.root).source||'')),bare=ids=>JSON.stringify(S.comps.filter(c=>ids.includes(c.moduleId)).map(c=>({...c,holes:c.holes?.map(({manufactured,...h})=>h)})));return {undo:S.undoStack.length,comps:S.comps.length,robot:JSON.parse(JSON.stringify(r)),on:Object.fromEntries(Object.keys(r.slots).filter(f=>f!=='electronics').map(f=>[f,S.modules.find(m=>m.id===g(f)?.root)?.mount?.to?.module])),bare:Object.fromEntries(Object.keys(r.slots).map(f=>[f,bare(g(f)?.ids||[])]))};});
  const pick=async(fn,id)=>{const own=page.locator(`.robot-fn[data-fn=${fn}]`);await page.locator('.robot-add button').waitFor();if(!await own.count()){await hit('.robot-add button');await hit(`[data-add=${fn}]`);}else await hit(await page.locator(`.robot-fn[data-fn=${fn}].empty`).count()?`.robot-fn[data-fn=${fn}] button`:`.robot-fn[data-fn=${fn}] .robot-swap`);await hit(`.my-robot [data-module=${id}]`);await gone();await page.waitForTimeout(300);};
  await page.addInitScript(()=>localStorage.setItem('blocks.startGallerySeen','1'));
  await page.goto(base+'/blocks.html');await page.waitForTimeout(1500);await page.evaluate(()=>window.blocks.openRobot());
  await hit('.robot-head button:first-child');for(const [i,k] of ['lengthMm','widthMm','heightMm'].entries())await page.locator(`[data-size=${k}]`).fill(String(car.limit[i]));await hit('.my-robot .mr-go');
  for(const [i,[fn,id]] of car.picks.entries()){const n=(await state()).undo;await pick(fn,id);const t=await state();assert.equal(t.undo,n+1,'加一個功能只佔一次復原');if(i)assert.ok(t.on[fn],'加了就裝上 '+fn);}
  let s=await state();
  // 排空間：至少要多大、選電控、組立
  await hit('.robot-add button');await hit('[data-add=electronics]');await page.locator('.space .sp-item').first().waitFor();
  await page.locator('[data-sp="el/kit"]').selectOption(car.kit);await page.locator('[data-sp="el/battery"]').selectOption(car.battery);
  const text=await page.locator('.sp-issues').innerText();assert.match(text,/車體至少要長 \d+ × 寬 \d+ × 高 [\d.]+ mm/);assert.ok(!/放不下|超出/.test(text),text);await shot('space');
  const undo=(await state()).undo;await press('組立');await gone();await page.locator('.robot-fn').first().waitFor();s=await state();
  assert.equal(s.undo,undo+1,'一次復原');assert.ok(car.picks.slice(1).every(([f])=>s.on[f]),'全部接上 '+JSON.stringify(s.on));assert.equal(await page.locator('.robot-join').count(),0);
  await page.waitForTimeout(1200);await shot('robot');if(shots&&!mobile){await page.getByText('視角').click();console.log((await page.locator('.view-menu,[role=menu]').allInnerTexts()).join('|').slice(0,200));await page.keyboard.press('Escape');}const summary=await page.locator('.machine-summary summary').innerText();assert.ok(!/還沒接上|超出/.test(summary),summary);assert.match(summary,/至少 \d+ g/);
  // 復原、重做
  await page.evaluate(()=>window.blocks.undo());assert.ok(!(await state()).robot.electronics,'復原後回到加電控前');await page.evaluate(()=>window.blocks.redo());assert.deepEqual((await state()).on,s.on);
  if(car.name==='夾取車'){
   await pick('gripper','compact-crab-claw');const n=await state();
   assert.ok(s.robot.slots.arm.includes(n.on.gripper),'換了就裝上');assert.equal(n.bare.chassis,s.bare.chassis,'底盤不變');assert.equal(n.bare.arm,s.bare.arm,'手臂不變');s=n;
   // 先放旁邊：機構放進來但不接合，再按裝上
   await hit('.robot-fn[data-fn=gripper] .robot-swap');await hit('.my-robot [data-module=rack-parallel-gripper]');await page.getByRole('button',{name:'先放旁邊'}).click();await gone();assert.equal((await state()).on.gripper,undefined);
   await hit('.robot-fn[data-fn=gripper] .robot-join');await gone();assert.ok((await state()).on.gripper,'先放旁邊後可以再裝上');
   // 拿掉電控：板子與固定孔一起移除，可復原
   await hit('.robot-fn[data-fn=electronics] .robot-swap');await page.locator('.robot-fn[data-fn=electronics]').waitFor({state:'detached'});assert.ok(!(await state()).robot.space.boards);await page.evaluate(()=>window.blocks.undo());await page.locator('.robot-fn[data-fn=electronics]').waitFor();s=await state();
  }
  // 重開、播放、分享、輸出
  await page.waitForTimeout(1200);await page.reload();await page.waitForTimeout(3000);await page.evaluate(()=>window.blocks.setMode('bench'));await page.locator('.robot-head').waitFor();const again=await state();assert.deepEqual(again.on,s.on);assert.deepEqual(again.robot,s.robot);
  await page.evaluate(()=>window.blocks.togglePlay());await page.waitForTimeout(1200);await page.evaluate(()=>window.blocks.pause());
  const boards=again.robot.space.boards.length;assert.ok(boards>=2);
  const [pack]=await Promise.all([page.waitForEvent('download'),page.evaluate(()=>{window.blocks.downloadBuildPack();})]),html=require('node:fs').readFileSync(await pack.path(),'utf8');assert.match(html,/robotBoards/);assert.match(html,/長邊右端為車頭/);
  page.evaluate(()=>{window.blocks.exportLinksDxf();});const dxf=page.getByRole('button',{name:'確認下載'});await dxf.waitFor();assert.match(await page.locator('dialog[open]').innerText(),/目前組立：\d+ 份檔案/);const got=[];page.on('download',d=>got.push(d.suggestedFilename()));await dxf.click();await page.waitForTimeout(4000);assert.ok(got.length,'DXF 下載');console.log('  DXF',got.length,got[0]);await page.keyboard.press('Escape');
  const url=await page.evaluate(async()=>{const st=await import('/js/blocks/storage.js'),{S}=await import('/js/blocks/state.js'),{toSnapshot}=await import('/js/blocks/schema.js');return st.buildShareUrl(toSnapshot(S.comps,S.topo,S.counter,{modules:S.modules,fabrication:S.fabrication}));}),other=await browser.newPage();await other.addInitScript(()=>localStorage.setItem('blocks.startGallerySeen','1'));await other.goto(url.replace(/^.*?\/blocks/,base+'/blocks'));await other.waitForTimeout(3500);
  assert.equal(await other.evaluate(async()=>JSON.stringify((await import('/js/blocks/state.js')).S.topo.robot.slots)),JSON.stringify(s.robot.slots),'分享連結開得回來');await other.close();
  assert.deepEqual(errors,[]);console.log('PASS',width,car.name);await page.close();
 }
 await browser.close();
})().catch(e=>{console.error(e);process.exit(1);});

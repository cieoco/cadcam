/** 我的機器人第 2 步：底盤、手臂、夾爪自動裝成一台；換夾爪、換手臂、復原、重開、播放、先放旁邊再裝上。 */
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const base=process.env.TEST_URL||'http://127.0.0.1:8000',shots=process.env.SHOT_DIR;
(async()=>{
 const browser=await chromium.launch(process.env.CHROMIUM?{args:['--use-gl=swiftshader']}:{channel:'msedge'});
 for(const width of [1320,390]){
  const mobile=width<700,page=await browser.newPage({viewport:{width,height:mobile?844:900},hasTouch:mobile,isMobile:mobile}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>m.type()==='error'&&!/WebGL|Failed to load/.test(m.text())&&errors.push(m.text()));page.setDefaultTimeout(90000);
  const hit=s=>mobile?page.locator(s).first().tap():page.locator(s).first().click();
  const shot=n=>shots?page.screenshot({path:`${shots}/join-${n}-${width}.png`}):0;
  const state=()=>page.evaluate(async()=>{const {S}=await import('/js/blocks/state.js'),{groupsOf}=await import('/js/blocks/my-robot.js');const g=f=>groupsOf(S.modules,S.topo.robot,f)[0];return {slots:S.topo.robot.slots,undo:S.undoStack.length,mods:S.modules.length,on:Object.fromEntries(Object.keys(S.topo.robot.slots).map(f=>[f,S.modules.find(m=>m.id===g(f)?.root)?.mount?.to?.module])),base:JSON.stringify(S.comps.filter(c=>S.topo.robot.slots.chassis.includes(c.moduleId)))};});
  const pick=async(fn,id,name)=>{const t=Date.now(),empty=await page.locator(`.robot-fn[data-fn=${fn}].empty`).count();await hit(empty?`.robot-fn[data-fn=${fn}] button`:`.robot-fn[data-fn=${fn}] .robot-swap`);await hit(`.my-robot [data-module=${id}]`);await page.locator('dialog.my-robot').waitFor({state:'detached'});await page.waitForFunction(([f,n])=>document.querySelector(`.robot-fn[data-fn=${f}]`)?.textContent.includes(n),[fn,name]);console.log(' ',width,name,((Date.now()-t)/1000).toFixed(1)+'s');};
  await page.addInitScript(()=>localStorage.setItem('blocks.startGallerySeen','1'));
  await page.goto(base+'/blocks.html');await page.waitForTimeout(1500);await page.evaluate(()=>window.blocks.openRobot());
  for(const f of ['arm','gripper'])await hit(`.mr-fn:has([value=${f}])`);await hit('.my-robot .mr-go');await page.locator('.robot-fn.empty').first().waitFor();
  // 夾爪先選：等手臂
  await pick('gripper','fused-gear-gripper','小夾爪');let s=await state();assert.equal(s.on.gripper,undefined);
  await pick('chassis','four-wheel-box-chassis','底盤');s=await state();assert.equal(s.on.gripper,undefined,'有手臂這一格時，不把夾爪裝到底盤');
  await pick('arm','swap-tool-arm','可換');s=await state();assert.ok(s.slots.chassis.includes(s.on.arm),'手臂裝在底盤');assert.ok(s.slots.arm.includes(s.on.gripper),'等著的夾爪自動裝上手臂');
  await page.waitForTimeout(900);await shot('robot');assert.equal(await page.locator('.robot-join').count(),0);assert.ok(!/還沒接上/.test(await page.locator('.machine-summary summary').innerText()));
  const one=s;await pick('gripper','compact-crab-claw','蟹爪');s=await state();assert.ok(s.slots.arm.includes(s.on.gripper));assert.equal(s.base,one.base,'底盤不變');assert.deepEqual(s.slots.arm,one.slots.arm);assert.equal(s.undo,one.undo+1,'一次復原');
  await page.waitForTimeout(900);await shot('crab');
  await page.evaluate(()=>window.blocks.undo());await page.waitForFunction(()=>/小夾爪/.test(document.querySelector('.robot-fn[data-fn=gripper]')?.textContent||''));assert.deepEqual((await state()).slots,one.slots);
  // 換成末端沒有座板的手臂：夾爪留著、說明原因；再換回來自動裝好
  await pick('arm','geared-lift-arm','減速升降臂');s=await state();assert.equal(s.on.gripper,undefined);assert.ok(s.slots.gripper.length===1);await page.waitForTimeout(700);await shot('loose');
  await pick('arm','swap-tool-arm','可換');s=await state();assert.ok(s.slots.arm.includes(s.on.gripper),'換回可換手臂，夾爪自動裝回');
  // 重開與播放
  await page.waitForTimeout(1200);await page.reload();await page.waitForTimeout(3000);await page.evaluate(()=>window.blocks.setMode('bench'));await page.locator('.robot-head').waitFor();assert.deepEqual((await state()).on,s.on);
  await page.evaluate(()=>window.blocks.togglePlay());await page.waitForTimeout(1500);await page.evaluate(()=>window.blocks.pause());
  // 先放旁邊，再按「裝上」
  await hit('.robot-fn[data-fn=gripper] .robot-swap');await hit('.my-robot [data-module=rack-parallel-gripper]');await page.getByRole('button',{name:'先放旁邊'}).click();await page.locator('dialog.my-robot').waitFor({state:'detached'});
  await page.locator('.robot-fn[data-fn=gripper] .robot-join').waitFor();s=await state();assert.equal(s.on.gripper,undefined);
  await hit('.robot-fn[data-fn=gripper] .robot-join');await page.locator('dialog.my-robot').waitFor({state:'detached'});s=await state();assert.ok(s.slots.arm.includes(s.on.gripper),'按裝上後接好');
  await page.waitForTimeout(900);await shot('rack');
  assert.deepEqual(errors,[]);console.log('PASS',width);await page.close();
 }
 await browser.close();
})().catch(e=>{console.error(e);process.exit(1);});

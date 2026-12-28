/** 我的機器人：設定 → 每格放一個機構 → 換 → 復原 → 重開 → 自己做 → 舊作品分類。環境變數同 machine-summary.cjs。 */
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const base=process.env.TEST_URL||'http://127.0.0.1:8000',shots=process.env.SHOT_DIR;
(async()=>{
 const browser=await chromium.launch(process.env.CHROMIUM?{args:['--use-gl=swiftshader']}:{channel:'msedge'});
 for(const width of [1320,390]){
  const mobile=width<700,page=await browser.newPage({viewport:{width,height:mobile?844:900},hasTouch:mobile,isMobile:mobile}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(40000);
  const hit=s=>mobile?page.locator(s).first().tap():page.locator(s).first().click();
  const shot=n=>shots?page.screenshot({path:`${shots}/robot-${n}-${width}.png`}):0;
  const state=()=>page.evaluate(async()=>{const {S}=await import('/js/blocks/state.js');return {robot:S.topo.robot,name:S.topo.projectName,limit:S.topo.sizeLimit,mods:S.modules.map(m=>m.id),members:S.topo.assemblyMembers,mode:S.mode,undo:S.undoStack.length};});
  const put=async(fn,id)=>{await hit(`.robot-fn[data-fn=${fn}].empty button`);await hit(`.my-robot [data-module=${id}]`);await page.locator(`.robot-fn[data-fn=${fn}]:not(.empty)`).waitFor();};
  const add=async fn=>{await hit('.robot-add button');await hit(`.my-robot [data-add=${fn}]`);};
  // 第一次開啟：空白的機器人，沒有任何視窗；只有車體一格與加功能
  await page.goto(base+'/blocks.html');await page.locator('.robot-add button').waitFor();
  assert.equal(await page.locator('dialog[open]').count(),0,'不跳選單');assert.equal(await page.locator('.robot-fn.empty').count(),1);assert.match(await page.locator('.robot-fn.empty').innerText(),/車體/);for(const k of ['#assemblyDesignShelf','#benchPanel','#assemblyMembership'])assert.equal(await page.locator(k).isVisible(),false,'空白時不顯示 '+k);await shot('start');
  // 加功能中途取消，不留空格
  await add('arm');await page.locator('.my-robot [data-module]').first().waitFor();await page.getByRole('button',{name:'取消'}).click();assert.equal(await page.locator('.robot-fn[data-fn=arm]').count(),0);
  await hit('.robot-add button');assert.equal(await page.locator('[data-add=electronics]').isDisabled(),true,'沒有車體不能放電控');await page.getByRole('button',{name:'取消'}).click();
  await hit('.robot-head button:first-child');await page.locator('.my-robot .mr-go').waitFor();assert.equal(await page.locator('.my-robot input[type=checkbox]').count(),0,'設定裡沒有功能表');
  await page.locator('.my-robot .mr-field input').nth(0).fill('夾球一號');await page.locator('.my-robot .mr-field input').nth(1).fill('把球夾到高處');
  await page.locator('.my-robot [data-size=lengthMm]').fill('450');await shot('setup');await hit('.my-robot .mr-go');
  await page.waitForTimeout(900);await shot('empty');
  // 空格就能存檔、重開
  await page.waitForTimeout(1200);await page.reload();await page.locator('.robot-add button').waitFor();
  let s=await state();assert.equal(s.name,'夾球一號');assert.equal(s.robot.task,'把球夾到高處');assert.equal(s.limit.lengthMm,450);
  await put('chassis','four-wheel-box-chassis');
  await add('gripper');await page.locator('.my-robot .mr-pick img').first().waitFor();await page.waitForTimeout(500);await shot('pick');
  await hit('.my-robot [data-module=fused-gear-gripper]');await page.locator('.robot-fn[data-fn=gripper]:not(.empty)').waitFor();
  await page.waitForTimeout(900);s=await state();assert.equal(s.robot.slots.gripper.length,1);assert.ok(s.robot.slots.chassis.length>1);assert.equal(s.members.length,s.mods.length,'放進來就在組立裡');
  await shot('two');
  assert.ok(await page.locator('.robot-head').isVisible()&&!/超出/.test(await page.locator('.machine-summary summary').innerText()),'不誤報超出');
  if(mobile){const y=await page.evaluate(()=>{const l=document.getElementById('benchList').getBoundingClientRect();return [...document.querySelectorAll('.robot-fn')].every(e=>e.getBoundingClientRect().bottom<=l.bottom+1);});assert.ok(y,'手機不必捲動就看得到三格');}
  // 換一個：底盤不動，一次復原回來
  const before=s;await hit('.robot-fn[data-fn=gripper] .robot-swap');await hit('.my-robot [data-module=compact-crab-claw]');
  await page.waitForFunction(()=>/蟹爪/.test(document.querySelector('.robot-fn[data-fn=gripper]')?.textContent||''));await page.waitForTimeout(600);
  s=await state();assert.deepEqual(s.robot.slots.chassis,before.robot.slots.chassis);assert.equal(s.mods.length,before.mods.length);assert.notDeepEqual(s.robot.slots.gripper,before.robot.slots.gripper);assert.equal(s.undo,before.undo+1,'換件只佔一次復原');
  await page.evaluate(()=>window.blocks.undo());await page.waitForFunction(()=>/小夾爪/.test(document.querySelector('.robot-fn[data-fn=gripper]')?.textContent||''));
  s=await state();assert.deepEqual(s.robot,before.robot);assert.deepEqual(s.mods,before.mods);
  await page.evaluate(()=>window.blocks.redo());await page.waitForFunction(()=>/蟹爪/.test(document.querySelector('.robot-fn[data-fn=gripper]')?.textContent||''));
  // 展開看板件、選板件；收合
  await hit('.robot-fn[data-fn=chassis] button');const rows=page.locator('.robot-group:not([hidden]) .mate-tree-row:not([hidden])');assert.ok(await rows.count()>1,'展開看得到板件');
  await shot('open');await rows.nth(1).click();await page.waitForTimeout(500);assert.equal(await page.locator('.mate-tree-row.selected').isVisible(),true,'選取的板件看得到');
  // 自己做：畫一根桿，回組立就在那一格
  await add('arm');await hit('.my-robot .mr-own');await page.waitForFunction(()=>document.body.dataset.mode!=='bench');
  await page.evaluate(()=>window.blocks.addLink());await page.waitForTimeout(500);
  await page.evaluate(()=>window.blocks.setMode('bench'));await page.locator('.robot-fn[data-fn=arm]:not(.empty)').waitFor();
  s=await state();assert.equal(s.robot.slots.arm.length,1);assert.notEqual(s.robot.slots.arm[0],'#root');
  // 重開保留；取消功能變成其他零件，不刪
  await page.waitForTimeout(1200);await page.reload();await page.waitForTimeout(3000);await page.evaluate(()=>window.blocks.setMode('bench'));
  await page.locator('.robot-head button:first-child').waitFor();const n=(await state()).mods.length;assert.equal(n,s.mods.length);
  await hit('.robot-fn[data-fn=arm] .robot-swap');await page.getByRole('button',{name:'移出這一格'}).click();await page.locator('.robot-fn[data-fn=""]').waitFor();
  s=await state();assert.equal(s.mods.length,n);assert.equal('arm' in s.robot.slots,false);await page.waitForTimeout(600);await shot('other');
  if(await page.locator('.robot-group select').isHidden())await hit('.robot-fn[data-fn=""] button');
  await page.locator('.robot-group select').selectOption('gripper');await page.waitForFunction(()=>!document.querySelector('.robot-fn[data-fn=""]'));
  // 既有作品：認得出來源的自動分好；沒建立機器人時清單照舊
  await page.goto(base+'/blocks.html?example=ball-intake-car');await page.click('dialog.example-entry-dialog button:has-text("載入此範例")');await page.waitForTimeout(1500);
  await page.evaluate(()=>window.blocks.setMode('bench'));await page.locator('.mate-tree-row').first().waitFor();assert.equal(await page.locator('.robot-head').count(),0,'一般作品的清單不變');
  await page.evaluate(()=>window.blocks.openRobot());await page.locator('.robot-head').waitFor();await page.waitForTimeout(800);await shot('car');
  console.log(await page.locator('#mateTree').innerText().then(t=>t.replace(/\n+/g,'｜')));
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,'沒有橫向溢出');
  assert.deepEqual(errors,[]);console.log('PASS',width);await page.close();
 }
 await browser.close();
})().catch(e=>{console.error(e);process.exit(1);});

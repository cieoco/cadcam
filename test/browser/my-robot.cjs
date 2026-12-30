/** 我的機器人工作台：空白開始 → 四步隨時可跳 → 裝、換、復原 → 超出尺寸 → 手動接合 → 自己畫 → 重開 → 深淺色 → 舊作品分類。環境變數同 machine-summary.cjs。 */
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const {place:place1}=require('./_place.cjs');
const base=process.env.TEST_URL||'http://127.0.0.1:8000',shots=process.env.SHOT_DIR;
(async()=>{
 const browser=await chromium.launch(process.env.CHROMIUM?{args:['--use-gl=swiftshader']}:{channel:'msedge'});
 for(const width of [1320,390]){
  const mobile=width<700,page=await browser.newPage({viewport:{width,height:mobile?844:900},hasTouch:mobile,isMobile:mobile}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(40000);
  const hit=s=>mobile?page.locator(s).first().tap():page.locator(s).first().click();
  const shot=n=>shots?page.screenshot({path:`${shots}/robot-${n}-${width}.png`}):0;
  const state=()=>page.evaluate(async()=>{const {S}=await import('/js/blocks/state.js');return {robot:S.topo.robot,name:S.topo.projectName,limit:S.topo.sizeLimit,mods:S.modules.map(m=>m.id),members:S.topo.assemblyMembers,mode:S.mode,undo:S.undoStack.length};});
  const idle=async()=>{await page.waitForTimeout(250);await page.locator('#stagePanel:not(.mr-busy)').waitFor();await page.waitForTimeout(500);await place1(page);},step=n=>hit(`#stageNav [data-step="${n}"]`),now=()=>page.locator('.sg-top h2').innerText(),next=()=>page.locator('#stagePanel .sg-foot .sg-go').innerText();
  const add=async fn=>{await step(1);if(!await page.locator('.sg-add').evaluate(e=>e.open))await hit('.sg-add summary');await hit(`[data-add=${fn}]`);await page.waitForTimeout(300);};
  // 第一次開啟：空白的機器人，沒有視窗；四步、現在、接下來都看得到
  await page.goto(base+'/blocks.html');await page.locator('#stagePanel .sg-go').waitFor();
  assert.equal(await page.locator('dialog[open]').count(),0,'不跳選單');assert.equal(await page.locator('#stageNav button').count(),4);assert.equal(await page.locator('.sg-list>.sg-row').count(),1);assert.match(await page.locator('.sg-list>.sg-row').innerText(),/車體/);
  assert.match(await now(),/決定要做什麼/);assert.equal(await next(),'選車體');await shot('start');
  // 加功能只多一格，空格可以拿掉；沒有車體不能放電控
  await add('arm');assert.match(await now(),/手臂/);await step(1);assert.equal(await page.locator('.sg-list>.sg-row').count(),2);await page.getByRole('button',{name:'拿掉手臂'}).click();assert.equal(await page.locator('.sg-list>.sg-row').count(),1);
  await add('electronics');assert.match(await page.locator('#stagePanel').innerText(),/先選車體/);await step(1);await page.getByRole('button',{name:'拿掉電控'}).click();
  // 四步不上鎖：沒選完也能先看
  for(const [n,q] of [[4,/切板子/],[3,/放不放得下/],[1,/決定/]]){await step(n);assert.match(await now(),q);assert.equal(await page.locator('#stageNav [aria-current=step]').getAttribute('data-step'),String(n));}
  const put=async(k,v)=>{const q=page.locator(`[data-key="${k}"]`);await q.fill(v);await q.press('Tab');await page.waitForTimeout(200);};
  await put('name','夾球一號');await put('task','把球夾到高處');await put('limit/lengthMm','450');await shot('setup');
  await page.waitForTimeout(1200);await page.reload();await page.locator('#stagePanel .sg-go').waitFor();
  let s=await state();assert.equal(s.name,'夾球一號');assert.equal(s.robot.task,'把球夾到高處');assert.equal(s.limit.lengthMm,450);
  await hit('#stagePanel .sg-go');await hit('#stagePanel [data-module=four-wheel-box-chassis]');await idle();
  await add('gripper');await page.waitForTimeout(500);await shot('pick');await hit('#stagePanel [data-module=fused-gear-gripper]');await idle();
  s=await state();assert.equal(s.robot.slots.gripper.length,1);assert.ok(s.robot.slots.chassis.length>1);assert.equal(s.members.length,s.mods.length,'放進來就在組立裡');await shot('two');
  await page.locator('.machine-summary summary').waitFor();assert.ok(!/超出/.test(await page.locator('.machine-summary summary').innerText()),'不誤報超出');
  // 換一個：底盤不動，一次復原回來
  const before=s,using=()=>page.locator('.sg-sel').innerText();await hit('#stagePanel [data-module=compact-crab-claw]');await idle();assert.match(await using(),/蟹爪/);
  s=await state();assert.deepEqual(s.robot.slots.chassis,before.robot.slots.chassis);assert.equal(s.mods.length,before.mods.length);assert.notDeepEqual(s.robot.slots.gripper,before.robot.slots.gripper);assert.equal(s.undo,before.undo+1,'換一個只佔一次復原');
  await page.evaluate(()=>window.blocks.undo());await page.waitForTimeout(600);assert.match(await using(),/小夾爪/);s=await state();assert.deepEqual(s.robot,before.robot);assert.deepEqual(s.mods,before.mods);
  await page.evaluate(()=>window.blocks.redo());await page.waitForTimeout(600);assert.match(await using(),/蟹爪/);
  // 超出最大外形：框轉紅、列出差值，接下來改成去調尺寸
  await step(1);await put('limit/lengthMm','200');await page.waitForTimeout(900);await step(3);assert.match(await page.locator('.sg-note.bad').first().innerText(),/超出/);assert.equal(await next(),'改最大尺寸');await shot('over');await step(1);await put('limit/lengthMm','450');
  // 手動接合：看得到板件，完成後回來
  await step(3);await page.getByRole('button',{name:'手動接合…'}).click();await page.locator('.robot-head').waitFor();await hit('.robot-fn[data-fn=chassis] button');const rows=page.locator('.robot-group:not([hidden]) .mate-tree-row:not([hidden])');assert.ok(await rows.count()>1,'展開看得到板件');
  await shot('open');await rows.nth(1).click();await page.waitForTimeout(500);assert.equal(await page.locator('.mate-tree-row.selected').isVisible(),true,'選取的板件看得到');await hit('.robot-head button');await page.waitForTimeout(400);assert.match(await now(),/放不放得下/);
  // 自己畫：畫一根桿，畫好就在那一格
  await add('arm');await page.getByRole('button',{name:'＋ 自己畫一個'}).click();await page.waitForFunction(()=>document.body.dataset.mode!=='bench');assert.match(await page.locator('#stageDraw').innerText(),/手臂/);
  await page.evaluate(()=>window.blocks.addLink());await page.waitForTimeout(500);await shot('draw');await hit('#stageDraw .sg-go');await page.waitForFunction(()=>document.body.dataset.mode==='bench');await idle();
  s=await state();assert.equal(s.robot.slots.arm.length,1);assert.notEqual(s.robot.slots.arm[0],'#root');
  // 重開保留；拿掉一組可以復原
  await page.waitForTimeout(1200);await page.reload();await page.waitForTimeout(3000);await page.evaluate(()=>window.blocks.setMode('bench'));await page.locator('#stageNav').waitFor();const n=(await state()).mods.length;assert.equal(n,s.mods.length);
  await step(2);await hit('.sg-list>.sg-row[data-fn=gripper] button');await page.waitForTimeout(300);await page.locator('.sg-sel [data-act=drop]').click();await page.waitForTimeout(900);assert.equal((await state()).robot.slots.gripper.length,0);await page.evaluate(()=>window.blocks.undo());await page.waitForTimeout(500);assert.equal((await state()).mods.length,n);
  // 深色／淺色切換會記住
  await page.evaluate(()=>window.blocks.toggleTheme());assert.equal(await page.evaluate(()=>document.documentElement.dataset.theme),'light');await page.waitForTimeout(500);await shot('light');await page.reload();await page.waitForTimeout(1500);assert.equal(await page.evaluate(()=>document.documentElement.dataset.theme),'light');await page.evaluate(()=>window.blocks.toggleTheme());
  // 既有作品：認得出來源的自動分好；沒建立機器人時清單照舊
  await page.goto(base+'/blocks.html?example=ball-intake-car');await page.click('dialog.example-entry-dialog button:has-text("載入此範例")');await page.waitForTimeout(1500);
  await page.evaluate(()=>window.blocks.setMode('bench'));await page.locator('.mate-tree-row').first().waitFor();assert.equal(await page.locator('.robot-head').count(),0,'一般作品的清單不變');assert.equal(await page.locator('#stageNav').isVisible(),false,'不是機器人就沒有四步');
  await page.evaluate(()=>window.blocks.openRobot());await page.locator('#stageNav').waitFor();await page.waitForTimeout(800);await shot('car');
  console.log(await page.locator('.sg-list').innerText().then(t=>t.replace(/\n+/g,'｜')));
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,'沒有橫向溢出');
  assert.deepEqual(errors,[]);console.log('PASS',width);await page.close();
 }
 await browser.close();
})().catch(e=>{console.error(e);process.exit(1);});

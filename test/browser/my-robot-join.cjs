/** 我的機器人從空白到組立：夾取車、撿球車、投球車。含換一個機構、一次復原、停止、重開、模擬、分享與輸出。環境變數同 machine-summary.cjs，另可用 WIDTH、CAR 只跑一種。 */
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const {place:place1}=require('./_place.cjs');
const base=process.env.TEST_URL||'http://127.0.0.1:8000',shots=process.env.SHOT_DIR,only=process.env.WIDTH,one=process.env.CAR;
const CARS=[
 {name:'夾取車',fns:['arm','gripper','electronics'],picks:[['chassis','four-wheel-box-chassis'],['arm','swap-tool-arm'],['gripper','fused-gear-gripper']],kit:'two',battery:'battery-2s-compact',limit:[480,250,360]},
 {name:'撿球車',fns:['intake','electronics'],picks:[['chassis','four-wheel-box-chassis'],['intake','dual-roller-intake']],kit:'two',battery:'battery-2s-compact',limit:[400,250,120]},
 {name:'投球車',fns:['intake','shooter','electronics'],picks:[['chassis','four-wheel-box-chassis'],['intake','dual-roller-intake'],['shooter','flywheel-hood']],kit:'three',battery:'battery-3s-compact',limit:[490,320,320]}
];
(async()=>{
 const browser=await chromium.launch(process.env.CHROMIUM?{args:['--use-gl=swiftshader']}:{channel:'msedge'});
 for(const width of [1320,390].filter(w=>!only||w===Number(only)))for(const car of CARS.filter(c=>!one||c.name===one)){
  const mobile=width<700,page=await browser.newPage({viewport:{width,height:mobile?844:900},hasTouch:mobile,isMobile:mobile}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>m.type()==='error'&&!/WebGL|Failed to load/.test(m.text())&&errors.push(m.text()));page.setDefaultTimeout(90000);
  const hit=s=>mobile?page.locator(s).first().tap():page.locator(s).first().click(),press=n=>page.getByRole('button',{name:n,exact:true}).click(),gone=()=>page.locator('dialog.my-robot').waitFor({state:'detached'});
  const shot=n=>shots?page.screenshot({path:`${shots}/${car.name}-${n}-${width}.png`}):0;
  const state=()=>page.evaluate(async()=>{const {S}=await import('/js/blocks/state.js'),{groupsOf}=await import('/js/blocks/my-robot.js'),r=S.topo.robot,g=f=>groupsOf(S.modules,r,f).find(x=>!/^tray-/.test(S.modules.find(m=>m.id===x.root).source||'')),bare=ids=>JSON.stringify(S.comps.filter(c=>ids.includes(c.moduleId)).map(c=>({...c,holes:c.holes?.map(({manufactured,...h})=>h)})));return {undo:S.undoStack.length,comps:S.comps.length,robot:JSON.parse(JSON.stringify(r)),on:Object.fromEntries(Object.keys(r.slots).filter(f=>f!=='electronics').map(f=>[f,S.modules.find(m=>m.id===g(f)?.root)?.mount?.to?.module])),bare:Object.fromEntries(Object.keys(r.slots).map(f=>[f,bare(g(f)?.ids||[])]))};});
  const idle=async()=>{await page.waitForTimeout(250);await page.locator('#stagePanel:not(.mr-busy)').waitFor();await page.waitForTimeout(400);await place1(page);},step=n=>hit(`#stageNav [data-step="${n}"]`);
  const open=async fn=>{await step(1);if(await page.locator(`.sg-list>.sg-row[data-fn=${fn}]`).count()){await hit(`.sg-list>.sg-row[data-fn=${fn}] button`);await hit('.sg-sel [data-act=swap]');await page.waitForTimeout(300);}else{if(!await page.locator('.sg-add').evaluate(e=>e.open))await hit('.sg-add summary');await hit(`[data-add=${fn}]`);await page.waitForTimeout(300);}};
  const pick=async(fn,id)=>{await open(fn);await hit(`#stagePanel [data-module=${id}]`);await idle();};
  await page.addInitScript(()=>localStorage.setItem('blocks.start','design'));
  await page.goto(base+'/blocks.html');await page.waitForTimeout(1500);await page.evaluate(()=>window.blocks.openRobot());
  for(const [i,k] of ['lengthMm','widthMm','heightMm'].entries()){const q=page.locator(`[data-key="limit/${k}"]`);await q.fill(String(car.limit[i]));await q.press('Tab');await page.waitForTimeout(150);}
  for(const [i,[fn,id]] of car.picks.entries()){await open(fn);const n=(await state()).undo;await hit(`#stagePanel [data-module=${id}]`);await idle();const t=await state();assert.equal(t.undo,n+1,'裝一個機構只佔一次復原');if(i)assert.ok(t.on[fn],'加了就裝上 '+fn);}
  let s=await state();
  // 電控：點控制板就放進車體，車體自動加長
  await open('electronics');const undo=(await state()).undo;await hit(`[data-kit=${car.kit}]`);await hit('[data-act=boards]');await idle();s=await state();
  assert.equal(s.undo,undo+1,'一次復原');assert.ok(car.picks.slice(1).every(([f])=>s.on[f]),'全部接上 '+JSON.stringify(s.on));assert.ok(s.robot.space.built);if(s.robot.electronics.battery!==car.battery){await hit(`[data-battery=${car.battery}]`);await idle();s=await state();}await shot('elec');assert.ok(await page.locator('.board-tag').count()>=2,'看得到控制板與電池');await step(3);await page.waitForTimeout(500);assert.ok(!/還沒裝上|放不下/.test(await page.locator('.sg-list').innerText()));
  await page.waitForTimeout(1200);await shot('robot');const summary=await page.locator('.machine-summary summary').innerText();assert.ok(!/還沒接上|超出/.test(summary),summary);assert.match(summary,/至少 \d+ g/);
  // 復原、重做
  await page.evaluate(()=>window.blocks.undo());{const e=(await state()).robot.electronics;assert.ok(!e||e.battery!==s.robot.electronics.battery,'復原回到前一步');}await page.evaluate(()=>window.blocks.redo());assert.deepEqual((await state()).on,s.on);
  if(car.name==='夾取車'){
   await pick('gripper','compact-crab-claw');const n=await state();
   assert.ok(s.robot.slots.arm.includes(n.on.gripper),'換了就裝上');assert.equal(n.bare.chassis,s.bare.chassis,'底盤不變');assert.equal(n.bare.arm,s.bare.arm,'手臂不變');s=n;
   // 先放旁邊：機構放進來但不接合，再按裝上
   await open('gripper');await hit('#stagePanel [data-module=rack-parallel-gripper]');await page.locator('#pickBar').getByRole('button',{name:'先放旁邊'}).click();await idle();assert.equal((await state()).on.gripper,undefined);
   await step(3);await page.getByRole('button',{name:'裝上夾爪'}).click();await idle();assert.ok((await state()).on.gripper,'先放旁邊後可以再裝上');
   // 拿掉電控：板子與固定孔一起移除，可復原
   await open('electronics');await page.locator('#stagePanel').getByRole('button',{name:'拿掉'}).click();await idle();assert.ok(!(await state()).robot.space.boards);await page.evaluate(()=>window.blocks.undo());await idle();s=await state();
  }
  // 重開、播放、分享、輸出
  await page.waitForTimeout(1200);await page.reload();await page.waitForTimeout(3000);await page.evaluate(()=>window.blocks.setMode('bench'));await page.locator('#stageNav').waitFor();const again=await state();assert.deepEqual(again.on,s.on);assert.deepEqual(again.robot,s.robot);
  await step(3);await hit('#simBar .sim-go');await page.locator('.sg-note.ok,.sg-note.bad').filter({hasText:'模擬'}).waitFor({timeout:120000});await shot('sim');console.log(await page.locator('.sg-note').filter({hasText:'模擬'}).innerText());assert.deepEqual((await state()).robot,s.robot,'模擬不改作品');await step(4);await page.waitForTimeout(400);await hit('.sg-piece');await shot('make');
  const boards=again.robot.space.boards.length;assert.ok(boards>=2);
  const [pack]=await Promise.all([page.waitForEvent('download'),page.evaluate(()=>{window.blocks.downloadBuildPack();})]),html=require('node:fs').readFileSync(await pack.path(),'utf8');assert.match(html,/robotBoards/);assert.match(html,/長邊右端為車頭/);
  page.evaluate(()=>{window.blocks.exportLinksDxf();});const dxf=page.getByRole('button',{name:'確認下載'});await dxf.waitFor();assert.match(await page.locator('dialog[open]').innerText(),/目前組立：\d+ 份檔案/);const got=[];page.on('download',d=>got.push(d.suggestedFilename()));await dxf.click();await page.waitForTimeout(4000);assert.ok(got.length,'DXF 下載');console.log('  DXF',got.length,got[0]);await page.keyboard.press('Escape');
  const url=await page.evaluate(async()=>{const st=await import('/js/blocks/storage.js'),{S}=await import('/js/blocks/state.js'),{toSnapshot}=await import('/js/blocks/schema.js');try{return st.buildShareUrl(toSnapshot(S.comps,S.topo,S.counter,{modules:S.modules,fabrication:S.fabrication}));}catch(e){return '!'+e.message;}});
  // 投球車頂板大、孔多，資料超過分享連結上限（已知限制）：要有清楚的說明；其餘的車要能開回來
  if(url[0]==='!'){assert.equal(car.name,'投球車',url);assert.match(url,/太大，無法放進分享連結/);}else{const other=await browser.newPage();await other.addInitScript(()=>localStorage.setItem('blocks.start','design'));await other.goto(url.replace(/^.*?\/blocks/,base+'/blocks'));await other.waitForTimeout(3500);
  assert.equal(await other.evaluate(async()=>JSON.stringify((await import('/js/blocks/state.js')).S.topo.robot.slots)),JSON.stringify(s.robot.slots),'分享連結開得回來');await other.close();}
  assert.deepEqual(errors,[]);console.log('PASS',width,car.name);await page.close();
 }
 await browser.close();
})().catch(e=>{console.error(e);process.exit(1);});

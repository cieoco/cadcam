/** 在 3D 點邊線或實體對齊：點中間、點邊、預覽、Esc 取消、一次復原、轉視角不誤點、機構也能用、手機觸控。環境變數同 my-robot.cjs。 */
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const {place:place1}=require('./_place.cjs');
const base=process.env.TEST_URL||'http://127.0.0.1:8000',shots=process.env.SHOT_DIR;
(async()=>{
 const browser=await chromium.launch(process.env.CHROMIUM?{args:['--use-gl=swiftshader']}:{channel:'msedge'});
 for(const width of [1320,390]){
  const mobile=width<700,p=await browser.newPage({viewport:{width,height:mobile?844:900},hasTouch:mobile,isMobile:mobile}),errors=[];p.setDefaultTimeout(60000);p.on('pageerror',e=>errors.push(e.message));
  const tap=async l=>{mobile?await l.tap():await l.click();},hit=s=>tap(p.locator(s).first()),point=async([x,y])=>{mobile?await p.touchscreen.tap(x,y):await p.mouse.click(x,y);await p.waitForTimeout(500);},idle=async()=>{await p.waitForTimeout(700);await p.locator('#stagePanel:not(.mr-busy)').waitFor();await p.waitForTimeout(900);await place1(p);},shot=n=>shots?p.screenshot({path:`${shots}/pick-${n}-${width}.png`}):0;
  const place=k=>p.evaluate(async k=>{const {S}=await import('/js/blocks/state.js');const q=S.topo.robot.space.place[k];return {x:q.x,y:q.y,z:q.z};},k),bar=()=>p.locator('#pickBar span').innerText();
  const mids=()=>p.evaluate(()=>{const h=document.getElementById('view3d').getBoundingClientRect(),n=[...document.querySelectorAll('.board-tag')].map(n=>n.firstChild.textContent);return Object.fromEntries([...document.querySelectorAll('.board-lines path')].map((q,i)=>{const m=/M([\d.-]+) ([\d.-]+)/.exec(q.getAttribute('d'));return [n[i],[h.x+ +m[1],h.y+ +m[2]]];}));});
  const seg=s=>p.evaluate(s=>{const h=document.getElementById('view3d').getBoundingClientRect(),q=document.querySelector(s).getAttribute('d').match(/-?[\d.]+/g).map(Number);return [h.x+q[0],h.y+q[1],h.x+q[2],h.y+q[3]];},s),on=(q,t)=>[q[0]+(q[2]-q[0])*t,q[1]+(q[3]-q[1])*t];
  const move=async id=>{await hit(`.sg-row[data-board=${id}] button`);await hit('.sg-acts [data-act=move]');await p.waitForFunction(()=>/要搬到哪裡/.test(document.querySelector('#pickBar span')?.innerText||''));await p.waitForTimeout(400);};
  await p.goto(base+'/blocks.html');await p.locator('#stagePanel .sg-go').waitFor();await hit('#stagePanel .sg-go');await hit('[data-module=mecanum-chassis]');await idle();
  await p.evaluate(()=>window.blocks.stage(2,'electronics'));await p.waitForTimeout(800);for(const t of ['三板','3 串完整版']){await tap(p.locator('#stagePanel .sg-card',{hasText:t}).first());if(/板$/.test(t))await tap(p.locator('[data-act=boards]'));await idle();}
  if(mobile){const v=await p.locator('#view3d').boundingBox();assert.ok(v.height>200);}
  let m=await mids();await point(m['底盤板 DRIVE']);assert.match(await p.locator('.sg-sel h3').innerText(),/底盤板 DRIVE/,'點 3D＝選取');await move('drive');assert.match(await bar(),/底盤板 DRIVE.*要搬到哪裡/);await p.waitForFunction(()=>document.querySelectorAll('#pickLines [data-line]').length>=8);
  if(!mobile){   // 轉視角不算點；Esc 取消；滑過有預覽
   await p.mouse.move(700,300);await p.mouse.down();await p.mouse.move(690,330,{steps:4});await p.mouse.up();await p.waitForTimeout(500);assert.match(await bar(),/要搬到哪裡/,'轉視角後還在搬');await p.keyboard.press('Escape');assert.equal(await p.locator('#pickLines [data-line]').count(),0);
   await p.waitForTimeout(400);await move('drive');await p.mouse.move(...on(await seg('[data-line="room-cabin|y|mid"]'),.5));await p.waitForTimeout(500);assert.equal(await p.locator('#pickLines [data-ghost]').count(),1,'放下前先看得到位置');await shot('ghost');
  }
  await point(on(await seg('[data-line="room-cabin|y|mid"]'),.5));if(mobile){assert.equal((await place('board-drive')).y,-28.4,'手指點一下先看，還沒放');assert.equal(await p.locator('#pickLines [data-ghost]').count(),1);await hit('#pickBar .go');}await idle();assert.match(await bar(),/左右中心已對齊/);assert.equal((await place('board-drive')).y,0);await shot('done');
  await p.evaluate(()=>window.blocks.undo());await p.waitForTimeout(1500);assert.equal((await place('board-drive')).y,-28.4,'一次復原');
  m=await mids();await move('r2');await point(m['底盤板 DRIVE']);if(mobile)await hit('#pickBar .go');await idle();assert.match(await bar(),/底盤板 DRIVE」前後中心/);assert.equal((await place('board-r2')).x,12.1,'點另一塊板＝對齊中心');
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  if(!mobile){   // 邊對邊：點 R2 的一條直邊，再點電池的同側邊
   await move('battery-3s');const own=await seg('[data-line="board-r2|x|lo"]');await p.keyboard.press('Escape');await move('r2');await point(on(own,.5));assert.match(await bar(),/主控 R2.*後緣要對齊/);await point(on(await seg('[data-line="board-battery-3s|x|lo"]'),.12));await idle();assert.match(await bar(),/後緣和「3 串完整版 A17」後緣/);await shot('edge');
   // 組立：點手臂本體選到手臂，再點頂板邊線
   await p.evaluate(()=>localStorage.clear());await p.goto('about:blank');await p.goto(base+'/blocks.html');await p.locator('#stagePanel .sg-go').waitFor();await hit('#stagePanel .sg-go');await hit('[data-module=four-wheel-box-chassis]');await idle();
   await hit('#stageNav [data-step="1"]');await hit('.sg-add summary');await hit('[data-add=arm]');await p.waitForTimeout(400);await hit('#stagePanel [data-module=swap-tool-arm]');await idle();await hit('#stageNav [data-step="3"]');await p.waitForTimeout(4000);
   const v=await p.locator('#view3d').boundingBox();let ok=false;for(const [fx,fy] of [[.4,.42],[.42,.36],[.38,.48],[.45,.45]]){await point([v.x+v.width*fx,v.y+v.height*fy]);await p.waitForTimeout(1500);if(await p.locator('.sg-sel h3').innerText().catch(()=>'')==='手臂'){ok=true;break;}}
   await shot('arm');assert.ok(ok,'點手臂本體選得到');await hit('.sg-acts [data-act=move]');await p.waitForFunction(()=>/舉臂」要搬到哪裡/.test(document.querySelector('#pickBar span')?.innerText||''));await p.waitForTimeout(400);await point(on(await seg('[data-line="plate-top|y|hi"]'),.9));await idle();assert.match(await bar(),/左緣和「頂板」左緣/);
   // 箱形底盤的艙內板子：線要落在板子上（和 3D 的板子中心相同）
   await p.evaluate(()=>window.blocks.stage(2,'electronics'));await p.waitForTimeout(800);for(const t of ['二板','2 串精簡版']){await tap(p.locator('#stagePanel .sg-card',{hasText:t}).first());if(/板$/.test(t))await tap(p.locator('[data-act=boards]'));await idle();}
   m=await mids();await move('blockly');assert.match(await bar(),/Blockly.*要搬到哪裡/);const q=await p.evaluate(()=>{const h=document.getElementById('view3d').getBoundingClientRect(),n=document.querySelector('#pickLines [data-own]').getAttribute('d').match(/-?[\d.]+/g).map(Number);return [h.x+(n[0]+n[2]+n[4]+n[6])/4,h.y+(n[1]+n[3]+n[5]+n[7])/4];});assert.ok(Math.hypot(q[0]-m['Blockly 配件板 A15'][0],q[1]-m['Blockly 配件板 A15'][1])<8,JSON.stringify([q,m]));await shot('box');
  }
  assert.deepEqual(errors,[]);console.log('PASS',width);await p.close();
 }
 await browser.close();
})().catch(e=>{console.error(e);process.exit(1);});

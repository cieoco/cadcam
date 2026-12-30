/** 「搬」貼面與對孔：能放的面亮起來、先看再放、放不下說原因、兩塊對調、Blockly 裝到手臂上再搬回車體、一次復原、手機按「放這裡」。環境變數同 my-robot.cjs。 */
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const {place:place1}=require('./_place.cjs');
const base=process.env.TEST_URL||'http://127.0.0.1:8000',shots=process.env.SHOT_DIR;
(async()=>{
 const browser=await chromium.launch(process.env.CHROMIUM?{args:['--use-gl=swiftshader']}:{channel:'msedge'});
 for(const width of (process.env.WIDTH?[Number(process.env.WIDTH)]:[1320,390])){
  const mobile=width<700,p=await browser.newPage({viewport:{width,height:mobile?844:900},hasTouch:mobile,isMobile:mobile}),errors=[];p.setDefaultTimeout(60000);p.on('pageerror',e=>errors.push(e.message));
  const tap=async l=>{mobile?await l.tap():await l.click();},hit=s=>tap(p.locator(s).first()),point=async([x,y])=>{mobile?await p.touchscreen.tap(x,y):await p.mouse.click(x,y);await p.waitForTimeout(500);},idle=async()=>{await p.waitForTimeout(700);await p.locator('#stagePanel:not(.mr-busy)').waitFor();await p.waitForTimeout(900);await place1(p);},shot=n=>shots?p.screenshot({path:`${shots}/move-${n}-${width}.png`}):0;
  const place=k=>p.evaluate(async k=>{const {S}=await import('/js/blocks/state.js');const q=S.topo.robot.space.place[k];return {...q};},k),bar=()=>p.locator('#pickBar span').innerText();
  const mids=()=>p.evaluate(()=>{const h=document.getElementById('view3d').getBoundingClientRect(),n=[...document.querySelectorAll('.board-tag')].map(n=>n.firstChild.textContent);return Object.fromEntries([...document.querySelectorAll('.board-lines path')].map((q,i)=>{const m=/M([\d.-]+) ([\d.-]+)/.exec(q.getAttribute('d'));return [n[i],[h.x+ +m[1],h.y+ +m[2]]];}));});
  const seg=s=>p.evaluate(s=>{const h=document.getElementById('view3d').getBoundingClientRect(),q=document.querySelector(s).getAttribute('d').match(/-?[\d.]+/g).map(Number);return [h.x+q[0],h.y+q[1],h.x+q[2],h.y+q[3]];},s),on=(q,t)=>[q[0]+(q[2]-q[0])*t,q[1]+(q[3]-q[1])*t];
  const move=async id=>{await hit(`.sg-row[data-board=${id}] button`);await hit('.sg-acts [data-act=move]');await p.waitForFunction(()=>/要搬到哪裡/.test(document.querySelector('#pickBar span')?.innerText||''));await p.waitForTimeout(400);};
  await p.goto(base+'/blocks.html');await p.locator('#stagePanel .sg-go').waitFor();await hit('#stagePanel .sg-go');await hit('[data-module=mecanum-chassis]');await idle();
  await p.evaluate(()=>window.blocks.stage(2,'electronics'));await p.waitForTimeout(800);for(const t of ['三板','3 串完整版']){await tap(p.locator('#stagePanel .sg-card',{hasText:t}).first());await idle();}
  if(mobile){const v=await p.locator('#view3d').boundingBox();assert.ok(v.height>200);}
  await hit('#stageNav [data-step="1"]');await hit('.sg-add summary');await hit('[data-add=arm]');await p.waitForTimeout(400);await hit('#stagePanel [data-module=swap-tool-arm]');await idle();await p.evaluate(()=>window.blocks.stage(2,'electronics'));await p.waitForTimeout(2500);
  const lit=n=>p.waitForFunction(n=>document.querySelectorAll('#pickLines [data-face]').length>=n,n),undo=()=>p.evaluate(async()=>(await import('/js/blocks/state.js')).S.undoStack.length);
  const inFace=(id,u,v)=>p.evaluate(([id,u,v])=>{const h=document.getElementById('view3d').getBoundingClientRect(),q=document.querySelector(`#pickLines [data-face="${id}"]`).getAttribute('d').match(/-?[\d.]+/g).map(Number),m=k=>(q[k]*(1-u)+q[2+k]*u)*(1-v)+(q[6+k]*(1-u)+q[4+k]*u)*v;return [h.x+m(0),h.y+m(1)];},[id,u,v]);
  const put=async at=>{await point(at);if(mobile){assert.equal(await p.locator('#pickBar .go').isVisible(),true,'手機先看再放');await hit('#pickBar .go');}await idle();};
  // 貼到對面立板：和原本那塊對調
  await move('r2');await lit(2);await shot('faces');const n0=await undo(),want=/^放到右立板，和「3 串完整版 A17」對調/;let far=await inFace('wall-R',.93,.2);if(mobile)for(const [u,v] of [[.93,.2],[.97,.5],[.88,.4],[.9,.7],[.06,.3],[.06,.7]]){far=await inFace('wall-R',u,v);await point(far);if(want.test(await bar()))break;}
  if(!mobile){await p.mouse.move(...far);await p.waitForFunction(()=>/放到右立板，和「3 串完整版 A17」對調/.test(document.querySelector('#pickBar span').innerText));await p.waitForTimeout(300);assert.equal(await p.locator('#pickLines [data-ghost]').count(),1);assert.equal(await undo(),n0,'只看不改');await shot('swap');}
  if(mobile){await shot('swap');await hit('#pickBar .go');await idle();}else await put(far);assert.equal((await place('board-r2')).zone,'sideR');assert.equal((await place('board-battery-3s')).zone,'sideL');assert.equal(await undo(),n0+1,'一次復原');assert.match(await bar(),/已放到右立板/);await p.evaluate(()=>window.blocks.undo());await p.waitForTimeout(1500);assert.equal((await place('board-r2')).zone,'sideL');
  // 橫板上換位置：對到孔；放不下的那片說原因
  await move('blockly');const deck=await p.waitForFunction(()=>[...document.querySelectorAll('#pickLines [data-face^=plate]')].map(n=>n.dataset.face)[0]).then(h=>h.jsonValue()),was=await place('board-blockly');await p.waitForTimeout(2500);await shot('deck');
  if(!mobile){let found='';for(const f of [.1,.25,.4,.55,.7,.85])for(const g of [.1,.3,.5,.7,.9]){const v=await p.locator('#view3d').boundingBox();await p.mouse.move(v.x+v.width*f,v.y+v.height*g);await p.waitForTimeout(260);const t=await bar();if(/不能放到/.test(t)){found=t;assert.equal(await p.locator('#pickBar.bad').count(),1);break;}}assert.match(found,/不能放到.+：.+/);await shot('refused');}
  let done=false;for(const [u,v] of [[.25,.08],[.25,.2],[.5,.12],[.75,.1],[.25,.93],[.5,.95],[.5,.05]]){const q=await inFace(deck,u,v);if(!mobile){await p.mouse.move(...q);await p.waitForTimeout(400);if(!/^放到後橫板/.test(await bar())||await p.locator('#pickLines [data-ghost]').count()!==1)continue;}else{await point(q);if(!/^放到後橫板/.test(await bar()))continue;}await (mobile?hit('#pickBar .go').then(idle):put(q));done=true;break;}
  assert.ok(done,'點得到橫板');const now=await place('board-blockly');assert.ok((now.zone==='deck'||now.zone==='rear')&&now.y!==was.y&&now.y%8===0,JSON.stringify([was,now]));
  // 裝到手臂上，再搬回車體
  await move('blockly');await p.waitForTimeout(3500);const v=await p.locator('#view3d').boundingBox();let hung=false;
  scan:for(let j=0;j<12;j++)for(let i=0;i<14;i++){const q=[v.x+v.width*(.2+.045*i),v.y+(mobile?104:70)+(v.height-(mobile?170:180))*j/11];if(await p.evaluate(([x,y])=>document.elementFromPoint(x,y)?.tagName!=='CANVAS',q))continue;if(mobile){await p.touchscreen.tap(...q);await p.waitForTimeout(250);}else{await p.mouse.move(...q);await p.waitForTimeout(160);}if(/放到「.*舉臂」上/.test(await bar())){await p.waitForTimeout(300);assert.ok(await p.locator('#pickLines [data-ghost]').count()===2);await shot('host');if(mobile)await hit('#pickBar .go');else await p.mouse.click(...q);await idle();hung=true;break scan;}if(!await p.locator('#pickBar .stop').isVisible())await move('blockly');}
  assert.ok(hung,'手臂也是可以放的地方');assert.equal((await place('board-blockly')).host,'arm');await shot('carried');
  assert.equal(await p.locator('.sg-acts [data-act=move]').isEnabled(),true,'鎖在機構上也能搬');await move('blockly');await p.waitForFunction(d=>document.querySelector(`#pickLines [data-face="${d}"]`),deck);await p.waitForTimeout(2500);
  done=false;for(const [u,v] of [[.3,.4],[.7,.6],[.25,.2],[.5,.5],[.75,.1],[.5,.95]]){const q=await inFace(deck,u,v);if(mobile)await point(q);else{await p.mouse.move(...q);await p.waitForTimeout(400);}if(!/^放到後橫板/.test(await bar()))continue;if(mobile)await hit('#pickBar .go');else await p.mouse.click(...q);await idle();done=true;break;}
  assert.ok(done&&/deck|rear/.test((await place('board-blockly')).zone),'搬回車體');await shot('back');
  // 記住對齊：R2 對齊電池，電池換位置後 R2 跟著走；能放開
  await hit('.sg-row[data-board=r2] button');await hit('.sg-fine summary');await p.locator('[data-key="align/board-r2"]').selectOption('x|board-battery-3s');await idle();assert.equal((await place('board-r2')).hold.x,'mid|board-battery-3s|mid');assert.match(await p.locator('.sg-holds').innerText(),/前後中心 ↔「3 串完整版 A17」前後中心/);await p.locator('.sg-holds').scrollIntoViewIfNeeded();await shot('hold');
  const r0=(await place('board-r2')).x;await hit('.sg-row[data-board=battery-3s] button');await p.locator('[data-align="x/hi"]').first().waitFor();await hit('[data-align="x/hi"]');await idle();const b1=(await place('board-battery-3s')).x,r1=(await place('board-r2')).x;assert.ok(b1>20&&r1>r0+5&&Math.abs(b1-r1)<=12,JSON.stringify([r0,b1,r1]));
  await hit('.sg-row[data-board=r2] button');await hit('[data-hold=x]');await p.waitForTimeout(600);assert.equal((await place('board-r2')).hold,undefined);assert.equal((await place('board-r2')).x,r1,'放開不會動');
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);assert.deepEqual(errors,[]);console.log('PASS',width);await p.close();
 }
 await browser.close();
})().catch(e=>{console.error(e);process.exit(1);});

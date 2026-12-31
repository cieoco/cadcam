/** 一致的操作：四步都是「點一下＝選取，不跳頁」，清單與 3D 同步，卡片同樣四個動作；滑過有名稱；Esc 與點空白取消；「搬」有預覽、能取消。環境變數同 my-robot.cjs。 */
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const {place:place1}=require('./_place.cjs');
const base=process.env.TEST_URL||'http://127.0.0.1:8000',shots=process.env.SHOT_DIR;
(async()=>{
 const browser=await chromium.launch(process.env.CHROMIUM?{args:['--use-gl=swiftshader']}:{channel:'msedge'});
 for(const width of [1320,390]){
  const mobile=width<700,p=await browser.newPage({viewport:{width,height:mobile?844:900},hasTouch:mobile,isMobile:mobile}),errors=[];p.setDefaultTimeout(60000);p.on('pageerror',e=>errors.push(e.message));
  const tap=async l=>{mobile?await l.tap():await l.click();},hit=s=>tap(p.locator(s).first()),point=async(x,y)=>{mobile?await p.touchscreen.tap(x,y):await p.mouse.click(x,y);await p.waitForTimeout(500);},idle=async()=>{await p.waitForTimeout(700);await p.locator('#stagePanel:not(.mr-busy)').waitFor();await p.waitForTimeout(1200);await place1(p);},shot=n=>shots?p.screenshot({path:`${shots}/select-${n}-${width}.png`}):0;
  const step=n=>hit(`#stageNav [data-step="${n}"]`),at=()=>p.locator('#stageNav [aria-current=step]').getAttribute('data-step'),name=()=>p.evaluate(()=>document.querySelector('.sg-sel h3')?.innerText||''),place=k=>p.evaluate(async k=>{const {S}=await import('/js/blocks/state.js');return S.topo.robot.space.place[k];},k),undo=()=>p.evaluate(async()=>(await import('/js/blocks/state.js')).S.undoStack.length);
  await p.goto(base+'/blocks.html');await p.locator('#stagePanel .sg-go').waitFor();assert.match(await p.locator('.sg-sel').innerText(),/選好機構/);
  await hit('#stagePanel .sg-go');await hit('[data-module=mecanum-chassis]');await idle();
  await step(1);await hit('.sg-add summary');await hit('[data-add=arm]');await p.waitForTimeout(400);await hit('#stagePanel [data-module=parallel-arm]');await idle();
  await p.evaluate(()=>window.blocks.stage(2,'electronics'));await p.waitForTimeout(800);await hit('[data-kit=three]');await hit('[data-act=boards]');await idle();
  assert.ok(await p.evaluate(()=>[...document.querySelectorAll('#stagePanel :is(button,input,select,summary)')].filter(e=>e.offsetParent).length)<=26,'電控一次不擺太多控制項');
  // 清單：每一步都只選取，不跳頁；四個動作同名同順序
  const before=await undo();
  for(const n of ['1','2','3','4'])for(const fn of ['chassis','arm','electronics']){await step(n);await p.waitForTimeout(250);await hit(`.sg-row[data-fn=${fn}] button`);await p.waitForTimeout(250);assert.equal(await at(),n,`第 ${n} 步點 ${fn} 不跳頁`);assert.equal(await name(),{chassis:'車體',arm:'手臂',electronics:'電控'}[fn]);assert.deepEqual(await p.locator('.sg-acts button').evaluateAll(l=>l.map(b=>b.dataset.act)),['swap','move','edit','drop','see']);}
  // 換步驟，選的還在
  await hit('.sg-row[data-fn=arm] button');await step(3);await p.waitForTimeout(1500);assert.equal(await name(),'手臂');assert.equal(await undo(),before,'選取不進復原');
  // 3D：掃出手臂、車體、板子；點空白取消
  await hit('.sg-row[data-fn=chassis] button');const v=await p.locator('#view3d').boundingBox(),top=mobile?104:70,seen={};
  for(let j=0;j<14&&!(seen['手臂']&&seen['車體']&&seen['']);j++)for(let i=0;i<16;i++){const x=v.x+v.width*(.12+.05*i),y=v.y+top+(v.height-top-(mobile?66:110))*j/13;const k=await p.evaluate(async([x,y])=>{const e=document.elementFromPoint(x,y);return e?.tagName==='CANVAS';},[x,y]);if(!k)continue;await point(x,y);const t=await name();if(t&&!seen[t])seen[t]=[x,y];if(!t)seen['']=[x,y];if(seen['手臂']&&seen['車體']&&seen[''])break;}
  assert.ok(seen['手臂']&&seen['車體'],'3D 點得到手臂與車體：'+Object.keys(seen));assert.equal(await at(),'3');
  // H2：桌機連點同一片才編輯；手機仍只選取。
  const twice=async ([x,y])=>{if(mobile){await p.touchscreen.tap(x,y);await p.touchscreen.tap(x,y);}else await p.mouse.dblclick(x,y);};
  await point(...seen['']);
  await twice(seen['車體']);
  if(!mobile)await p.locator('.sg-why').filter({hasText:'底盤尺寸固定'}).waitFor({timeout:4000});
  await twice(seen['手臂']);
  if(!mobile){await p.locator('.sz-field input').first().waitFor({timeout:5000});await hit('.sg-acts [data-act=edit]');}
  else {await p.waitForTimeout(500);assert.equal(await p.locator('.sz-field').count(),0);}
  assert.equal(await undo(),before);
  await point(...seen['手臂']);assert.equal(await name(),'手臂');assert.equal(await p.locator('.sg-row[data-fn=arm] button').getAttribute('aria-pressed'),'true','清單跟著亮');await shot('picked');
  if(!mobile){await p.mouse.move(...seen['車體']);await p.waitForTimeout(400);assert.equal(await p.locator('#pickTag.over').innerText(),'車體','滑過看得到名稱');await p.mouse.move(...seen['手臂']);await p.keyboard.press('Escape');await p.waitForTimeout(300);assert.equal(await name(),'','Esc 取消');await point(...seen['手臂']);}
  // 搬：亮出能對齊的線；取消不改作品
  await hit('.sg-acts [data-act=move]');await p.waitForFunction(()=>/要搬到哪裡/.test(document.querySelector('#pickBar span')?.innerText||''));assert.ok(await p.locator('#pickLines [data-line]').count()>2);await shot('move');
  await hit('#pickBar .stop');await p.waitForTimeout(400);assert.equal(await p.locator('#pickLines [data-line]').count(),0);assert.equal(await undo(),before,'取消搬動不改作品');assert.equal(await name(),'手臂');
  // 車體不能搬，要說原因
  await hit('.sg-row[data-fn=chassis] button');assert.equal(await p.locator('.sg-acts [data-act=move]').isDisabled(),true);assert.match(await p.locator('.sg-why').innerText(),/底座/);
  // 板子在組立也能搬：車殼變透明，點另一塊板對齊中心，一次復原
  await hit('.sg-row[data-fn=electronics] button');await hit('.sg-row[data-board=drive] button');const x0=(await place('board-drive'))?.y;await hit('.sg-acts [data-act=move]');await p.waitForFunction(()=>/底盤板 DRIVE.*要搬到哪裡/.test(document.querySelector('#pickBar span')?.innerText||''));assert.equal(await at(),'3');await p.waitForTimeout(600);await shot('move-board');await hit('#pickBar .stop');await p.waitForTimeout(500);
  await p.evaluate(()=>window.blocks.stage(2,'electronics'));await p.waitForTimeout(1500);await hit('.sg-row[data-board=drive] button');await hit('.sg-acts [data-act=move]');await p.waitForFunction(()=>document.querySelector('#pickLines [data-line="room-cabin|y|mid"]'));await p.waitForTimeout(500);
  const seg=await p.evaluate(()=>{const h=document.getElementById('view3d').getBoundingClientRect(),q=document.querySelector('#pickLines [data-line="room-cabin|y|mid"]')?.getAttribute('d').match(/-?[\d.]+/g).map(Number);return q&&[h.x+(q[0]*.5+q[2]*.5),h.y+(q[1]*.5+q[3]*.5)];});assert.ok(seg);await point(...seg);if(mobile)await hit('#pickBar .go');await idle();
    const x1=(await place('board-drive')).y;assert.notEqual(x1,x0,'搬過去了');assert.equal(await undo(),before+1,'一次復原');assert.match(await p.locator('.sg-sel [data-said]').innerText(),/對齊|置中|最近能固定/);await shot('moved');await p.evaluate(()=>window.blocks.undo());await p.waitForTimeout(900);
  // 製作：點 3D 找到那一片，清單只列它的零件
  await step(4);await p.waitForTimeout(1500);const v4=seen['手臂'];await point(...v4);assert.equal(await name(),'手臂');assert.match(await p.locator('.sg-sel').innerText(),/這一片：.+（3 mm）/);assert.equal(await p.locator('.sg-piece[aria-pressed=true]').count(),1);assert.equal(await p.locator('.sg-piece').count(),8);await shot('piece');await p.getByRole('button',{name:'看全部'}).click();assert.ok(await p.locator('.sg-piece').count()>8);
  // 拿掉後選取跟著清掉
  await step(3);await hit('.sg-row[data-fn=arm] button');await hit('.sg-acts [data-act=drop]');await idle();assert.match(await p.locator('.sg-sel').innerText(),/還沒選機構/);assert.equal(await p.locator('.sg-acts [data-act=swap]').innerText(),'選一個');await p.evaluate(()=>window.blocks.undo());await p.waitForTimeout(900);
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);assert.deepEqual(errors,[]);console.log('PASS',width);await p.close();
 }
 await browser.close();
})().catch(e=>{console.error(e);process.exit(1);});

/** AI 提案的真實流程：真的 MCP 子程序（JSON-RPC 當 AI）＋真瀏覽器（當使用者），桌機與手機。
 * PLAYWRIGHT_MODULE, PLAYWRIGHT_CHANNEL (msedge), PLAYWRIGHT_ARGS (e.g. SwiftShader for 3D),
 * SHOT_DIR, WIDTHS. */
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const {spawn}=require('node:child_process');
const http=require('node:http');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..','..');
const shots=process.env.SHOT_DIR;
const widths=(process.env.WIDTHS||'1366,390').split(',').map(Number);

function mcp(){
 const proc=spawn(process.execPath,[path.join(root,'tools','blocks-mcp.mjs')],{stdio:['pipe','pipe','inherit']});
 const waiting=new Map();let buf='',seq=0;
 proc.stdout.setEncoding('utf8');
 proc.stdout.on('data',chunk=>{buf+=chunk;for(let nl;(nl=buf.indexOf('\n'))>=0;buf=buf.slice(nl+1)){const m=JSON.parse(buf.slice(0,nl));waiting.get(m.id)?.(m);}});
 const tool=(name,args={})=>new Promise((done,fail)=>{
  const id=++seq,timer=setTimeout(()=>fail(Error('MCP timeout '+name)),90000);
  waiting.set(id,m=>{clearTimeout(timer);done(JSON.parse(m.result.content[0].text));});
  proc.stdin.write(JSON.stringify({jsonrpc:'2.0',id,method:'tools/call',params:{name,arguments:args}})+'\n');
 });
 const ok=async(name,args)=>{const r=await tool(name,args);assert(r.ok!==false,`${name}: ${r.message||JSON.stringify(r)}`);return r;};
 return {tool,ok,close:()=>new Promise(done=>{proc.on('exit',done);proc.stdin.end();})};
}
/** 一般靜態伺服器（等同 GitHub Pages／python http.server）。 */
function plainServer(){
 const types={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.json':'application/json','.css':'text/css'};
 const server=http.createServer((req,res)=>{
  const file=path.join(root,decodeURIComponent(req.url.split('?')[0]));
  fs.readFile(file,(error,data)=>{res.writeHead(error?404:200,{'Content-Type':types[path.extname(file)]||'application/octet-stream'});res.end(error?'':data);});
 });
 return new Promise(done=>server.listen(0,'127.0.0.1',()=>done(server)));
}

(async()=>{
 const browser=await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL||'msedge',args:(process.env.PLAYWRIGHT_ARGS||'').split(' ').filter(Boolean)});
 const errors=[];
 try{
  { // 沒有橋接時不請求任何 AI 檔案。
   const server=await plainServer(),page=await browser.newPage(),requested=[];
   page.on('request',r=>requested.push(r.url()));
   await page.goto(`http://127.0.0.1:${server.address().port}/blocks.html`);
   await page.waitForFunction(()=>window.blocks?.host);await page.waitForTimeout(2500);
   assert(!requested.some(u=>/ai-review|work-diff|ai-api/.test(u)),'plain server requests AI files');
   assert.equal(await page.locator('#aiReview').count(),0);
   console.log('plain server: no AI files requested');
   await page.close();server.close();
  }
  for(const width of widths){
   const mobile=width<500,ai=mcp();
   try{
    const {url}=await ai.ok('open_canvas');
    const context=await browser.newContext({viewport:{width,height:mobile?844:768},hasTouch:mobile,isMobile:mobile});
    const page=await context.newPage();page.setDefaultTimeout(30000);
    page.on('pageerror',e=>errors.push(`${width} ${e.message}`));
    page.on('dialog',d=>{console.log(width,'dialog:',d.message().slice(0,80));d.accept();});
    const wait=ms=>page.waitForTimeout(ms);
    const tap=async target=>{const l=typeof target==='string'?page.locator(target):target;await l[mobile?'tap':'click']();};
    const panel=page.locator('#aiReview');
    const button=name=>panel.getByRole('button',{name,exact:true});
    const ready=async()=>{await page.waitForFunction(()=>window.blocks?.host);await panel.getByText(/AI (已連線|提案)/).first().waitFor();await wait(800);if(await page.locator('dialog[open]').count())await page.keyboard.press('Escape');};
    const state=()=>page.evaluate(async()=>{
     const map=document.querySelector('script[type=importmap]'),file=JSON.parse(map.textContent).imports['./js/blocks/state.js'];
     const {S}=await import(file);
     return JSON.parse(JSON.stringify({comps:S.comps,modules:S.modules,undo:S.undoStack.length,mode:S.mode,theta:S.theta}));
    });
    const shot=async name=>{if(shots){await wait(400);await page.screenshot({path:`${shots}/${name}-${width}.png`});}};
    const undo=async()=>{await tap(page.locator('[data-command="undo"]:visible').first());await wait(900);};
    const status=id=>ai.ok('proposal_status',{proposalId:id,waitSeconds:5}).then(r=>r.status);
    // 手機先收在頂端列（不遮畫面），點開才看內容。
    const shown=async title=>{
     if(mobile){
      await panel.getByText(/AI 提案待決定/).waitFor();await wait(300);
      if(!await panel.locator('h2').count()){await reachable(['#modeBtnBench','[data-command="undo"]:visible','.design-tabs >> text=新設計']);await sizes();await tap(panel.locator('[data-ai-head]'));}
     }
     await panel.locator('h2',{hasText:title}).waitFor();
    };
    const sizes=async()=>{
     const small=await panel.locator('button:visible, summary:visible, input:visible').evaluateAll(list=>list.map(n=>{const r=n.getBoundingClientRect();return [n.textContent,r.width,r.height];}).filter(([,w,h])=>w<43.5||h<43.5));
     assert.deepEqual(small,[],'44 px controls');
     const box=await panel.boundingBox(),view=page.viewportSize();
     assert(box.x>=0&&box.y>=0&&box.x+box.width<=view.width+.5&&box.y+box.height<=view.height+.5,'panel inside viewport '+JSON.stringify(box));
    };
    /** 主要操作沒有被面板蓋住。 */
    const reachable=async selectors=>{for(const selector of selectors){
     const covered=await page.locator(selector).first().evaluate(n=>{const r=n.getBoundingClientRect();return !!document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.closest('#aiReview');});
     assert(!covered,`${selector} covered by AI panel`);
    }};

    await page.goto(url);await ready();
    await reachable(['#modeBtnDesign','#modeBtnBench','[data-command="undo"]:visible']);
    await shot('01-idle');

    // 1. 空白畫布提案抽屜櫃、預覽、套用、復原。
    const draft=await ai.ok('create_work',{name:'抽屜櫃'});
    await ai.ok('panel_product',{workId:draft.workId,kind:'cabinet'});
    const first=await ai.ok('propose_to_canvas',{workId:draft.workId,title:'新增抽屜櫃',reason:'<img src=x onerror=alert(1)> 兩層收納'});
    await shown('新增抽屜櫃');
    assert.match(await panel.innerText(),/新增 抽屜櫃（15 片）/);
    assert.match(await panel.innerText(),/AI 說明/);
    assert.match(await panel.innerText(),/實物配合、承載、磨耗/);
    assert.equal(await panel.locator('img').count(),0,'AI text is not HTML');
    assert.equal((await state()).comps.length,0,'nothing applied before the click');
    await sizes();await reachable(mobile?['#modeBtnDesign','#modeBtnBench']:['#modeBtnDesign','[data-command="undo"]:visible']);
    await shot('02-proposal');
    await tap(button('提案'));await wait(1500);
    assert.equal(await page.locator('#view3d').isVisible(),true);
    assert.equal((await state()).comps.length,0,'preview does not change the work');
    await shot('03-preview');
    assert.equal(await status(first.proposalId).then(s=>s),'waiting','preview is not stale');
    // 預覽中 AI 仍可讀到使用者自己的作品。
    assert.equal((await ai.ok('read_canvas')).summary.designs.length,0);
    await tap(button('目前'));await wait(600);
    assert.equal(await page.locator('#view3d').isVisible(),false);
    // 重新整理後提案仍在。
    await page.reload();await ready();await shown('新增抽屜櫃');
    await tap(button('套用'));await wait(1200);
    assert.equal((await state()).comps.length,15);
    assert.equal(await status(first.proposalId),'applied');
    await shot('04-applied');
    await tap(button('關閉'));
    await undo();
    assert.equal((await state()).comps.length,0,'one undo step');
    await page.evaluate(()=>blocks.redo());await wait(900);
    assert.equal((await state()).comps.length,15);

    // 2. 已有作品改尺寸，退回並讀到原因。
    let read=await ai.ok('read_canvas');
    const product=read.panelProducts.find(p=>p.kind==='cabinet');
    await ai.ok('panel_product',{workId:read.workId,part:product.part,settings:{l:140}});
    const wider=await ai.ok('propose_to_canvas',{workId:read.workId,title:'抽屜加寬',reason:'放得下較長的工具'});
    await shown('抽屜加寬');
    assert.match(await panel.innerText(),/抽屜櫃：內長 120 → 140 mm/);
    await tap(button('提案'));await wait(1500);await shot('05-wider-preview');
    await tap(button('退回'));
    assert.equal(await page.locator('#view3d').isVisible(),true);
    await panel.getByRole('textbox').fill('桌面放不下');
    await sizes();await shot('06-reject');
    await tap(button('確定退回'));await wait(600);
    const back=await ai.ok('proposal_status',{proposalId:wider.proposalId,waitSeconds:5});
    assert.deepEqual([back.status,back.userReason],['rejected','桌面放不下']);
    assert.equal(await page.locator('#view3d').isVisible(),false,'rejecting clears the preview');
    await tap(button('關閉'));

    // 3. 切到組立、選取、播放都不算改過；使用者真的改了才過期。
    read=await ai.ok('read_canvas');
    await ai.ok('panel_product',{workId:read.workId,part:product.part,settings:{h:60}});
    const taller=await ai.ok('propose_to_canvas',{workId:read.workId,title:'抽屜加高'});
    await shown('抽屜加高');
    await tap(panel.locator('[data-ai-head]'));assert.equal(await panel.locator('h2').count(),0,'collapsible');
    if(!mobile)await tap(panel.locator('[data-ai-head]'));
    await tap('#modeBtnBench');await wait(1500);await tap('#modeBtnDesign');await wait(900);
    assert.equal(await status(taller.proposalId),'waiting','changing view is not an edit');
    await undo();                                     // 使用者改作品（復原掉抽屜櫃）
    if(mobile)await tap(panel.locator('[data-ai-head]'));
    await panel.locator('[data-ai-result=stale]').waitFor();
    assert.equal(await button('套用').count(),0);
    assert.equal(await status(taller.proposalId),'stale');
    await shot('07-stale');
    await page.evaluate(()=>blocks.redo());await wait(900);
    await tap(button('關閉'));

    // 4. 互撞的提案可預覽但不能套用。
    read=await ai.ok('read_canvas');
    for(const design of ['板甲','板乙']){
     await ai.ok('add_part',{workId:read.workId,design,kind:'plate',cols:8,rows:4,ground:true});
     await ai.ok('place_design',{workId:read.workId,design,plane:'xy'});
    }
    const clash=await ai.ok('propose_to_canvas',{workId:read.workId,title:'兩片重疊的板'});
    assert.equal(clash.check.applicable,false);
    await shown('兩片重疊的板');
    assert.equal(await button('套用').isDisabled(),true);
    assert.match(await panel.innerText(),/不可套用/);
    await tap(button('提案'));await wait(1500);await shot('08-clash');
    await tap(button('退回'));await tap(button('確定退回'));await wait(500);await tap(button('關閉'));

    // 5. 連桿機構：播放中與停在其他角度仍可套用；第二分頁接手。
    await page.evaluate(()=>blocks.confirmClearAll?0:0);
    await page.evaluate(()=>{localStorage.removeItem('cadcam.blocks.autosave');});
    await page.evaluate(()=>blocks.clearAll());await wait(900);
    const arm=await ai.ok('create_work',{name:'擺臂'});
    await ai.ok('add_part',{workId:arm.workId,design:'擺臂',id:'座',kind:'plate',cols:12,rows:7,ground:true});
    await ai.ok('add_part',{workId:arm.workId,design:'擺臂',id:'臂',kind:'bar',holes:6});
    await ai.ok('mount_motor',{workId:arm.workId,design:'擺臂',motorType:'mg995',on:'座',hole:[6,4],servo:[0,30],drives:'臂',outputPlate:true});
    const made=await ai.ok('propose_to_canvas',{workId:arm.workId,title:'單伺服擺臂'});
    await shown('單伺服擺臂');
    await tap(button('提案'));await wait(1500);await shot('09-arm-preview');await tap(button('目前'));await wait(500);
    await tap(button('套用'));await wait(1500);
    assert.equal(await status(made.proposalId),'applied');
    await tap(button('關閉'));
    read=await ai.ok('read_canvas');
    await ai.ok('add_part',{workId:read.workId,design:'備用板',kind:'plate',cols:4,rows:3,ground:true});
    const extra=await ai.ok('propose_to_canvas',{workId:read.workId,title:'加一片板'});
    assert.equal(extra.check.applicable,true,JSON.stringify(extra.check));
    await shown('加一片板');
    await page.evaluate(()=>blocks.togglePlay());await wait(1500);
    assert.equal(await status(extra.proposalId),'waiting','playing is not an edit');
    await page.evaluate(()=>blocks.togglePlay());await wait(300);
    const other=await context.newPage();await other.goto(url);await other.locator('#aiReview').getByText(mobile?'AI 提案待決定':'加一片板').first().waitFor();
    await panel.getByText('AI：另一個分頁使用中').waitFor();
    await shot('10-other-tab');
    await other.close();await page.bringToFront();await panel.locator('[data-ai-head]').dispatchEvent('pointerdown');await shown('加一片板');
    await tap(button('套用'));await wait(1500);
    assert.equal(await status(extra.proposalId),'applied');
    await shot('11-arm-applied');
    await context.close();
    console.log(width,'PASS');
   }finally{await ai.close();}
  }
  assert.deepEqual(errors,[]);
  console.log('ai-proposals browser: all passed');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});

/** Panel products through the real UI, desktop and touch. State is only read, never injected.
 * PLAYWRIGHT_MODULE, PLAYWRIGHT_CHANNEL (msedge), PLAYWRIGHT_ARGS (e.g. SwiftShader for 3D),
 * BLOCKS_URL, SHOT_DIR, ONLY (parts to run, e.g. "ab"), WIDTHS. */
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const url=process.env.BLOCKS_URL||'http://127.0.0.1:8196/blocks.html';
const shots=process.env.SHOT_DIR,only=process.env.ONLY||'abcdef';
const kinds=process.env.KINDS;
const widths=(process.env.WIDTHS||'1366,390').split(',').map(Number);

(async()=>{
 const browser=await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL||'msedge',args:(process.env.PLAYWRIGHT_ARGS||'').split(' ').filter(Boolean)});
 const errors=[];
 try{
  for(const width of widths){
   const mobile=width<500;
   async function session(){
    const context=await browser.newContext({viewport:{width,height:900},hasTouch:mobile,isMobile:mobile,acceptDownloads:true});
    await context.addInitScript(()=>localStorage.setItem('blocks.start','design'));const page=await context.newPage();page.setDefaultTimeout(20000);
    page.on('pageerror',e=>errors.push(`${width} ${e.message}`));
    page.on('dialog',d=>{console.log(width,'dialog:',d.message().slice(0,80));if(/固定孔位/.test(d.message()))errors.push(width+' panel products have no mounting holes');d.accept();});
    const wait=ms=>page.waitForTimeout(ms);
    const tap=async target=>{const l=typeof target==='string'?page.locator(target):target;await l[mobile?'tap':'click']();};
    const open=async()=>{
     await page.goto(url);await page.waitForFunction(()=>window.blocks?.designDebug);await wait(1500);
     if(await page.locator('dialog[open]').count())await page.keyboard.press('Escape');
    };
    const state=()=>page.evaluate(async()=>{
     const map=document.querySelector('script[type=importmap]'),path=map&&JSON.parse(map.textContent).imports['./js/blocks/state.js'];
     const {S}=await import(path||'/js/blocks/state.js');
     return JSON.parse(JSON.stringify({comps:S.comps,modules:S.modules,params:S.topo.params,members:S.topo.assemblyMembers}));
    });
    const shot=async name=>{if(shots)await page.screenshot({path:`${shots}/${name}-${width}.png`});};
    const design=async()=>{await tap('#modeBtnDesign');await wait(700);};
    const bench=async()=>{await tap('#modeBtnBench');await wait(900);};
    const undo=async()=>{await tap(page.locator('[title*="復原"]:visible, [aria-label*="復原"]:visible').first());await wait(900);};
    const redo=async()=>{await page.evaluate(()=>blocks.redo());await wait(900);};

    async function addCommand(){
     await design();
     
     await tap(':is([data-tab=project],[data-command-menu=project]>summary):visible');if(!await page.locator('[data-fold=works][open]:visible').count())await tap('[data-fold=works]>summary:visible');await tap('[data-command=props]:visible');
     await tap('[data-prop=organizer]');await tap('dialog.shell-maker [data-inner]');
     await page.locator('dialog.box-maker').waitFor();
    }
    const boxReady=()=>page.locator('dialog.box-maker:not(.product-maker) .box-confirm:enabled').waitFor();
    const ready=()=>page.locator('.product-maker .box-confirm:enabled').waitFor().catch(async e=>{await shot('fail');console.log(await page.locator('.product-maker [data-status]').allInnerTexts());throw e;});
    async function addOrganizer(){
     await addCommand();await boxReady();
     const select=page.locator('select[aria-label="編輯盒體"]');
     if(await select.inputValue()){await select.selectOption('');await boxReady();}
     await tap('dialog.box-maker .box-confirm');await page.locator('dialog.box-maker').waitFor({state:'detached'});await wait(900);
    }
    async function openProduct(kind){
     await addCommand();await boxReady();
     const select=page.locator('select[aria-label="編輯盒體"]');
     if(await select.inputValue()){await select.selectOption('');await boxReady();}
     await page.locator('select[aria-label="作品"]:visible').selectOption(kind);
     await ready();
    }
    const confirmProduct=async()=>{await tap('.product-maker .box-confirm');await page.locator('dialog.box-maker').waitFor({state:'detached'});await wait(1500);};
    const field=key=>page.locator(`#product-${key}`);
    const settings=async()=>(await state()).comps.find(c=>c.boxPanel?.product)?.boxPanel.product.settings;
    /** Drag a dimension handle with the mouse or a finger. */
    async function drag(key,dx,dy){
     const circle=page.locator(`[data-dimension-handle="product-${key}"] circle`).first();
     await circle.scrollIntoViewIfNeeded();
     const b=await circle.boundingBox(),x=b.x+b.width/2,y=b.y+b.height/2;
     assert(b.width>=43&&b.height>=43,`${key}: 44px handle`);
     assert.equal(await page.evaluate(([x,y])=>document.elementFromPoint(x,y)?.closest('[data-dimension-handle]')?.dataset.dimensionHandle,[x,y]),'product-'+key,`${key}: handle centre is reachable`);
     if(mobile){
      const cdp=await page.context().newCDPSession(page),touch=(type,points)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:points});
      await touch('touchStart',[{x,y}]);for(let i=1;i<=4;i++)await touch('touchMove',[{x:x+dx*i/4,y:y+dy*i/4}]);await touch('touchEnd',[]);await cdp.detach();
     }else{await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x+dx,y+dy,{steps:4});await page.mouse.up();}
     await ready();
    }
    const layout=async label=>{
     const spots=await page.locator('[data-dimension-handle^="product-"] circle:first-child').evaluateAll(list=>list.map(n=>{const r=n.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2];}));
     for(const [i,a] of spots.entries())for(const b of spots.slice(i+1))assert(Math.hypot(a[0]-b[0],a[1]-b[1])>=44,label+': handles overlap');
     const bad=await page.evaluate(()=>{
      const out=[];if(document.documentElement.scrollWidth>innerWidth+1)out.push('page overflow');
      const d=document.querySelector('dialog.product-maker');
      if(d){
       const body=d.querySelector('.box-body');if(body.scrollWidth>body.clientWidth+1)out.push('dialog overflow');
       for(const b of d.querySelectorAll('button,select'))if(b.offsetParent&&(b.getBoundingClientRect().height<43.5||b.scrollWidth>b.clientWidth+1))out.push('small or clipped '+(b.textContent||b.ariaLabel).slice(0,20));
      }
      for(const b of document.querySelectorAll('[data-join-status]'))for(const n of b.parentElement.querySelectorAll('button'))if(n.getBoundingClientRect().height<43.5||n.scrollWidth>n.clientWidth+1)out.push('join button '+n.textContent);
      return out;
     });
     assert.deepEqual(bad,[],label);
    };
    /** Select a design in the assembly tree; `index` picks between equal names. */
    async function pick(name,index=0){
     await bench();
     const names=page.locator('#mateTree .mate-tree-name b').filter({hasText:new RegExp(`^(└ )?${name}( \\d+)?$`)});
     assert(await names.count()>index,`tree row ${name} #${index}`);
     await names.nth(index).scrollIntoViewIfNeeded();await tap(names.nth(index));await wait(900);
    }
    const panelButton=text=>page.locator('button:visible').filter({hasText:text}).first();
    const act=async text=>{const b=panelButton(text);await b.waitFor();await b.scrollIntoViewIfNeeded();await tap(b);await wait(1800);};
    const mountOf=async part=>{const s=await state(),c=s.comps.find(c=>c.id===part);return s.modules.find(m=>m.id===c.moduleId).mount;};
    const byName=async name=>{const s=await state(),m=s.modules.filter(m=>m.name===name);return s.comps.filter(c=>m.some(x=>x.id===c.moduleId));};
    await open();
    return {page,context,wait,tap,open,state,shot,design,bench,undo,redo,addCommand,addOrganizer,openProduct,confirmProduct,field,settings,drag,layout,pick,act,panelButton,mountOf,byName,ready,boxReady};
   }

   if(only.includes('a')){
    for(const [kind,count,numberKey,handle,move] of [['stack',12,'w','h1',[0,-24]],['cabinet',15,'w','h',[0,-30]],['rack',10,'rise','hA',[0,-18]],['napkin',5,'g','h',[0,-24]],['tote',5,'ear','h',[0,-24]],['bin',5,'w','h',[0,-24]]].filter(k=>!kinds||kinds.includes(k[0]))){
     const s=await session(),{page}=s;
     // cancel leaves the work untouched
     await s.openProduct(kind);await s.layout(kind+' new');await s.shot(`a-${kind}-new`);
     await s.tap('.product-maker footer [data-close]');assert.equal((await s.state()).comps.length,0,'cancel');
     // number and handle on the same draft
     await s.openProduct(kind);
     await s.field(numberKey).fill(kind==='rack'?'32.5':'90.5');await s.ready();
     const before=Number(await s.field(handle).inputValue());
     await s.drag(handle,...move);
     const after=Number(await s.field(handle).inputValue());
     assert(after>before&&Number.isInteger(after),`${kind} handle drag ${before}->${after}`);
     assert.equal(await s.field(numberKey).inputValue(),kind==='rack'?'32.5':'90.5','other decimal kept');
     // a tap on a handle does not round a decimal
     await s.field(handle).fill(String(after+.5));await s.ready();await s.drag(handle,0,0);
     assert.equal(await s.field(handle).inputValue(),String(after+.5),'tap keeps decimals');
     await s.field(handle).fill(String(after));await s.ready();
     await page.locator('.product-maker [data-view=flat]').scrollIntoViewIfNeeded();await s.tap('.product-maker [data-view=flat]');await s.wait(200);await s.shot(`a-${kind}-flat`);await s.layout(kind+' flat');
     await s.confirmProduct();
     let st=await s.state();assert.equal(st.comps.length,count,kind);
     assert.equal((await s.settings())[numberKey],kind==='rack'?32.5:90.5);assert.equal((await s.settings())[handle],after);
     const root=st.comps.find(c=>c.boxPanel?.product);
     assert.equal(st.modules.find(m=>m.id===root.moduleId).placementPlane,'xy','upright root');
     await s.undo();assert.equal((await s.state()).comps.length,0,'one undo');
     await s.redo();assert.equal((await s.state()).comps.length,count,'redo');
     // modify through the selected panel
     await s.design();
     // Close the phone's add sheet so the canvas is free.
     if(mobile){await page.locator('#sheetBar').press('Escape');await s.wait(500);}
     const center=await page.evaluate(()=>{
      const shapes=[...document.querySelectorAll('#stageSvg path, #stageSvg polygon')].filter(n=>!n.closest('dialog')&&n.getBoundingClientRect().width>60&&n.getBoundingClientRect().height>30&&getComputedStyle(n).fill!=='none');
      for(const n of shapes.reverse()){const r=n.getBoundingClientRect();for(const [fx,fy] of [[.5,.5],[.3,.5],[.5,.3],[.7,.7]]){const x=r.x+r.width*fx,y=r.y+r.height*fy;if(document.elementFromPoint(x,y)===n)return {x,y};}}
     });
     assert(center,'a panel is visible on the canvas');
     if(mobile)await page.touchscreen.tap(center.x,center.y);else await page.mouse.click(center.x,center.y);
     await s.wait(800);
     const edit=page.locator('#boxEditButton');
     if(!await edit.isVisible()&&mobile){for(const more of ['[data-tab=edit]','#memberMore summary']){const l=page.locator(more);if(await l.count()&&await l.first().isVisible())await s.tap(l.first());await s.wait(300);}}
     await edit.scrollIntoViewIfNeeded();await s.shot(`a-${kind}-selected`);await s.tap(edit);await s.ready();
     assert.equal(await page.locator('.product-maker h2').innerText(),{stack:'可堆疊收納盒',cabinet:'多層抽屜櫃',rack:'模組化工具架',napkin:'餐巾架',tote:'雙耳提籃',bin:'斜口零件盒'}[kind]);
     assert.equal(await s.field(numberKey).inputValue(),kind==='rack'?'32.5':'90.5','existing values');
     const span=kind==='bin'?'d':'l',first={napkin:130,tote:220,bin:140}[kind]||120;
     await s.field(span).fill('119.5');await s.ready();await s.confirmProduct();
     st=await s.state();assert.equal(st.comps.length,count,'rebuild keeps the panel count');assert.equal((await s.settings())[span],119.5);
     await s.undo();assert.equal((await s.settings())[span],first,'one undo of the change');
     await s.redo();assert.equal((await s.settings())[span],119.5);
     await s.wait(1800);await s.open();
     st=await s.state();assert.equal(st.comps.length,count,'reload');assert.equal((await s.settings())[span],119.5,'reload keeps values');
     console.log(width,'PASS a',kind);await s.context.close();
    }
   }

   if(only.includes('b')){
    const s=await session(),{page}=s;
    await s.addOrganizer();await s.addOrganizer();
    assert.equal((await s.state()).comps.length,10);
    await s.pick('可調式整理盒・底板',1);await s.layout('stack join');await s.shot('b-join');
    await s.act('堆疊到…');
    let st=await s.state();assert.equal(st.comps.length,12,'two locating plates added');
    await s.shot('b-stacked');
    await s.undo();assert.equal((await s.state()).comps.length,10,'one undo of stacking');await s.redo();assert.equal((await s.state()).comps.length,12);
    const upper=(await s.byName('上盒・底板'))[0].id,plate=(await s.byName('左定位板'))[0].id;
    // the plate is held while the upper box sits on it
    await s.pick('左定位板');await s.tap('#mateDetach');await s.act('整組拆下');
    assert(await s.mountOf(plate),'plate stays');
    assert(/請先提走上盒/.test(await page.locator('#benchMsg, body').first().innerText()),'detach reason shown');
    await s.shot('b-blocked');
    await s.pick('上盒・底板');await s.layout('lift');await s.act('提走上盒');
    assert(!await s.mountOf(upper),'upper lifted');assert(await s.mountOf(plate),'plate stays on the lower box');
    assert((await s.byName('下盒・左板'))[0].boxPanel.cuts.some(c=>c.src===plate),'lower slot stays');
    await s.shot('b-lifted');
    await s.pick('左定位板');await s.tap('#mateDetach');await s.act('整組拆下');
    assert(!await s.mountOf(plate),'plate removed after lifting');
    console.log(width,'PASS b');await s.context.close();
   }

   if(only.includes('c')){
    const s=await session(),{page}=s;
    await s.openProduct('cabinet');await s.tap('.product-maker [data-body-only]');await s.ready();await s.confirmProduct();
    assert.equal((await s.state()).comps.length,5,'cabinet body only');
    await s.addOrganizer();
    const drawer=(await s.byName('可調式整理盒・底板'))[0].id;
    await s.pick('可調式整理盒・底板');await s.act('放入抽屜櫃第 1 層');
    assert(await s.mountOf(drawer),'drawer in');
    await s.pick('第 1 層抽屜・底板');
    const number=page.getByLabel('拉出量（mm）',{exact:true}),slider=page.getByLabel('拉出抽屜',{exact:true});
    const offset=async()=>(await s.mountOf(drawer)).face.selection.offsetV;
    const closed=await offset();
    await number.fill('28');await number.press('Enter');await s.wait(1800);
    assert(Math.abs(await offset()-closed-28)<1e-6,'half open');
    await s.layout('drawer');await s.shot('c-half');
    await number.fill('80');await number.press('Enter');await s.wait(800);
    assert(Math.abs(await offset()-closed-28)<1e-6,'over travel is not saved');
    assert(/超出 0–56 mm/.test(await page.locator('[data-join-status]').innerText()),'over travel explained');
    await s.shot('c-over');
    await s.undo();assert(Math.abs(await offset()-closed)<1e-6,'one undo of the pull');
    await s.pick('第 1 層抽屜・底板');
    // one drag, one undo
    await slider.scrollIntoViewIfNeeded();
    const b=await slider.boundingBox(),y=b.y+b.height/2,x0=b.x+10,x1=b.x+b.width*.5;
    if(mobile){
     const cdp=await page.context().newCDPSession(page),touch=(type,points)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:points});
     await touch('touchStart',[{x:x0,y}]);for(let i=1;i<=5;i++)await touch('touchMove',[{x:x0+(x1-x0)*i/5,y}]);await touch('touchEnd',[]);await cdp.detach();
    }else{await page.mouse.move(x0,y);await page.mouse.down();await page.mouse.move(x1,y,{steps:6});await page.mouse.up();}
    await s.wait(2000);
    const pulled=await offset()-closed;
    assert(pulled>15&&pulled<45&&Number.isInteger(Math.round(pulled*1e6)/1e6),'dragged '+pulled);
    await s.undo();assert(Math.abs(await offset()-closed)<1e-6,'one undo of the drag');
    await s.pick('第 1 層抽屜・底板');await s.act('取出抽屜');
    assert(!await s.mountOf(drawer),'drawer out');
    assert((await s.byName('第 1 層抽屜・左板')).length===1&&await s.mountOf((await s.byName('第 1 層抽屜・左板'))[0].id),'walls stay on the drawer');
    console.log(width,'PASS c');await s.context.close();
   }

   if(only.includes('d')){
    const s=await session(),{page}=s;
    await s.openProduct('rack');await s.tap('.product-maker [data-body-only]');await s.ready();await s.confirmProduct();
    assert.equal((await s.state()).comps.length,4,'rack body only');
    await s.addOrganizer();
    const box=(await s.byName('可調式整理盒・底板'))[0].id,y=async()=>(await s.mountOf(box)).face.selection.offsetV;
    await s.pick('可調式整理盒・底板');await s.layout('rack join');await s.act('裝到工具架 A 位');
    const a=await y();
    await s.pick('架上整理盒・底板');await s.shot('d-A');await s.act('換到 B 位');
    assert(Math.abs(a-await y()-86)<1e-6,'moved to B');
    await s.pick('架上整理盒・底板');await s.shot('d-B');await s.act('從工具架取下');
    assert(!await s.mountOf(box),'taken off the rack');
    console.log(width,'PASS d');await s.context.close();
   }

   if(only.includes('e')){
    const s=await session(),{page}=s;
    await s.openProduct('stack');
    const note=page.locator('.product-maker [data-fabrication]'),dxf=page.locator('.product-maker [data-file=dxf]');
    assert(/槽寬 3\.15 mm 小於刀徑 3\.175 mm/.test(await note.innerText()),'3 mm counterexample');
    assert(/板/.test(await note.innerText())&&!/_sheet|BoxBase|lower_/.test(await note.innerText()),'named panel');
    assert(await dxf.isDisabled()&&await page.locator('.product-maker [data-file=svg]').isEnabled(),'only the CNC DXF is blocked');
    await note.scrollIntoViewIfNeeded();await s.shot('e-reject');
    await s.tap('.product-maker [data-more] summary');
    await s.field('t').fill('3.2');await s.field('plateT').fill('3.2');await s.ready();
    assert(await dxf.isEnabled(),'3.35 slot at 3.175');
    await dxf.scrollIntoViewIfNeeded();
    const [file]=await Promise.all([page.waitForEvent('download'),s.tap(dxf)]);
    assert.equal(fs.readFileSync(await file.path(),'utf8').split('\nCNC_ONLINE\n').length-1,12,'twelve tool paths');
    await s.layout('fabrication');
    console.log(width,'PASS e');await s.context.close();
   }

   if(only.includes('f')){
    for(const [id,count] of [['stackable-organizer',12],['panel-drawer-cabinet',15],['panel-modular-tool-rack',10],['napkin-holder',5],['two-ear-tote',5],['slope-front-bin',5]]){
     const s=await session(),{page}=s;
     await s.tap(page.locator('summary:visible, button:visible').filter({hasText:/^\W*專案/}).first());await s.wait(300);
     if(!await page.locator('[data-fold=works][open]:visible').count())await s.tap('[data-fold=works]>summary:visible');await s.tap(page.locator('button:visible').filter({hasText:'範例…'}).first());
     const card=page.locator(`#examplesDialog [data-example-id="${id}"]`);await card.scrollIntoViewIfNeeded();await s.tap(card);
     const entry=page.locator('dialog.example-entry-dialog');await entry.waitFor();
     assert(!(await entry.innerText()).includes('。。'),'no doubled period');
     await s.tap(entry.locator('button').filter({hasText:'載入此範例'}));await s.wait(2500);
     assert.equal((await s.state()).comps.length,count,id);
     await s.bench();await s.wait(2500);
     assert(await page.locator('#view3d').isVisible(),'3D shown');
     await s.shot(`f-${id}`);await s.layout(id);
     console.log(width,'PASS f',id);await s.context.close();
    }
   }
  }
  assert.deepEqual(errors,[]);
  console.log('PASS panel products');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});

/** 夾爪與剪刀升降整組改尺寸：卡片寫出張開寬度／高度、套用後裝回車上、看得到差別。環境變數同 my-robot.cjs。 */
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const {place:place1}=require('./_place.cjs');
const base=process.env.TEST_URL||'http://127.0.0.1:8000',shots=process.env.SHOT_DIR;
const CASES=[
 {fn:'gripper',id:'rack-parallel-gripper',set:{open:80,finger:96},look:/張開寬度 101 → 80 mm・夾到最小 1 mm/,not:/約變成/,done:/張開寬度 101 → 80 mm、指長 80 → 96 mm/},
 {fn:'lift',id:'scissor-lift',set:{layers:3},look:/頂端最低 83 → 125 mm・最高 172 → 258 mm・底板長 205 mm[\s\S]*最吃力時舉得起的重量約變成 67%/,done:/層數 2 → 3 層/},
 {fn:'gripper',id:'compact-crab-claw',arm:true,set:{open:45},look:/張開寬度 140 → 179 mm/,done:/張開角度 30 → 45°/},
 {fn:'lift',id:'apriltag-rack-lift',set:{stroke:51},look:/51/,done:/行程 67 → 51 mm/},
 {fn:'gripper',id:'block-gear-gripper',arm:true,set:{open:60},look:/張開寬度/,done:/張開角度 \d+ → 60°/},
 {fn:'gripper',id:'fused-gear-gripper',arm:true,set:{open:30},look:/張開寬度/,done:/張開角度 \d+ → 30°/},
 {fn:'gripper',id:'compact-parallel-claw',arm:true,set:{link:56},look:/張開寬度 57 → 88 mm[\s\S]*指尖夾得住的力約變成 71%/,done:/連桿長 40 → 56 mm/}
];
(async()=>{
 const browser=await chromium.launch(process.env.CHROMIUM?{args:['--use-gl=swiftshader']}:{channel:'msedge'});
 for(const width of (process.env.WIDTH?[Number(process.env.WIDTH)]:[1320,390]))for(const t of CASES.filter(t=>!process.env.ONLY||process.env.ONLY.includes(t.id))){
  const mobile=width<700,p=await browser.newPage({viewport:{width,height:mobile?844:900},hasTouch:mobile,isMobile:mobile}),errors=[];p.setDefaultTimeout(60000);p.on('pageerror',e=>errors.push(e.message));
  const hit=async s=>{const l=p.locator(s).first();mobile?await l.tap():await l.click();},idle=async()=>{await p.waitForTimeout(700);await p.locator('#stagePanel:not(.mr-busy)').waitFor();await p.waitForTimeout(1200);await place1(p);},shot=n=>shots?p.screenshot({path:`${shots}/more-${t.id}-${n}-${width}.png`}):0;
  const add=async(fn,id)=>{await hit('#stageNav [data-step="1"]');await hit('.sg-add summary');await hit(`[data-add=${fn}]`);await p.waitForTimeout(400);await hit(`#stagePanel [data-module=${id}]`);await idle();};
  const on=()=>p.evaluate(async fn=>{const {S}=await import('/js/blocks/state.js'),{groupsOf}=await import('/js/blocks/my-robot.js'),g=groupsOf(S.modules,S.topo.robot,fn)[0];return [!!S.modules.find(m=>m.id===g.root).mount,S.undoStack.length];},t.fn);
  await p.goto(base+'/blocks.html');await p.locator('#stagePanel .sg-go').waitFor();await hit('#stagePanel .sg-go');await hit('[data-module=four-wheel-box-chassis]');await idle();if(t.arm)await add('arm','parallel-arm');await add(t.fn,t.id);
  await hit('#stageNav [data-step="3"]');await p.waitForTimeout(800);await hit(`.sg-row[data-fn=${t.fn}] button`);const s0=await on();assert.equal(s0[0],true);
  await hit('.sg-acts [data-act=edit]');await p.locator('.sg-size .sz-field').first().waitFor();for(const [k,v] of Object.entries(t.set)){const i=p.locator(`[data-key="size/${k}"]`);await i.fill(String(v));await i.blur();}
  await p.waitForFunction(r=>new RegExp(r).test(document.querySelector('.sz-facts')?.innerText||''),t.look.source).catch(async e=>{throw Error(t.id+' '+await p.locator('.sz-facts').innerText());});if(t.not)assert.doesNotMatch(await p.locator('.sz-facts').innerText(),t.not);await p.waitForTimeout(500);await shot('look');
  await p.locator('.sz-facts').scrollIntoViewIfNeeded();await hit('[data-size=apply]');await idle();await p.waitForFunction(r=>new RegExp(r).test(document.querySelector('.sg-sel').innerText),'和原範例不同：'+t.done.source).catch(async()=>{throw Error(t.id+' '+await p.locator('#stagePanel').innerText());});const s=await on();assert.deepEqual(s,[true,s0[1]+1]);await shot('done');
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);assert.deepEqual(errors,[]);console.log('PASS',width,t.id);await p.close();
 }
 await browser.close();
})().catch(e=>{console.error(e);process.exit(1);});

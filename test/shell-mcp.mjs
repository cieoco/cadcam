// make_cabinet：經真正的 stdio 接頭建立櫃體、檢查、存檔、加入既有作品與復原；缺資料時拒絕。
import {spawn} from 'node:child_process';import {createInterface} from 'node:readline';import {mkdtempSync,readFileSync,rmSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';import {fileURLToPath} from 'node:url';
import {check,report} from './_harness.mjs';
const proc=spawn(process.execPath,[fileURLToPath(new URL('../tools/blocks-mcp.mjs',import.meta.url))],{stdio:['pipe','pipe','inherit']}),waits=new Map();let seq=0;
createInterface({input:proc.stdout}).on('line',l=>{const m=JSON.parse(l);waits.get(m.id)?.(m);});
const call=(method,params)=>new Promise((ok,no)=>{const id=++seq,t=setTimeout(()=>no(Error('timeout '+method)),60000);waits.set(id,m=>{clearTimeout(t);ok(m);});proc.stdin.write(JSON.stringify({jsonrpc:'2.0',id,method,params})+'\n');});
const tool=async(name,args)=>{const r=await call('tools/call',{name,arguments:args});return JSON.parse(r.result.content[0].text);};
const dir=mkdtempSync(join(tmpdir(),'cabinet-'));
try{
 await call('initialize',{protocolVersion:'2024-11-05',clientInfo:{name:'t',version:'1'}});
 const spec=(await call('tools/list')).result.tools.find(t=>t.name==='make_cabinet');
 check('接頭列出 make_cabinet，外框與開口為必填',spec?.inputSchema.properties.brief.required.join()==='widthMm,depthMm,heightMm,open');
 const out=join(dir,'cabinet.blocks.json'),brief={widthMm:300,depthMm:200,heightMm:360,open:['front'],layers:[{use:'drawer'},{use:'drawer'},{use:'open'}]};
 const made=await tool('make_cabinet',{brief,outPath:out});
 check('前開三層兩抽屜 17 片，回報每層與抽屜外形',made.ok&&made.panels===17&&made.layers.map(l=>l.use).join()==='drawer,drawer,open'&&made.layers[0].drawerOuterMm.width===292&&/未驗/.test(made.verified),made.message);
 const checked=await tool('check_work',{workId:made.workId});
 check('check_work 整體檢查通過',checked.ok,JSON.stringify(checked.issues||checked).slice(0,400));
 const {normalizeSnapshot}=await import('../js/blocks/schema.js'),file=JSON.parse(readFileSync(out,'utf8')),read=normalizeSnapshot(file);
 check('存檔可在網頁開啟，片數與組立關係完整',read?.modules.length===17&&read.modules.filter(m=>m.mount).length===16&&read.assemblyMembers.length===17&&file.requires.includes('module-groups-v1'));
 const box=await tool('make_cabinet',{workId:made.workId,brief:{widthMm:150,depthMm:120,heightMm:80,open:['top']}});
 check('同一作品再加一個開口盒',box.ok&&box.panels===5&&box.shape==='開口盒',box.message);
 await tool('undo_work',{workId:made.workId});
 const after=await tool('inspect_work',{workId:made.workId});
 check('復原後回到 17 片',after.designs.length===17,String(after.designs?.length));
 const grid=await tool('make_cabinet',{brief:{widthMm:300,depthMm:200,heightMm:240,open:['front'],layers:[{cols:[{use:'drawer'},{use:'open',widthMm:120}]},{use:'drawer'}]}});
 check('左右分格：回報各格淨寬與抽屜外形',grid.ok&&grid.layers[0].cols.map(c=>c.widthMm).join()==='171,120'&&grid.layers[0].cols[0].drawerOuterMm.width===169&&grid.panels===17,grid.message);
 check('分格作品通過 check_work',(await tool('check_work',{workId:grid.workId})).ok);
 for(const [name,b,word] of [['缺外深',{widthMm:300,heightMm:360,open:['front']},'depthMm'],['缺開口',{widthMm:300,depthMm:200,heightMm:360},'open'],['字串尺寸',{widthMm:'30cm',depthMm:200,heightMm:360,open:['front']},'應為數字'],['做不到的功能',{widthMm:300,depthMm:200,heightMm:360,open:['front'],doors:2},'不認識的欄位'],['抽屜太矮',{widthMm:300,depthMm:200,heightMm:80,open:['front'],layers:[{use:'drawer'},{use:'drawer'},{use:'drawer'}]},'至少要 25']]){
  const r=await tool('make_cabinet',{brief:b});check('拒絕並說明：'+name,!r.ok&&r.message.includes(word),r.message);}
}finally{proc.kill();rmSync(dir,{recursive:true,force:true});}
report('shell-mcp');

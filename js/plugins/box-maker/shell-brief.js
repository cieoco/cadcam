/** 外框需求：一句話、AI 回覆與 MCP 工具共用的小格式。這裡只轉換與檢查，板片一律由 planShell 產生。
 *  格式 {format:'cadcam-shell-v1', widthMm, depthMm, heightMm, thicknessMm?, open:['front',…], layers:[{use:'drawer'|'open', clearMm?} 或 {cols:[{use, widthMm?},…], clearMm?}]}
 *  layers 由下往上，cols 由左到右。沒有寫的欄位沿用目前設定，不代填。 */
import {SHELL_FACES,SHELL_LAYERS,SHELL_COLS,shellColTotal,evenCols,shellShape,shellClearTotal,evenClears} from './shell-generator.js';
export const BRIEF_FORMAT='cadcam-shell-v1';
const DIMS={widthMm:['外寬',40,420],depthMm:['外深',40,420],heightMm:['外高',20,420],thicknessMm:['板厚',2.5,3.5]};
const fixed=v=>Math.round(v*1e6)/1e6,fmt=v=>Number(v.toFixed(2)),isObject=v=>!!v&&typeof v==='object'&&!Array.isArray(v);

/** 嚴格檢查外來資料。未知欄位、錯誤型別與超範圍都列出，不默默修正。 */
export function readBrief(raw){
 const errors=[],brief={};
 if(!isObject(raw))return {ok:false,errors:['內容不是一個 JSON 物件。']};
 if(raw.format!==undefined&&raw.format!==BRIEF_FORMAT)errors.push(`format 應為「${BRIEF_FORMAT}」。`);
 for(const k of Object.keys(raw))if(!['format','note','open','layers',...Object.keys(DIMS)].includes(k))errors.push(`不認識的欄位「${k}」。`);
 for(const [k,[name,min,max]] of Object.entries(DIMS)){
  if(raw[k]===undefined)continue;const v=raw[k];
  if(typeof v!=='number'||!Number.isFinite(v))errors.push(`${name}（${k}）應為數字，單位 mm。`);
  else if(v<min||v>max)errors.push(`${name} ${fmt(v)} mm 超出範圍 ${min}–${max} mm。`);
  else brief[k]=v;
 }
 if(raw.open!==undefined){
  if(!Array.isArray(raw.open)||raw.open.some(f=>!Object.hasOwn(SHELL_FACES,f)))errors.push('open 應為要拆掉的面，可用 front、back、top。');
  else{const shape=shellShape(raw.open);if(shape.ok)brief.open=[...new Set(raw.open)];else errors.push(shape.reason);}
 }
 if(raw.layers!==undefined){
  if(!Array.isArray(raw.layers)||!raw.layers.length||raw.layers.length>SHELL_LAYERS)errors.push(`layers 應為 1 至 ${SHELL_LAYERS} 層，由下往上。`);
  else{
   const layers=[];
   raw.layers.forEach((l,i)=>{
    if(isObject(l)&&l.cols!==undefined){
     if(l.use!==undefined)errors.push(`第 ${i+1} 層只能寫 use 或 cols 其中一種。`);
     if(!Array.isArray(l.cols)||l.cols.length<2||l.cols.length>SHELL_COLS){errors.push(`第 ${i+1} 層的 cols 應為 2 至 ${SHELL_COLS} 格，由左到右。`);return;}
     if(l.cols.some(c=>!isObject(c)||!['drawer','open'].includes(c.use)||Object.keys(c).some(k=>!['use','widthMm'].includes(k))||c.widthMm!==undefined&&!(typeof c.widthMm==='number'&&Number.isFinite(c.widthMm)&&c.widthMm>=15))){errors.push(`第 ${i+1} 層的每一格只能寫 use（drawer 或 open）與 widthMm（淨寬，至少 15 mm）。`);return;}
    }else if(!isObject(l)||!['drawer','open'].includes(l.use)){errors.push(`第 ${i+1} 層的 use 應為 drawer 或 open。`);return;}
    const extra=Object.keys(l).filter(k=>!['use','cols','clearMm'].includes(k));if(extra.length)errors.push(`第 ${i+1} 層有不認識的欄位「${extra.join('、')}」。`);
    if(l.clearMm!==undefined&&!(typeof l.clearMm==='number'&&Number.isFinite(l.clearMm)&&l.clearMm>=15)){errors.push(`第 ${i+1} 層淨高至少 15 mm。`);return;}
    layers.push({...(l.cols?{cols:l.cols.map(c=>({use:c.use,...(c.widthMm!==undefined?{widthMm:c.widthMm}:{})}))}:{use:l.use}),...(l.clearMm!==undefined?{clearMm:l.clearMm}:{})});
   });
   if(layers.length===raw.layers.length)brief.layers=layers;
  }
 }
 if(brief.open&&shellShape(brief.open).kind==='box'&&brief.layers&&(brief.layers.length>1||brief.layers[0].use!=='open'))errors.push('只拆頂面的開口盒不能分層或放抽屜；要抽屜請拆前面。');
 if(!errors.length&&!Object.keys(brief).length)errors.push('沒有任何尺寸、開口或分層資料。');
 return errors.length?{ok:false,errors}:{ok:true,brief};
}
/** 從 AI 回覆中取出 JSON：可夾在說明文字或程式碼框裡，但只能有一份。 */
export function readReply(text){
 const found=[];
 for(let i=0;i<text.length;i++){
  if(text[i]!=='{')continue;let depth=0,quoted=false;
  for(let j=i;j<text.length;j++){
   const c=text[j];
   if(quoted){if(c==='\\')j++;else if(c==='"')quoted=false;continue;}
   if(c==='"')quoted=true;else if(c==='{')depth++;else if(c==='}'&&!--depth){try{found.push(JSON.parse(text.slice(i,j+1)));}catch{return {ok:false,errors:['回覆裡的 JSON 格式有誤，請 AI 重新輸出。']};}i=j;break;}
  }
  if(depth)return {ok:false,errors:['回覆裡的 JSON 不完整，請貼上全部內容。']};
 }
 if(found.length!==1)return {ok:false,errors:[found.length?'回覆裡有多份 JSON，請只保留一份。':'沒有找到 JSON。']};
 return readBrief(found[0]);
}
/** 各層淨高：有寫的照用，沒寫的平分剩下的。放不下時說明。 */
export function briefClears(outer,shape,layers){
 const total=shellClearTotal(outer,shape,layers.length),set=layers.filter(l=>l.clearMm!==undefined),free=layers.length-set.length,rest=fixed(total-set.reduce((n,l)=>n+l.clearMm,0));
 if(!set.length)return {ok:true,clears:evenClears(outer,shape,layers.length)};
 if(free?rest/free<15:Math.abs(rest)>.5)return {ok:false,errors:[free?`指定的淨高用掉 ${fmt(total-rest)} mm，剩 ${fmt(rest)} mm 給其他 ${free} 層，每層至少要 15 mm。`:`各層淨高合計 ${fmt(total-rest)} mm，這個外框可分配 ${fmt(total)} mm。`]};
 const clears=layers.map(l=>l.clearMm??fixed(rest/free));clears[clears.length-1]=fixed(total-clears.slice(0,-1).reduce((a,b)=>a+b,0));
 return {ok:true,clears};
}
/** 各格淨寬：有寫的照用，沒寫的平分剩下的。 */
export function briefWidths(outer,layers){
 const cols=[];
 for(const [i,l] of layers.entries()){
  if(!l.cols){cols.push(evenCols(outer,1));continue;}
  const total=shellColTotal(outer,l.cols.length),set=l.cols.filter(c=>c.widthMm!==undefined),free=l.cols.length-set.length,rest=fixed(total-set.reduce((n,c)=>n+c.widthMm,0));
  if(!set.length){cols.push(evenCols(outer,l.cols.length));continue;}
  if(free?rest/free<15:Math.abs(rest)>.5)return {ok:false,errors:[`第 ${i+1} 層各格淨寬合計 ${fmt(total-rest)} mm，這個外框可分配 ${fmt(total)} mm。`]};
  const w=l.cols.map(c=>c.widthMm??fixed(rest/free));w[w.length-1]=fixed(total-w.slice(0,-1).reduce((a,b)=>a+b,0));cols.push(w);
 }
 return {ok:true,cols};
}

// ---- 一句話 ----
const DIGIT={零:0,〇:0,一:1,二:2,兩:2,三:3,四:4,五:5,六:6,七:7,八:8,九:9};
const chinese=s=>{const m=/^([一二兩三四五六七八九])?百(?:零?([一二兩三四五六七八九])?(十)?([一二三四五六七八九])?)?$/.exec(s);
 if(m)return (m[1]?DIGIT[m[1]]:1)*100+(m[3]?(m[2]?DIGIT[m[2]]:1)*10+(m[4]?DIGIT[m[4]]:0):m[2]?DIGIT[m[2]]*(s.includes('零')?1:10):0);
 const t=/^([一二兩三四五六七八九])?十([一二三四五六七八九])?$/.exec(s);if(t)return (t[1]?DIGIT[t[1]]:1)*10+(t[2]?DIGIT[t[2]]:0);
 return s.length===1?DIGIT[s]:NaN;};
const plain=text=>text.normalize('NFKC').replace(/厘米|釐米|公分/g,'cm').replace(/毫米|公釐/g,'mm').replace(/公尺|米/g,'m').replace(/[一二兩三四五六七八九十百零〇]+/g,s=>{const n=chinese(s);return Number.isFinite(n)?String(n):s;}).toLowerCase();
/** 讀出尺寸、開口、層數與抽屜。回傳 found（讀到什麼）、assumed（替使用者假設了什麼）
 *  與 defaults（沒說開口時，新作品可用的建議；修改既有作品時應沿用現況）。 */
export function readSentence(text){
 const raw={},found=[],assumed=[],errors=[],defaults={};let s=plain(text),unitless=[];
 const N='(\\d+(?:\\.\\d+)?)',U='(cm|mm|m(?![a-z]))?';
 if(/吋|英寸|inch|(?:^|[^公])尺(?![寸])/.test(s))return {ok:false,found,assumed,errors:['尺寸請用公分或毫米。']};
 const put=(k,v,u)=>{if(raw[k]!==undefined&&raw[k].v!==v){errors.push(`${DIMS[k][0]}出現兩個不同的數字，請只留一個。`);return;}raw[k]={v,u};if(!u)unitless.push(k);};
 const t=new RegExp(`(?:板厚|厚度?)\\D{0,3}?${N}\\s*${U}|${N}\\s*(mm)\\s*(?:厚|的?板)`).exec(s);
 if(t){raw.thicknessMm={v:Number(t[1]??t[3]),u:'mm'};s=s.replace(t[0],' ');}
 const triple=new RegExp(`${N}\\s*${U}\\s*[x×*乘]\\s*${N}\\s*${U}\\s*[x×*乘]\\s*${N}\\s*${U}`).exec(s);
 if(triple){const u=triple[6]||triple[4]||triple[2];['widthMm','depthMm','heightMm'].forEach((k,i)=>put(k,Number(triple[1+2*i]),triple[2+2*i]||u));s=s.replace(triple[0],' ');assumed.push('三個連寫的數字依「寬 × 深 × 高」解讀');}
 // 「寬 30 深 20」與「30 公分寬」擇一：混用時數字會被兩邊的字搶走。
 const LINK='[^\\d,，。;；、層個格寬長深高]{0,4}',labelled=new RegExp(`(?:寬|長|深|高)度?${LINK}\\d`).test(s);
 for(const [k,word] of [['widthMm','寬|長'],['depthMm','深'],['heightMm','高']])
  for(const m of s.matchAll(new RegExp(labelled?`(?:${word})度?${LINK}${N}\\s*${U}`:`${N}\\s*(cm|mm|m)\\s*(?:${word})`,'g')))put(k,Number(m[1]),m[2]);
 s=s.replace(new RegExp(`(?:寬|長|深|高)度?${LINK}${N}\\s*${U}|${N}\\s*(?:cm|mm|m)\\s*(?:寬|長|深|高)`,'g'),' ');
 const unit=Object.entries(raw).find(([k,v])=>k!=='thicknessMm'&&v.u)?.[1].u;
 if(unitless.length){
  const guess=unit||(unitless.every(k=>raw[k].v<=42)?'cm':'mm');
  unitless.forEach(k=>raw[k].u=guess);assumed.push(`沒寫單位的尺寸以${guess==='cm'?'公分':'毫米'}解讀`);
 }
 const out={};for(const [k,{v,u}] of Object.entries(raw)){out[k]=fixed(v*({cm:10,m:1000}[u]||1));found.push(`${DIMS[k][0]} ${fmt(out[k])} mm`);}
 // 分層與抽屜
 const NO='(?:沒有|不要|不用|無|去掉|拆掉|拿掉)',num=re=>{const m=re.exec(s);return m?Number(m[1]):null;};
 const noDrawer=new RegExp(`${NO}[^,，。]{0,2}抽屜`).test(s),drawers=noDrawer?0:num(/(\d+)\s*(?:個|格|層|只|支)?\s*(?:的)?抽屜/)??num(/抽屜\s*(?:要|有|共)?\s*(\d+)/)??(/抽屜/.test(s)?1:null);
 const spots={top:/(?:最上|頂|上)(?:面)?(?:一|1)?(?:層|格)[^,，。]{0,6}(?:開放|空|不放|不要抽屜)/.test(s),bottom:/(?:最下|底|下)(?:面)?(?:一|1)?(?:層|格)[^,，。]{0,6}(?:開放|空|不放|不要抽屜)/.test(s),middle:/中間(?:一|1)?(?:層|格)?[^,，。]{0,6}(?:開放|空|不放|不要抽屜)/.test(s)};
 const named=Object.values(spots).filter(Boolean).length,openCount=num(/(\d+)\s*(?:個|格|層)\s*(?:是)?(?:開放|空)/)??(named||(/開放(?:層|格)/.test(s)?1:0));
 const t2=s.replace(/第\s*\d+\s*(?:層|格)/g,' ').replace(/(?:最上|最下|頂|底|上|下|中間)(?:面)?(?:一|1)?(?:層|格)/g,' ').replace(/\d+\s*(?:層|格)\s*(?:的)?(?:抽屜|(?:是)?(?:開放|空))/g,' '),total=(m=>m?Number(m[1]):null)(/(\d+)\s*層/.exec(t2));
 // 左右分格：「每層分兩格」「每層兩個抽屜」，或「第 2 層左邊抽屜、右邊開放」
 const each=num(/每(?:一|1)?層(?:都|各)?(?:左右)?(?:分(?:成|為)?|有|放)?\s*(\d+)\s*(?:個|格)/),eachDrawer=/每(?:一|1)?層(?:都|各)?(?:有|放)?\s*\d+\s*個?抽屜/.test(s),half=/左右(?:各|分(?:成|為)?|對分)/.test(s)&&each===null?2:null,cols=each??half;
 const USE='(抽屜|開放|空)',sides=[...s.matchAll(new RegExp(`(?:第\\s*(\\d+)\\s*層|(最上|最下|頂|底|上|下|中間)(?:面)?(?:一|1)?層)?[^,，。;；]{0,4}左(?:邊|側|格)?[^,，。;；左右]{0,4}${USE}[^左右。;；]{0,4}右(?:邊|側|格)?[^,，。;；左右]{0,4}${USE}`,'g'))];
 if(cols!==null||sides.length){
  const n=total??(sides.length?Math.max(1,...sides.map(m=>Number(m[1])||1)):null);
  if(cols!==null&&cols>SHELL_COLS)errors.push(`一層最多 ${SHELL_COLS} 格，這裡寫了 ${cols} 格。`);
  else if(n===null)errors.push('要左右分格時請寫出共幾層，例如「三層，每層兩個抽屜」。');
  else if(n>SHELL_LAYERS)errors.push(`最多 ${SHELL_LAYERS} 層，這裡需要 ${n} 層。`);
  else{
   const as=u=>u==='抽屜'?'drawer':'open',base=eachDrawer||half&&/抽屜/.test(s)||cols!==null&&drawers!==null&&!sides.length?'drawer':'open',list=Array.from({length:n},()=>cols>1?{cols:Array.from({length:cols},()=>({use:base}))}:{use:sides.length&&/抽屜/.test(s.replace(/左[^。;；]*右[^,，。;；]*/g,''))?'drawer':'open'});
   for(const m of sides){
    const at=m[1]?Number(m[1])-1:/最上|頂|上/.test(m[2]||'')?n-1:/最下|底|下/.test(m[2]||'')?0:m[2]?Math.floor((n-1)/2):null,put={cols:[{use:as(m[3])},{use:as(m[4])}]};
    if(at===null)list.fill(put);else if(at>=n)errors.push(`沒有第 ${at+1} 層，只有 ${n} 層。`);else list[at]=put;
   }
   if(eachDrawer&&drawers!==null&&!errors.length)found.push(`共 ${n*cols} 個抽屜`);
   out.layers=list;found.push(`由下往上：${list.map(l=>l.cols?`［${l.cols.map(c=>c.use==='drawer'?'抽屜':'開放').join('｜')}］`:l.use==='drawer'?'抽屜':'開放').join('、')}`);
   if(sides.length&&list.some(l=>!l.cols))assumed.push(`沒提到分格的層整層${list.find(l=>!l.cols).use==='drawer'?'放抽屜':'開放'}`);
  }
 }else if(drawers!==null||total!==null||openCount){
  const d=drawers??0,n=total??d+openCount;
  if(total!==null&&d+(openCount||0)>total)errors.push(`寫了 ${total} 層，但抽屜 ${d} 個加開放 ${openCount} 層共 ${d+openCount} 層。`);
  else if(n>SHELL_LAYERS)errors.push(`最多 ${SHELL_LAYERS} 層，這裡需要 ${n} 層。`);
  else if(n>0){
   const use=Array(n).fill('drawer');let left=n-d;
   const open=i=>{if(i>=0&&i<n&&use[i]==='drawer'&&left>0){use[i]='open';left--;}};
   if(spots.top)open(n-1);if(spots.bottom)open(0);if(spots.middle)open(Math.floor((n-1)/2));
   if(left&&d)assumed.push(`沒指定位置的 ${left} 層開放放在上方`);
   for(let i=n-1;i>=0;i--)open(i);
   out.layers=use.map(use=>({use}));found.push(`由下往上：${use.map(u=>u==='drawer'?'抽屜':'開放').join('、')}`);
  }
 }
 // 開口：先拿掉「上層開放」這類分層用語，避免當成拆頂面
 const f=s.replace(/(?:最上|最下|頂|底|上|下|中間)(?:面)?(?:一|1)?(?:層|格)[^,，。]{0,6}(?:開放|空|不放|不要抽屜)/g,' '),OPEN='(?:都|是|要|可以|全)?(?:打開|開口|開放|開著|敞開|拆掉|拿掉|不要|沒有|開|通)';
 const says=(face,panel)=>new RegExp(`(?:${face})[^,，。]{0,3}?${OPEN}|${NO}(?:${face}|${panel})|(?:${panel})(?:不要|拆掉|拿掉|去掉)`).test(f),keeps=(face,panel)=>new RegExp(`(?:(?<!沒)有|保留|加|(?<!不)要)(?:${panel})|(?:${face})[^,，。]{0,2}(?:封|關|保留)|(?:${panel})[^,，。]{0,2}(?:保留|要留)`).test(f);
 const front=says('前面|正面|前方|前','前板'),back=says('後面|背面|後方|後|背','背板|後板')||/前後[^,，。]{0,3}(?:開|通)/.test(f),top=says('上面|頂面|上方|頂部|頂','頂板|上蓋|蓋子')||/開頂|無蓋/.test(f);
 const keepBack=keeps('後面|背面','背板|後板'),keepTop=keeps('頂面|上面|頂部','頂板|上蓋');
 if(back&&keepBack)errors.push('後面同時寫了打開和保留，請只留一種。');
 if(front||back||top||keepBack||keepTop||/前後/.test(f)&&/通|開/.test(f)){
  const layered=!!out.layers;
  const open=[...(front||back||layered||keepBack&&!top?['front']:[]),...(back?['back']:[]),...(top?['top']:[])];
  if(!front&&open.includes('front'))assumed.push('前面打開，才能取物');
  const shape=shellShape(open);if(shape.ok){out.open=open;found.push(`拆掉${open.map(k=>SHELL_FACES[k]).join('、')}`);}else errors.push(shape.reason);
 }else if(out.layers?.some(l=>(l.cols||[l]).some(c=>c.use==='drawer')))defaults.open=['front'];
 if(!errors.length&&!Object.keys(out).length)errors.push('沒有讀到尺寸、開口或抽屜。可以這樣寫：寬 30 公分、深 20 公分、高 36 公分，三個抽屜，前面打開。');
 if(errors.length)return {ok:false,errors,found,assumed};
 const checked=readBrief(out);
 return checked.ok?{ok:true,brief:checked.brief,defaults,found,assumed}:{ok:false,errors:checked.errors,found,assumed};
}
/** 輸入框同時接受一句話與 AI 回覆。 */
export function readText(text){
 const t=String(text||'').trim();if(!t)return {ok:false,errors:['請先寫一句需求，或貼上 AI 的回覆。']};
 return t.includes('{')?{...readReply(t),reply:true}:readSentence(t);
}
/** 給任何 AI 的提示：需求、限制、目前設定與唯一允許的輸出格式。 */
export function briefPrompt(request,current){
 const lines=Object.entries(DIMS).map(([k,[name,min,max]])=>`- ${k}：${name}，${min}–${max}，單位 mm`);
 return `請把下面的需求轉成一份 JSON，給板材收納設計工具使用。只輸出 JSON，不要其他文字。

需求：${request.trim()||'（請在這裡寫下需求）'}

目前設定（沒提到的項目可省略，工具會沿用）：
${JSON.stringify(current)}

格式：
{"format":"${BRIEF_FORMAT}","widthMm":300,"depthMm":200,"heightMm":360,"thicknessMm":3,"open":["front"],"layers":[{"use":"drawer"},{"cols":[{"use":"drawer"},{"use":"open","widthMm":100}],"clearMm":120},{"use":"open"}]}

規則：
${lines.join('\n')}
- 尺寸是成品最大外形，板厚往內扣。1 公分是 10 mm。
- open 是拆掉的面，只能是以下其中一種：["front"]、["front","back"]、["front","top"]、["top"]。["top"] 是開口盒，不能分層或放抽屜。
- layers 由下往上，1 至 ${SHELL_LAYERS} 層。use 只能是 drawer（抽屜）或 open（開放）。
- 一層要左右分格時，把 use 換成 cols，由左到右 2 至 ${SHELL_COLS} 格，例如 {"cols":[{"use":"drawer"},{"use":"open"}]}。widthMm 是該格淨寬，可省略，省略的格平均分配；全部淨寬合計＝外寬 −（格數＋1）× 板厚。
- 上下相鄰兩層的隔板要對齊，或錯開 12 mm 以上。
- clearMm 是該層淨高，可省略，省略的層平均分配。全部淨高合計＝外高 −（層數＋頂板 1 片）× 板厚；拆掉頂面時不加頂板那一片。
- 抽屜內寬、內深 60–400 mm，內高 25–120 mm，所以抽屜層的淨高約 31–126 mm。
- 不支援斜面、把手、門與輪子。需求裡有這些時，在 note 用一句話說明沒做到。`;
}

// 外框需求：一句話、AI 回覆與嚴格檢查。讀不懂要明說，不代猜成別的作品。
import {check,report} from './_harness.mjs';
const B='../js/plugins/box-maker/',{readSentence,readReply,readBrief,readText,briefClears,briefWidths,briefPrompt}=await import(B+'shell-brief.js');
const G=await import(B+'shell-generator.js');
const show=r=>r.ok?`${r.brief.widthMm??'-'}×${r.brief.depthMm??'-'}×${r.brief.heightMm??'-'}${r.brief.thicknessMm?' t'+r.brief.thicknessMm:''} ${(r.brief.open||r.defaults?.open||[]).join('+')||'-'} ${(r.brief.layers||[]).map(l=>l.cols?`[${l.cols.map(c=>c.use[0]).join('')}]`:l.use[0]).join('')||'-'}`:'✕ '+r.errors.join('；');
for(const [text,want] of [
 ['寬30公分、深20公分、高36公分，三個抽屜，前面打開','300×200×360 front ddd'],
 ['寬三十公分深二十公分高三十六公分三個抽屜前面打開','300×200×360 front ddd'],
 ['做一個 30x20x36 公分的櫃子，3 個抽屜','300×200×360 front ddd'],
 ['300×200×360mm 兩個抽屜，最上層開放','300×200×360 front ddo'],
 ['寬 134 深 90 高 121，兩層抽屜，前後打開','134×90×121 front+back dd'],
 ['寬度150mm 深度100mm 高度180mm 三層，一個抽屜，最下層開放','150×100×180 front odo'],
 ['寬 20 深 15 高 25，兩個抽屜，不要背板','200×150×250 front+back dd'],
 ['寬15公分深12公分高10公分的盒子，上面打開','150×120×100 top -'],
 ['開頂的架子，寬20公分深12公分高20公分，兩層都不要抽屜，前面打開','200×120×200 front+top oo'],
 ['外寬 200 mm，板厚 3.2 mm','200×-×- t3.2 - -'],
 ['高改成 25 公分','-×-×250 - -'],
 ['四個抽屜','-×-×- front dddd'],
 ['寬一百二十毫米深九十毫米高一百零五毫米，兩個抽屜，有背板','120×90×105 front dd'],
 ['寬25cm 深18cm 高30cm 四層 三個抽屜 中間開放','250×180×300 front dodd'],
 ['30公分寬、20公分深、36公分高，三個抽屜','300×200×360 front ddd'],
 ['高36公分寬30公分深20公分三個抽屜','300×200×360 front ddd'],
 ['抽屜櫃：三個抽屜、寬:30cm、深:20cm、高:36cm','300×200×360 front ddd'],
 ['我想要一個寬度大概30公分的櫃子，深度20公分，總高36公分，裡面放三個抽屜','300×200×360 front ddd'],
 ['三層，沒有抽屜，前面打開，寬 18 深 12 高 24','180×120×240 front ooo'],
 ['寬30公分深20公分高36公分，三層，每層兩個抽屜','300×200×360 front [dd][dd][dd]'],
 ['寬30深20高36 三層 每層分兩格 前面打開','300×200×360 front [oo][oo][oo]'],
 ['寬30公分深20公分高36公分，三層，最上層左邊抽屜、右邊開放','300×200×360 front oo[do]'],
 ['三層，第2層左邊開放、右邊抽屜，其他都是抽屜','-×-×- front d[od]d'],
 ['第一層左邊抽屜右邊抽屜，第二層左邊開放右邊開放','-×-×- front [dd][oo]'],
 ['兩層，左右各一個抽屜','-×-×- front [dd][dd]'],
])check(`「${text}」`,show(readSentence(text))===want,show(readSentence(text)));
const unit=readSentence('寬 30 深 20 高 36，三個抽屜');
check('沒寫單位時說明以公分解讀',unit.brief.widthMm===300&&unit.assumed.some(a=>a.includes('公分')));
check('沒提到開口時只給建議，不寫進需求',unit.brief.open===undefined&&unit.defaults.open.join()==='front'&&!readSentence('高改成 25 公分').defaults.open);
check('大數字沒寫單位以毫米解讀',readSentence('寬 300 深 200 高 360').brief.widthMm===300);
check('代為假設的內容都列出',readSentence('寬30公分深20公分高40公分，三個抽屜，四層').assumed.some(a=>a.includes('放在上方')));
for(const [text,word] of [['幫我做一個很漂亮的東西','沒有讀到'],['兩層三個抽屜','共 3 層'],['寬30公分深20公分高36公分八個抽屜','最多 6 層'],['寬 30 公分，寬 25 公分','兩個不同'],['寬2公尺深20公分高30公分','外寬 2000 mm 超出範圍'],['寬 12 吋，深 8 吋','請用公分或毫米'],['後面打開，有背板','只留一種'],['左面打開','沒有讀到'],['每層兩個抽屜','共幾層'],['三層每層四格','最多 3 格'],['兩層，第3層左邊抽屜右邊開放','沒有第 3 層'],['寬90公分深20公分高30公分','超出範圍']]){
 const r=readSentence(text);check(`讀不懂或矛盾：「${text}」`,!r.ok&&r.errors.join().includes(word),show(r));}
// AI 回覆
const good='{"format":"cadcam-shell-v1","widthMm":300,"depthMm":200,"heightMm":360,"open":["front"],"layers":[{"use":"drawer"},{"use":"open","clearMm":100},{"use":"drawer"}],"note":"把手未做"}';
check('AI 回覆可夾在說明與程式碼框',show(readReply('好的：\n```json\n'+good+'\n```\n完成'))==='300×200×360 front dod');
for(const [name,text,word] of [
 ['缺右括號',good.slice(0,-1),'不完整'],['格式錯誤','{widthMm:300}','格式有誤'],['兩份',good+good,'多份'],['未知欄位','{"widthMm":300,"handles":2}','不認識的欄位「handles」'],
 ['字串數字','{"widthMm":"300"}','應為數字'],['超範圍','{"widthMm":900}','超出範圍'],['不支援的面','{"open":["back"]}','改拆前面'],['開口盒放抽屜','{"open":["top"],"layers":[{"use":"drawer"}]}','不能分層'],
 ['七層',JSON.stringify({layers:Array(7).fill({use:'open'})}),'1 至 6 層'],['未知用途','{"layers":[{"use":"door"}]}','drawer 或 open'],['別的格式','{"format":"steps","widthMm":300}','format 應為']])
 check(`拒絕 AI 回覆：${name}`,(r=>!r.ok&&r.errors.join().includes(word))(readReply(text)),readReply(text).errors?.join());
check('程式碼字樣只當文字，不會執行',!readText('{"widthMm":300,"__proto__":{"x":1}}').ok&&({}).x===undefined);
check('空白輸入有提示',/請先寫/.test(readText('  ').errors[0]));
// 淨高分配
const o={...G.SHELL_DEFAULTS,widthMm:300,depthMm:200,heightMm:360},sh=G.shellShape(['front']);
check('指定一層淨高，其餘平分',briefClears(o,sh,readReply(good).brief.layers).clears.join()==='124,100,124');
check('指定過高時說明',/每層至少要 15/.test(briefClears(o,sh,[{use:'open',clearMm:340},{use:'open'}]).errors?.[0]));
check('全部指定但合計不符時說明',/合計 200 mm.*可分配 351/.test(briefClears(o,sh,[{use:'open',clearMm:100},{use:'open',clearMm:100}]).errors?.[0]));
const wide=readReply('{"layers":[{"cols":[{"use":"drawer","widthMm":100},{"use":"open"}]}]}').brief.layers;
check('指定一格淨寬，另一格補足',briefWidths(o,wide).cols[0].join()==='100,191');
check('淨寬超過時說明',/可分配 291/.test(briefWidths(o,[{cols:[{use:'open',widthMm:280},{use:'open'}]}]).errors?.[0]));
// 端到端
const r=readSentence('寬30公分、深20公分、高36公分，三個抽屜，前面打開').brief,outer={...G.SHELL_DEFAULTS,...r},shape=G.shellShape(r.open),plan=await G.planShell({kind:'blocks',v:1,counter:0,comps:[],modules:[],params:{}},G.shellSettings(outer,shape,briefClears(outer,shape,r.layers).clears),r.layers);
check('一句話產生 22 片三抽屜櫃，干涉通過',plan.ok&&plan.work.modules.length===22,plan.reason);
const prompt=briefPrompt('三個抽屜',{widthMm:300});
check('提示裡的範例本身符合格式',readReply(prompt.slice(prompt.indexOf('格式：'),prompt.indexOf('規則：'))).ok&&prompt.includes('三個抽屜')&&!/https?:/.test(prompt));
report('shell-brief');

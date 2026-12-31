/** 瀏覽器測試共用：選了機構會先建議位置，這裡照建議按「放這裡」。 */
exports.place=async p=>{
 const asking=()=>p.evaluate(()=>document.querySelector('.sg-acts [data-act=move]')?.innerText.trim()==='先放旁邊');
 if(!await asking())return;
 await p.waitForFunction(()=>{const go=document.querySelector('#pickBar .go');return go&&!go.hidden&&go.offsetParent||document.querySelector('.sg-acts [data-act=move]')?.innerText.trim()!=='先放旁邊';},null,{timeout:40000});
 if(!await asking())return;   // 算完才知道裝不上：畫面會說原因並先放旁邊
await p.locator('#stagePanel .sg-go').click();await p.waitForTimeout(700);await p.locator('#stagePanel:not(.mr-busy)').waitFor();await p.waitForTimeout(1200);
};

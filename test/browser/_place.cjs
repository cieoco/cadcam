/** 瀏覽器測試共用：選了機構會先建議位置，這裡照建議按「放這裡」。 */
exports.place=async p=>{
 const asking=()=>p.evaluate(()=>document.querySelector('.sg-acts [data-act=move]')?.innerText.trim()==='先放旁邊');
 if(!await asking())return;
 await p.locator('#pickBar .go').waitFor();await p.locator('#stagePanel .sg-go').click();await p.waitForTimeout(700);await p.locator('#stagePanel:not(.mr-busy)').waitFor();await p.waitForTimeout(1200);
};

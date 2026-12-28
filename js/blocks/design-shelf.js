/** Design sources stay editable; each drop adds one assembly occurrence. */
/** 拖曳預覽包一層：預覽模組第一次拖曳才載入，載入前的移動排隊。 */
function lazyHover(deps){
  if(!deps)return null;
  let ctl=null,queued=null,dead=false,label=()=>{};
  import('./drop-hover.js').then(m=>{const d=m.dropHoverDeps(deps);if(dead||!d)return;ctl=m.createDropHover(d);ctl.onText(t=>label(t));if(queued)ctl.move(...queued);}).catch(e=>console.error('拖放預覽載入失敗',e));
  return {move:(id,point)=>{queued=[id,point];ctl?.move(id,point);},onText:fn=>{label=fn;},end:()=>{dead=true;ctl?.end();},get flip(){return !!ctl?.flip;}};
}
export function createDesignShelf({items,add,active,busy,hover=()=>null}) {
  let root, list, signature='';
  function render(){
    if(!root){
      root=document.createElement('section');root.id='assemblyDesignShelf';root.setAttribute('aria-label','從設計加入組立');
      root.style.cssText='flex:0 0 auto;padding:6px 10px;background:var(--s1);border-bottom:1px solid var(--l1);z-index:5;';
      const note=document.createElement('div');note.textContent='拖入設計，或點 ＋ 加入；再次加入會共用尺寸';note.style.cssText='font-size:12px;color:var(--a2);margin-bottom:4px';
      list=document.createElement('div');list.style.cssText='display:flex;gap:8px;overflow-x:auto;padding-bottom:3px';root.append(note,list);
      document.querySelector('.stage.workspace').before(root);
    }
    root.hidden=!active();if(root.hidden)return;
    const rows=items(),next=JSON.stringify([rows,busy()]);if(next===signature)return;signature=next;list.replaceChildren();
    if(!rows.length){const empty=document.createElement('span');empty.textContent='先到「設計」畫一個零件';list.append(empty);}
    for(const row of rows){
      const b=document.createElement('button');b.type='button';b.textContent=`＋ ${row.label}${row.count?` · 已放 ${row.count} 個`:''}`;
      b.setAttribute('aria-label',`加入 ${row.label}`);b.dataset.designSource=row.id;b.disabled=busy();
      b.style.cssText='flex:0 0 auto;min-height:44px;padding:8px 12px;border:1px solid var(--ac);border-radius:var(--r);background:var(--s1);color:var(--a2);touch-action:none;cursor:grab';
      let drag=null,ignoreUntil=0,preview=null;
      b.onclick=()=>{if(performance.now()>ignoreUntil)add(row.id);};
      b.onpointerdown=e=>{if(e.button!==0||b.disabled)return;drag={id:e.pointerId,x:e.clientX,y:e.clientY,moved:false};b.setPointerCapture(e.pointerId);};
      b.onpointermove=e=>{if(!drag)return;if(!drag.moved&&Math.hypot(e.clientX-drag.x,e.clientY-drag.y)>8){drag.moved=true;b.style.background='var(--sel)';b.textContent=`放到組立畫面：${row.label}`;
          // 拖曳途中就預覽：經過底座板面時顯示接上的樣子與置中狀態。
          preview=lazyHover(hover(row.id));preview?.onText(t=>{if(drag?.moved)b.textContent=t || `放到組立畫面：${row.label}`;});}
        if(drag.moved)preview?.move(row.id,{clientX:e.clientX,clientY:e.clientY});};
      const finish=(e,cancel)=>{if(!drag)return;const moved=drag.moved,flip=!!preview?.flip;drag=null;preview?.end();preview=null;if(b.hasPointerCapture(e.pointerId))b.releasePointerCapture(e.pointerId);b.style.background='var(--s1)';b.textContent=`＋ ${row.label}${row.count?` · 已放 ${row.count} 個`:''}`;
        if(!moved)return;ignoreUntil=performance.now()+500;if(cancel)return;
        const area=document.getElementById('view3d')?.getBoundingClientRect();
        const hit=document.elementFromPoint(e.clientX,e.clientY);
        if(area&&e.clientX>=area.left&&e.clientX<=area.right&&e.clientY>=area.top&&e.clientY<=area.bottom&&!hit?.closest('#benchPanel,#benchList,#assemblyDesignShelf'))add(row.id,{clientX:e.clientX,clientY:e.clientY,flip});
      };
      b.onpointerup=e=>finish(e,false);b.onpointercancel=e=>finish(e,true);b.ondragstart=e=>e.preventDefault();list.append(b);
    }
  }
  return {render};
}

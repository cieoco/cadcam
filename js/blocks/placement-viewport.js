/** Overlay bounds are measured against the canvas because mobile sheets also resize it. */
export function placementViewportInsets(canvas,panel,tree){
  const rect=canvas.getBoundingClientRect(),mobile=matchMedia('(max-width:640px)').matches;
  const inset={insetBottom:0,insetTop:0,insetLeft:0,insetRight:0};
  for(const [element,side] of [[panel,mobile?'Bottom':'Right'],[tree,mobile?'Top':'Left'],[document.querySelector('.controls'),'Bottom']]){
    const r=element?.getBoundingClientRect();
    if(!r || !r.width || !r.height || r.bottom<=rect.top || r.top>=rect.bottom || r.right<=rect.left || r.left>=rect.right)continue;
    const size={Top:r.bottom-rect.top,Bottom:rect.bottom-r.top,Left:r.right-rect.left,Right:rect.right-r.left};
    inset['inset'+side]=Math.max(inset['inset'+side],size[side]);
  }
  return inset;
}

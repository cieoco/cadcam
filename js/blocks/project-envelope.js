/** External files with new machining semantics must not silently load in old readers.
 * Internal undo snapshots stay editable v1 records. The old reader requires top-level
 * comps, so this explicit envelope fails closed there instead of discarding face v2.
 */
/** M2 (docs/SDD-MOTOR-PART.md): a motor part of the new shape = type 'motor' with a motor number and no legacy physicalMotor/motorMount. Same test as motor-part.js isMotorPart, kept here so startup need not load the converter. */
export const isMotorPartShape=c=>!!c&&c.type==='motor'&&c.motor!==undefined&&c.physicalMotor===undefined&&c.motorMount===undefined;
export const hasMotorParts=work=>Array.isArray(work?.comps)&&work.comps.some(isMotorPartShape);
let motorIO=null;
/** The converter (motor-part-io.js -> motor-part.js) is loaded on demand: open paths await this before normalizeSnapshot, the writer before storedProject. */
export async function loadMotorPartIO(){return motorIO??(motorIO=await import('./motor-part-io.js'));}
const hasShape=p=>p?.shape||p?.openings;
const hasCuts=p=>p?.cuts||p?.item||p?.product||hasShape(p);
/** Open paths call this with the raw parsed file / share payload before normalizeSnapshot, so the sync reader below can convert motor parts. */
export async function prepareMotorParts(raw){const work=raw?.kind==='blocks-envelope'?raw.project:raw;if(work?.comps?.some(c=>hasCuts(c?.boxPanel)))await import('../plugins/box-maker/panel-cuts.js');if(work?.modules?.some(m=>m.mount?.face?.selection?.pin||m.mount?.face?.selection?.axles))await (await import('../blocks3d/assembly-pin-runtime.js')).loadAssemblyPinScene();if(hasMotorParts(work))await loadMotorPartIO();if(work?.modules?.some(m=>m.designInstance))await (await import('./design-instance-runtime.js')).loadDesignInstances();}
export function storedProject(snapshot){
  if(snapshot?.kind==='blocks-envelope')return snapshot;
  const requires=[];
  if(snapshot?.modules?.some(m=>m.mount?.face?.selection?.axles))requires.push('axles-v1');
  if(snapshot?.modules?.some(m=>m.mount?.face?.selection?.pin))requires.push('assembly-pin-v1');
  if(snapshot?.comps?.some(c=>c.pinLocks?.length))requires.push('pin-lock-v1');
  if(snapshot?.modules?.some(m=>m.mount?.face?.selection?.edgeRelations?.length))requires.push('face-edge-relations-v1');
  if(snapshot?.modules?.some(m=>m.mount?.face?.selection?.faceRelations?.length))requires.push('face-relations-v1');
  if(snapshot?.modules?.some(m=>m.placementPlane))requires.push('placement-plane-v1');
  if(snapshot?.modules?.some(m=>m.designInstance))requires.push('design-instances-v1');
  if(snapshot?.comps?.some(c=>c.wheelWidthMm!==undefined))requires.push('tt-wheel-v1');

  if(snapshot?.comps?.some(c=>c.type==='motor'||c.motorMount?.partId))requires.push('independent-motor-v1');
  if(snapshot?.modules?.some(m=>m.mount?.face?.selection?.fastener))requires.push('tab-nut-m3-v1');
  if(snapshot?.modules?.some(m=>{const p=m.mount?.face?.selection?.fastener;return p?.setCount!==undefined||p?.peers?.some(q=>q.settings?.setCount!==undefined);}))requires.push('tab-nut-count-v1');
  if(snapshot?.modules?.some(m=>m.mount?.face?.selection?.fastener?.contactMode==='actual'))requires.push('tab-nut-contact-v1');
  if(snapshot?.comps?.some(c=>c.boxPanel?.role==='sheet'))requires.push('sheet-v1');
  if(snapshot?.comps?.some(c=>c.boxPanel?.chassisDeck))requires.push('mecanum-v1');
  if(snapshot?.comps?.some(c=>c.boxPanel))requires.push('box-panel-v1');
  if(snapshot?.comps?.some(c=>c.boxPanel?.settings.jointKind==='finger'))requires.push('box-finger-v1');
  if(snapshot?.comps?.some(c=>c.boxPanel?.settings.divider))requires.push('box-divider-v1');
  if(snapshot?.comps?.some(({boxPanel:p})=>p&&(p.settings.hangFaces?.length||p.settings.stackSide||p.settings.hangBin||p.role==='guide'||p.role.startsWith('hanger'))))requires.push('box-stack-v1');
  if(snapshot?.comps?.some(c=>hasCuts(c.boxPanel)))requires.push('box-cuts-v1');
  if(snapshot?.comps?.some(c=>hasShape(c.boxPanel)))requires.push('panel-shape-v1');
  if(snapshot?.comps?.some(c=>c.boxPanel?.settings.jointKind==='cabinet'))requires.push('box-cabinet-v1');
  if(snapshot?.comps?.some(c=>c.boxPanel?.settings.jointKind==='rack'))requires.push('box-rack-v1');
  if(snapshot?.comps?.some(c=>c.boxPanel?.settings.jointKind==='shell'))requires.push('box-shell-v1');
  if(snapshot?.comps?.some(c=>c.boxPanel?.settings.cols))requires.push('box-shell-cols-v1');
  // Older readers would drop extra joint sets and lid closures.
  if(snapshot?.modules?.some(m=>m.mount?.face?.selection?.fastener?.moreAlongMm)||snapshot?.comps?.some(c=>c.boxPanel?.closures))requires.push('tab-nut-sets-v1');
  // 舊版只讀前 16 個模組，其餘會被丟掉。
  if(snapshot?.modules?.length>16)requires.push('module-groups-v1');
  if(hasMotorParts(snapshot))requires.push('motor-part-v2');
  return requires.length?{kind:'blocks-envelope',v:1,requires,project:snapshot}:snapshot;
}
function motorPartsToLegacy(project){
  if(!hasMotorParts(project))return project;
  if(!motorIO)throw Error('作品含馬達零件，但轉換器尚未載入');
  return motorIO.readMotorParts(project);
}
export function readStoredProject(value){
  if(value?.kind!=='blocks-envelope')return motorPartsToLegacy(value);
  if(value.v!==1||!Array.isArray(value.requires)||!value.requires.length||value.requires.some(k=>!['panel-shape-v1','box-cuts-v1','sheet-v1','mecanum-v1','axles-v1','assembly-pin-v1','pin-lock-v1','tab-nut-count-v1','tab-nut-contact-v1','tab-nut-m3-v1','box-panel-v1','box-finger-v1','box-divider-v1','box-stack-v1','box-cabinet-v1','box-rack-v1','box-shell-v1','box-shell-cols-v1','module-groups-v1','tab-nut-sets-v1','independent-motor-v1','motor-part-v2','tt-wheel-v1','design-instances-v1','placement-plane-v1','face-edge-relations-v1','face-relations-v1'].includes(k))||!Array.isArray(value.project?.comps)||!['blocks','blocks-composite','blocks-module'].includes(value.project.kind))return null;
  return motorPartsToLegacy(value.project);
}

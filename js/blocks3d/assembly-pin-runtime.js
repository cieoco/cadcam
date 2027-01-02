import {attachAssemblyPins as attachLongAxlePins} from './assembly-pin.js';
let render;
export async function loadAssemblyPinScene(){render ||= (await import('./assembly-pin.js')).attachAssemblyPins;}
export function attachAssemblyPins(model,modules){
 if(!modules.some(m=>m.mount?.face?.selection?.pin||m.mount?.face?.selection?.axles))return model;
 if(render)return render(model,modules);
 // 文字建立的長軸組可直接進入組立，不經開檔預載。
 if(model.holeDisplaySource?.comps?.some(c=>c.axleSet))return attachLongAxlePins(model,modules);
 model.geometryDiagnostics.push({status:'not_supported',code:'assembly_pin_scene_not_ready'});return model;
}

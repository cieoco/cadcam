/** 直接操作模組讀作品與姿態：與放入組立（app.startPlacement）相同的欄位。ops 來自 app 的 directOps()。 */
import {motorAnglesNow} from './state.js';
import * as Settings from './settings.js';
export const opsSource=({S})=>({comps:S.comps,modules:S.modules,topo:S.topo,counter:S.counter,fabrication:S.fabrication,
 exportSettings:Settings.exportSettings(),stockMm:S.fabrication?.cnc?.stockThicknessMm,joint:S.fabrication?.joint});
export const opsPose=({S,prev})=>({theta:S.theta,motorAngles:motorAnglesNow(),_prevPoints:prev()});

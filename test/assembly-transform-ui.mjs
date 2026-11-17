import assert from 'node:assert/strict';
import {createAssemblyTransformOverlay} from '../js/blocks3d/assembly-transform-overlay.js';
import {openAssemblyTransform} from '../js/blocks/assembly-transform-ui.js';
import {S} from '../js/blocks/state.js';
import {f1AssemblyFixture} from './fixtures/f1-assembly-fixture.mjs';
import {buildAssemblyTransform,transformValues} from '../js/blocks/assembly-transform.js';
import {faceCandidateModel} from '../js/blocks/face-candidate.js';
import {applyMatrix4} from '../js/blocks3d/orthogonal-3d.js';

class Element{
 constructor(tag){this.tagName=tag;this.children=[];this.style={};this.attributes={};this.value='';this.disabled=false;this.hidden=false;}
 setAttribute(k,v){this.attributes[k]=String(v);}getAttribute(k){return this.attributes[k];}
 append(...items){for(const item of items){item.remove?.();this.children.push(item);item.parentElement=this;}}
 prepend(item){item.remove();this.children.unshift(item);item.parentElement=this;}
 remove(){if(this.parentElement){const p=this.parentElement;p.children=p.children.filter(e=>e!==this);this.parentElement=null;}}
 replaceChildren(...items){for(const c of this.children)c.parentElement=null;this.children=[];this.append(...items);}
 getBoundingClientRect(){return {left:0,top:0,width:600,height:500};}
 setPointerCapture(id){this.capture=id;}
 get valueAsNumber(){return this.value===''?NaN:Number(this.value);}
}
const body=new Element('body');globalThis.document={body,activeElement:null,createElement:t=>new Element(t),createElementNS:(ns,t)=>new Element(t)};
globalThis.window={confirm:()=>true,alert:message=>{throw Error(message);}};
const all=e=>[e,...e.children.flatMap(all)],by=(e,tag,text)=>all(e).find(x=>x.tagName===tag&&(text===undefined||x.textContent===text));
const makeViewer=()=>{const container=new Element('div'),canvas=new Element('canvas');container.append(canvas);body.append(container);let listener=null,unsubscribed=0;return {canvas,container,project:p=>({x:200+p.x*10+p.z*3,y:180+p.y*10+p.z*2}),subscribeProjection:fn=>{listener=fn;return()=>{unsubscribed++;listener=null;}},get unsubscribed(){return unsubscribed;},refresh:()=>listener?.()};};
const event=(x,y)=>({clientX:x,clientY:y,pointerId:1,button:0,stopped:0,prevented:0,stopPropagation(){this.stopped++;},preventDefault(){this.prevented++;}});
const viewer=makeViewer(),values={move:12.25,turn:31.25},changes=[],ends=[];
const overlay=createAssemblyTransformOverlay(viewer,{read:key=>values[key],change:(key,value)=>{values[key]=value;changes.push([key,value]);},end:cancel=>ends.push(cancel)});
overlay.set({origin:{x:0,y:0,z:0},fields:[{key:'move',label:'移動 X',axis:{x:1,y:0,z:0}},{key:'turn',label:'旋轉 Z',axis:{x:0,y:0,z:1},rotation:true}]});
const svg=viewer.container.children[1],arrow=svg.children.find(e=>e.getAttribute('aria-label')==='移動 X'),ring=svg.children.find(e=>e.getAttribute('aria-label')==='旋轉 Z');assert.equal(svg.children.at(-1),arrow,'translation hit target stays above rotation bands');
const down=event(230,180),up=event(230,180);arrow.onpointerdown(down);arrow.onpointerup(up);assert.equal(values.move,12.25);assert.equal(changes.length,0,'click does not round decimals');assert.equal(ends.length,0,'selection click never rebuilds preview or restores another focused field');assert.ok(down.stopped&&up.stopped);assert.equal(arrow.capture,1);assert.equal(arrow.getAttribute('data-selected'),'true');assert.equal(ring.getAttribute('data-selected'),'false');assert.equal(arrow.children[1].getAttribute('stroke-opacity'),'1');
ring.onclick(event(0,0));assert.equal(ring.getAttribute('data-selected'),'true');assert.equal(arrow.getAttribute('data-selected'),'false');assert.equal(values.turn,31.25,'highlighting an angle never changes it');
arrow.onpointerdown(event(230,180));arrow.onpointermove(event(266,180));arrow.onpointercancel(event(266,180));assert.equal(values.move,12.25,'cancel restores original decimal displacement');
arrow.onpointerdown(event(230,180));const move=event(266,180);arrow.onpointermove(move);assert.equal(values.move,16);assert.ok(move.stopped&&move.prevented,'camera does not receive handle drag');arrow.onpointerup(event(266,180));
arrow.onpointerdown(event(230,180));arrow.onpointermove(event(280,180));assert.equal(values.move,21);const cancel=event(280,180);arrow.onpointercancel(cancel);assert.equal(values.move,16);assert.ok(cancel.stopped);assert.equal(ends.at(-1),true);
ring.onpointerdown(event(140,180));ring.onpointermove(event(200,120));ring.onpointercancel(event(200,120));assert.equal(values.turn,31.25,'cancel restores original decimal angle');
ring.onpointerdown(event(140,180));ring.onpointermove(event(200,120));assert.equal(values.turn,121,'ring projects angle and rounds final degrees');ring.onpointerup(event(200,120));
ring.onpointerdown(event(140,180));ring.onpointermove(event(200,120));assert.equal(values.turn,211);ring.onpointercancel(event(200,120));assert.equal(values.turn,121,'cancel restores exact starting angle');
overlay.set({origin:{x:1,y:2,z:3},fields:[{key:'turn',label:'旋轉 Z',axis:{x:0,y:0,z:1},rotation:true}]});assert.equal(svg.children[0].getAttribute('data-selected'),'true','preview rebuild keeps selected axis');
overlay.dispose();assert.equal(viewer.unsubscribed,1);assert.equal(viewer.container.children.length,1);

// Drive the real isolated candidate transaction with deterministic debounce callbacks.
const actualSetTimeout=globalThis.setTimeout,actualClearTimeout=globalThis.clearTimeout,timers=new Map();let timerId=0;
globalThis.setTimeout=fn=>{timers.set(++timerId,fn);return timerId;};globalThis.clearTimeout=id=>timers.delete(id);
const flush=async()=>{while(timers.size){const pending=[...timers.values()];timers.clear();for(const fn of pending)await fn();}};
const load=()=>{const f=f1AssemblyFixture({mounted:false});S.comps=structuredClone(f.comps);S.modules=structuredClone(f.modules);S.topo={params:structuredClone(f.params)};S.fabrication=structuredClone(f.fabrication);S.theta=0;S.motorAngles={};return S.modules[1];};
const snapshot=()=>structuredClone({comps:S.comps,modules:S.modules,topo:S.topo,fabrication:S.fabrication});
let undo=[],saves=0,closes=0;const messages=[];
function open(){let shown=null;const v=makeViewer(),panel=new Element('div');body.append(panel);const h={viewer:()=>v,displayName:id=>id,model:()=>null,pushUndo:()=>undo.push(snapshot()),rebuild:()=>{},draw:()=>{},push3D:()=>{},syncUI:()=>{},say:message=>messages.push(message),close:()=>closes++,deps:{pause:()=>{},connectionPose:()=>({theta:0,motorAngles:{'1':0,'2':0}}),faceWizardState:(active,model)=>{shown=active?model:null;},scheduleAutosave:()=>saves++}};const session=openAssemblyTransform(h,S.modules[1]);assert.ok(session);session.attach(panel);return {session,panel,v,get shown(){return shown;},input:label=>all(panel).find(e=>e.tagName==='input'&&e.attributes['aria-label']===label),yes:by(panel,'button','確認調整'),no:by(panel,'button','取消調整')};}
const input=(e,value)=>{document.activeElement=e;e.value=String(value);e.oninput();document.activeElement=null;};
try{
 load();const before=snapshot(),a=open();a.input('旋轉 Z 度').onfocus();const focused=all(a.v.container).find(e=>e.attributes?.['aria-label']==='旋轉 Z');assert.equal(focused.getAttribute('data-selected'),'true');assert.deepEqual(snapshot(),before,'numeric focus selects only its matching handle');input(a.input('移動 X mm'),12.375);await flush();assert.equal(a.yes.disabled,false);assert.deepEqual(snapshot(),before,'decimal preview never writes source');
 input(a.input('移動 X mm'),14.125);input(a.input('移動 X mm'),'');await flush();assert.equal(a.yes.disabled,true,'cleared input cancels pending valid debounce');await a.yes.onclick();assert.equal(undo.length,0);
 input(a.input('移動 Y mm'),7.25);await flush();assert.equal(a.yes.disabled,true,'another valid field cannot bypass an empty field');
 input(a.input('移動 X mm'),'not-a-number');await flush();assert.equal(a.yes.disabled,true);
 input(a.input('移動 Y mm'),0);
 const recover=all(a.v.container).find(e=>e.attributes?.['aria-label']==='移動 X');recover.onkeydown({...event(0,0),key:'ArrowRight'});await flush();await new Promise(r=>setImmediate(r));assert.equal(a.yes.disabled,false,JSON.stringify(all(a.panel).filter(e=>e.tagName==='p').map(e=>e.textContent)));assert.equal(a.input('移動 X mm').value,'15.125');
 input(a.input('移動 X mm'),1000001);await flush();assert.equal(a.yes.disabled,true,'out-of-range value rejects without handle crash');
 input(a.input('移動 X mm'),12.375);await flush();assert.equal(a.yes.disabled,false);a.no.onclick();assert.deepEqual(snapshot(),before);assert.equal(undo.length,0);assert.equal(saves,0);assert.equal(a.v.unsubscribed,1);
 const baseline=faceCandidateModel(buildAssemblyTransform({...before,params:before.topo.params},{childId:S.modules[1].id,values:transformValues(S.modules[1])})),owned=baseline.model.materialParts.filter(p=>p.moduleId===S.modules[1].id),worldPoints=owned.flatMap(p=>p.geometry.outlines.flatMap(r=>r.map(q=>applyMatrix4(p.pose.matrix,{...q,z:p.geometry.thicknessMm/2})))),center=Object.fromEntries(['x','y','z'].map(k=>[k,(Math.min(...worldPoints.map(p=>p[k]))+Math.max(...worldPoints.map(p=>p[k])))/2]));
 const b=open();input(b.input('移動 X mm'),12.375);await flush();const numericBefore=['移動 X mm','移動 Y mm','移動 Z mm'].map(k=>b.input(k).value);input(b.input('旋轉 Z 度'),7.5);await flush();assert.deepEqual(['移動 X mm','移動 Y mm','移動 Z mm'].map(k=>b.input(k).value),numericBefore,'rotation leaves independent displacement fields unchanged');
 const reference=owned[0],m=reference.pose.matrix,d={x:center.x-m[12],y:center.y-m[13],z:center.z-m[14]},localCenter=Object.fromEntries(['x','y','z'].map((k,i)=>[k,m[i*4]*d.x+m[i*4+1]*d.y+m[i*4+2]*d.z])),rendered=b.shown.materialParts.find(p=>p.partId===reference.partId),renderedCenter=applyMatrix4(rendered.pose.matrix,localCenter);
 for(const k of ['x','y','z'])assert.ok(Math.abs(renderedCenter[k]-center[k]-(k==='x'?12.375:0))<1e-7,'visible pivot remains at requested displacement');
 assert.equal(b.yes.disabled,false);await b.yes.onclick();assert.equal(undo.length,1);assert.equal(saves,1);assert.equal(S.modules[1].placementPose.translation.x,12.375,'exact decimal is committed without pointer rounding');assert.equal(S.modules[1].placementPose.rotationDeg.z,7.5);assert.ok(S.modules[1].placementPose.pivot);assert.deepEqual(S.comps,before.comps);
 await b.yes.onclick();assert.equal(undo.length,1,'second confirmation cannot commit twice');assert.equal(saves,1);assert.equal(b.v.unsubscribed,1);
 const prior=undo.pop();S.comps=prior.comps;S.modules=prior.modules;S.topo=prior.topo;S.fabrication=prior.fabrication;assert.deepEqual(snapshot(),before,'one captured undo restores the complete prior source');assert.equal(closes,2);
}finally{globalThis.setTimeout=actualSetTimeout;globalThis.clearTimeout=actualClearTimeout;}
console.log('assembly transform UI doubles: decimal click/drag/cancel, camera isolation, precise fields, debounce/invalid/range refusal, isolated cancel, one commit/undo and disposal passed');

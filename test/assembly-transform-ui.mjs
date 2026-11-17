import assert from 'node:assert/strict';
import {createAssemblyTransformOverlay} from '../js/blocks3d/assembly-transform-overlay.js';
import {openAssemblyTransform} from '../js/blocks/assembly-transform-ui.js';
import {S} from '../js/blocks/state.js';
import {f1AssemblyFixture} from './fixtures/f1-assembly-fixture.mjs';
import {buildAssemblyTransform,transformValues} from '../js/blocks/assembly-transform.js';
import {buildFaceCandidate,faceCandidateModel} from '../js/blocks/face-candidate.js';
import {tabNutFixture,tabNutRequest} from './fixtures/tab-nut-fixture.mjs';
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
function open(){let shown=null;const v=makeViewer(),panel=new Element('div');body.append(panel);const h={viewer:()=>v,displayName:id=>id,model:()=>null,pushUndo:()=>undo.push(snapshot()),rebuild:()=>{},draw:()=>{},push3D:()=>{},syncUI:()=>{},say:message=>messages.push(message),close:()=>closes++,deps:{pause:()=>{},connectionPose:()=>({theta:0,motorAngles:{'1':0,'2':0}}),faceWizardState:(active,model)=>{shown=active?model:null;},scheduleAutosave:()=>saves++}};const session=openAssemblyTransform(h,S.modules[1]);assert.ok(session);session.attach(panel);return {session,panel,v,get shown(){return shown;},input:label=>all(panel).find(e=>e.tagName==='input'&&e.attributes['aria-label']===label),status:()=>all(panel).filter(e=>e.tagName==='p').at(-1)?.textContent};}
const input=(e,value)=>{document.activeElement=e;e.value=String(value);e.oninput();document.activeElement=null;};
const settle=async check=>{for(let i=0;i<100&&!check();i++)await new Promise(r=>setImmediate(r));assert.ok(check(),'automatic gesture completion settles');};
try{
 load();undo=[];saves=0;const before=snapshot(),a=open();a.input('旋轉 Z 度').onfocus();assert.equal(all(a.v.container).find(e=>e.attributes?.['aria-label']==='旋轉 Z').getAttribute('data-selected'),'true');assert.deepEqual(snapshot(),before);
 assert.ok(!by(a.panel,'button','確認調整'),'direct adjustment has no confirmation button');
 input(a.input('移動 X mm'),12.375);await flush();assert.deepEqual(snapshot(),before,'typing previews without saving incomplete input');assert.equal(undo.length,0);
 input(a.input('移動 X mm'),0);await a.input('移動 X mm').onchange();assert.equal(a.shown,null,'restoring the original value clears the older visible preview');assert.deepEqual(snapshot(),before);assert.equal(undo.length,0);
 input(a.input('移動 X mm'),'');await a.input('移動 X mm').onchange();await flush();assert.deepEqual(snapshot(),before);assert.equal(a.input('移動 X mm').value,'0');assert.ok(a.status().includes('已還原'));assert.equal(undo.length,0);
 input(a.input('移動 X mm'),1000001);await a.input('移動 X mm').onchange();assert.deepEqual(snapshot(),before);assert.equal(a.input('移動 X mm').value,'0');assert.equal(undo.length,0);
 input(a.input('移動 X mm'),3.25);await a.input('移動 X mm').onkeydown({...event(0,0),key:'Escape'});assert.deepEqual(snapshot(),before);assert.equal(undo.length,0);
 input(a.input('移動 X mm'),12.375);await flush();await a.input('移動 X mm').onchange();assert.equal(S.modules[1].placementPose.translation.x,12.375);assert.equal(undo.length,1);assert.equal(saves,1);assert.equal(a.v.unsubscribed,0,'automatic save keeps the same controls open');
 const numericBefore=['移動 X mm','移動 Y mm','移動 Z mm'].map(k=>a.input(k).value);input(a.input('旋轉 Z 度'),7.5);await flush();assert.deepEqual(['移動 X mm','移動 Y mm','移動 Z mm'].map(k=>a.input(k).value),numericBefore);
 await a.input('旋轉 Z 度').onkeydown({...event(0,0),key:'Enter'});assert.equal(S.modules[1].placementPose.rotationDeg.z,7.5);assert.equal(undo.length,2);assert.equal(saves,2);await a.input('旋轉 Z 度').onchange();assert.equal(undo.length,2,'Enter followed by blur never duplicates a save');assert.deepEqual(S.comps,before.comps);
 const saved=snapshot(),handle=all(a.v.container).find(e=>e.attributes?.['aria-label']==='移動 X'),line=handle.children[1],sx=Number(line.attributes.x1),sy=Number(line.attributes.y1);
 handle.onpointerdown(event(sx,sy));handle.onpointermove(event(sx+36,sy));handle.onpointerup(event(sx+36,sy));await settle(()=>undo.length===3);assert.equal(S.modules[1].placementPose.translation.x,16);assert.equal(saves,3,'release automatically saves once');assert.ok(a.status().includes('自動保存'));
 const cancelBefore=snapshot(),other=all(a.v.container).find(e=>e.attributes?.['aria-label']==='移動 X'),l=other.children[1],x=Number(l.attributes.x1),y=Number(l.attributes.y1);other.onpointerdown(event(x,y));other.onpointermove(event(x+70,y));other.onpointercancel(event(x+70,y));await flush();assert.deepEqual(snapshot(),cancelBefore);assert.equal(undo.length,3,'cancelled gesture never saves');
 const prior=undo.pop();Object.assign(S,{comps:prior.comps,modules:prior.modules,topo:prior.topo,fabrication:prior.fabrication});assert.deepEqual(snapshot(),saved,'one undo restores the previous complete gesture');a.session.dispose();assert.equal(a.v.unsubscribed,1);
 // An earlier in-flight completion cannot save an obsolete value over a newer edit.
 load();undo=[];saves=0;const race=open();input(race.input('移動 X mm'),3.125);const first=race.input('移動 X mm').onchange();input(race.input('移動 X mm'),4.25);const last=race.input('移動 X mm').onchange();await Promise.all([first,last]);assert.equal(undo.length,1);assert.equal(saves,1);assert.equal(S.modules[1].placementPose.translation.x,4.25);race.session.dispose();
 // Existing tabs and slots are retained on invalid automatic completion.
 const joined=buildFaceCandidate(tabNutFixture(),tabNutRequest());assert.ok(joined.ok);S.comps=structuredClone(joined.work.comps);S.modules=structuredClone(joined.work.modules);S.topo=structuredClone(joined.work.topo);S.fabrication=structuredClone(joined.work.fabrication);undo=[];saves=0;
 const fasteningBefore=snapshot(),fast=open();input(fast.input('面間距 mm'),1);await fast.input('面間距 mm').onchange();assert.deepEqual(snapshot(),fasteningBefore);assert.equal(undo.length,0);assert.equal(saves,0);assert.equal(fast.input('面間距 mm').value,'0');assert.ok(fast.status().includes('已還原'));
 input(fast.input('沿面 U mm'),3.25);await fast.input('沿面 U mm').onchange();assert.equal(undo.length,1);assert.equal(saves,1);assert.equal(S.modules[1].mount.face.selection.offsetU,3.25);assert.ok(S.modules[1].mount.face.selection.fastener);fast.session.dispose();
}finally{globalThis.setTimeout=actualSetTimeout;globalThis.clearTimeout=actualClearTimeout;}
console.log('automatic assembly transform UI doubles: decimal click/drag/cancel, camera isolation, precise fields, debounce/invalid/range refusal, isolated cancel, one commit/undo and disposal passed');

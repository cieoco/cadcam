import * as THREE from 'three';
import { makeBracket, mountedBracket, BRACKET_SHAPES } from './bracket-maker.js';
import { meshToStl } from './adapter-stl.js';

function preview(canvas) {
  const renderer=new THREE.WebGLRenderer({canvas,antialias:true,alpha:true});
  renderer.setSize(900,600,false);
  const scene=new THREE.Scene(), camera=new THREE.OrthographicCamera(-1.5,1.5,1,-1,.1,10);
  camera.position.z=4;
  const light=new THREE.DirectionalLight(0xffffff,2.2);
  light.position.set(3,6,4);
  const part=new THREE.Mesh(new THREE.BufferGeometry(),new THREE.MeshStandardMaterial({color:0x168c9b}));
  scene.add(part,light,new THREE.HemisphereLight(0xffffff,0xbad1ee,1.7));
  part.rotation.set(.92,-.58,.24,'YXZ');
  const draw=()=>renderer.render(scene,camera);
  canvas.onpointerdown=e=>canvas.setPointerCapture(e.pointerId);
  canvas.onpointermove=e=>{
    if(!canvas.hasPointerCapture(e.pointerId)) return;
    part.rotateOnWorldAxis(new THREE.Vector3(0,1,0),e.movementX*.012);
    part.rotateOnWorldAxis(new THREE.Vector3(1,0,0),e.movementY*.012);
    draw();
  };
  return mesh=>{
    part.geometry.dispose();
    part.visible=!!mesh;
    if(mesh){
      const g=part.geometry=new THREE.BufferGeometry();
      g.setAttribute('position',new THREE.Float32BufferAttribute(mesh.triangles.flatMap(t=>t.flatMap(i=>mesh.vertices[i])),3));
      g.center(); g.computeVertexNormals(); g.computeBoundingSphere();
      part.scale.setScalar(.98/g.boundingSphere.radius);
    }
    draw();
  };
}

export function openBracketMaker(layout){
  const existing=document.getElementById('bracketMaker');
  if(existing) return existing.openLayout(layout);
  const d=document.createElement('dialog');
  d.id='bracketMaker';
  d.setAttribute('aria-label','角碼生成器');
  const field=(name,label,value)=>`<label>${label}<input type="number" name="${name}" step="any" value="${value}"></label>`;
  d.innerHTML=`<header><strong>角碼生成器</strong><button data-act="close">關閉</button></header>
    <div class="bm-body"><section>
      <div class="bm-grid">${BRACKET_SHAPES.map(s=>`<button data-shape="${s.id}">${s.label}</button>`).join('')}</div>
      <div class="bm-angle">${field('angle','兩翼夾角（°）',90)}
      <div class="bm-grid">${[45,60,75,90,105,120,135].map(a=>`<button data-angle="${a}">${a}°</button>`).join('')}</div></div>
      ${field('gap','兩翼內距（mm）',20)}
      <div class="bm-grid">${field('along','沿接合線孔數',2)}${field('out','向外孔數',1)}
      ${field('wallMm','壁厚（mm）',3)}${field('holeMm','孔徑（mm）',3.2)}</div>
      <small>孔距 8 mm · 每方向 1～16 孔</small>
    </section><section><canvas aria-label="拖曳旋轉角碼"></canvas><small>拖曳旋轉預覽</small>
    <p role="status"></p><button data-act="stl">下載 STL</button></section></div>`;
  document.body.append(d);
  const get=s=>d.querySelector(s), download=get('[data-act=stl]');
  const render=preview(get('canvas'));
  let shape='l', result;
  function update(){
    const values=Object.fromEntries([...d.querySelectorAll('input')].map(i=>[i.name,i.valueAsNumber]));
    const angled=shape.startsWith('l');
    get('.bm-angle').hidden=!angled;
    get('[name=gap]').parentElement.hidden=shape!=='u';
    for(const b of d.querySelectorAll('[data-shape],[data-angle]'))
      b.setAttribute('aria-pressed',b.dataset.shape===shape||Number(b.dataset.angle)===values.angle);
    result=layout?mountedBracket(layout):makeBracket({shape,...values});
    download.disabled=!result.ok;
    const n=result.holes?.length, extra=result.extensionMm;
    get('p').textContent=result.ok?
      `螺絲、螺帽各 ${n} 顆${values.holeMm===3.2?'（M3）':'（請核對孔徑）'}。建議${shape==='corner'?'最大平面':shape==='l-rib'?'肋面':'接合線端面'}朝下列印。${extra?'為避讓 M3 五金，兩翼各加長 '+extra+' mm。':''}`:result.reason;
    if(layout&&!layout.facePrint&&result.ok) get('p').textContent='作品原孔位 · 修改參數可另製新件。螺絲、螺帽各 '+n+' 顆，接合線端面朝下。'+(extra?'M3 淨空不足，孔心需外移 '+extra+' mm。':'');
    render(result.mesh);
  }
  d.oninput=()=>{ layout=null; update(); };
  d.onclick=e=>{
    const {act,angle,shape:choice}=e.target.dataset;
    if(act==='close') return d.close();
    if(act==='stl'&&result.ok){
      const a=document.createElement('a');
      a.download=result.name;
      a.href=URL.createObjectURL(new Blob([meshToStl(result.mesh,result.name.slice(0,-4))],{type:'model/stl'}));
      a.click();
      setTimeout(()=>URL.revokeObjectURL(a.href),2000);
    }
    if(angle) get('[name=angle]').value=angle;
    if(choice) shape=choice;
    if(choice||angle) d.oninput();
  };
  d.openLayout=a=>{
    layout=a;
    shape='l';
    const defaults={angle:90+Number(a?.tiltDeg||0),along:a?.holesPerFlange??2,out:1,gap:20,wallMm:a?.wallMm??3,holeMm:a?.holeDiameterMm??3.2};
    for(const input of d.querySelectorAll('input')) input.value=defaults[input.name];
    update();
    d.showModal();
    d.scrollTop=0;
  };
  d.openLayout(layout);
}

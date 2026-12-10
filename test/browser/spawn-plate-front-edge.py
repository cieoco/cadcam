# python test/browser/spawn-plate-front-edge.py [URL] [Chrome executable] [artifact directory] [width]
import json
import math
import sys
import tempfile
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

URL = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:8000/blocks.html'
CHROME = sys.argv[2] if len(sys.argv) > 2 else None
ARTIFACTS = Path(sys.argv[3]) if len(sys.argv) > 3 else Path(tempfile.gettempdir()) / 'cadcam-front-edge'
HOST = 'Mod141'


def work(page):
    return page.evaluate('''async () => {
      const {S}=await import('./js/blocks/state.js');
      return JSON.parse(JSON.stringify({comps:S.comps,modules:S.modules,topo:S.topo,
          counter:S.counter,undo:S.undoStack,fabrication:S.fabrication}));
    }''')


def exercise(browser, width, height):
    phone = width == 390
    with browser.new_context(viewport={'width':width,'height':height}, has_touch=phone,
                             is_mobile=phone, reduced_motion='reduce') as ctx:
        ctx.add_init_script("localStorage.setItem('blocks.startGallerySeen','1')")
        page = ctx.new_page()
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.goto(URL)
        page.wait_for_function('window.blocks?.benchDebug')
        fixture = page.evaluate('''async () => {
          const {fourWheelChassisSnapshot}=await import('./js/blocks/four-wheel-chassis-example.js');
          return JSON.stringify(fourWheelChassisSnapshot());
        }''')
        ctx.add_init_script(f"localStorage.setItem('cadcam.blocks.autosave',{json.dumps(fixture)})")
        page.reload()
        page.wait_for_function('window.blocks?.benchDebug')

        def activate(locator):
            (locator.tap if phone else locator.click)()

        page.wait_for_function("async()=> (await import('./js/blocks/state.js')).S.modules.some(m=>m.id==='Mod141')")
        activate(page.locator('#modeBtnBench'))
        row = page.locator(f'.mate-tree-row[data-module={HOST}] .mate-tree-content')
        expect(row).to_contain_text('底板 2')
        activate(row)
        baseline = work(page)
        # Derive independent picks from the assembled material and actual camera.
        # The chassis front is local +Y; the instance is rotated 180° about Z.
        page.evaluate('''async () => {
          const {S}=await import('./js/blocks/state.js');
          const {faceCandidateModel}=await import('./js/blocks/face-candidate.js');
          const {applyMatrix4}=await import('./js/blocks3d/orthogonal-3d.js');
          const THREE=await import('./js/vendor/three.module.js');
          const {model}=faceCandidateModel({work:{comps:S.comps,modules:S.modules,
            topo:S.topo,fabrication:S.fabrication}});
          const host=S.modules.find(m=>m.id==='Mod141');
          const part=model.materialParts.find(p=>p.partId===host.designInstance.tokens.Blank137);
          const ring=part.geometry.outlines[0],t=part.geometry.thicknessMm;
          if(t!==3) throw Error('Expected the 3 mm upper deck');
          const y=Math.max(...ring.map(p=>p.y)),xMin=Math.min(...ring.map(p=>p.x));
          const ends=ring.filter(p=>Math.abs(p.y-y)<1e-6);
          const mid=ends.reduce((acc,p)=>acc+p.x,0)/ends.length;
          const corner=ring.filter(p=>p.x<xMin+2 && p.y>y-2)
            .sort((a,b)=>Math.abs(a.x-xMin-(y-a.y))-Math.abs(b.x-xMin-(y-b.y)))[0];
          const screw=model.materialParts.find(p=>p.partId==='connection:Mod1/peer:Blank137_141/head');
          const deck=(x,y,z)=>applyMatrix4(part.pose.matrix,{x,y,z});
          const side=model.materialParts.find(p=>p.partId==='Blank3');
          const world={neighbor:applyMatrix4(side.pose.matrix,{x:76,y:18,z:side.geometry.thicknessMm}),
            edge:deck(mid,y,t/2), top:deck(mid,y-3,t), corner:deck(corner.x,corner.y,t/2),
            screw:applyMatrix4(screw.pose.matrix,{x:1.7,y:0,z:screw.geometry.thicknessMm/2}),
            low:deck(mid,y,0),high:deck(mid,y,t)};
          window.frontEdgePixel=name=>{
            const c=document.querySelector('#view3d canvas'), r=c.getBoundingClientRect();
            if(name==='blank')return {x:r.x+r.width*.84,y:r.y+r.height*.18};
            const pose=blocks.benchDebug().cameraPose, camera=new THREE.PerspectiveCamera(45,r.width/r.height,1,20000);
            camera.up.set(0,0,1);camera.position.fromArray(pose.position);
            camera.lookAt(...pose.target);camera.updateMatrixWorld();
            const p=world[name],v=new THREE.Vector3(p.x,p.y,p.z).project(camera);
            return {x:r.x+(v.x+1)*r.width/2,y:r.y+(1-v.y)*r.height/2};
          };
        }''')
        panel = page.locator('#spawnPlatePanel')
        confirm = panel.get_by_role('button',name='確認建立',exact=True)
        canvas=page.locator('#view3d canvas')
        def open_pick():
            activate(page.locator('#benchSpawnPlate'))
            expect(panel).to_be_visible()
            views=page.locator('.view-presets')
            activate(views.locator('summary'))
            activate(views.locator('[data-view=iso]'))
            page.wait_for_timeout(550)
            assert work(page)==baseline

        def pick(name):
            p=page.evaluate('key=>frontEdgePixel(key)',name)
            print(width,name,p,flush=True)
            assert canvas.evaluate('(c,p)=>document.elementFromPoint(p.x,p.y)===c',p),p
            (page.touchscreen.tap if phone else page.mouse.click)(p['x'],p['y'])
            return p

        for name, face in [('top','top'),('corner',None),('blank',None),('neighbor',None),('screw',None),('edge','front')]:
            open_pick()
            if name=='edge':
                lo,hi=page.evaluate("['low','high'].map(frontEdgePixel)")
                print(f"{width}: 3 mm projects to {math.hypot(hi['x']-lo['x'],hi['y']-lo['y']):.2f} CSS px",flush=True)
                page.screenshot(path=ARTIFACTS/f'edge-{width}-before.png')
            pick(name)
            if face:
                expect(confirm).to_be_enabled()
            state=page.evaluate('blocks.benchDebug().placement')
            assert state.get('face')==face,(name,state,panel.inner_text())
            assert not panel.locator('details').evaluate('e=>e.open')
            assert work(page)==baseline
            if name!='edge':
                if face:
                    assert state['mode']=='parallel'
                else:
                    expect(confirm).to_be_hidden()
                activate(panel.get_by_role('button',name='取消'))
            else:
                assert state['ready'] and state['mode']=='upright' and state['hostId']==HOST
                assert state['partId']==next(m for m in baseline['modules'] if m['id']==HOST)['designInstance']['tokens']['Blank137']
                bounds=state['view']
                assert all(b and 0<=b['x0']<b['x1']<=b['W']+1 and 0<=b['y0']<b['y1']<=b['H']+1 for b in bounds.values())
                page.screenshot(path=ARTIFACTS/f'edge-{width}-upright.png')
                activate(confirm)
            expect(panel).to_be_hidden()

        after=work(page)
        ids={m['id'] for m in baseline['modules']}
        new,=[m for m in after['modules'] if m['id'] not in ids]
        assert new['mount']['to']['module']==HOST and new['placementPlane']=='xz'
        assert new['id'] in after['topo']['assemblyMembers']
        assert len(after['undo'])==len(baseline['undo'])+1
        undo=page.get_by_role('button',name='復原',exact=True) if phone else page.locator('#btnUndo')
        activate(undo)
        restored=work(page)
        for state in [restored,baseline]:
            assert state['topo'].pop('bodyJoint',True) is True
        assert restored==baseline
        assert not errors,errors
        print(f'PASS {width}×{height}: 3 mm front, top, corner, background, screw, confirm and undo.',flush=True)


ARTIFACTS.mkdir(parents=True,exist_ok=True)
with sync_playwright() as runtime:
    options={'executable_path':CHROME} if CHROME else {'channel':'chrome'}
    with runtime.chromium.launch(**options,args=['--enable-unsafe-swiftshader']) as browser:
        for w,h in ((1280,900),(390,844)):
            if len(sys.argv)<5 or int(sys.argv[4])==w:
                exercise(browser,w,h)

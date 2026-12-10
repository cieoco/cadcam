# Run with a local HTTP server, Python Playwright and Chrome.
# python test/browser/design-context-collision.py [URL] [Chrome executable] [artifact dir] [width]
import json
import math
import sys
import tempfile
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

URL = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:8000/blocks.html'
CHROME = sys.argv[2] if len(sys.argv) > 2 else None
ARTIFACTS = Path(sys.argv[3]) if len(sys.argv) > 3 else Path(tempfile.gettempdir()) / 'cadcam-p2-collision'
INSTANCE = 'Mod139'
SOURCE = 'Mod1'


def exercise(browser, width, height):
    phone = width == 390
    with browser.new_context(viewport={'width': width, 'height': height}, has_touch=phone,
                             is_mobile=phone, reduced_motion='reduce') as context:
        context.add_init_script("localStorage.setItem('blocks.startGallerySeen','1')")
        page = context.new_page()
        errors = []
        page.on('pageerror', lambda err: errors.append(str(err)))
        page.goto(URL)
        page.wait_for_function('()=>!!window.blocks?.benchDebug')
        def activate(locator):
            (locator.tap if phone else locator.click)()
        def command(name):
            menu = page.locator('[data-command-menu=project]')
            activate(menu.locator('summary'))
            activate(menu.locator(f'[data-command={name}]'))
        # Open a real editable project, leaving the solver and interference checker live.
        fixture = page.evaluate("""async () => {
          const {fourWheelChassisSnapshot}=await import('./js/blocks/four-wheel-chassis-example.js');
          const work=fourWheelChassisSnapshot();
          const {makeStandardBlank}=await import('./js/blocks/standard-blank.js');
          const {comp,params}=makeStandardBlank({kind:'plate',columns:3,rows:2,n:143,origin:{x:-38,y:23}});
          comp.moduleId='Mod143';
          for(const p of [comp.p1,comp.p2,comp.p3])p.type='fixed';
          work.comps.push(comp);Object.assign(work.params,params);
          work.modules.push({id:'Mod143',name:'干涉測試板',base:comp.p1.id,outputs:[],mount:null,placementPlane:'yz'});
          work.assemblyMembers.push('Mod143');work.counter=143;
          return work;
        }""")
        activate(page.locator('#modeBtnBench'))
        with page.expect_file_chooser() as chooser:
            command('open')
        chooser.value.set_files(dict(name='四輪雙層底盤-碰撞.json', mimeType='application/json',
                                     buffer=json.dumps(fixture, ensure_ascii=False).encode('utf8')))
        activate(page.locator('#modeBtnBench'))
        page.wait_for_function("""()=>blocks.benchDebug().live.material.report?.findings
          ?.some(f=>f.status==='fail' && f.partIds.includes('Blank3_139'))""", timeout=60000)
        material = page.evaluate('blocks.benchDebug().live.material.report')
        print(width,'material',[(f['partIds'],f['position']) for f in material['findings']],flush=True)
        actual = [f for f in material['findings'] if 'Blank3_139' in f['partIds']]
        assert len(actual)==1 and actual[0]['reason']=='material_penetration', actual
        hit = actual[0]
        views=page.locator('.view-presets')
        activate(views.locator('summary'))
        activate(views.locator('[data-view=front]'))
        canvas=page.locator('#view3d canvas')
        # The near side is the other occurrence. Orbit from front to the rear.
        rect=canvas.bounding_box()
        x=rect['x']+rect['width']*.78
        y=rect['y']+rect['height']*.36
        for _ in range(5):
            pose=page.evaluate('blocks.benchDebug().cameraPose')
            direction=[a-b for a,b in zip(pose['position'],pose['target'])]
            if direction[1]/math.hypot(*direction)>.88:
                break
            distance=rect['height']*.12
            if phone:
                session=context.new_cdp_session(page)
                session.send('Input.dispatchTouchEvent',dict(type='touchStart',touchPoints=[dict(x=x,y=y)]))
                for k in range(1,11):
                    session.send('Input.dispatchTouchEvent',dict(type='touchMove',touchPoints=[dict(x=x-distance*k/10,y=y)]))
                session.send('Input.dispatchTouchEvent',dict(type='touchEnd',touchPoints=[]))
                session.detach()
            else:
                page.mouse.move(x,y)
                page.mouse.down()
                page.mouse.move(x-distance,y,steps=10)
                page.mouse.up()
            page.wait_for_timeout(650)
        assert direction[1]/math.hypot(*direction)>.88, direction
        # The collision-row actions are real targets on the assembly UI.
        actions = page.locator('.collision-actions:visible').first
        if not actions.evaluate('el=>el.open'):
            activate(actions.locator('summary'))
        row = actions.locator(':scope > div').filter(has=page.get_by_role('button',name='修改「側板 2」',exact=True))
        expect(row).to_have_count(1)
        label = int(row.locator('p').inner_text().split('·')[0].strip())
        activate(row.get_by_role('button',name='定位這一處',exact=True))
        ring3 = page.locator(f'svg[aria-label="干涉位置"]:visible g[aria-label="干涉 {label}"]')
        expect(ring3.locator('circle').first).to_be_visible(timeout=10000)
        expect(ring3.locator('text')).to_have_text(str(label))
        # Reconstruct the screen position from the world contact and camera (CSS pixels).
        check = page.evaluate("""async ({point,label})=>{
          const T=await import('./js/vendor/three.module.js');
          const pose=blocks.benchDebug().cameraPose,canvas=document.querySelector('#view3d canvas');
          const r=canvas.getBoundingClientRect();
          const cam=new T.PerspectiveCamera(45,Math.round(r.width)/Math.round(r.height),1,20000);
          cam.up.set(0,0,1);cam.position.fromArray(pose.position);cam.lookAt(...pose.target);cam.updateMatrixWorld();
          const p=new T.Vector3(point.x,point.y,point.z).project(cam);
          const circle=document.querySelector(`#view3d svg[aria-label="干涉位置"] g[aria-label="干涉 ${label}"] circle`);
          const rect=circle.getBoundingClientRect();
          return [[r.left+(1+p.x)*r.width/2,r.top+(1-p.y)*r.height/2],
                  [rect.left+rect.width/2,rect.top+rect.height/2]];
        }""", dict(point=hit['position'],label=label))
        assert math.dist(*check)<1,check
        assert page.evaluate("p=>document.elementFromPoint(...p)?.tagName==='CANVAS'",check[1]),check
        page.screenshot(path=ARTIFACTS/f'p2-{width}-3d.png')

        # Use the board material's independently constructed inverse world matrix;
        # the 2D source has the same grid, with its own p1 origin and p1→p2 basis.
        target = page.evaluate("""async point=>{
          const {S}=await import('./js/blocks/state.js');
          const {faceCandidateModel}=await import('./js/blocks/face-candidate.js');
          const T=await import('./js/vendor/three.module.js');
          const {model}=faceCandidateModel({work:{comps:S.comps,modules:S.modules,topo:S.topo,fabrication:S.fabrication}});
          const part=model.materialParts.find(p=>p.partId==='Blank3_139');
          const v=new T.Vector3(point.x,point.y,point.z).applyMatrix4(new T.Matrix4().fromArray(part.pose.matrix).invert());
          const {p1:a,p2:b}=S.comps.find(c=>c.id==='Blank3');
          const theta=Math.atan2(b.y-a.y,b.x-a.x),c=Math.cos(theta),s=Math.sin(theta);
          return [a.x+v.x*c-v.y*s,a.y+v.x*s+v.y*c];
        }""",hit['position'])
        activate(row.get_by_role('button',name='修改「側板 2」',exact=True))
        expect(page.locator('#returnToAssembly')).to_be_visible()
        member=page.locator('#designContextMember')
        expect(member).to_have_value(INSTANCE)
        markers=page.locator('#designContextOverlay [data-design-context-collision]')
        expect(markers).to_have_count(1)
        expect(markers).to_have_attribute('data-design-context-collision',str(label))
        expect(markers.locator('xpath=following-sibling::*[1]')).to_have_text(str(label))
        projected = markers.evaluate("""async el=>{
          const {worldFromScreen}=await import('./js/blocks/view.js');
          const p=worldFromScreen(el.cx.baseVal.value,el.cy.baseVal.value);
          return [p.x,p.y];
        }""")
        assert math.dist(projected,target)<1e-5,(projected,target)
        page.screenshot(path=ARTIFACTS/f'p2-{width}-2d.png')
        member.select_option(SOURCE)
        expect(markers).to_have_count(0)
        member.select_option(INSTANCE)
        expect(markers).to_have_count(1)
        activate(page.locator('#returnToAssembly'))
        expect(ring3.locator('circle').first).to_be_visible(timeout=10000)
        expect(ring3.locator('text')).to_have_text(str(label))
        assert page.evaluate('blocks.benchDebug().selected')==INSTANCE
        if not actions.evaluate('el=>el.open'):
            activate(actions.locator('summary'))
        activate(row.get_by_role('button',name='修改「干涉測試板」',exact=True))
        expect(page.locator('#returnToAssembly')).to_be_visible()
        expect(markers).to_have_count(1)
        expect(markers).to_have_attribute('data-design-context-collision',str(label))
        expect(markers.locator('xpath=following-sibling::*[1]')).to_have_text(str(label))
        expect(page.locator('#designContextOverlay path')).to_have_count(0)
        page.screenshot(path=ARTIFACTS/f'p2-{width}-loose-2d.png')
        activate(page.locator('#returnToAssembly'))
        assert page.evaluate('blocks.benchDebug().selected')=='Mod143'
        command('save')
        with page.expect_download() as download:
            activate(page.locator('#saveNameSubmit'))
        download.value.save_as(ARTIFACTS/f'p2-{width}-collision.json')
        assert not errors, errors
        print(f'PASS {width}x{height} collision {label}: world={hit["position"]}, source={projected}, '
              f'3D error={math.dist(*check):.4f} px, 2D error={math.dist(projected,target):.8f} mm',flush=True)


ARTIFACTS.mkdir(parents=True,exist_ok=True)
with sync_playwright() as runtime:
    launch={'executable_path':CHROME} if CHROME else {'channel':'chrome'}
    with runtime.chromium.launch(**launch,args=['--enable-unsafe-swiftshader']) as browser:
        for w,h in ((1280,900),(390,844)):
            if len(sys.argv)<5 or int(sys.argv[4])==w:
                exercise(browser,w,h)

# Run after starting the local HTTP server. Requires Python Playwright and Chrome.
# python test/browser/spawn-plate-from-face.py [URL] [Chrome executable] [artifacts] [width]
import json
import sys
import tempfile
from pathlib import Path

from playwright.sync_api import expect, sync_playwright


URL = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:8000/blocks.html'
CHROME = sys.argv[2] if len(sys.argv) > 2 else None
ARTIFACTS = Path(sys.argv[3]) if len(sys.argv) > 3 else Path(tempfile.gettempdir()) / 'cadcam-spawn-plate'
ONLY_WIDTH = int(sys.argv[4]) if len(sys.argv) > 4 else None
HOST = 'Mod141'  # Upper deck of the four-wheel chassis.


def work(page):
    return page.evaluate('''async () => {
      const {S} = await import('./js/blocks/state.js');
      return {comps:S.comps, modules:S.modules, topo:S.topo, counter:S.counter,
              undo:S.undoStack, fabrication:S.fabrication};
    }''')


def assembly(page):
    return page.evaluate('blocks.benchDebug()')


def visible_parts(page, canvas, phase, width):
    view = assembly(page)['placement']['view']
    for name in ('member', 'target'):
        b = view[name]
        assert b and b['w'] > 8 and b['h'] > 6, (phase, name, b)
        assert -1 <= b['x0'] < b['x1'] <= b['W'] + 1, (phase, name, b)
        assert -1 <= b['y0'] < b['y1'] <= b['H'] + 1, (phase, name, b)
        count = canvas.evaluate('''(canvas, b) => {
          const {x,y}=canvas.getBoundingClientRect();
          const f=[.2,.5,.8];
          return f.flatMap(u=>f.map(v=>document.elementFromPoint(
            x+b.x0+u*b.w,y+b.y0+v*b.h)===canvas)).filter(Boolean).length;
        }''', b)
        assert count >= 5, (phase, name, count)
    inspector = page.locator('#benchPanel').bounding_box()
    for label in ('確認建立','取消'):
        control = page.locator('#spawnPlatePanel').get_by_role('button', name=label, exact=True).bounding_box()
        assert inspector['y'] - 1 <= control['y'] and control['y'] + control['height'] <= inspector['y'] + inspector['height'] + 1
    page.screenshot(path=ARTIFACTS / f'spawn-{width}-{phase}.png')


def exercise(browser, width, height):
    phone = width == 390
    options = dict(viewport=dict(width=width, height=height), has_touch=phone,
                   is_mobile=phone, reduced_motion='reduce')
    errors = []

    def setup(context):
        context.add_init_script("localStorage.setItem('blocks.startGallerySeen','1')")
        page = context.new_page()
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.set_default_timeout(10000)
        page.goto(URL)
        page.wait_for_function('window.blocks?.benchDebug')
        return page

    def activate(element):
        (element.tap if phone else element.click)()

    def command(page, name):
        menu = page.locator('[data-command-menu=project]')
        activate(menu.locator('summary'))
        activate(menu.locator(f'[data-command={name}]'))

    with browser.new_context(**options) as context:
        page = setup(context)
        page.evaluate('''async () => {
          const {fourWheelChassisSnapshot}=await import('./js/blocks/four-wheel-chassis-example.js');
          localStorage.setItem('cadcam.blocks.autosave',JSON.stringify(fourWheelChassisSnapshot()));
        }''')
        page.reload()
        page.wait_for_function('window.blocks?.benchDebug')
        activate(page.locator('#modeBtnBench'))
        canvas = page.locator('#view3d canvas')
        expect(canvas).to_be_visible()
        parent = page.locator(f'.mate-tree-row[data-module={HOST}] .mate-tree-content')
        expect(parent).to_contain_text('底板 2')
        activate(parent)
        baseline = work(page)
        panel = page.locator('#spawnPlatePanel')
        confirm = panel.get_by_role('button', name='確認建立', exact=True)
        columns = panel.locator('#spawnPlateColumns')
        rows = panel.locator('#spawnPlateRows')
        mode = panel.locator('#spawnPlateMode')
        align = panel.locator('#spawnPlateAlign')
        flip = panel.locator('#spawnPlateFlip')

        def start():
            if assembly(page)['selected'] != HOST:
                activate(parent)
            activate(page.locator('#benchSpawnPlate'))
            expect(panel).to_be_visible()
            assert assembly(page)['placement']['phase'] == 'pick'
            assert work(page) == baseline
            # Hit the upper deck with pointer/touch events on the live WebGL canvas.
            # Holes and screw heads are legitimate misses; try adjacent material.
            for u, v in ((.5,.28), (.43,.30), (.54,.24), (.48,.32), (.5,.5), (.46,.46), (.53,.43), (.44,.53), (.58,.47),
                         (.40,.47), (.55,.53), (.36,.5), (.48,.57), (.62,.52)):
                rect = canvas.bounding_box()
                x, y = rect['x'] + u*rect['width'], rect['y'] + v*rect['height']
                (page.touchscreen.tap if phone else page.mouse.click)(x, y)
                candidate = assembly(page)['placement']
                if candidate and candidate.get('ready'):
                    assert candidate['hostId'] == HOST
                    break
            else:
                page.screenshot(path=ARTIFACTS / f'spawn-{width}-pick-failed.png')
                raise AssertionError((candidate, panel.inner_text(), errors))
            expect(confirm).to_be_enabled()
            assert work(page) == baseline

        def number(field, value):
            field.fill(str(value))
            field.press('Tab')

        start()
        initial_face = assembly(page)['placement']['face']
        print(f'{width}: canvas selected {initial_face} on {HOST}',flush=True)
        expect(rows).to_have_value('6')
        count = int(columns.input_value())
        assert count >= 3
        activate(panel.locator('details summary'))
        activate(panel.locator('[data-spawn-face=front]').first)
        expect(mode).to_have_value('upright')
        assert assembly(page)['placement']['face'] == 'front'
        number(rows, 8)
        number(columns, count - 2)
        align.select_option('start')
        activate(flip)
        visible_parts(page, canvas, 'upright', width)
        assert work(page) == baseline
        activate(panel.locator('details summary'))
        activate(panel.locator('[data-spawn-face=top]').first)
        mode.select_option('parallel')
        expect(confirm).to_be_enabled()
        visible_parts(page,canvas,'parallel',width)
        activate(flip)
        expect(confirm).to_be_enabled()
        visible_parts(page, canvas, 'parallel-flipped', width)
        assert work(page) == baseline
        number(rows, 4096)
        expect(confirm).to_be_disabled()
        assert work(page) == baseline
        activate(panel.get_by_role('button', name='取消', exact=True))
        expect(panel).to_be_hidden()
        assert work(page) == baseline
        assert assembly(page)['selected'] == HOST

        start()
        page.keyboard.press('Escape')
        expect(panel).to_be_hidden()
        assert work(page) == baseline

        start()
        activate(page.locator('#modeBtnDesign'))
        expect(page.locator('#modeBtnDesign')).to_have_attribute('aria-selected', 'true')
        expect(panel).to_have_count(0)
        assert assembly(page)['placement'] is None
        assert work(page) == baseline
        activate(page.locator('#modeBtnBench'))
        expect(canvas).to_be_visible()
        expect(panel).to_have_count(0)
        assert assembly(page)['placement'] is None
        assert work(page) == baseline

        start()
        rename = "async name => {(await import('./js/blocks/state.js')).S.topo.projectName=name}"
        page.evaluate(rename,'預覽中的外部修改')
        activate(confirm)
        expect(panel).to_be_hidden()
        current = work(page)
        assert current['topo'].pop('projectName') == '預覽中的外部修改'
        current['topo']['projectName'] = baseline['topo']['projectName']
        assert current == baseline
        page.evaluate(rename,baseline['topo']['projectName'])

        def commit():
            start()
            mode.select_option('upright')
            number(rows, 7)
            align.select_option('end')
            activate(confirm)
            expect(panel).to_be_hidden()
            after = work(page)
            new = [m for m in after['modules'] if m['id'] not in baseline['topo']['assemblyMembers']]
            assert len(after['modules']) == len(baseline['modules']) + 1
            assert len(new) == 1
            m = new[0]
            assert after['topo']['assemblyMembers'] == [*baseline['topo']['assemblyMembers'], m['id']]
            board, = [c for c in after['comps'] if c.get('moduleId') == m['id']]
            assert board['standardBlank']['kind'] == 'plate'
            assert board['stock']['thicknessMm'] == after['fabrication']['cnc']['stockThicknessMm']
            assert after['topo']['params'][board['r1Param']] == 48
            assert m['mount']['to']['module'] == HOST
            face = m['mount']['face']['selection']
            assert face['faceRelations'] and not any(face.get(k) for k in ('brackets','fastener','pin'))
            assert len(after['undo']) == len(baseline['undo']) + 1
            assert assembly(page)['selected'] == m['id']
            return m, board

        member, board = commit()
        edit = page.get_by_role('button', name='編輯這張板（2D）', exact=True)
        fixing = page.get_by_role('button', name='接著選固定方式', exact=True)
        expect(edit).to_be_visible()
        activate(fixing)
        frame = page.frame_locator('iframe[title="選面與尺寸"]')
        expect(frame.locator('#fastenerKind')).to_be_visible()
        activate(frame.locator('#cancel'))
        undo = page.get_by_role('button',name='復原',exact=True) if phone else page.locator('#btnUndo')
        activate(undo)
        restored = work(page)
        # bodyJoint is a compiler-derived default; saved files omit it.
        restored_topo = dict(restored['topo'])
        before_topo = dict(baseline['topo'])
        assert restored_topo.pop('bodyJoint', True) == before_topo.pop('bodyJoint', True)
        assert dict(restored,topo=restored_topo) == dict(baseline,topo=before_topo)
        baseline = restored

        member, board = commit()
        activate(edit)
        expect(page.locator('#returnToAssembly')).to_be_visible()
        expect(page.locator('#designContextOverlay [stroke-dasharray]').first).to_be_visible()
        assert page.evaluate("async ()=>(await import('./js/blocks/state.js')).S.designFocus") == member['id']
        activate(page.locator('#returnToAssembly'))
        assert assembly(page)['selected'] == member['id']
        command(page, 'save')
        with page.expect_download() as downloading:
            activate(page.locator('#saveNameSubmit'))
        saved = ARTIFACTS / f'spawn-{width}.json'
        downloading.value.save_as(saved)
        stored = json.loads(saved.read_text(encoding='utf-8'))['project']
        assert member == next(m for m in stored['modules'] if m['id'] == member['id'])
        assert board == next(c for c in stored['comps'] if c['id'] == board['id'])
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1')

    with browser.new_context(**options) as context:
        page = setup(context)
        activate(page.locator('#modeBtnBench'))
        with page.expect_file_chooser() as chooser:
            command(page, 'open')
        chooser.value.set_files(saved)
        expect(page.locator(f'.mate-tree-row[data-module={member["id"]}]')).to_be_visible()
        reopened = work(page)
        assert reopened['topo']['assemblyMembers'] == stored['assemblyMembers']
        assert member == next(m for m in reopened['modules'] if m['id'] == member['id'])
        assert board == next(c for c in reopened['comps'] if c['id'] == board['id'])
        assert not errors, errors
    print(f'PASS {width}×{height} 選底板面、調整、切頁取消、確認、固定與2D入口、一次復原及存檔重開',flush=True)


ARTIFACTS.mkdir(parents=True, exist_ok=True)
with sync_playwright() as runtime:
    launch = dict(executable_path=CHROME) if CHROME else dict(channel='chrome')
    with runtime.chromium.launch(**launch, args=['--enable-unsafe-swiftshader']) as browser:
        for width, height in ((1280,900), (390,844)):
            if ONLY_WIDTH in (None,width):
                exercise(browser,width,height)

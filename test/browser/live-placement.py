# Run against a local HTTP server with Python Playwright and Google Chrome.
# python test/browser/live-placement.py [URL] [Chrome executable] [artifact directory] [width]
import json
import math
import sys
import tempfile
from pathlib import Path

from playwright.sync_api import expect, sync_playwright
from assembly_share import verify_share_reopen


URL = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:8000/blocks.html'
CHROME = sys.argv[2] if len(sys.argv) > 2 else None
ARTIFACTS = Path(sys.argv[3]) if len(sys.argv) > 3 else Path(tempfile.gettempdir()) / 'cadcam-live-placement'
ONLY_WIDTH = int(sys.argv[4]) if len(sys.argv) > 4 else None
SOURCE = 'Mod1'


def work(page):
    return page.evaluate('''async () => {
      const { S } = await import('./js/blocks/state.js');
      return JSON.parse(JSON.stringify({
        comps: S.comps, modules: S.modules, params: S.topo.params,
        members: S.topo.assemblyMembers, counter: S.counter, undo: S.undoStack,
        projectName: S.topo.projectName
      }));
    }''')


def placement(page):
    return page.evaluate('blocks.benchDebug().placement')


def view_state(page):
    return page.evaluate('''() => {
      const {selected, cameraPose} = blocks.benchDebug();
      return {selected, cameraPose};
    }''')


def visible_placement(page, canvas, width, plane, errors):
    page.screenshot(path=ARTIFACTS / f'placement-{width}-{plane}.png')
    projected = placement(page)['view']
    assert projected and projected['member'] and projected['target'], (projected, errors)
    for name in ('member', 'target'):
        bounds = projected[name]
        assert bounds['w'] > 8 and bounds['h'] > 8, (name, bounds)
        assert -1 <= bounds['x0'] < bounds['x1'] <= bounds['W'] + 1, (name, bounds)
        assert -1 <= bounds['y0'] < bounds['y1'] <= bounds['H'] + 1, (name, bounds)
        visible = canvas.evaluate('''(canvas, bounds) => {
          const {left, top} = canvas.getBoundingClientRect();
          const fractions = [.2, .5, .8];
          return fractions.flatMap(u => fractions.map(v => {
            const x = left + bounds.x0 + u * (bounds.x1 - bounds.x0);
            const y = top + bounds.y0 + v * (bounds.y1 - bounds.y0);
            const hit = document.elementFromPoint(x, y);
            return hit === canvas || !!hit?.closest('#view3d') &&
              !hit?.closest('#livePlacement, #benchPanel, .view-presets');
          })).filter(Boolean).length;
        }''', bounds)
        assert visible >= 5, (name, visible, bounds)
    return projected


def exercise(browser, width, height):
    phone = width == 390
    options = dict(viewport=dict(width=width, height=height), has_touch=phone,
                   is_mobile=phone, reduced_motion='reduce')
    errors = []

    def new_page(context):
        page = context.new_page()
        page.set_default_timeout(12000)
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.goto(URL)
        page.wait_for_function('window.blocks?.benchDebug')
        return page

    def activate(locator):
        (locator.tap if phone else locator.click)()

    def command(page, name):
        menu = page.locator('[data-command-menu=project]')
        activate(menu.locator('summary'))
        activate(menu.locator(f'[data-command={name}]'))

    def undo(page):
        if phone:
            activate(page.get_by_role('button', name='復原', exact=True))
        else:
            activate(page.locator('#btnUndo'))

    def new_occurrence(page, baseline):
        current = work(page)
        original_ids = {module['id'] for module in baseline['modules']}
        new = [module for module in current['modules'] if module['id'] not in original_ids]
        assert len(new) == 1, [module['id'] for module in new]
        member = new[0]
        assert member['designInstance']['sourceId'] == SOURCE
        assert member['mount'] is None
        assert current['members'] == [*baseline['members'], member['id']]
        assert current['modules'][:-1] == baseline['modules']
        assert current['comps'][:len(baseline['comps'])] == baseline['comps']
        return member

    with browser.new_context(**options) as context:
        page = new_page(context)
        fixture = page.evaluate('''async () => {
          const { fourWheelChassisSnapshot } = await import('./js/blocks/four-wheel-chassis-example.js');
          return JSON.stringify(fourWheelChassisSnapshot());
        }''')
        page.evaluate("(snapshot) => localStorage.setItem('cadcam.blocks.autosave', snapshot)", fixture)
        page.reload()
        page.wait_for_function('window.blocks?.benchDebug')
        activate(page.locator('#modeBtnBench'))
        canvas = page.locator('#view3d canvas')
        expect(canvas).to_be_visible()
        shelf = page.locator('#assemblyDesignShelf')
        source = shelf.locator(f'[data-design-source={SOURCE}]')
        expect(source).to_be_visible()
        baseline = work(page)
        panel = page.locator('#livePlacement')

        def start():
            activate(source)
            expect(panel).to_be_visible()
            expect(page.get_by_role('dialog', name='選擇放置平面')).to_have_count(0)
            assert work(page) == baseline

        def direction(plane):
            activate(panel.locator(f'[data-placement-plane={plane}]'))
            page.wait_for_function('(plane) => blocks.benchDebug().placement?.plane === plane', arg=plane)
            assert work(page) == baseline

        def drag_to(u, v):
            button, viewport = source.bounding_box(), canvas.bounding_box()
            start_x = button['x'] + button['width'] / 2
            start_y = button['y'] + button['height'] / 2
            end_x = viewport['x'] + viewport['width'] * u
            end_y = viewport['y'] + viewport['height'] * v
            if phone:
                session = context.new_cdp_session(page)
                try:
                    session.send('Input.dispatchTouchEvent', dict(
                        type='touchStart', touchPoints=[dict(x=start_x, y=start_y)]))
                    for step in range(1, 9):
                        session.send('Input.dispatchTouchEvent', dict(type='touchMove', touchPoints=[dict(
                            x=start_x + (end_x - start_x) * step / 8,
                            y=start_y + (end_y - start_y) * step / 8)]))
                    session.send('Input.dispatchTouchEvent', dict(type='touchEnd', touchPoints=[]))
                finally:
                    session.detach()
            else:
                page.mouse.move(start_x, start_y)
                page.mouse.down()
                page.mouse.move(end_x, end_y, steps=8)
                page.mouse.up()

        start()
        direction('xy')
        flat = visible_placement(page, canvas, width, 'xy', errors)
        direction('xz')
        upright = visible_placement(page, canvas, width, 'xz', errors)
        assert abs(flat['member']['w'] / flat['member']['h'] -
                   upright['member']['w'] / upright['member']['h']) > 0.05
        direction('yz')
        activate(panel.get_by_role('button', name='取消', exact=True))
        expect(panel).to_be_hidden()
        assert placement(page) is None
        assert work(page) == baseline

        start()
        direction('xz')
        activate(page.locator('#modeBtnDesign'))
        expect(page.locator('#modeBtnDesign')).to_have_attribute('aria-selected', 'true')
        expect(panel).to_have_count(0)
        assert placement(page) is None
        assert work(page) == baseline
        activate(page.locator('#modeBtnBench'))
        expect(source).to_be_visible()
        expect(panel).to_have_count(0)
        assert placement(page) is None
        assert work(page) == baseline

        # The fixture exposes the upper deck's broad face, then the side
        # plate's broad face and its thickness edge in three axis views.
        presets = page.locator('.view-presets')
        for preset, plane, part, u, v in (
            ('top', 'xy', 'Blank137_141', .50, .41 if phone else .45),
            ('front', 'xz', 'Blank3', .50, .41 if phone else .45),
            ('right', 'yz', 'Blank3', .30, .41 if phone else .45),
        ):
            activate(presets.locator('summary'))
            activate(presets.locator(f'[data-view={preset}]'))
            before_drag = view_state(page)
            drag_to(u, v)
            expect(panel).to_be_visible()
            candidate = placement(page)
            assert (candidate['plane'], candidate['view']['target']['partId']) == (plane, part), (preset, candidate)
            expect(panel.locator(f'[data-placement-plane={plane}]')).to_have_attribute('aria-pressed', 'true')
            assert work(page) == baseline
            page.keyboard.press('Escape')
            expect(panel).to_be_hidden()
            assert placement(page) is None
            assert work(page) == baseline
            restored = view_state(page)
            assert restored['selected'] == before_drag['selected']
            for key in ('position', 'target'):
                assert math.dist(restored['cameraPose'][key], before_drag['cameraPose'][key]) < .01

        start()
        set_name = '''async name => {
          const {S} = await import('./js/blocks/state.js');
          S.topo.projectName = name;
        }'''
        page.evaluate(set_name, '待放期間變動的作品名稱')
        activate(panel.get_by_role('button', name='確認放入', exact=True))
        expect(panel).to_be_hidden()
        assert work(page) == dict(baseline, projectName='待放期間變動的作品名稱')
        page.evaluate(set_name, baseline['projectName'])
        assert work(page) == baseline

        start()
        direction('xz')
        activate(panel.get_by_role('button', name='確認放入', exact=True))
        expect(panel).to_be_hidden()
        member = new_occurrence(page, baseline)
        assert member['placementPlane'] == 'xz'
        assert len(work(page)['undo']) == len(baseline['undo']) + 1
        undo(page)
        assert work(page) == baseline

        start()
        direction('yz')
        activate(panel.get_by_role('button', name='放入並開始接合', exact=True))
        expect(panel).to_be_hidden()
        member = new_occurrence(page, baseline)
        assert member['placementPlane'] == 'yz'
        assert len(work(page)['undo']) == len(baseline['undo']) + 1
        parallel = page.locator('#benchParallelPin')
        expect(parallel).to_be_focused()
        expect(page.locator('#benchFaceWizard')).to_be_visible()
        assert page.evaluate('blocks.benchDebug().selected') == member['id']
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1')
        verify_share_reopen(page)

        command(page, 'save')
        with page.expect_download() as download:
            activate(page.locator('#saveNameSubmit'))
        saved = ARTIFACTS / f'placement-{width}.json'
        download.value.save_as(saved)
        snapshot = json.loads(saved.read_text(encoding='utf-8'))['project']
        assert snapshot['assemblyMembers'] == work(page)['members']
        assert next(mod for mod in snapshot['modules'] if mod['id'] == member['id']) == member

    with browser.new_context(**options) as context:
        context.add_init_script("localStorage.setItem('blocks.startGallerySeen', '1')")
        page = new_page(context)
        activate(page.locator('#modeBtnBench'))
        with page.expect_file_chooser() as chooser:
            command(page, 'open')
        chooser.value.set_files(saved)
        row = page.locator(f'.mate-tree-row[data-module={member["id"]}]')
        expect(row).to_be_visible()
        reopened = work(page)
        assert reopened['members'] == snapshot['assemblyMembers']
        assert next(mod for mod in reopened['modules'] if mod['id'] == member['id']) == member
        assert not errors, errors
    print(f'PASS {width}×{height} 三面拖放推薦、待放切換方向、切頁取消、確認、一次復原、接合、分享與保存重開', flush=True)


ARTIFACTS.mkdir(parents=True, exist_ok=True)
with sync_playwright() as runtime:
    launch = dict(executable_path=CHROME) if CHROME else dict(channel='chrome')
    with runtime.chromium.launch(**launch, args=['--enable-unsafe-swiftshader']) as browser:
        for width, height in ((1280, 900), (390, 844)):
            if ONLY_WIDTH is None or ONLY_WIDTH == width:
                exercise(browser, width, height)

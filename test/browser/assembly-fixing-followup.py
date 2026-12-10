# P1 assembly flow through blocks.html. Install Python Playwright before running.
# python test/browser/assembly-fixing-followup.py [URL] [Chrome executable] [width]
import json
import sys

from playwright.sync_api import TimeoutError, expect, sync_playwright

from assembly_share import verify_share_reopen


URL = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:8000/blocks.html'
CHROME = sys.argv[2] if len(sys.argv) > 2 else None
ONLY_WIDTH = int(sys.argv[3]) if len(sys.argv) > 3 else None
CARD_HEADING = '位置已鎖定，要設定固定方式嗎？'


def point(name, x, y):
    return dict(id=name, type='fixed', x=x, y=y)


def fixture():
    host = dict(type='bar', id='HostBar', moduleId='Host', name='承接桿',
                p1=point('H0', -60, 0), p2=point('H1', 60, 0), lenParam='L',
                stock=dict(widthMm=60, thicknessMm=3, material='plywood'))
    child_parts = [dict(type='anchor', id=f'Anchor{i}', moduleId='Child',
                        p1=point(f'C{i}', x, y))
                   for i, (x, y) in enumerate([(-40, 100), (40, 100), (0, 140)])]
    return dict(kind='blocks', v=1, counter=10, params={'L': 120},
                comps=[host, *child_parts], modules=[
                    dict(id='Host', name='承接設計', base='H0', mount=None,
                         faceParts=dict(part='HostBar', face='top'),
                         outputs=[dict(id='plate', name='承接桿', at='H0',
                                       body=dict(kind='bar', id='HostBar'))]),
                    dict(id='Child', name='安裝設計', base='C0', mount=None, outputs=[],
                         faceParts=dict(part='frame', face='back')),
                ])


def state(page):
    return page.evaluate('''async () => {
      const {S} = await import('./js/blocks/state.js');
      return { undo: S.undoStack.length, mount: S.modules.find(m => m.id === 'Child').mount,
               snapshot: JSON.stringify([S.comps, S.modules, S.topo.params]) };
    }''')


def exercise(browser, width, height, fastener):
    phone = width == 390
    context = browser.new_context(viewport=dict(width=width, height=height),
                                  has_touch=phone, is_mobile=phone)
    page = context.new_page()
    errors = []
    page.on('dialog', lambda dialog: dialog.accept())
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.on('response', lambda response: errors.append(f'{response.status} {response.url}')
            if response.status >= 400 and not response.url.endswith('/favicon.ico') else None)
    # Set up the fixture at the same origin before starting the application.
    page.route(URL, lambda route: route.fulfill(content_type='text/html', body='<!doctype html>'), times=1)
    page.goto(URL)
    work = page.evaluate('''async ({work, fastener}) => {
      if (fastener === 'tab-nut') {
        const {tabNutSnapshot} = await import('./js/blocks/tab-nut-example.js');
        const sample = structuredClone(tabNutSnapshot);
        sample.modules[1].mount = null;
        sample.modules[1].name = work.modules[1].name;
        return sample;
      }
      if (fastener === 'pin') {
        const {makeStandardBlank} = await import('./js/blocks/standard-blank.js');
        work.params = {};
        work.comps = work.modules.map((module, i) => {
          const {comp, params} = makeStandardBlank({kind:'plate', columns:8, rows:5, n:i+1, origin:{x:160*i,y:0}});
          comp.moduleId = module.id;
          for (const p of [comp.p1, comp.p2, comp.p3]) p.type = 'fixed';
          module.base = comp.p1.id;
          module.faceParts = {part:comp.id,face:'top'};
          module.outputs = [{id:'plate',at:module.base,body:{kind:'triangle',id:comp.id}}];
          Object.assign(work.params, params);
          return comp;
        });
      }
      return work;
    }''', dict(work=fixture(), fastener=fastener))
    context.add_init_script(f"localStorage.setItem('cadcam.blocks.autosave', {json.dumps(json.dumps(work))})")
    page.reload()
    try:
        page.wait_for_function('window.blocks && blocks.benchDebug')
    except TimeoutError as error:
        error.add_note(f'Browser startup errors: {errors}')
        raise

    def activate(locator):
        (locator.tap if phone else locator.click)(timeout=7500)

    def undo():
        activate(page.get_by_role('button', name='復原', exact=True) if phone else page.locator('#btnUndo'))

    activate(page.locator('#modeBtnBench'))
    activate(page.locator('#benchList').get_by_text('安裝設計', exact=True))
    before = state(page)
    assert before['mount'] is None
    panel = page.locator('#benchPanel')
    card = panel.get_by_text(CARD_HEADING, exact=True)
    frame = page.frame_locator('iframe[title="選面與尺寸"]')
    if fastener == 'pin':
        activate(page.locator('#benchParallelPin'))
        overlay = page.locator('svg[aria-label="平行組立選孔"]')
        for fill in ('#139b82', '#3c93d0'):
            marker = overlay.locator(f'circle[fill="{fill}"]').first
            expect(marker).to_be_attached()
            xy = marker.evaluate('e => {const r=e.ownerSVGElement.getBoundingClientRect(); return [r.left + +e.getAttribute("cx"), r.top + +e.getAttribute("cy")]}')
            (page.touchscreen.tap if phone else page.mouse.click)(*xy)
            options = panel.get_by_role('button', name='安裝設計' if fill == '#139b82' else '承接設計')
            if options.count():
                activate(options.first)
        locked = panel.get_by_role('checkbox', name='鎖固插銷')
        activate(locked)
        assert state(page) == before
        activate(panel.get_by_role('button', name='放入插銷'))
        expect(overlay).to_have_count(0)
        mounted = state(page)
        assert mounted['mount']['face']['selection']['pin']['locked']
        assert mounted['undo'] == before['undo'] + 1
        expect(card).to_have_count(0)
        verify_share_reopen(page, visible_parts=['connection:Child/pin'])
        assert state(page) == mounted
    else:
        def position():
            activate(page.locator('#benchFaceWizard'))
            controls = frame.locator('#faceRelationControls')
            activate(controls.locator('button[data-kind=mate]'))
            activate(controls.locator('summary'))
            activate(controls.get_by_role('button', name='上面', exact=True))
            activate(controls.get_by_role('button', name='後面', exact=True))
            expect(frame.locator('#next')).to_contain_text('確認定位')
            assert state(page) == before
            activate(frame.locator('#next'))
            expect(card).to_be_visible()
            positioned = state(page)
            face = positioned['mount']['face']
            assert positioned['undo'] == before['undo'] + 1
            assert abs(face['rotation'][2][2]) < 1e-6
            assert not any(face['selection'].get(key) for key in ('brackets', 'fastener', 'pin'))
            return positioned

        fixing_label = '雙榫＋M3（3 mm 板試作）' if fastener == 'tab-nut' else '金屬角碼'
        fixing = panel.get_by_role('button', name=fixing_label, exact=True)
        positioned = position()
        activate(fixing)
        expect(frame.locator('#next')).to_contain_text('確認固定方式')
        expect(frame.locator('#fastenerKind')).to_have_value(fastener)
        assert state(page) == positioned
        activate(frame.locator('#cancel'))
        expect(page.locator('iframe[title="選面與尺寸"]')).to_have_count(0)
        assert state(page) == positioned

        undo()
        assert state(page) == before
        positioned = position()
        face = positioned['mount']['face']
        activate(fixing)
        expect(frame.locator('#next')).to_be_enabled()
        activate(frame.locator('#next'))
        expect(page.locator('iframe[title="選面與尺寸"]')).to_have_count(0)
        fixed = state(page)
        assert fixed['undo'] == positioned['undo'] + 1
        selection = fixed['mount']['face']['selection']
        if fastener == 'tab-nut':
            assert selection['fastener']['kind'] == 'tab-nut-m3'
            assert selection['fastener']['contactMode'] == 'actual'
        else:
            assert selection['brackets']['enabled']
        assert fixed['mount']['face']['rotation'] == face['rotation']
        assert fixed['mount']['face']['translation'] == face['translation']
        if fastener == 'tab-nut':
            verify_share_reopen(page)
            assert state(page) == fixed
        for expected in (positioned, before):
            undo()
            assert state(page) == expected

        positioned = position()
        activate(panel.get_by_role('button', name='先只定位就好', exact=True))
        expect(card).to_have_count(0)
        assert state(page) == positioned
        if fastener == 'tab-nut':
            undo()
            assert state(page) == before
            positioned = position()
            activate(fixing)
            expect(frame.locator('#next')).to_be_enabled()
            assert state(page) == positioned
            activate(page.locator('#modeBtnDesign'))
            expect(page.locator('iframe[title="選面與尺寸"]')).to_have_count(0)
            assert state(page) == positioned
            activate(page.locator('#modeBtnBench'))
            expect(page.locator('#modeBtnBench')).to_have_attribute('aria-selected', 'true')
            expect(card).to_have_count(0)
            assert state(page) == positioned

    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1')
    assert not errors, errors
    result = 'parallel pin, share/reopen' if fastener == 'pin' else f'position, cancel, fix ({fastener}), undo twice, position only'
    if fastener == 'tab-nut':
        result += ', share/reopen, discard preview on mode switch'
    print(f'PASS {width}×{height} {result}', flush=True)
    context.close()


with sync_playwright() as runtime:
    browser = runtime.chromium.launch(executable_path=CHROME, args=['--enable-unsafe-swiftshader'])
    for width, height in ((1280, 900), (390, 844)):
        if ONLY_WIDTH and ONLY_WIDTH != width:
            continue
        for fastener in ('bracket', 'pin', 'tab-nut'):
            exercise(browser, width, height, fastener)
    browser.close()

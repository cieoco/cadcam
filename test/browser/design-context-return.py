# Run against a local HTTP server with Python Playwright and Chromium.
# python test/browser/design-context-return.py [URL] [Chrome executable] [width]
import json
import math
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright
from assembly_share import verify_share_reopen


URL = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:8000/blocks.html'
CHROME = sys.argv[2] if len(sys.argv) > 2 else None
ONLY_WIDTH = int(sys.argv[3]) if len(sys.argv) > 3 else None
SOURCE = 'Mod1'
INSTANCE = 'Mod139'
SIDE_HOLE = 'Blank3_H80_24'


def bench(page):
    return page.evaluate('blocks.benchDebug()')


def work(page):
    return page.evaluate('''async () => {
      const {S} = await import('./js/blocks/state.js');
      return {focus:S.designFocus, undo:S.undoStack.length, comps:S.comps,
              modules:S.modules, params:S.topo.params};
    }''')


def drag(page, canvas, phone, fraction):
    box = canvas.bounding_box()
    x = box['x'] + box['width'] * 0.75
    y = box['y'] + box['height'] * 0.4
    distance = box['height'] * fraction
    if phone:
        session = page.context.new_cdp_session(page)
        session.send('Input.dispatchTouchEvent', dict(type='touchStart', touchPoints=[dict(x=x, y=y)]))
        for step in range(1, 13):
            session.send('Input.dispatchTouchEvent', dict(
                type='touchMove', touchPoints=[dict(x=x - distance * step / 12, y=y)]))
        session.send('Input.dispatchTouchEvent', dict(type='touchEnd', touchPoints=[]))
        session.detach()
    else:
        page.mouse.move(x, y)
        page.mouse.down()
        page.mouse.move(x - distance, y, steps=12)
        page.mouse.up()


def orientation(pose):
    vector = [position - target for position, target in zip(pose['position'], pose['target'])]
    magnitude = math.hypot(*vector)
    return [value / magnitude for value in vector]


def pick_board(page, phone):
    board = page.locator('[data-pick-component=Blank3]').first
    if not phone:
        board.click()
        return
    session = page.context.new_cdp_session(page)
    try:
        # Dense 8 mm grid holes have large touch targets. Pinch in until the
        # material between holes is targetable, then tap the material itself.
        for attempt in range(3):
            point = board.evaluate('''board => {
              const r = board.getBoundingClientRect();
              for (let y = Math.max(0, r.top); y < Math.min(innerHeight, r.bottom); y += 3) {
                for (let x = Math.max(0, r.left); x < Math.min(innerWidth, r.right); x += 3) {
                  if (document.elementFromPoint(x, y) === board) return [x, y];
                }
              }
              return null;
            }''')
            if point:
                page.touchscreen.tap(*point)
                return
            if attempt == 2:
                break
            box = board.bounding_box()
            x, y = box['x'] + box['width'] / 2, box['y'] + box['height'] / 2
            session.send('Input.dispatchTouchEvent', dict(
                type='touchStart', touchPoints=[dict(id=i, x=x + sign * 16, y=y)
                                                for i, sign in enumerate((-1, 1))]))
            for distance in range(20, 65, 4):
                session.send('Input.dispatchTouchEvent', dict(
                    type='touchMove', touchPoints=[dict(id=i, x=x + sign * distance, y=y)
                                                   for i, sign in enumerate((-1, 1))]))
            session.send('Input.dispatchTouchEvent', dict(type='touchEnd', touchPoints=[]))
    finally:
        session.detach()
    raise AssertionError('Could not find a tappable point on the side plate')


def probe_snap(page, phone):
    # Begin a link and place only the first point. Offset the click from the
    # design hole center so this exercises nearest-point snapping.
    page.evaluate('blocks.startDrawLink()')
    hole = page.locator(f'[data-id="{SIDE_HOLE}"]:not([data-node-hit])')
    point = hole.evaluate('''hole => {
      const center = new DOMPoint(+hole.getAttribute('cx'), +hole.getAttribute('cy'));
      const p = center.matrixTransform(hole.getScreenCTM());
      return [p.x + 2, p.y];
    }''')
    (page.touchscreen.tap if phone else page.mouse.click)(*point)
    result = page.evaluate('''async () => {
      const {S} = await import('./js/blocks/state.js');
      return [S.drawStartNodeId, S.drawStart];
    }''')
    page.evaluate('blocks.startDrawLink()')
    assert result[0] == SIDE_HOLE and result[1], result
    return result


def download_side_plate(page, phone, activate, format):
    fabrication = page.locator('#fabricationDialog')
    if phone:
        project = page.locator('.mobile-panel-section[data-panel=project]')
        if not project.is_visible():
            activate(page.locator('.mobile-tab[data-tab=project]'))
    else:
        project = page.locator('[data-command-menu=project]')
        activate(project.locator('summary').first)
    activate(project.locator('[data-fold=out] > summary'))
    activate(project.locator('[data-command=fabrication]'))
    activate(fabrication.get_by_role('button', name=f'匯出 {format}', exact=True))
    dialog = page.get_by_role('dialog', name='匯出範圍與零件清單')
    dialog.get_by_label('匯出範圍', exact=True).select_option('selected')
    dialog.get_by_label('選擇匯出的零件').select_option('Blank3')
    files = dialog.get_by_role('group', name='選擇輸出板件').get_by_role('checkbox')
    expect(files).to_have_count(1)
    expect(files).to_be_checked()
    with page.expect_download() as download:
        activate(dialog.get_by_role('button', name='確認下載', exact=True))
    file = download.value
    payload = Path(file.path()).read_bytes()
    assert file.suggested_filename.lower().endswith('.' + format.lower())
    assert (b'<svg' if format == 'SVG' else b'ENTITIES') in payload
    activate(dialog.get_by_role('button', name='完成', exact=True))
    activate(fabrication.get_by_role('button', name='完成', exact=True))
    return file.suggested_filename, payload


def exercise(browser, width, height):
    phone = width == 390
    context = browser.new_context(viewport=dict(width=width, height=height),
                                  has_touch=phone, is_mobile=phone,
                                  reduced_motion='reduce')
    page = context.new_page()
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.goto(URL)
    snapshot = page.evaluate('''async () => {
      const {fourWheelChassisSnapshot} = await import('./js/blocks/four-wheel-chassis-example.js');
      return JSON.stringify(fourWheelChassisSnapshot());
    }''')
    context.add_init_script(f"localStorage.setItem('cadcam.blocks.autosave', {json.dumps(snapshot)})")
    page.reload()
    try:
        page.wait_for_function('window.blocks?.benchDebug', timeout=60000)
    except Exception as error:
        raise AssertionError(errors) from error

    def activate(locator):
        (locator.tap if phone else locator.click)()

    activate(page.locator('#modeBtnBench'))
    canvas = page.locator('#view3d canvas')
    expect(canvas).to_be_visible()
    views = page.locator('.view-presets')
    activate(views.locator('summary'))
    activate(views.locator('[data-view=front]'))
    front = orientation(bench(page)['cameraPose'])
    front_axis = max(range(3), key=lambda axis: abs(front[axis]))
    front_sign = 1 if front[front_axis] > 0 else -1
    # Orbit away from the front using the same gesture the student uses.
    for _ in range(3):
        drag(page, canvas, phone, 0.24)
        page.wait_for_timeout(700)
        if front_sign * orientation(bench(page)['cameraPose'])[front_axis] < -0.4:
            break
    assert front_sign * orientation(bench(page)['cameraPose'])[front_axis] < -0.4, bench(page)['cameraPose']

    row = page.locator(f'.mate-tree-row[data-module="{INSTANCE}"] .mate-tree-content')
    expect(row).to_contain_text('側板 2')
    activate(row)
    assert bench(page)['selected'] == INSTANCE
    baseline = work(page)
    edit = page.locator('#mateEdit')
    edit.evaluate('button => button.addEventListener("click", () => { window.testEntryPose = blocks.benchDebug().cameraPose; }, {capture:true, once:true})')
    activate(edit)
    pose = page.evaluate('window.testEntryPose')
    return_button = page.locator('#returnToAssembly')
    expect(return_button).to_be_visible()
    member = page.locator('#designContextMember')
    expect(member.locator('option:checked')).to_contain_text('側板 2')
    assert work(page) == dict(baseline, focus=SOURCE)
    overlay = page.locator('#designContextOverlay')
    expect(overlay.locator('[stroke-dasharray]').first).to_be_visible()
    assert overlay.evaluate('e => [e, ...e.querySelectorAll("*")].every(n => getComputedStyle(n).pointerEvents === "none")')
    svg = page.locator('svg').filter(has=overlay)
    view_box = svg.get_attribute('viewBox')
    visibility = page.locator('#designContextVisible')
    snap_on = probe_snap(page, phone)
    activate(visibility)
    expect(overlay.locator('[stroke-dasharray]').first).to_be_hidden()
    assert probe_snap(page, phone) == snap_on
    assert work(page) == dict(baseline, focus=SOURCE)
    activate(visibility)
    expect(overlay.locator('[stroke-dasharray]').first).to_be_visible()
    assert svg.get_attribute('viewBox') == view_box
    paths = overlay.locator('path')
    instance_projection = paths.evaluate_all('paths => paths.map(path => path.getAttribute("d"))')
    member.select_option(SOURCE)
    assert paths.evaluate_all('paths => paths.map(path => path.getAttribute("d"))') != instance_projection
    member.select_option(INSTANCE)
    assert paths.evaluate_all('paths => paths.map(path => path.getAttribute("d"))') == instance_projection

    pick_board(page, phone)
    exported = {fmt: download_side_plate(page, phone, activate, fmt) for fmt in ('SVG', 'DXF')}
    activate(visibility)
    expect(overlay.locator('[stroke-dasharray]').first).to_be_hidden()
    assert {fmt: download_side_plate(page, phone, activate, fmt) for fmt in exported} == exported
    activate(visibility)
    expect(overlay.locator('[stroke-dasharray]').first).to_be_visible()
    assert work(page) == dict(baseline, focus=SOURCE)

    more = page.locator('#memberMore summary')
    if phone and not more.is_visible():
        activate(page.locator('.mobile-tab[data-tab=edit]'))
    activate(more)
    length = page.locator('[data-blank-edit=g]')
    expect(length).to_have_value('20')
    dialogs = []

    def confirm(dialog):
        dialogs.append(dialog.message)
        dialog.accept()

    page.on('dialog', confirm)
    length.fill('21')
    length.press('Tab')
    updated = work(page)
    assert updated['undo'] == baseline['undo'] + 1, (baseline['undo'], updated['undo'], dialogs)
    assert updated['params']['Blank3.G'] == updated['params']['Blank3.G_139'] == 160
    for before, after in zip(baseline['modules'], updated['modules']):
        if before.get('mount'):
            assert after['mount']['to'] == before['mount']['to']
            old_selection = before['mount']['face']['selection']
            new_selection = after['mount']['face']['selection']
            for kind in ('pin', 'brackets', 'fastener'):
                assert bool(old_selection.get(kind)) == bool(new_selection.get(kind))

    checks = bench(page)['live']['checks']
    activate(return_button)
    expect(canvas).to_be_visible()
    expect(return_button).to_be_hidden()
    page.wait_for_function('(checks) => blocks.benchDebug().live.checks > checks', arg=checks)
    page.wait_for_timeout(400)
    settled = bench(page)
    assert settled['selected'] == INSTANCE
    for key in ('position', 'target'):
        assert math.dist(pose[key], settled['cameraPose'][key]) < 1e-5, (pose, settled['cameraPose'])
    # The original top-level mode switch must restore the same session too.
    activate(page.locator('#mateEdit'))
    expect(return_button).to_be_visible()
    activate(page.locator('#modeBtnBench'))
    expect(canvas).to_be_visible()
    page.wait_for_function('() => blocks.benchDebug().live.checks > 0')
    page.wait_for_timeout(400)
    settled = bench(page)
    assert settled['selected'] == INSTANCE
    for key in ('position', 'target'):
        assert math.dist(pose[key], settled['cameraPose'][key]) < 1e-5, (pose, settled['cameraPose'])
    expect(return_button).to_be_hidden()
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1')
    assert not errors, errors
    verify_share_reopen(page)
    print(f'PASS {width}×{height} 側板 2 淡影開關前後吸附目標與 SVG／DXF 相同，返回原組立視角', flush=True)
    context.close()


with sync_playwright() as runtime:
    browser = runtime.chromium.launch(executable_path=CHROME, args=['--enable-unsafe-swiftshader'])
    for width, height in ((1280, 900), (390, 844)):
        if ONLY_WIDTH is None or ONLY_WIDTH == width:
            exercise(browser, width, height)
    browser.close()

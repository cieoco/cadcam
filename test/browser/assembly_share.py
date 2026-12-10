"""Exercise the project's Share command in an isolated test browser."""
import base64
import json
from urllib.parse import urlsplit


def share_url(page, *, use_menu=True):
    # Capture the browser clipboard write without touching the system clipboard.
    page.evaluate("""() => {
        window.copiedProjectUrl = null;
        Object.defineProperty(navigator.clipboard, 'writeText', {configurable: true,
            value: async url => { window.copiedProjectUrl = url; }});
    }""")
    if use_menu:
        menu = page.locator('[data-command-menu=project]')
        if menu.is_visible():
            if menu.get_attribute('open') is None:
                menu.locator('summary').click()
        else:
            menu = page.locator('.mobile-panel-section[data-panel=project]')
            if not menu.is_visible():
                page.locator('.mobile-tab[data-tab=project]').tap()
        menu.locator('[data-command=share]').click()
    else:
        page.evaluate('blocks.share()')
    page.wait_for_function("() => window.copiedProjectUrl?.includes('#m=')")
    return page.evaluate('window.copiedProjectUrl')


def project(url):
    data = urlsplit(url).fragment[2:]
    decoded = json.loads(base64.urlsafe_b64decode(data + '=' * (-len(data) % 4)))
    return decoded.get('project', decoded)


def verify_share_reopen(page, visible_parts=()):
    url = share_url(page)
    expected = project(url)
    phone = page.evaluate('navigator.maxTouchPoints > 0')
    with page.context.browser.new_context(viewport=page.viewport_size, has_touch=phone, is_mobile=phone) as fresh:
        reopened = fresh.new_page()
        reopened.goto(url)
        reopened.wait_for_function("""async ids => {
          const {S} = await import('./js/blocks/state.js');
          return ids.every(id => S.modules.some(m => m.id === id));
        }""", arg=[m['id'] for m in expected['modules']])
        actual = project(share_url(reopened, use_menu=False))
        assert actual.keys() == expected.keys()
        for key, value in expected.items():
            assert actual[key] == value, f'Sharing changed project field {key}'
        if visible_parts:
            reopened.locator('#modeBtnBench').click()
            reopened.wait_for_function("""ids =>
                ids.every(id => blocks.benchDebug().visiblePartIds.includes(id))
            """, arg=list(visible_parts))

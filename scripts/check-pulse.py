"""Exercise a local production build with an isolated fixture DB and a test-only PIN."""
import os
import shutil
from playwright.sync_api import sync_playwright, expect

base = 'http://localhost:' + str(int(os.environ.get('PULSE_TEST_PORT', '3472')))
pin = os.environ['PULSE_TEST_PIN']

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=shutil.which('chromium'))
    context = browser.new_context(viewport={'width':390,'height':850}, reduced_motion='reduce')
    page = context.new_page()
    page.set_default_timeout(25000)
    errors = []
    def virtual_passkey():
        client=context.new_cdp_session(page)
        client.send('WebAuthn.enable')
        client.send('WebAuthn.addVirtualAuthenticator', {'options': {
            'protocol':'ctap2','transport':'internal','hasResidentKey':True,
            'hasUserVerification':True,'isUserVerified':True,'automaticPresenceSimulation':True,
        }})
        return client
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('response',lambda r: print(r.status, r.url.split('?')[0],flush=True) if r.status>=400 else None)
    page.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base+'/') else r.abort())
    page.goto(base+'/',wait_until='domcontentloaded')
    page.wait_for_url(base+'/pulse')
    expect(page.get_by_role('navigation').get_by_role('link')).to_have_count(3)
    assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
    # Use fixture quotes to exercise the heatmap and market view without broker credentials.
    quote = {'symbol':'SAMPLE','price':110,'change':10,'changePercent':10,'weightPercent':100}
    live = {'marketStatus':'OPEN','advances':1,'declines':0,'holdings':[quote]}
    market = {'name':'Test index','value':500,'change':0,'changePercent':0,'advancing':1,
              'declining':0,'unchanged':0,'sectors':[{'name':'Energy','count':1,'meanPercent':10}],
              'constituents':[{'symbol':'SAMPLE','name':'Sample','lastPrice':110,'change':10,'changePercent':10}]}
    page.route('**/api/pulse/live', lambda r:r.fulfill(json=live))
    page.route('**/api/pulse/market', lambda r:r.fulfill(json=market))
    for path, heading in [('/pulse','Allocation'),('/pulse/market','Sectors · Average change'),
                          ('/pulse/dashboard','Performance · Base 100')]:
        page.goto(base+path, wait_until='domcontentloaded')
        expect(page.get_by_role('heading',name=heading,exact=True)).to_be_visible()
        expect(page.locator('tbody')).to_contain_text('SAMPLE')
        for width in [320, 390, 1440]:
            page.set_viewport_size({'width':width,'height':850})
            page.wait_for_function('document.documentElement.scrollWidth <= innerWidth')
        assert '₹' not in page.locator('main').inner_text()
    page.set_viewport_size({'width':390,'height':850})
    page.unroute('**/api/pulse/live')
    page.unroute('**/api/pulse/market')
    # A failed live feed must not take down the historical data or require a reload.
    page.route('**/api/pulse/live', lambda r:r.fulfill(status=503))
    page.reload(wait_until='domcontentloaded')
    chart = page.get_by_role('heading',name='Performance · Base 100',exact=True)
    expect(chart).to_be_visible()
    expect(page.get_by_text('Market data unavailable.')).to_be_visible()
    page.unroute('**/api/pulse/live')
    page.route('**/api/pulse/live', lambda r:r.fulfill(json=live))
    page.get_by_role('button',name='Retry').click()
    expect(page.locator('tbody')).to_contain_text('SAMPLE')
    expect(chart).to_be_visible()
    page.unroute('**/api/pulse/live')
    print('Dashboard quote outage and recovery passed',flush=True)
    print('Pulse layouts, quotes and performance passed', flush=True)
    api=context.request
    for path in ['/api/portfolio/sparkline','/api/stream/authorize','/api/stream/market','/api/screener/progress']:
        assert api.get(base+path).status==401, path
    assert api.post(base+'/api/recompute').status==401
    assert api.post(base+'/pulse',headers={'Next-Action':'test'}).status==401
    assert api.get(base+'/portfolio',headers={'RSC':'1'},max_redirects=0).status in (307,401)
    response=api.get(base+'/api/pulse/dashboard')
    assert response.json() and response.ok and 'no-store' in response.headers['cache-control']
    assert all(set(row)<=set('date portfolio nifty momentum midcap smallcap microcap returnPercent drawdownPercent xirrPercent cagrPercent'.split()) for row in response.json())
    print('Public route and owner request boundaries passed', flush=True)
    page.evaluate("localStorage.setItem('alpha-query-cache','test');localStorage.setItem('rebalance-draft-v2','synthetic-legacy')")
    page.goto(base+'/portfolio?rebalance=1',wait_until='domcontentloaded')
    dialog=page.get_by_role('dialog')
    expect(dialog).to_be_visible()
    assert page.evaluate("localStorage.getItem('alpha-query-cache')") is None
    expect(page.locator('.rb-workspace')).to_have_count(0)
    dialog.get_by_text('Cancel',exact=True).click()
    expect(dialog).to_have_count(0)
    page.goto(base+'/portfolio?rebalance=1',wait_until='domcontentloaded')
    def submit(value):
        dialog.get_by_label('Six-digit passcode').fill(value)
        dialog.get_by_role('button',name='Unlock',exact=True).click()
    submit('111111' if pin!='111111' else '222222')
    expect(dialog).to_contain_text('Incorrect passcode')
    submit(pin)
    page.wait_for_url(base+'/portfolio?rebalance=1',wait_until='commit')
    expect(page.locator('.rb-workspace')).to_be_visible()
    assert api.get(base+'/portfolio',headers={'RSC':'1'},max_redirects=0).status in (307,401)
    assert page.evaluate("!localStorage.getItem('rebalance-draft-v2') && !!localStorage.getItem('rebalance-draft-v3') && !localStorage.getItem('rebalance-draft-v3').includes('synthetic-legacy')")
    assert api.post(base+'/api/access',headers={'Origin':base},data={'op':'status'}).json()['expires']==0
    print('PIN, cancel, protected deep link and cookie-only rejection passed',flush=True)
    second=context.new_page()
    second.goto(base+'/portfolio',wait_until='domcontentloaded')
    expect(second.get_by_role('dialog')).to_be_visible()
    expect(second.locator('.rb-workspace')).to_have_count(0)
    second.evaluate("localStorage.setItem('alpha-lock',String(Date.now()))")
    second.close()
    page.wait_for_url(base+'/pulse')
    expect(page.locator('.rb-workspace')).to_have_count(0)
    page.get_by_role('button',name='Unlock',exact=True).click()
    submit(pin)
    page.wait_for_url(base+'/live/full',wait_until='commit')
    page.evaluate("Object.defineProperty(document,'hidden',{value:true});document.dispatchEvent(new Event('visibilitychange'))")
    page.wait_for_url(base+'/pulse')
    if os.getenv('PULSE_TEST_VIRTUAL_PASSKEY')=='isolated-fixture':
        # This replaces the enrolled credential. Use only a throwaway fixture DB.
        client=virtual_passkey()
        page.goto(base+'/settings',wait_until='domcontentloaded')
        submit(pin)
        page.get_by_role('button',name='Register fingerprint',exact=True).click()
        expect(page.get_by_role('button',name='Test fingerprint',exact=True)).to_be_visible()
        page.keyboard.press('Control+i')
        page.wait_for_url(base+'/pulse')
        page.get_by_role('button',name='Unlock',exact=True).click()
        dialog.get_by_role('button',name='Use passkey').click()
        page.wait_for_url(base+'/live/full',wait_until='commit')
        page.evaluate('''() => {const now=Date.now();Date.now=()=>now+301000;}''')
        page.wait_for_url(base+'/pulse')
        print('Platform passkey and idle timeout passed',flush=True)
    assert not errors, errors
    print('Cross-tab and background relock passed',flush=True)
    browser.close()

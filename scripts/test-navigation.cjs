// Run against a local production build with node scripts/test-navigation.cjs [port].
const assert = require('node:assert/strict');
const puppeteer = require('puppeteer');

const base = 'http://127.0.0.1:' + (process.argv[2] || '3000');

async function exercise(browser, mobile) {
  const page = await browser.newPage();
  const nav = mobile ? 'nav[aria-label="Mobile Navigation"]' : 'nav:not([aria-label])';
  const link = path => nav + ' a[href="' + path + '"]';
  const press = selector => mobile ? page.tap(selector) : page.click(selector);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.setDefaultTimeout(10000);
  await page.setViewport({ width: mobile ? 390 : 1440, height: 820, hasTouch: mobile });

  // Hold both the prefetch and navigation so no server response can hide stale content.
  let release;
  const delayed = new Promise(resolve => { release = resolve; });
  await page.setRequestInterception(true);
  page.on('request', async request => {
    if (request.headers().rsc && new URL(request.url()).pathname === '/dashboard') {
      await delayed;
    }
    await request.continue().catch(() => {}); // Superseded requests can be cancelled.
  });

  async function checkRoute(path, title) {
    await page.waitForFunction((selector, path, title) => {
      const current = document.querySelector(selector);
      return location.pathname === path && current?.ariaCurrent === 'page' &&
        current.querySelector('span[aria-hidden="true"]') &&
        document.querySelector('main').innerText.includes(title);
    }, {}, link(path), path, title);
  }

  async function startSlowSwitch() {
    await press(link('/dashboard'));
    await page.waitForFunction(() => {
      const visible = document.querySelector('main').innerText;
      return visible.includes('Dashboard') && !visible.includes('Portfolio');
    }, { timeout: 500 });
  }

  try {
    await page.goto(base + '/portfolio', { waitUntil: 'networkidle2' });
    await checkRoute('/portfolio', 'Portfolio');

    // Tapping the original tab must cancel the pending selection.
    await startSlowSwitch();
    await press(link('/portfolio'));
    await checkRoute('/portfolio', 'Portfolio');

    // A second choice wins even if the older request finishes last.
    await startSlowSwitch();
    await press(link('/screener'));
    await checkRoute('/screener', 'Momentum Screener');
    release();
    await page.waitForNetworkIdle();
    await checkRoute('/screener', 'Momentum Screener');
    await page.goBack();
    await checkRoute('/portfolio', 'Portfolio');
    await page.goForward();
    await checkRoute('/screener', 'Momentum Screener');

    if (mobile) {
      const toggle = 'button[aria-label="Toggle menu"]';
      await press(toggle);
      const drawerLink = 'div:not([inert]) > div.fixed > div a[href="/dashboard"]';
      await page.waitForFunction(selector => {
        const link = document.querySelector(selector);
        return link && link.getBoundingClientRect().left >= 0;
      }, {}, drawerLink);
      await press(drawerLink);
      await page.waitForSelector(toggle + '[aria-expanded="false"]');
    } else {
      await press(link('/dashboard'));
    }
    await checkRoute('/dashboard', 'Dashboard');
    await page.goBack();
    await checkRoute('/screener', 'Momentum Screener');
    assert.deepEqual(errors, []);
    console.log((mobile ? 'Mobile' : 'Desktop') + ' navigation passed');
  } finally {
    release();
    await page.close();
  }
}

(async () => {
  const browser = await puppeteer.launch({
    executablePath: process.env.CHROME_PATH || '/usr/bin/chromium',
    args: ['--no-sandbox'],
  });
  try {
    await exercise(browser, false);
    await exercise(browser, true);
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});

"""Check Alpha's responsive shell against a running local app with Playwright."""

import argparse
import shutil

from playwright.sync_api import sync_playwright

ROUTES = ("/", "/market", "/dashboard", "/screener", "/portfolio", "/snapshots",
          "/trades", "/exits", "/settings")
WIDTHS = (320, 390, 768, 1024, 1280, 1440)


def check_page(page, url):
    page.goto(url, wait_until="domcontentloaded", timeout=90000)
    page.locator("main .page-title").first.wait_for(timeout=60000)
    page.evaluate("document.fonts.ready")
    for width in WIDTHS:
        page.set_viewport_size({"width": width, "height": 820})
        # Let responsive controls and ResizeObserver update after a breakpoint.
        page.evaluate("""() => new Promise(resolve =>
            requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))))""")
        problems = page.evaluate("""() => {
          const issues = [];
          const visible = selector => document.querySelector(selector)?.getClientRects().length > 0;
          if (document.querySelectorAll('main').length !== 1) issues.push('main landmark');
          if (visible('[aria-label="Toggle menu"]') !== (innerWidth < 1280)) issues.push('drawer');
          if (visible('[aria-label="Mobile Navigation"]') !== (innerWidth < 768)) issues.push('tabs');
          // Wide data tables and segmented controls may scroll within the page.
          for (const el of document.querySelectorAll('nav, .page-scroll, main, .page-toolbar, .page-title')) {
            // Trades intentionally clips its heading to one pixel on phones.
            if (el.matches('.page-title') && el.clientWidth === 1 &&
                getComputedStyle(el).position === 'absolute' && getComputedStyle(el).overflow === 'hidden') continue;
            if (el.scrollWidth > el.clientWidth + 1) issues.push(el.className + ' overflows');
          }
          return issues;
        }""")
        if problems:
            raise AssertionError(f"{url} at {width}px: {', '.join(problems)}")
    print(f"Passed {url} at {len(WIDTHS)} widths", flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=3000)
    args = parser.parse_args()
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path=shutil.which("chromium"))
        for route in ROUTES:
            page = browser.new_page(has_touch=True, reduced_motion="reduce",
                                    viewport={"width": WIDTHS[0], "height": 820})
            check_page(page, f"http://localhost:{args.port}{route}")
            page.close()
        browser.close()


if __name__ == "__main__":
    main()

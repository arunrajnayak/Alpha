"""Check the built, synthetic Storybook stories without running a backend."""
import shutil
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread

from playwright.sync_api import expect, sync_playwright


class StaticFiles(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory="storybook-static", **kwargs)

    def log_message(self, *args):
        pass


def check(browser, base):
    errors = []
    page = browser.new_page(has_touch=True, locale="en-IN", timezone_id="Asia/Kolkata")
    page.on("pageerror", lambda error: errors.append(str(error)))

    def story(name):
        page.goto(f"{base}/iframe.html?id=alpha-live--{name}&viewMode=story")
        page.locator("main .live-metrics").wait_for()
        page.evaluate("document.fonts.ready")

    geometry = {}
    for state in ("pending", "controls"):
        story(state)
        for width in (319, 320, 321, 390, 767, 768, 1023, 1024, 1025, 1440):
            page.set_viewport_size({"width": width, "height": 840})
            grid = page.locator("main .live-metrics")
            expect(grid.locator(":scope > *")).to_have_count(4)
            columns = grid.evaluate("el => getComputedStyle(el).gridTemplateColumns.split(' ')")
            assert len(columns) == (1 if width < 320 else 2 if width < 1024 else 4), (width, columns)
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), width
            if state == "pending":
                geometry[width] = columns
                for slot, height in (("intraday", 320 if width < 768 else 430),
                                     ("heatmap", 400 if width < 768 else 480), ("dynamics", 360)):
                    assert page.locator(f".live-{slot} > *").bounding_box()["height"] == height
            else:
                assert geometry[width] == columns
                for button in page.locator("main button").all():
                    box = button.bounding_box()
                    assert min(box["width"], box["height"]) >= 44, box

    expect(page.locator("main .live-intraday")).to_have_count(0)
    values = page.locator("main strong")
    # NumberFlow sets the displayed string via ElementInternals in its shadow root.
    cdp = page.context.new_cdp_session(page)

    def displayed_numbers():
        nodes = cdp.send("Accessibility.getFullAXTree")["nodes"]
        return [node["name"]["value"] for node in nodes if node["role"]["value"] == "image"]

    expect(page.locator("main number-flow-react")).to_have_count(4)
    initial = displayed_numbers()
    assert initial == ["+₹12,34,567", "₹1,23,45,678", "-1.25%", "↑ 0.75%"], initial
    for period in ("Monthly", "Weekly", "Weekly"):
        button = page.get_by_role("radio", name=period)
        button.tap()
        expect(button).to_have_attribute("aria-checked", "true")
        expect(page.locator("main [data-selected]")).to_have_count(1)
    assert "-₹98,765" in displayed_numbers(), displayed_numbers()
    page.get_by_role("button", name="Download snapshot").tap()
    expect(values.first).to_have_text("-₹98,765")
    story("snapshot")
    expect(values.first).to_have_text("+₹12,34,567")
    page.emulate_media(reduced_motion="reduce")
    story("controls")
    expect(values.first).to_have_text("+₹12,34,567")
    assert not errors, errors
    print("Live layout, touch selection, INR, snapshot and reduced motion passed")


def check_sessions(browser, base):
    errors = []
    page = browser.new_page(has_touch=True, timezone_id="America/Los_Angeles",
                            viewport={"width": 320, "height": 800}, reduced_motion="reduce")
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.on("request", lambda req: errors.append(req.url) if "/api/" in req.url else None)

    def session(name):
        page.goto(f"{base}/iframe.html?id=alpha-market-session--{name}&viewMode=story")
        page.locator("main h1, main h3").first.wait_for()

    page.goto(f"{base}/iframe.html?id=alpha-live--pending&viewMode=story")
    table = page.locator(".live-dynamics table")
    table.wait_for()
    headings = table.locator("th").all_text_contents()
    assert len(headings) == 8
    expect(table.locator("tbody tr").first.locator("td")).to_have_count(len(headings))
    expect(table.locator("button")).to_have_count(0)
    session("open")
    chart = page.locator(".live-intraday .recharts-surface").first
    expect(chart).to_contain_text("09:15", timeout=15000)
    benchmark = page.locator(".live-intraday").get_by_role("button", name="Nifty 50")
    for expected in ("false", "true"):
        benchmark.tap()
        expect(benchmark).to_have_attribute("aria-pressed", expected)
    profit = page.locator(".live-metrics .metric-value")
    expect(profit).to_have_text("+₹1,23,456")
    refresh = page.get_by_role("button", name="Refresh market data")
    for expected in ("-₹98,765", "+₹1,23,456", "-₹98,765"):
        refresh.tap()
        expect(profit).to_have_text(expected)
    for width in (320, 390, 640, 767, 768, 1024, 1440):
        page.set_viewport_size({"width": width, "height": 850})
        frame = page.locator(".live-intraday")
        height = 320 if width < 768 else 430
        expect(frame).to_have_css("height", f"{height}px")
        page.wait_for_function("""() => {
          const svg = document.querySelector('.live-intraday .recharts-surface');
          return svg && Math.abs(svg.clientWidth - svg.closest('.recharts-responsive-container').clientWidth) < 2;
        }""")
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), width
    expect(page.locator(".page-toolbar")).to_contain_text("09:54")
    for selector, label in ((".live-heatmap", "Portfolio Heatmap"), (".live-dynamics", "Intraday Dynamics")):
        page.locator(selector).scroll_into_view_if_needed()
        expect(page.locator(selector)).to_contain_text(label, timeout=15000)
    expect(page.locator(".live-dynamics tbody tr")).to_have_count(12)
    assert headings == table.locator("th").all_text_contents()
    stock = table.get_by_role("button", name="Stock", exact=True)
    first = table.locator("tbody tr").first.locator("a")
    for direction, symbol in (("desc", "LONGTESTSYMBOL"), ("asc", "DEMO1")):
        stock.tap()
        expect(table.locator("th").first).to_have_attribute("aria-sort", direction + "ending")
        expect(first).to_have_text(symbol)
    page.reload()
    page.locator(".live-dynamics").scroll_into_view_if_needed()
    expect(first).to_have_text("DEMO1", timeout=15000)
    expect(table.locator("th").first).to_have_attribute("aria-sort", "ascending")
    session("locked")
    expect(profit).to_have_text("****")
    expect(page.locator(".live-metrics")).not_to_contain_text("1,23,45,678")
    session("preopen")
    expect(page.locator("main h1")).to_have_text("Pre-Open Session")
    expect(page.locator(".live-intraday")).to_have_count(0)
    session("closed")
    expect(page.locator(".page-toolbar")).to_contain_text("Mon, Feb 3")
    session("offline")
    expect(page.locator("main")).to_contain_text("Offline fixture")
    expect(page.locator(".live-metrics")).to_have_count(0)
    page.close()
    assert not errors, errors
    print("Live sessions, IST chart, lazy sections, refresh and masking passed", flush=True)


def check_capture(browser, base):
    page = browser.new_page(viewport={"width": 390, "height": 850}, timezone_id="Asia/Kolkata")
    page.goto(f"{base}/iframe.html?id=alpha-market-session--open&viewMode=story")
    capture = page.get_by_role("button", name="Download snapshot")
    expect(capture).to_be_visible(timeout=15000)
    # Interrupt both render attempts, then verify the same mounted page can retry.
    page.evaluate("""() => {
      window.originalPNG = HTMLCanvasElement.prototype.toDataURL;
      HTMLCanvasElement.prototype.toDataURL = () => { throw Error('Synthetic capture failure'); };
    }""")
    capture.click()
    expect(page.get_by_text("Failed to capture snapshot. Please try again.")).to_be_visible(timeout=30000)
    expect(capture).to_be_enabled()
    page.evaluate("() => { HTMLCanvasElement.prototype.toDataURL = window.originalPNG; }")
    with page.expect_download(timeout=45000) as download:
        capture.click()
    with download.value.path().open("rb") as image:
        header = image.read(24)
    assert header.startswith(b"\x89PNG\r\n\x1a\n")
    assert int.from_bytes(header[16:20], "big") > 390
    assert int.from_bytes(header[20:24], "big") > 850
    expect(capture).to_be_enabled()
    expect(page.locator(".snapshot-capturing")).to_have_count(0)
    page.close()
    print("Interrupted snapshot and successful PNG retry passed", flush=True)

    page = browser.new_page(viewport={"width": 390, "height": 850}, timezone_id="Asia/Kolkata")
    downloads = []
    page.on("download", lambda download: downloads.append(download))
    page.goto(f"{base}/iframe.html?id=alpha-market-session--open&viewMode=story")
    capture = page.get_by_role("button", name="Download snapshot")
    expect(page.locator(".live-metrics .metric-value")).to_contain_text("₹", timeout=15000)
    capture.click()
    page.locator(".snapshot-capturing").wait_for()
    page.evaluate("window.dispatchEvent(new Event('fixture-lock'))")
    expect(page.locator(".live-metrics .metric-value")).to_have_text("****")
    expect(page.locator(".snapshot-capturing")).to_have_count(0, timeout=30000)
    expect(page.get_by_alt_text("Dashboard Snapshot")).to_have_count(0)
    assert not downloads, "Capture reached the browser after lock"
    page.close()
    print("Lock during snapshot passed", flush=True)


def check_navigation(browser, base):
    page = browser.new_page(has_touch=True, viewport={"width": 390, "height": 800})
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(f"{base}/iframe.html?id=alpha-navigation--portfolio&viewMode=story")
    trigger = page.get_by_role("button", name="Toggle menu")
    drawer = page.locator('[aria-label="Navigation drawer"]')
    tabs = page.locator('[aria-label="Mobile Navigation"]')
    expect(tabs.locator('a[aria-current="page"]')).to_have_attribute("href", "/portfolio")
    trigger.tap()
    expect(trigger).to_have_attribute("aria-expanded", "true")
    expect(drawer.locator('a[aria-current="page"]')).to_have_attribute("href", "/portfolio")
    assert page.evaluate("!window.dispatchEvent(new Event('alpha:back', {cancelable: true}))")
    expect(trigger).to_have_attribute("aria-expanded", "false")
    trigger.tap()
    page.set_viewport_size({"width": 1280, "height": 850})
    expect(trigger).to_be_hidden()
    expect(tabs).to_be_hidden()
    expect(page.locator('nav').first.locator('a[aria-current="page"]')).to_have_attribute("href", "/portfolio")
    page.set_viewport_size({"width": 320, "height": 800})
    expect(trigger).to_have_attribute("aria-expanded", "false")
    page.keyboard.press("Control+k")
    search = page.get_by_role("textbox", name="Search stock")
    expect(search).to_be_focused()
    search.fill("slow")
    page.wait_for_timeout(250)  # Allow the debounced request to start.
    search.fill("fast")
    rows = page.get_by_role("option")
    expect(rows.first).to_contain_text("FAST1")
    page.wait_for_timeout(750)  # The first response arrives after the second.
    expect(rows.first).to_contain_text("FAST1")
    for _ in range(11):
        search.press("ArrowDown")
    expect(rows.last).to_have_attribute("aria-selected", "true")
    expect(rows.last).to_be_in_viewport()
    page.get_by_role("button", name="Clear search").tap()
    expect(rows).to_have_count(0)
    page.keyboard.press("Escape")
    expect(search).not_to_be_attached()
    page.get_by_role("button", name="Search stock").tap()
    expect(search).to_have_value("")
    assert not errors, errors
    page.close()
    print("Shell breakpoints, Android Back event, search ordering and keyboard passed", flush=True)


def check_positions(browser, base):
    for timezone, width in (("Asia/Kolkata", 320), ("America/Los_Angeles", 1280)):
        page = browser.new_page(has_touch=True, timezone_id=timezone,
                                viewport={"width": width, "height": 800})
        page.goto(f"{base}/iframe.html?id=alpha-positions--history&viewMode=story")
        trigger = page.get_by_role("button", name="Change date")
        trigger.tap()
        dialog = page.locator(".alpha-dialog")
        expect(dialog).to_be_visible()
        expect(dialog.locator(".alpha-date")).to_have_text("29/02/2024")
        # Compare the portal with the live theme so palette changes do not stale the check.
        assert dialog.evaluate("""el => {
            const swatch = document.createElement("div");
            swatch.style.background = "var(--card)";
            document.querySelector("main").append(swatch);
            const expected = getComputedStyle(swatch).backgroundColor;
            swatch.remove();
            return getComputedStyle(el).backgroundColor === expected &&
                   getComputedStyle(el).colorScheme === "dark";
        }""")
        calendar = page.locator(".alpha-calendar")
        page.locator(".alpha-date button").tap()
        expect(calendar).to_be_visible()
        bounds = calendar.bounding_box()
        assert bounds["x"] >= 0 and bounds["x"] + bounds["width"] <= width
        page.keyboard.press("Escape")
        expect(calendar).not_to_be_visible()
        expect(dialog).to_be_visible()
        page.locator(".alpha-date button").tap()
        calendar.get_by_text("28", exact=True).tap()
        expect(calendar).not_to_be_attached()
        expect(dialog.locator(".alpha-date")).to_have_text("28/02/2024")
        dialog.locator(".alpha-date button").focus()
        page.keyboard.press("Escape")
        expect(dialog).not_to_be_visible()
        expect(page.locator("main time")).to_have_attribute("datetime", "2024-02-29")
        trigger.tap()
        expect(dialog.locator(".alpha-date")).to_have_text("29/02/2024")
        page.locator(".alpha-date button").tap()
        calendar.get_by_text("28", exact=True).tap()
        dialog.get_by_text("Apply").tap()
        expect(page.locator("main time")).to_have_attribute("datetime", "2024-02-28")
        scroller = page.locator('[data-virtuoso-scroller]')
        expect(scroller).to_contain_text("₹1,00,250")
        scroller.evaluate("el => el.scrollTop = el.scrollHeight")
        expect(scroller).to_contain_text("DEMO250")
        expect(scroller).to_contain_text("₹1,25,150")
        expect(scroller).not_to_contain_text("DEMO001")
        page.close()
    print("Nested calendar, cancellation, date round-trip and virtual rows passed", flush=True)


def check_analytics(browser, base):
    page = browser.new_page(has_touch=True, locale='en-IN', timezone_id='America/New_York')
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.set_default_timeout(8000)

    def story(name, selector):
        page.set_viewport_size({"width": 390, "height": 850})
        page.goto(f"{base}/iframe.html?id=alpha-analytics--{name}&viewMode=story")
        page.locator(selector).first.wait_for()
        page.evaluate("document.fonts.ready")
        for width in [320, 390, 768, 1440]:
            page.set_viewport_size({"width": width, "height": 850})
            # ResponsiveContainer measures asynchronously after a viewport change.
            page.wait_for_function("document.documentElement.scrollWidth <= innerWidth", timeout=3000)
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), (name, width)
        assert not errors, (name, errors)
        print(name, "layout passed", flush=True)

    for name in ("portfolio", "screener", "stock", "market", "dashboard"):
        story(name + "-pending", "main .page-stack")

    story("current", "main tbody th")
    expect(page.locator("main tbody")).to_contain_text("₹5,01,000")
    page.locator("main thead button").first.tap()
    expect(page.locator("main tbody th").first).to_contain_text("DEMO001")
    story("masked", "main tbody th")
    expect(page.locator("main tbody")).not_to_contain_text("₹5,01,000")
    expect(page.locator("main tbody")).to_contain_text("••••")
    story("history", "main tbody th")
    expect(page.locator("main tbody")).to_contain_text("-1,200")
    story("virtual", "main tbody th")
    scroller = page.locator("[data-virtuoso-scroller]")
    expect(scroller).to_contain_text("DEMO089")
    # Responsive rows are measured again as they enter the virtual window.
    # Follow the changing scroll extent until the final row is actually visible.
    page.wait_for_function("""() => {
        const el = document.querySelector('[data-virtuoso-scroller]');
        el.scrollTop = el.scrollHeight;
        const last = [...el.querySelectorAll('tbody th')].find(
            cell => cell.textContent.includes('LONG-SYNTHETIC-SYMBOL')
        );
        return last && last.getBoundingClientRect().bottom <= el.getBoundingClientRect().bottom + 1;
    }""")
    expect(scroller).to_contain_text("LONG-SYNTHETIC-SYMBOL")
    expect(scroller).not_to_contain_text("DEMO089")
    assert scroller.locator("thead").bounding_box()["y"] >= 0

    story("demat", ".demat-dialog")
    page.locator(".alpha-segment").last.tap()
    expect(page.locator(".demat-dialog")).to_contain_text("No stocks in this filter")
    page.locator(".alpha-segment").first.tap()
    expect(page.locator(".demat-dialog tbody")).to_contain_text("DEMO")
    page.keyboard.press("Escape")
    expect(page.locator(".demat-dialog")).not_to_be_visible()

    story("screener", "main tbody tr")
    tabs = page.locator("main .alpha-segment")
    page.set_viewport_size({"width": 320, "height": 850})
    page.get_by_text("WARN", exact=True).tap()
    expect(page.get_by_text("No matching stocks.", exact=True)).to_be_in_viewport()
    page.get_by_text("WARN", exact=True).tap()
    tabs.first.tap()
    tabs.last.tap()
    page.wait_for_timeout(1000)
    expect(page.locator("main tbody")).to_contain_text("HELD")
    expect(page.locator("main tbody")).not_to_contain_text("OTHER")
    tabs.first.tap()
    expect(page.locator("main tbody")).to_contain_text("OTHER")
    expect(page.locator("main tbody")).not_to_contain_text("HELD")
    page.get_by_text("Hide Portfolio Stocks").tap()
    expect(page.locator("main tbody")).to_contain_text("HELD")

    story("no-history", ".stock-range")
    expect(page.locator("main")).to_contain_text("data available for EMPTY")
    story("ranges", ".stock-range")
    chart = page.locator("main .cursor-crosshair")
    chart.hover()
    expect(chart.locator(".recharts-tooltip-wrapper")).to_be_visible()
    period = page.locator(".chart-range").last.get_by_text("1Y", exact=True)
    expect(period).to_have_attribute("aria-checked", "true")
    period.tap()
    expect(period).to_have_attribute("aria-checked", "false")
    page.locator(".stock-range").get_by_text("1M", exact=True).tap()
    expect(page.locator(".stock-range [data-selected]")).to_have_text("1M")
    page.get_by_text("CUSTOM", exact=True).tap()
    expect(page.locator(".alpha-date")).to_have_count(2)
    page.set_viewport_size({"width": 320, "height": 850})
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    page.locator(".alpha-date button").first.tap()
    page.locator(".alpha-calendar").wait_for()
    page.keyboard.press("Escape")
    page.locator("input[placeholder='Add stock']").fill("DE")
    page.get_by_role("option").first.tap()
    expect(page.locator("output")).to_have_text("DEMO001")
    assert not errors, errors
    page.close()
    print("Analytics controls passed", flush=True)


def check_operations(browser, base):
    for zone in ("Asia/Kolkata", "America/New_York"):
        page = browser.new_page(has_touch=True, timezone_id=zone, viewport={"width": 390, "height": 850})
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))

        def story(name):
            page.goto(f"{base}/iframe.html?id=alpha-operations--{name}&viewMode=story")

        story("edit")
        expect(page.locator(".alpha-date")).to_have_text("03/03/2025", timeout=15000)
        page.locator(".alpha-date button").tap()
        page.locator(".alpha-calendar").get_by_text("12", exact=True).tap()
        page.get_by_label("Quantity").fill("12")
        save = page.get_by_text("Save changes", exact=True)
        save.tap()
        expect(page.get_by_role("alert")).to_contain_text("Could not confirm")
        expect(page.get_by_label("Quantity")).to_have_value("12")
        save.tap()
        expect(page.locator("output")).to_have_text("2025-03-12T00:00:00.000Z 12")
        story("preview")
        expect(page.locator("td").get_by_text("03 Mar 2025", exact=True)).to_have_count(2)
        page.set_viewport_size({"width": 320, "height": 810})
        grid = page.locator(".alpha-dialog table").first
        assert grid.evaluate("el => getComputedStyle(el.parentElement).overflowX === 'auto'")
        boxes = page.get_by_role("checkbox")
        boxes.first.uncheck()
        boxes.last.uncheck()
        confirm = page.get_by_text("Confirm Import", exact=False)
        expect(confirm).to_be_disabled()
        boxes.first.check()
        confirm.tap()
        expect(page.locator("output")).to_have_text("1")
        story("partial-fill")
        row = page.locator(".alpha-dialog table > tbody > tr").first
        expect(row.locator("td").nth(6)).to_have_text("₹120.00")
        page.get_by_label("Toggle details").tap()
        page.locator(".alpha-dialog table table input").first.uncheck()
        expect(row.locator("td").nth(5)).to_have_text("5")
        expect(row.locator("td").nth(6)).to_have_text("₹160.00")
        expect(row.locator("td").nth(7)).to_have_text("₹800")
        expect(row.locator("td").nth(8)).to_have_text("1")
        page.get_by_text("Confirm Import", exact=False).tap()
        expect(page.locator("output")).to_have_text("second")
        assert not errors, errors
        page.close()

    page = browser.new_page(has_touch=True, viewport={"width": 320, "height": 810})
    story("database")
    cells = page.locator(".alpha-table tbody")
    expect(cells).to_contain_text("Transaction/1/50/all")
    page.get_by_label("Next page").tap()
    expect(cells).to_contain_text("Transaction/2/50/all")
    page.get_by_label("Rows").select_option("20")
    expect(cells).to_contain_text("Transaction/1/20/all")
    page.get_by_label("Search table").fill("slow")
    page.wait_for_timeout(650)
    page.locator("select").filter(has=page.locator("option", has_text="DailyPortfolioSnapshot")).select_option("DailyPortfolioSnapshot")
    expect(page.get_by_label("Search unavailable")).to_be_disabled()
    page.wait_for_timeout(1100)
    expect(cells).to_contain_text("DailyPortfolioSnapshot/1/20/all")
    with page.expect_download() as export:
        page.get_by_text("CSV", exact=True).tap()
    csv = export.value.path().read_text()
    assert "DailyPortfolioSnapshot/1/20/all" in csv and "'=2+2" in csv
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    page.close()
    print("Trade dates, failed save, import selection, database paging and CSV passed", flush=True)


if __name__ == "__main__":
    if not Path("storybook-static/index.json").is_file():
        raise SystemExit("Run npm run build-storybook first")
    with ThreadingHTTPServer(("127.0.0.1", 0), StaticFiles) as server, sync_playwright() as play:
        Thread(target=server.serve_forever, daemon=True).start()
        browser = play.chromium.launch(executable_path=shutil.which("chromium"))
        try:
            base = f"http://127.0.0.1:{server.server_port}"
            check_operations(browser, base)
            check_analytics(browser, base)
            check_capture(browser, base)
            check_navigation(browser, base)
            check_positions(browser, base)
            check_sessions(browser, base)
            check(browser, base)
        finally:
            browser.close()
            server.shutdown()

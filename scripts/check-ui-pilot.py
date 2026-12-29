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


if __name__ == "__main__":
    if not Path("storybook-static/index.json").is_file():
        raise SystemExit("Run npm run build-storybook first")
    with ThreadingHTTPServer(("127.0.0.1", 0), StaticFiles) as server, sync_playwright() as play:
        Thread(target=server.serve_forever, daemon=True).start()
        browser = play.chromium.launch(executable_path=shutil.which("chromium"))
        try:
            check(browser, f"http://127.0.0.1:{server.server_port}")
        finally:
            browser.close()
            server.shutdown()

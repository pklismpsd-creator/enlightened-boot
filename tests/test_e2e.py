"""End-to-end tests. Run: python3 -m pytest -q tests/test_e2e.py"""
import functools, http.server, io, threading, socketserver
from pathlib import Path
from urllib.parse import urlparse

import pytest
from PIL import Image
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parent.parent
SLOTS = [(302, 322, 485, 369), (302, 728, 485, 369), (302, 1135, 485, 369)]
MAROON = (125, 12, 30, 255)
ALLOWED_HOSTS = {"127.0.0.1", "fonts.googleapis.com", "fonts.gstatic.com"}


@pytest.fixture(scope="session")
def base_url():
    handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(ROOT))
    handler.log_message = lambda *a: None
    srv = socketserver.TCPServer(("127.0.0.1", 0), handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    yield f"http://127.0.0.1:{srv.server_address[1]}/index.html"
    srv.shutdown()


def make_images(tmp_path, colors):
    paths = []
    for i, c in enumerate(colors):
        p = tmp_path / f"img{i}.png"
        Image.new("RGB", (900, 1200), c).save(p)  # portrait 3:4
        paths.append(str(p))
    return paths


def open_page(pw, base_url, fake_camera, **ctx_opts):
    args = ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] if fake_camera else []
    browser = pw.chromium.launch(args=args)
    ctx = browser.new_context(accept_downloads=True, permissions=["camera"] if fake_camera else [], **ctx_opts)
    page = ctx.new_page()
    page.requests_seen = []
    page.on("request", lambda r: page.requests_seen.append(r.url))
    page.goto(base_url)
    return browser, page


def download_png(page):
    with page.expect_download() as dl:
        page.click("#download")
    return Image.open(io.BytesIO(Path(dl.value.path()).read_bytes())).convert("RGBA")


def slot_centre(img, k):
    x, y, w, h = SLOTS[k]
    return img.getpixel((x + w // 2, y + h // 2))


def test_camera_flow_three_shots_to_png(base_url):
    with sync_playwright() as pw:
        browser, page = open_page(pw, base_url, fake_camera=True)
        page.click("#start")
        page.click("#mode-camera")
        expect(page.locator("#shot-counter")).to_have_text("1/3", timeout=5000)
        expect(page.locator("#shoot")).to_be_enabled(timeout=5000)
        expect(page.locator("#camera-error")).to_be_hidden()
        expect(page.locator("#cam-status")).to_be_hidden()
        page.click("#shoot")
        expect(page.locator("#shot-counter")).to_have_text("3/3", timeout=15000)
        expect(page.locator("#confirm")).to_be_visible(timeout=15000)
        expect(page.locator("#reupload")).to_be_hidden()
        page.click("#confirm")
        expect(page.locator("#screen-result")).to_be_visible(timeout=8000)
        img = download_png(page)
        assert img.size == (1200, 1956)
        assert img.getpixel((80, 900)) == MAROON
        for k in range(3):
            assert slot_centre(img, k)[3] == 255
        hosts = {urlparse(u).hostname for u in page.requests_seen if u.startswith("http")}
        assert hosts <= ALLOWED_HOSTS, hosts
        browser.close()


def test_retake_changes_only_that_slot(base_url):
    with sync_playwright() as pw:
        browser, page = open_page(pw, base_url, fake_camera=True)
        page.click("#start")
        page.click("#mode-camera")
        page.click("#shoot")
        expect(page.locator("#confirm")).to_be_visible(timeout=15000)
        before = page.evaluate("window.__booth.shotIds()")
        page.click(".retake[data-slot='1']")
        expect(page.locator("#shot-counter")).to_have_text("2/3")
        page.click("#shoot")
        expect(page.locator("#confirm")).to_be_visible(timeout=8000)
        after = page.evaluate("window.__booth.shotIds()")
        assert before[0] == after[0] and before[2] == after[2] and before[1] != after[1]
        browser.close()


def test_upload_one_image_fills_three_slots(base_url, tmp_path):
    with sync_playwright() as pw:
        browser, page = open_page(pw, base_url, fake_camera=False)
        page.click("#start")
        page.set_input_files("#file-input", make_images(tmp_path, [(10, 200, 30)]))
        page.click("#confirm")
        expect(page.locator("#screen-result")).to_be_visible(timeout=8000)
        img = download_png(page)
        for k in range(3):
            assert slot_centre(img, k)[:3] == (10, 200, 30)
        browser.close()


def test_upload_four_uses_first_three_with_notice(base_url, tmp_path):
    cols = [(200, 0, 0), (0, 200, 0), (0, 0, 200), (200, 200, 0)]
    with sync_playwright() as pw:
        browser, page = open_page(pw, base_url, fake_camera=False)
        page.click("#start")
        page.set_input_files("#file-input", make_images(tmp_path, cols))
        expect(page.locator("#notice")).to_contain_text("3")
        page.click("#confirm")
        expect(page.locator("#screen-result")).to_be_visible(timeout=8000)
        img = download_png(page)
        assert [slot_centre(img, k)[:3] for k in range(3)] == cols[:3]
        browser.close()


def test_camera_denied_offers_upload(base_url, tmp_path):
    with sync_playwright() as pw:
        browser, page = open_page(pw, base_url, fake_camera=False)
        page.click("#start")
        page.click("#mode-camera")
        expect(page.locator("#camera-error")).to_be_visible(timeout=8000)
        page.set_input_files("#file-input", make_images(tmp_path, [(5, 5, 250)]))
        expect(page.locator("#confirm")).to_be_visible()
        browser.close()


def test_cream_background_option(base_url, tmp_path):
    with sync_playwright() as pw:
        browser, page = open_page(pw, base_url, fake_camera=False)
        page.click("#start")
        page.set_input_files("#file-input", make_images(tmp_path, [(9, 9, 9)]))
        page.click("#confirm")
        expect(page.locator("#screen-result")).to_be_visible(timeout=8000)
        assert download_png(page).getpixel((2, 2))[3] == 0  # transparent by default
        page.click("#bg-cream")
        assert download_png(page).getpixel((2, 2)) == (242, 232, 220, 255)
        browser.close()


# ---- fixes from final review ----

def test_back_mid_countdown_does_not_leak_into_next_session(base_url):
    with sync_playwright() as pw:
        browser, page = open_page(pw, base_url, fake_camera=True)
        page.click("#start")
        page.click("#mode-camera")
        expect(page.locator("#shoot")).to_be_enabled(timeout=5000)
        page.click("#shoot")
        page.wait_for_timeout(800)
        page.click("#screen-capture [data-go='choose']")
        page.click("#mode-camera")
        snaps = []
        for _ in range(7):  # old loop would fire its 2nd shot ~6.5s after the first tap
            page.wait_for_timeout(1000)
            snaps.append(page.evaluate("[window.__booth.shotIds(), document.querySelector('#countdown').textContent]"))
        assert all(ids == [] and cd == "" for ids, cd in snaps), snaps
        expect(page.locator("#screen-capture")).to_be_visible()
        expect(page.locator("#shoot")).to_be_enabled()
        expect(page.locator("#countdown")).to_have_text("")
        browser.close()


def test_camera_released_if_user_leaves_while_starting(base_url):
    with sync_playwright() as pw:
        browser, page = open_page(pw, base_url, fake_camera=True)
        page.evaluate("""() => {
          const orig = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
          navigator.mediaDevices.getUserMedia = (c) => new Promise(r => setTimeout(() => r(orig(c)), 1500));
        }""")
        page.click("#start")
        page.click("#mode-camera")
        page.click("#screen-capture [data-go='choose']")
        page.wait_for_timeout(2500)
        assert page.evaluate("window.__booth.cameraOn()") is False
        browser.close()


def test_upload_works_without_createImageBitmap(base_url, tmp_path):
    with sync_playwright() as pw:
        browser, page = open_page(pw, base_url, fake_camera=False)
        page.evaluate("delete window.createImageBitmap")
        page.click("#start")
        page.set_input_files("#file-input", make_images(tmp_path, [(10, 200, 30), (200, 10, 30)]))
        page.click("#confirm")
        expect(page.locator("#screen-result")).to_be_visible(timeout=8000)
        img = download_png(page)
        assert [slot_centre(img, k)[:3] for k in range(3)] == [(10, 200, 30), (200, 10, 30), (10, 200, 30)]
        browser.close()


def test_save_uses_share_sheet_when_available(base_url, tmp_path):
    with sync_playwright() as pw:
        browser, page = open_page(pw, base_url, fake_camera=False, has_touch=True, is_mobile=True)
        assert page.evaluate("matchMedia('(pointer: coarse)').matches")
        page.evaluate("""() => {
          window.__shared = null;
          navigator.canShare = (d) => !!(d && d.files && d.files.length);
          navigator.share = async (d) => { window.__shared = {name: d.files[0].name, type: d.files[0].type, size: d.files[0].size}; };
        }""")
        page.click("#start")
        page.set_input_files("#file-input", make_images(tmp_path, [(9, 9, 9)]))
        page.click("#confirm")
        expect(page.locator("#screen-result")).to_be_visible(timeout=8000)
        page.click("#download")
        page.wait_for_function("window.__shared !== null", timeout=5000)
        shared = page.evaluate("window.__shared")
        assert shared["type"] == "image/png" and shared["name"].endswith(".png") and shared["size"] > 1000
        browser.close()


def test_review_back_keeps_photos_when_user_cancels(base_url):
    with sync_playwright() as pw:
        browser, page = open_page(pw, base_url, fake_camera=True)
        page.click("#start")
        page.click("#mode-camera")
        expect(page.locator("#shoot")).to_be_enabled(timeout=5000)
        page.click("#shoot")
        expect(page.locator("#confirm")).to_be_visible(timeout=15000)
        ids = page.evaluate("window.__booth.shotIds()")
        page.once("dialog", lambda d: d.dismiss())
        page.click("#review-back")
        expect(page.locator("#screen-review")).to_be_visible()
        assert page.evaluate("window.__booth.shotIds()") == ids
        browser.close()

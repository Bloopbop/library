"""Browser test of reading and listening on an iPad: in WebKit, Safari's engine, at the size of its screen.

Nothing in a book's page can run, which in Safari also keeps the app from hearing taps there. These
check the layer that hears them instead (PageTouch.svelte), and the narrator's sound in a form Safari plays.
"""
import http.server, shutil, socket, sys, tempfile, threading
from pathlib import Path
from playwright.sync_api import sync_playwright
from harness import HUM, OWNER, REPO, TOKEN, check, fake_github, finish, sample_vault, serve
from sample_epub import sample
import sample_pdf

SHOTS = Path(sys.argv[1]); SHOTS.mkdir(exist_ok=True)
DIST = Path(sys.argv[2] if len(sys.argv) > 2 else tempfile.mkdtemp(prefix="e2e-dist-"))
PORT = 4205; HUMMING = 4206
PORTRAIT, LANDSCAPE = {"width": 820, "height": 1180}, {"width": 1180, "height": 820}
BOOK = "bleak-house-charles-dickens"

class Isolated(http.server.SimpleHTTPRequestHandler):
    """Serves the app with the headers src/sw.js adds for Safari. In WebKit, Playwright can't stand
    in for GitHub once a service worker is there, so most of this test does without the worker."""
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, ".js": "text/javascript", ".mjs": "text/javascript", ".wasm": "application/wasm"}
    folder = ""
    def translate_path(self, path):
        name = path.split("?")[0].removeprefix("/library/")
        return f"{self.folder}/{name or 'index.html'}"
    def end_headers(self):
        self.send_header("Cross-Origin-Opener-Policy", "same-origin"); self.send_header("Cross-Origin-Embedder-Policy", "require-corp")
        super().end_headers()
    def log_message(self, *_): pass

# Touches the layer over the page, holding still first, then moving.
TOUCH = """async ([x1, y1, x2, y2, hold]) => {
  const layer = document.querySelector('.page-touch');
  const wait = (ms) => new Promise((done) => setTimeout(done, ms));
  const send = (type, x, y) => layer.dispatchEvent(new PointerEvent(type, { pointerId: 9, pointerType: 'touch', isPrimary: true, clientX: x, clientY: y, bubbles: true }));
  send('pointerdown', x1, y1); await wait(hold);
  for (let i = 1; i <= 8; i++) { send('pointermove', x1 + ((x2 - x1) * i) / 8, y1 + ((y2 - y1) * i) / 8); await wait(16); }
  send('pointerup', x2, y2);
}"""
# Where the words of an element of the book are on the screen: left, top, width, height.
SPOT = """(selector) => {
  const { doc } = document.querySelector('foliate-view').renderer.getContents()[0];
  const frame = doc.defaultView.frameElement.getBoundingClientRect();
  const range = doc.createRange(); range.selectNodeContents(doc.querySelector(selector));
  const box = range.getBoundingClientRect();
  return [frame.left + box.left, frame.top + box.top, box.width, box.height];
}"""
SPY = """
window.said = []; window.sounds = []; window.stops = []; window.kinds = []; window.off = false;
new BroadcastChannel('narrator-test').onmessage = ({ data }) => said.push(data);
const Sound = window.Audio;
window.Audio = function () { const a = new Sound(); sounds.push(a); for (const e of ['pause', 'ended', 'error']) a.addEventListener(e, () => stops.push(e)); return a; };
const add = MediaSource.prototype.addSourceBuffer;
MediaSource.prototype.addSourceBuffer = function (type) { kinds.push(type); return add.call(this, type); };
Object.defineProperty(document, 'hidden', { get: () => window.off });
window.screenOff = (off) => { window.off = off; document.dispatchEvent(new Event('visibilitychange')); };
"""
PIXEL = bytes.fromhex("89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360f8cfc0f01f0005000201a2a1b5d10000000049454e44ae426082")

beacon, connections = socket.create_server(("127.0.0.1", 0)), []
def listen():
    while True:
        connection, _ = beacon.accept()
        connections.append(1); connection.close()
threading.Thread(target=listen, daemon=True).start()

repo = sample_vault()
repo["raw/Bleak House - Charles Dickens.epub"] = sample(beacon=f"127.0.0.1:{beacon.getsockname()[1]}")
repo["raw/Middlemarch - George Eliot.pdf"] = sample_pdf.book(beacon=f"127.0.0.1:{beacon.getsockname()[1]}")
outside, errors = [], []
notes = lambda: sorted(p for p in repo if p.startswith("inbox/") and "-note-" in p and "2026-11-21" not in p)

site = serve(str(DIST), PORT)
humming = Path(f"{DIST}-humming")
shutil.rmtree(humming, ignore_errors=True); shutil.copytree(DIST, humming)
for file in humming.glob("workers/worker-*.js"): file.write_text(HUM)
Isolated.folder = str(humming)
hum_site = http.server.ThreadingHTTPServer(("127.0.0.1", HUMMING), Isolated)
threading.Thread(target=hum_site.serve_forever, daemon=True).start()
try:
    with sync_playwright() as p:
        browser = p.webkit.launch()
        ipad = {**p.devices["iPad (gen 7)"], "viewport": PORTRAIT, "device_scale_factor": 2}
        ipad.pop("default_browser_type", None)

        # --- With the app's own service worker -------------------------------------
        context = browser.new_context(**ipad)
        page = context.new_page()
        page.goto(f"http://localhost:{PORT}/library/")
        page.evaluate("navigator.serviceWorker.ready.then(() => 1)"); page.wait_for_timeout(500)
        first = page.evaluate("crossOriginIsolated")
        page.reload()
        check("from the second time it's opened, the app may use several cores in Safari too", not first and page.evaluate("crossOriginIsolated"))
        context.close()

        # --- Reading ------------------------------------------------------------------
        URL = f"http://127.0.0.1:{HUMMING}/library/"
        # A profile of its own: WebKit won't keep a book's file in a private window, which other contexts are.
        context = p.webkit.launch_persistent_context(tempfile.mkdtemp(prefix="e2e-ipad-"), service_workers="block", **ipad)
        context.set_default_timeout(8000)
        context.add_init_script(SPY)
        context.route(lambda url: not url.startswith((URL, "blob:", "data:")), lambda r: (outside.append(r.request.url), r.abort()))
        context.route("https://covers.openlibrary.org/**", lambda r: r.fulfill(status=200, headers={"Content-Type": "image/png", "Access-Control-Allow-Origin": "*"}, body=PIXEL))
        context.route("https://api.github.com/**", fake_github(repo, [], {"offline_github": False}))
        page = context.pages[0]
        page.on("pageerror", lambda e: errors.append(str(e)[:300]))
        foot = page.locator(".reader-foot")
        def settled():
            page.wait_for_timeout(700)
            return page.locator("[data-testid=where]").inner_text() if page.locator("[data-testid=where]").count() else foot.inner_text()
        def until(what, script, **limit):
            try: page.wait_for_function(script, **limit); return True
            except Exception as e: print(f"      waiting for {what}: {str(e).splitlines()[0]}"); return False
        touch = lambda x1, y1, x2, y2, hold=20: page.evaluate(TOUCH, [x1, y1, x2, y2, hold])
        spot = lambda selector: page.evaluate(SPOT, selector)
        ends = lambda: page.locator(".page-end").count()

        page.goto(URL)
        page.get_by_label("Vault repository").fill(f"{OWNER}/{REPO}")
        page.get_by_label("GitHub token").fill(TOKEN)
        page.get_by_role("button", name="Connect").click()
        page.locator(".lib-nav").wait_for(); page.wait_for_timeout(600)
        check("covers show, asked for in the way Safari needs", until("a cover", "() => [...document.querySelectorAll('.lib-book img')].some((i) => i.crossOrigin === 'anonymous' && i.naturalWidth > 0)"))
        page.screenshot(path=SHOTS / "i1-home.png")
        page.goto(f"{URL}#/book/{BOOK}")
        page.get_by_role("link", name="Open the book").click()
        page.locator("[data-testid=where]").wait_for()
        first = settled()
        lock = page.evaluate("document.querySelector('foliate-view').renderer.getContents()[0].doc.defaultView.frameElement.getAttribute('sandbox')")
        check("the book's page still can't run anything, and a layer over it hears touches", lock == "allow-same-origin" and page.locator(".page-touch").count() == 1, lock)
        page.touchscreen.tap(760, 600); second = settled()
        check("a tap on the right turns the page", second != first, f"{first} -> {second}")
        page.touchscreen.tap(60, 600)
        check("a tap on the left turns it back", settled() == first)
        page.touchscreen.tap(410, 700)
        check("a tap in the middle does nothing", settled() == first)
        touch(650, 600, 200, 620)
        check("a swipe turns the page", settled() == second)
        touch(200, 600, 650, 580)
        check("and one the other way turns it back", settled() == first)

        # --- Choosing words -------------------------------------------------------------
        left, top, width, height = spot("#start")
        line = top + height / 2
        page.touchscreen.tap(left + 30, line); page.wait_for_timeout(300)
        check("a short tap chooses nothing", ends() == 0)
        touch(left + 40, line, left + 41, line, 600); page.wait_for_timeout(200)
        check("holding a word chooses it, and offers Save and Copy", ends() == 2 and "Save passage" in foot.inner_text() and "Copy for Claude" in foot.inner_text(), foot.inner_text())
        page.screenshot(path=SHOTS / "i2-held.png")
        page.touchscreen.tap(410, 800); page.wait_for_timeout(300)
        check("a tap elsewhere lets go of it, without turning the page", ends() == 0 and settled() == first)
        touch(left + 40, line, left + 41, line, 600); page.wait_for_timeout(200)
        end = page.locator(".page-end").last.bounding_box()
        touch(end["x"] + 8, end["y"] + 8, left + width - 2, line); page.wait_for_timeout(200)
        page.screenshot(path=SHOTS / "i3-chosen.png")
        page.get_by_role("button", name="Save passage").click()
        words = page.locator("dialog .passage-words").inner_text()
        check("dragging an end takes in more, to the end of the sentence", words == "marked sentence for the test1.", words)
        page.locator("dialog textarea").fill("From the iPad.")
        page.get_by_role("button", name="Send to the vault").click()
        for _ in range(50):
            if notes(): break
            page.wait_for_timeout(100)
        text = repo[notes()[0]].decode() if notes() else ""
        check("the passage goes to the vault as a note, as from the phone", 'progress: "The First Lamp, ' in text and text.endswith(f"---\n> {words}\n\nFrom the iPad.\n"), text)
        page.wait_for_timeout(500)
        page.touchscreen.tap(left + 60, line)
        page.locator("dialog h2", has_text="Passage").wait_for()
        check("a tap on the highlight opens the passage", "From the iPad." in page.locator("dialog").inner_text())
        page.locator("dialog").evaluate("(dialog) => dialog.close()")
        x, y, w, _ = spot("p:nth-of-type(3)")
        page.mouse.move(x + 60, y + 14); page.mouse.down(); page.mouse.move(x + 160, y + 14, steps=6); page.mouse.move(x + 260, y + 14, steps=6); page.mouse.up(); page.wait_for_timeout(300)
        check("with a trackpad, words are dragged over", ends() == 2 and "Save passage" in foot.inner_text())
        page.mouse.click(410, 900); page.wait_for_timeout(300)

        # --- Links, and a page that would do harm --------------------------------------------
        x, y, w, h = spot("#ref"); page.touchscreen.tap(x + w / 2, y + h / 2)
        page.get_by_role("button", name="Back to your page").wait_for(); page.wait_for_timeout(600)
        there = page.evaluate("document.querySelector('foliate-view').renderer.getContents()[0].doc.querySelector('h1').textContent")
        x, y, w, h = spot("a[href^='javascript']"); page.touchscreen.tap(x + w / 2, y + h / 2); page.wait_for_timeout(300)
        check("a tap on a note's number goes to the note, and a javascript: link does nothing", there == "Notes" and page.evaluate("window.__ran") is None and len(context.pages) == 1, there)
        page.click("[aria-label='Contents and text size']")
        page.click("[data-testid=chapters] button:has-text('The Second Lamp')")
        page.wait_for_function("() => document.querySelector('[data-testid=where]')?.innerText.startsWith('The Second Lamp')"); page.wait_for_timeout(1500)
        check("in Safari's engine too, nothing in a book runs or reaches the network", page.evaluate("window.__ran") is None and outside == [] and connections == [], f"{outside} {len(connections)}")

        # --- Sideways ----------------------------------------------------------------------------
        page.set_viewport_size(LANDSCAPE); page.wait_for_timeout(900)
        page.click("[aria-label='Contents and text size']")
        page.click("[data-testid=chapters] button:has-text('The First Lamp')"); settled()
        lefts = page.evaluate("""() => { const { doc } = document.querySelector('foliate-view').renderer.getContents()[0]; const frame = doc.defaultView.frameElement.getBoundingClientRect();
          return [...new Set([...doc.querySelectorAll('p')].flatMap((p) => [...p.getClientRects()].map((r) => Math.round(r.left + frame.left))))].filter((x) => x >= 0 && x < innerWidth); }""")
        check("held sideways, it shows two pages", len(lefts) == 2 and lefts[1] > 590, str(lefts))
        page.screenshot(path=SHOTS / "i4-sideways.png")

        # --- Listening ------------------------------------------------------------------------------
        page.evaluate("""async () => { const cache = await caches.open('library-narrator');
          for (const f of ['bundle.json', 'tokenizer.model', 'bos_before_voice.npy', 'text_conditioner.onnx', 'flow_lm_main_int8.onnx', 'flow_lm_flow_int8.onnx', 'mimi_decoder_int8.onnx'])
            await cache.put('https://huggingface.co/KevinAHM/pocket-tts-onnx/resolve/58a6d00cf13d239b6748cb0769f35c580a8f606c/onnx/english_2026-04/' + f, new Response('x')); }""")
        page.click("[aria-label='Close the book']")
        card = page.locator("[data-testid=book-file]"); card.wait_for()
        check("the app calls it an iPad", "kept on this iPad" in card.inner_text(), card.inner_text().replace("\n", " "))
        page.get_by_role("link", name="Listen").click()
        reading = until("the first words", "() => document.querySelector('[data-testid=narrator]')?.innerText.includes('% in')")
        check("the narrator reads, in AAC, which Safari surely plays", reading and page.evaluate("kinds") == ['audio/mp4; codecs="mp4a.40.2"'] and page.evaluate("said[0][0]") == "peter_yearsley", str(page.evaluate("kinds")))
        now = lambda: page.evaluate("sounds.at(-1).currentTime")
        check("in the player started by the tap itself", page.evaluate("sounds.length") == 1)
        page.wait_for_timeout(800); page.screenshot(path=SHOTS / "i5-listening.png")
        page.evaluate("stops.length = 0"); before = now()
        page.evaluate("screenOff(true)"); page.wait_for_timeout(5000); page.evaluate("screenOff(false)")
        gaps = page.evaluate("sounds.at(-1).buffered.length")
        check("with the screen off, the sound neither stops nor has a gap in it", page.evaluate("stops") == [] and now() - before > 4 and gaps == 1, f"{now() - before:.1f} s, {gaps}, {page.evaluate('stops')}")
        page.get_by_role("button", name="Pause").click(); paused = now(); page.wait_for_timeout(400)
        still = now() == paused
        page.get_by_role("button", name="Play").click(); page.wait_for_timeout(600)
        check("Pause and Play work", still and now() > paused)
        page.get_by_role("button", name="Change the narrator or speed").click()
        so_far = page.evaluate("said.length")
        page.locator("dialog").get_by_role("radio", name="Caro Davy").check()
        until("the new voice", f"() => said.length > {so_far} + 2")
        page.locator("dialog").get_by_role("button", name="1.3×").click()
        page.locator("dialog").get_by_role("button", name="Close").click()
        until("the new voice to be heard", "() => document.querySelector('[data-testid=narrator]').innerText.includes('% in')")
        before = now(); page.wait_for_timeout(1500)
        check("another narrator and speed carry on in the same sound", page.evaluate("said.at(-1)[0]") == "caro_davy" and page.evaluate("sounds.at(-1).playbackRate") == 1.3 and now() - before > 1.5 and page.evaluate("stops") in (["pause"], []), f"{now() - before:.1f} {page.evaluate('stops')}")
        page.click("[aria-label='Stop listening']")
        check("Stop puts the reading buttons back", page.locator("[data-testid=where]").count() == 1 and page.evaluate("sounds.at(-1).paused"))
        page.emulate_media(color_scheme="dark"); page.wait_for_timeout(500); page.screenshot(path=SHOTS / "i6-dark.png")

        # --- A PDF -----------------------------------------------------------------------------------
        page.emulate_media(color_scheme="light"); page.set_viewport_size(PORTRAIT)
        page.goto(f"{URL}#/book/middlemarch-george-eliot")
        page.get_by_role("link", name="Open the book").click()
        page.locator("[data-testid=where]").wait_for(); settled()
        contents = lambda: page.click("[aria-label='Contents and text size']")
        inside = lambda script: page.evaluate("(script) => { const { doc } = document.querySelector('foliate-view').renderer.getContents()[0]; return new Function('doc', `return ${script}`)(doc); }", script)
        contents(); page.click("[data-testid=chapters] button:has-text('The First Lamp')"); settled()
        page.screenshot(path=SHOTS / "i7-pdf-words.png")
        check("a PDF opens as words, mended", "The road went on past the harbour, and the lamplighter kept a well-known pace." in inside("doc.querySelector('p').textContent"), inside("doc.querySelector('p').textContent"))
        x, y, w, h = spot("p"); touch(x + 60, y + 14, x + 61, y + 14, 600); page.wait_for_timeout(200)
        check("a word in it can be held and chosen", ends() == 2 and "Save passage" in foot.inner_text())
        page.touchscreen.tap(410, 1000); page.wait_for_timeout(300)
        drawn = lambda *pages: until("the pages", f"() => {{ const {{ doc }} = document.querySelector('foliate-view').renderer.getContents()[0]; return {list(pages)}.every((n) => doc.querySelector(`#page-${{n}} img`)?.src.startsWith('blob:') && doc.querySelector(`#page-${{n}} img`).naturalWidth > 900); }}")
        contents(); page.click("dialog button:has-text('Printed pages')")
        page.locator("[data-testid=where]", has_text="Page 2 of 11").wait_for()
        check("its printed pages are drawn in Safari's engine", drawn(2, 3))
        page.wait_for_timeout(300); page.screenshot(path=SHOTS / "i8-pdf-page.png")
        touch(650, 600, 200, 620)
        check("a swipe turns one printed page", settled() == "Page 3 of 11", foot.inner_text())
        gestures = lambda: page.evaluate("getComputedStyle(document.querySelector('.page-touch')).touchAction")
        before = gestures()
        page.evaluate("Object.defineProperty(visualViewport, 'scale', { value: 2, configurable: true }); visualViewport.dispatchEvent(new Event('resize'))"); page.wait_for_timeout(200)
        closer = gestures(); touch(650, 600, 200, 620)
        stayed = settled()
        page.evaluate("delete visualViewport.scale; visualViewport.dispatchEvent(new Event('resize'))"); page.wait_for_timeout(200)
        check("two fingers look closer, and one then moves around the page without turning it", before == "pinch-zoom" and closer == "auto" and stayed == "Page 3 of 11" and gestures() == "pinch-zoom", f"{before} {closer} {stayed}")
        page.set_viewport_size(LANDSCAPE); page.wait_for_timeout(900)
        drawn(3, 4); page.wait_for_timeout(300); page.screenshot(path=SHOTS / "i9-pdf-sideways.png")
        lefts = page.evaluate("[3, 4].map((n) => { const { doc } = document.querySelector('foliate-view').renderer.getContents()[0]; return Math.round(doc.defaultView.frameElement.getBoundingClientRect().left + doc.querySelector(`#page-${n} img`).getBoundingClientRect().left); })")
        check("held sideways, it shows two printed pages", 0 <= lefts[0] < 590 <= lefts[1] < 1180 and foot.inner_text().strip() == "Pages 3 and 4 of 11", f"{lefts} {foot.inner_text()}")
        page.set_viewport_size(PORTRAIT); page.wait_for_timeout(900)
        so_far = page.evaluate("said.length")
        page.get_by_role("button", name="Listen", exact=True).click()
        until("the PDF", f"() => said.length > {so_far} + 5 && document.querySelector('[data-testid=narrator]')?.innerText.includes('% in')")
        heard = page.evaluate(f"said.slice({so_far}).map(([, text]) => text)")
        check("and Listen reads its words from the page shown", len(heard) > 5 and inside("doc.querySelectorAll('p').length") > 5 and not any("lamps" in h.lower() for h in heard), str(heard[:4]))
        page.click("[aria-label='Stop listening']")
        page.click("[aria-label='Close the book']"); page.get_by_role("link", name="Open the book").wait_for()
        started = []; page.on("worker", lambda w: started.append(w.url))
        page.get_by_role("link", name="Open the book").click(); page.locator("[data-testid=where]").wait_for(); settled()
        check("what was found in a PDF is kept on the iPad, so it's looked through once", inside("doc.querySelectorAll('p').length") > 5 and started == [], str(started))
        check("nothing in a PDF runs or reaches the network", page.evaluate("window.__ran") is None and outside == [] and connections == [], f"{outside} {len(connections)}")
        check("nothing outside was contacted", outside == [], str(outside[:3]))
        before = len(errors)
        for part in (0, 100, 200):
            touch(650, 600, 200, 620); page.wait_for_timeout(part)
            page.click("[aria-label='Close the book']"); page.get_by_role("link", name="Open the book").wait_for(); page.wait_for_timeout(450)
            page.get_by_role("link", name="Open the book").click(); page.locator("[data-testid=where]").wait_for(); page.wait_for_timeout(300)
        check("a book can be closed at any point in a swipe", len(errors) == before, "; ".join(errors[before:][:3]))
        check("no page errors", not errors, "; ".join(errors[:3]))
        context.close(); browser.close()
finally:
    site.stop(); hum_site.shutdown()
finish()

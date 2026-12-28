"""Browser test of listening: the narrator reads a book aloud, the pages follow, and its code can't reach the app's token.

No voice is downloaded. First the real speech worker runs, with Hugging Face
stood in for by files that aren't the ones expected. Then a stand-in worker hums
each sentence and notes what it was asked to say, so everything around the voice
can be tested in real time.
"""
import re, shutil, sys, tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright
from harness import CHROME, HUM, OWNER, REPO, TOKEN, check, fake_github, finish, sample_vault, serve
from sample_epub import sample
import sample_pdf

SHOTS = Path(sys.argv[1]); SHOTS.mkdir(exist_ok=True)
DIST = Path(sys.argv[2] if len(sys.argv) > 2 else tempfile.mkdtemp(prefix="e2e-dist-"))
PORT = 4203; HUMMING = 4204
SLUG = "bleak-house-charles-dickens"

# What the narrator's code would try, from inside the worker where it runs.
TRY = """async () => {
  const reach = (url) => Promise.race([fetch(url).then(() => 'reached', () => 'refused'), new Promise((done) => setTimeout(() => done('sent'), 1500))]);
  return { storage: ['indexedDB', 'caches', 'cookieStore', 'localStorage'].filter((name) => name in self),
           github: await reach('https://api.github.com/user'), host: await reach('https://huggingface.co/'), own: await reach('/library/favicon.svg'),
           code: await import('data:text/javascript,export default 1').then(() => 'ran', () => 'refused') };
}"""

# Lets the test see the sound, the marks on the page and what was said, and turn the screen off.
SPY = """
window.said = []; window.sounds = []; window.stops = []; window.off = false;
new BroadcastChannel('narrator-test').onmessage = ({ data }) => said.push(data);
const Sound = window.Audio;
window.Audio = function () { const a = new Sound(); sounds.push(a); for (const e of ['pause', 'ended', 'error']) a.addEventListener(e, () => stops.push(e)); return a; };
const attach = Element.prototype.attachShadow;
Element.prototype.attachShadow = function (options) { return attach.call(this, { ...options, mode: 'open' }); };
Object.defineProperty(document, 'hidden', { get: () => window.off });
window.screenOff = (off) => { window.off = off; document.dispatchEvent(new Event('visibilitychange')); };
"""

outside, held = [], []

def let_go():
    while held:
        held.pop().fulfill(status=200, headers={"Access-Control-Allow-Origin": "*"}, body=b"x" * 24381)

def vault():
    repo = sample_vault()
    repo["raw/Bleak House - Charles Dickens.epub"] = sample()
    repo["raw/Middlemarch - George Eliot.pdf"] = sample_pdf.book()
    return repo

def connected(browser, url, script=""):
    """The app on a new phone, connected to the vault and opened a second time, as the narrator needs."""
    context = browser.new_context(viewport={"width": 360, "height": 780}, device_scale_factor=2, is_mobile=True, has_touch=True, permissions=["clipboard-read", "clipboard-write"])
    context.set_default_timeout(8000)
    if script: context.add_init_script(script)
    context.route(lambda u: not u.startswith((url, "blob:", "data:")), lambda route: (outside.append(route.request.url), route.abort()))
    context.route("https://covers.openlibrary.org/**", lambda route: route.fulfill(status=404, body=""))
    context.route("https://api.github.com/**", fake_github(vault(), [], {"offline_github": False}))
    context.route("https://huggingface.co/**", lambda route: held.append(route))
    page = context.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)[:300]))
    page.goto(url)
    page.get_by_label("Vault repository").fill(f"{OWNER}/{REPO}")
    page.get_by_label("GitHub token").fill(TOKEN)
    page.get_by_role("button", name="Connect").click()
    page.locator(".lib-nav").wait_for()
    page.evaluate("navigator.serviceWorker.ready.then(() => 1)")
    return context, page, errors

site = serve(str(DIST), PORT)
# The same app, with the stand-in for its worker.
humming = Path(f"{DIST}-humming")
shutil.rmtree(humming, ignore_errors=True); shutil.copytree(DIST, humming)
for file in humming.glob("workers/worker-*.js"): file.write_text(HUM)
hum_site = serve(str(humming), HUMMING, build=False)
try:
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=CHROME)

        # --- The real worker ----------------------------------------------------------
        URL = f"http://localhost:{PORT}/library/"
        context, page, errors = connected(browser, URL)
        check("the site itself, like GitHub Pages, doesn't let a page use several processor cores", not page.evaluate("crossOriginIsolated"))
        page.goto(f"{URL}#/settings")
        page.get_by_test_id("narrator-card").get_by_role("button", name="Hear Peter Yearsley").click()
        page.get_by_text("Close Library, open it again").wait_for()
        check("so the first time the app is opened, the narrator asks for it to be opened again", True)
        # As the voice test left a phone: its own page's service worker, a model file, a voice and results.
        page.evaluate("""async () => {
          const old = await caches.open('library-voice-test');
          const model = 'https://huggingface.co/KevinAHM/pocket-tts-onnx/resolve/58a6d00cf13d239b6748cb0769f35c580a8f606c/onnx/english_2026-04/';
          await old.put(model + 'bundle.json', new Response('kept')); await old.put(model + 'other', new Response('x'));
          localStorage.setItem('library-voice-test', '{}'); localStorage.setItem('someone-elses', '1');
        }""")
        page.goto(f"{URL}#/settings"); page.reload()
        card = page.get_by_test_id("narrator-card")
        card.wait_for()
        page.wait_for_function("caches.has('library-voice-test').then((has) => !has)")
        left = page.evaluate("""async () => [Object.keys(localStorage).sort(), (await (await caches.open('library-narrator')).keys()).map((r) => r.url.split('/').pop())]""")
        check("what the voice test left is cleared, but for the narrator's own files", left == [["someone-elses"], ["bundle.json"]], str(left))
        page.evaluate("caches.delete('library-narrator')")
        check("from then on the app may use several cores", page.evaluate("crossOriginIsolated"))
        check("Peter Yearsley is the narrator, and others can be chosen", card.get_by_role("radio", name="Peter Yearsley").is_checked() and card.get_by_role("radio").count() == 4)
        check("Settings says how much is downloaded", "125.5 MB" in card.inner_text())
        page.screenshot(path=SHOTS / "l1-settings.png", full_page=True)
        with page.expect_worker() as started:
            card.get_by_role("button", name="Hear Peter Yearsley").click()
        page.wait_for_timeout(500)
        got = started.value.evaluate(TRY)
        check("the narrator's code finds no storage", got["storage"] == [], str(got["storage"]))
        check("it can't connect to GitHub or anywhere else", got["github"] == got["host"] == "refused", str(got))
        check("it can load its own parts from this site, but no code from elsewhere", got["own"] == "reached" and got["code"] == "refused", str(got))
        let_go()
        card.get_by_text("not the one expected").wait_for()
        check("a changed file is refused, and not kept", page.evaluate("caches.open('library-narrator').then((c) => c.keys()).then((k) => k.length)") == 0)
        check("a sample leaves no record of listening", card.get_by_test_id("last-listened").count() == 0)
        page.goto(f"{URL}#/book/{SLUG}")
        page.get_by_role("link", name="Listen").click()
        page.get_by_role("button", name="Download and listen").click()
        page.wait_for_function("() => document.querySelector('[data-testid=narrator]')")
        page.wait_for_timeout(500); let_go()
        page.locator("[data-testid=toast]", has_text="not the one expected").wait_for()
        page.locator("[data-testid=where]").wait_for()
        page.goto(f"{URL}#/settings")
        check("a listening that failed can still be copied", "It ended with an error" in card.get_by_test_id("last-listened").inner_text() and card.get_by_role("button", name="Copy for Claude").is_enabled())
        check("no page errors with the real worker", not errors, "; ".join(errors[:3]))
        context.close()

        # --- Reading a book, with the stand-in ------------------------------------------
        URL = f"http://localhost:{HUMMING}/library/"
        context, page, errors = connected(browser, URL, SPY)
        narrator = page.get_by_test_id("narrator")
        said = lambda: page.evaluate("said")
        texts = lambda: [text for _, text in said()]
        leaf = lambda: next(f for f in page.frames if f.url.startswith("blob:") and f.locator("h1").count())
        now = lambda: page.evaluate("sounds.at(-1).currentTime")
        def until(what, script, **limit):
            try: page.wait_for_function(script, **limit); return True
            except Exception as e: print(f"      waiting for {what}: {str(e).splitlines()[0]}"); return False

        page.goto(f"{URL}#/book/{SLUG}"); page.reload()
        page.get_by_role("link", name="Listen").click()
        sheet = page.locator("dialog")
        sheet.get_by_role("button", name="Download and listen").wait_for()
        page.wait_for_timeout(300); page.screenshot(path=SHOTS / "l2-first-time.png")
        check("the first time, it says how much it will download", "125.5 MB" in sheet.inner_text() and "Peter Yearsley" in sheet.inner_text() and said() == [])
        sheet.get_by_role("button", name="Download and listen").click()
        until("the first words", "() => sounds.at(-1)?.currentTime > 0.5 && said.length > 8")
        check("it reads the book from its start, in Peter Yearsley's voice, without the number of a note",
              said()[:4] == [["peter_yearsley", t] for t in ["The First Lamp", "A marked sentence for the test.", "Paragraph one one.", "The lamp was lit early and the street stayed quiet, so she read on by the window until the page turned itself."]], str(said()[:4]))
        page.locator("svg polyline, svg [stroke], svg rect").first.wait_for(state="attached")
        until("the page to say where it is", "() => document.querySelector('[data-testid=narrator]').innerText.includes('% in')")
        page.screenshot(path=SHOTS / "l3-reading.png")
        # The model's files, so it isn't offered again.
        page.evaluate("""async () => { const cache = await caches.open('library-narrator');
          for (const f of ['bundle.json', 'tokenizer.model', 'bos_before_voice.npy', 'text_conditioner.onnx', 'flow_lm_main_int8.onnx', 'flow_lm_flow_int8.onnx', 'mimi_decoder_int8.onnx'])
            await cache.put('https://huggingface.co/KevinAHM/pocket-tts-onnx/resolve/58a6d00cf13d239b6748cb0769f35c580a8f606c/onnx/english_2026-04/' + f, new Response('x')); }""")
        page_of = lambda: leaf().evaluate("frameElement.getBoundingClientRect().left")
        at = page_of()
        skip = lambda seconds: page.evaluate("(s) => { sounds.at(-1).currentTime += s; }", seconds)
        skip(8)                                   # The stand-in takes 14 seconds over the first page.
        for _ in range(100):
            if page_of() < at - 300: break
            page.wait_for_timeout(100)
        check("the pages turn with the voice", page_of() < at - 300, f"{at} -> {page_of()}")
        page.keyboard.press("ArrowRight"); page.wait_for_timeout(500); page.keyboard.press("ArrowRight"); page.wait_for_timeout(500)
        away = page_of()
        page.wait_for_timeout(700)
        back = page.get_by_role("button", name="Back to the voice")
        check("a page turned by hand stays, with a way back to the voice", page_of() == away and back.count() == 1)
        page.screenshot(path=SHOTS / "l4-turned-away.png")
        back.click(); page.wait_for_timeout(900)
        check("which goes back to it", page_of() > away + 300 and narrator.count() == 1, f"{away} -> {page_of()}")

        page.get_by_role("button", name="Pause").click()
        paused = now(); page.wait_for_timeout(500)
        check("Pause pauses it", now() == paused and page.get_by_role("button", name="Play").count() == 1)
        page.get_by_role("button", name="Play").click(); page.wait_for_timeout(400)
        check("and Play goes on", now() > paused)
        before = now()
        page.get_by_role("button", name="Back 15 seconds").click(); page.wait_for_timeout(300)
        check("Back goes back to the start of what was read 15 seconds ago", before - 19 < now() < before - 14, f"{before} -> {now()}")
        skip(14); page.wait_for_timeout(400)

        # --- Another narrator, and another speed -------------------------------------------
        page.get_by_role("button", name="Change the narrator or speed").click()
        so_far = len(said())
        page.wait_for_timeout(300); page.screenshot(path=SHOTS / "l5-choose.png")
        sheet.get_by_role("radio", name="Caro Davy").check()
        until("the new voice", f"() => said.length > {so_far} + 3")
        new = said()[so_far:]
        check("a narrator chosen while listening goes on from the same line", {v for v, _ in new} == {"caro_davy"} and new[0][1] in texts()[:so_far] and new[0][1] != "The First Lamp", str(new[0]))
        sheet.get_by_role("button", name="1.3×").click()
        check("the speed changes at once", page.evaluate("sounds.at(-1).playbackRate") == 1.3)
        sheet.get_by_role("button", name="Close").click()
        until("the new voice to be heard", "() => document.querySelector('[data-testid=narrator]').innerText.includes('% in')")
        check("the buttons say who is reading and how fast", "Caro Davy, 1.3×" in page.locator(".who").inner_text())

        # --- The screen off -----------------------------------------------------------------
        page.evaluate("stops.length = 0"); before = now()
        page.evaluate("screenOff(true)"); page.wait_for_timeout(6500); page.evaluate("screenOff(false)")
        check("with the screen off, the sound neither stops nor ends", page.evaluate("stops") == [] and now() - before > 7.5, f"{now() - before:.1f} s, {page.evaluate('stops')}")
        page.wait_for_timeout(700)
        check("and the page catches up when it's back on", narrator.count() == 1 and page.evaluate("sounds.length") == 1)

        # --- Stopping, and coming back --------------------------------------------------------
        page.get_by_role("button", name="Stop listening").click()
        stopped = page.locator("[data-testid=where]").inner_text()
        check("Stop puts the reading buttons back", page.evaluate("sounds.at(-1).paused") and page.get_by_role("button", name="Next page").count() == 1)
        kept = page.evaluate("""() => new Promise((done) => { const open = indexedDB.open('library-app'); open.onsuccess = () => {
          const db = open.result; const found = []; let left = db.objectStoreNames.length;
          for (const name of db.objectStoreNames) { const all = db.transaction(name).objectStore(name).getAll(); all.onsuccess = () => { found.push(...all.result.filter((r) => r?.passages)); if (!--left) { db.close(); done(found[0]); } }; }
        }; })""")
        page.click("[aria-label='Close the book']")
        page.locator("[data-testid=book-file]").wait_for()
        so_far = len(said())
        page.get_by_role("link", name="Listen").click()
        until("it to go on", f"() => said.length > {so_far} + 2")
        again = said()[so_far:]
        check("the book goes on where the voice stopped, with the narrator and speed chosen for it",
              again[0][0] == "caro_davy" and again[0][1] in texts()[:so_far] and again[0][1] != "The First Lamp" and page.evaluate("sounds.at(-1).playbackRate") == 1.3 and kept["narrator"] == "caro_davy" and kept["fraction"] > 0, f"{again[0]} {kept['chapter']} {kept['fraction']:.2f}; {stopped}")

        # --- A chapter's odd parts, and something going wrong ------------------------------------
        page.click("[aria-label='Stop listening']")
        page.click("[aria-label='Contents and text size']")
        page.click("[data-testid=chapters] button:has-text('The Second Lamp')")
        page.locator("[data-testid=where]", has_text="The Second Lamp").wait_for()
        page.wait_for_timeout(400); so_far = len(said())
        sounds = page.evaluate("sounds.length")
        page.get_by_role("button", name="Listen").evaluate("(button) => { button.click(); button.click(); }")
        until("the second chapter", f"() => said.length > {so_far} + 5")
        check("two quick taps start one voice, not two", page.evaluate("sounds.length") == sounds + 1)
        check("it reads from the page shown, without page numbers or hidden words",
              texts()[so_far:so_far + 5] == ["The Second Lamp", "He met Saint Ives, at the door.", "“Is it late?”", "he asked.", "Paragraph two one."], str(texts()[so_far:so_far + 5]))
        page.click("[aria-label='Stop listening']")

        # --- Changing one's mind before the voice starts ---------------------------------------
        so_far = len(said())
        page.evaluate("() => { document.querySelector('[aria-label=Listen]').click(); document.querySelector('[aria-label=\"Close the book\"]').click(); }")
        page.locator("[data-testid=book-file]").wait_for(); page.wait_for_timeout(1200)
        check("closing the book just after a tap on Listen starts no voice", len(said()) == so_far and page.evaluate("sounds.every((s) => s.paused || !s.src)"), str(said()[so_far:]))
        page.evaluate("() => { [...document.querySelectorAll('[data-testid=book-file] a')].at(-1).click(); setTimeout(() => history.back()); }")
        page.wait_for_timeout(800); page.locator("[data-testid=book-file]").wait_for()
        page.get_by_role("link", name="Open the book").click()
        page.locator("[data-testid=where]").wait_for(); page.wait_for_timeout(1200)
        check("backing out of a Listen before the book is there doesn't make the next opening read aloud", len(said()) == so_far and narrator.count() == 0, str(said()[so_far:]))

        page.evaluate("new BroadcastChannel('narrator-test').postMessage('break')")
        # The stand-in is started afresh each time, so it's told once it's there.
        page.get_by_role("button", name="Listen").click(); page.wait_for_timeout(600)
        page.evaluate("new BroadcastChannel('narrator-test').postMessage('break')")
        page.get_by_role("button", name="Change the narrator or speed").click()
        sheet.get_by_role("radio", name="Bill Boerst").check()
        page.locator("[data-testid=toast]", has_text="The stand-in broke.").wait_for()
        sheet.get_by_role("button", name="Close").click()
        page.locator("[data-testid=where]").wait_for()
        check("when the narrator fails, it says why and gives the reading buttons back", page.evaluate("sounds.at(-1).paused"))
        page.click("[aria-label='Contents and text size']")
        page.click("[data-testid=chapters] button:has-text('Notes')")
        page.locator("[data-testid=where]", has_text="Notes").wait_for(); page.wait_for_timeout(400)
        page.get_by_role("button", name="Listen").click()
        page.locator("[data-testid=toast]", has_text="reached the end of the book").wait_for()
        check("at the end of the book it says so, and stops", page.locator("[data-testid=where]").count() == 1)

        # --- What Settings keeps ------------------------------------------------------------------
        page.click("[aria-label='Contents and text size']")
        page.click("[data-testid=chapters] button:has-text('The First Lamp')")
        page.locator("[data-testid=where]", has_text="The First Lamp").wait_for(); page.wait_for_timeout(400)
        page.get_by_role("button", name="Listen").click()
        until("it to go on", "() => sounds.at(-1).currentTime > 1 && document.querySelector('[data-testid=narrator]')?.innerText.includes('% in')")
        page.evaluate("screenOff(true)"); page.wait_for_timeout(6500)
        page.evaluate("Object.defineProperty(sounds.at(-1), 'pause', { value: () => {} })")
        page.goto("about:blank"); page.goto(f"{URL}#/settings")          # As if Android had closed it.
        card = page.get_by_test_id("narrator-card"); card.wait_for()
        last = card.get_by_test_id("last-listened").inner_text()
        check("Settings says how the last listening went, even one cut off with the screen off", "times as fast as it's spoken" in last and "With the screen off for 5 s, it read for 5 s." in last and "The phone closed Library while the screen was off" in last, last.replace("\n", " "))
        page.screenshot(path=SHOTS / "l6-last-time.png", full_page=True)
        card.get_by_role("button", name="Copy for Claude").click()
        page.locator("[data-testid=toast]", has_text="Copied").wait_for()
        copied = page.evaluate("navigator.clipboard.readText()")
        check("and copies it as text", copied.startswith("Library's narrator, ") and "Bill Boerst at 1.3×" in copied and "- With the screen off" in copied, copied)
        card.get_by_role("radio", name="Stuart Bell").check()
        card.get_by_role("button", name="Hear Stuart Bell").click()
        until("the sample", "() => said.length >= 3")
        check("Settings lets you hear the narrator chosen for every book", {v for v, _ in said()} == {"stuart_bell"} and "Looking through the telescope" in texts()[1], str(said()))
        card.get_by_role("button", name="Stop", exact=True).click()

        # --- A PDF ------------------------------------------------------------------------------------
        page.goto(f"{URL}#/book/middlemarch-george-eliot")
        page.get_by_role("link", name="Open the book").click()
        page.locator("[data-testid=where]").wait_for()
        page.click("[aria-label='Contents and text size']"); page.click("[data-testid=chapters] button:has-text('The First Lamp')"); page.wait_for_timeout(500)
        page.click("[aria-label='Contents and text size']"); page.click("dialog button:has-text('Printed pages')")
        page.locator("[data-testid=where]", has_text="Page 2 of 11").wait_for()
        so_far = len(said())
        page.get_by_role("button", name="Listen", exact=True).click()
        until("the PDF", f"() => said.length > {so_far} + 12 && document.querySelector('[data-testid=narrator]')?.innerText.includes('% in')")
        heard = texts()[so_far:]
        page.wait_for_timeout(400); page.screenshot(path=SHOTS / "l7-pdf.png")
        check("a PDF is read aloud from the printed page shown, its words mended and the numbers of notes left out",
              heard[1:5] == ["The First Lamp", "A marked sentence for the test.", "The road went on past the harbour, and the lamplighter kept a well-known pace.", "Nobody had seen the understanding between them, or the half-forgotten letter."]
              and leaf().locator("img").count() == 0, str(heard[:6]))
        for _ in range(8): skip(6); page.wait_for_timeout(250)
        heard = " ".join(texts()[so_far:])
        check("over the page, without the title at the top of it, its number or the note at its foot",
              "paragraph twenty-four." in heard and not re.search(r"three lamps|note at the foot|\b3\b", heard, re.I), heard[-300:])
        page.get_by_role("button", name="Stop listening").click()
        page.click("[aria-label='Close the book']"); page.locator("[data-testid=book-file]").wait_for()
        page.goto(f"{URL}#/settings"); card.wait_for()

        others = set(page.evaluate("caches.keys()"))
        card.get_by_role("button", name="Remove the download").click()
        card.get_by_role("button", name="Remove the download").wait_for(state="detached")
        check("removing the download leaves the app's own files alone", others - set(page.evaluate("caches.keys()")) == {"library-narrator"})

        # --- With the site gone ---------------------------------------------------------------------
        hum_site.stop()
        page.reload(); card.wait_for()
        check("the narrator chosen is kept", card.get_by_role("radio", name="Stuart Bell").is_checked())
        card.get_by_role("button", name="Hear Stuart Bell").click()
        check("with the site shut down, the narrator's code still starts", until("the sample", "() => said.length >= 3") and page.evaluate("crossOriginIsolated"))
        check("nothing outside was contacted", outside == [], str(outside))
        check("no page errors", not errors, "; ".join(errors[:3]))
        browser.close()
finally:
    site.stop(); hum_site.stop()
finish()

"""Browser test of reading PDFs from the vault: as words that fit the screen, and as their printed pages.

The PDFs come from sample_pdf.py. One tries to run code and reach the network.
"""
import re, socket, sys, tempfile, threading
from pathlib import Path
from playwright.sync_api import sync_playwright
from harness import CHROME, OWNER, REPO, TOKEN, check, fake_github, finish, git_sha, sample_vault, serve
from sample_epub import sample
import sample_pdf

SHOTS = Path(sys.argv[1]); SHOTS.mkdir(exist_ok=True)
DIST = sys.argv[2] if len(sys.argv) > 2 else tempfile.mkdtemp(prefix="e2e-dist-")
PORT = 4207; URL = f"http://localhost:{PORT}/library/"
BLEAK, WAVES, MIDDLE = "raw/Bleak House - Charles Dickens.pdf", "raw/the-waves-virginia-woolf.pdf", "raw/scan0042.pdf"

beacon, connections = socket.create_server(("127.0.0.1", 0)), []
def listen():
    while True:
        connection, _ = beacon.accept()
        connections.append(1); connection.close()
threading.Thread(target=listen, daemon=True).start()

repo = sample_vault()
repo[BLEAK] = sample_pdf.book(beacon=f"127.0.0.1:{beacon.getsockname()[1]}")
repo[WAVES] = sample_pdf.locked()
repo[MIDDLE] = sample_pdf.scan()
calls, outside, workers, errors = [], [], [], []
state = {"offline_github": False}
fetched = lambda path: len([c for c in calls if c[1] == f"/git/blobs/{git_sha(repo[path])}"])
notes = lambda: sorted(p for p in repo if p.startswith("inbox/") and "-note-" in p and "2026-11-21" not in p)

server = serve(DIST, PORT)
try:
    with sync_playwright() as p:
        ctx = p.chromium.launch_persistent_context(
            tempfile.mkdtemp(), executable_path=CHROME, headless=True, viewport={"width": 360, "height": 780}, device_scale_factor=2,
            is_mobile=True, has_touch=True, service_workers="block", locale="en-GB", timezone_id="America/Toronto", color_scheme="light")
        ctx.set_default_timeout(8000)
        ctx.route(lambda url: not url.startswith((URL, "blob:", "data:")), lambda r: (outside.append(r.request.url), r.abort()))
        ctx.route("https://covers.openlibrary.org/**", lambda r: r.fulfill(status=404, body=""))
        ctx.route("https://api.github.com/**", fake_github(repo, calls, state))
        page = ctx.pages[0]
        page.on("pageerror", lambda e: errors.append(str(e)[:300]))
        page.on("worker", lambda w: workers.append(w.url))
        card = page.locator("[data-testid=book-file]")
        leaf = lambda: next(f for f in page.frames if f.url.startswith("blob:"))
        where = lambda: page.locator("[data-testid=where]").inner_text()

        def settled():
            page.wait_for_timeout(400); before = None
            for _ in range(40):
                now = where() if page.locator("[data-testid=where]").count() else ""
                if now == before: return now
                before = now; page.wait_for_timeout(120)

        def drawn(number, kind="[data-of='%d']"):
            """The picture in a page's place, once it's drawn: its size, and how many colours are in it."""
            chosen = "img" + kind % number
            for _ in range(60):
                if leaf().evaluate("(q) => document.querySelector(q)?.src.startsWith('blob:') && document.querySelector(q).complete", chosen): break
                page.wait_for_timeout(100)
            return leaf().evaluate("""async (q) => {
                const img = document.querySelector(q), c = document.createElement('canvas'); c.width = c.height = 40;
                const g = c.getContext('2d'); g.drawImage(img, 0, 0, 40, 40);
                const d = g.getImageData(0, 0, 40, 40).data, seen = new Set();
                for (let i = 0; i < d.length; i += 4) seen.add((d[i] >> 5) + ',' + (d[i + 1] >> 5) + ',' + (d[i + 2] >> 5));
                return { src: img.src.slice(0, 5), width: img.naturalWidth, shape: img.naturalWidth / img.naturalHeight, colours: seen.size };
            }""", chosen)

        def open_book(slug):
            page.goto(f"{URL}#/book/{slug}")
            page.click("[data-testid=book-file] a:has-text('Open the book')")

        def contents():
            page.click("[aria-label='Contents and text size']")
            return page.locator("dialog")

        def two_fingers(start, end):
            """Two fingers on the middle of the page, going from one distance apart to another."""
            def touch(kind, *apart):
                cdp.send("Input.dispatchTouchEvent", {"type": kind, "touchPoints": [{"x": 180 + d, "y": 400, "id": i} for a in apart for i, d in enumerate((-a, a))]})
            touch("touchStart", start)
            for step in range(1, 13):
                touch("touchMove", start + (end - start) * step / 12)
                page.wait_for_timeout(16)
            touch("touchEnd")
            page.wait_for_timeout(400)

        page.goto(URL)
        page.fill("input[placeholder='owner/vault']", f"{OWNER}/{REPO}")
        page.fill("input[type=password]", TOKEN)
        page.click("button:has-text('Connect')")
        page.wait_for_selector("[data-testid=desk]")

        # --- A PDF with words in it --------------------------------------------------
        page.goto(URL + "#/book/bleak-house-charles-dickens"); card.wait_for()
        check("a book page offers its PDF, not yet fetched", "Open the book" in card.inner_text() and "PDF, 0.1 MB" in card.inner_text() and fetched(BLEAK) == 0, card.inner_text().replace("\n", " "))
        page.click("[data-testid=book-file] a:has-text('Open the book')")
        page.wait_for_selector("[data-testid=where]"); settled()
        check("the book opens at its title, as words", leaf().locator("h1").inner_text() == "The Three Lamps" and leaf().locator("img").count() == 0)
        dialog = contents()
        names = page.locator("[data-testid=chapters] button").all_inner_texts()
        page.screenshot(path=str(SHOTS / "p1-contents.png"))
        check("its own contents are offered, and both ways of showing it", [n.strip() for n in names] == ["The First Lamp", "The Second Lamp", sample_pdf.LONG] and dialog.locator("[aria-pressed=true]").first.inner_text() == "Words", str(names))
        page.click("[data-testid=chapters] button:has-text('The First Lamp')"); settled()
        page.screenshot(path=str(SHOTS / "p2-words.png"))
        body = leaf().locator("body").inner_text()
        words = leaf().locator("p").all_inner_texts()
        check("running titles and page numbers are left out", "THE THREE LAMPS" not in body and not any(w.strip().isdigit() for w in words), str(words)[:200])
        check("words divided between lines are whole, and those with a hyphen keep it",
              words[0].startswith("A marked sentence for the test1. The road went on past the harbour, and the lamplighter kept a well-known pace.") and "the understanding between them, or the half-forgotten letter." in words[0], words[0])
        over = [w for w in leaf().locator("p").all() if w.locator("[data-page]").count() and not w.evaluate("(p) => p.firstChild.nodeType === 1")]
        check("a paragraph goes on over the page as one", len(over) == 2 and all(re.search(r", in paragraph \d+\.$", o.inner_text().strip()) for o in over), str([o.inner_text()[-30:] for o in over]))
        check("the note at the foot of the page is set apart, whole", leaf().locator("aside[role=doc-footnote]").inner_text() == "1. A note at the foot of the page, which is not read aloud with the story.")
        check("a tag in the words is only words", words[1] == "It said <script>window.__ran = 1</script> & <img src=x onerror=alert(1)> on the wall, in plain letters." and leaf().locator("script, img").count() == 0, words[1])
        first = where()
        page.touchscreen.tap(330, 400)
        check("a tap turns the page", settled() != first, where())
        page.touchscreen.tap(30, 400); settled()

        contents(); page.click("[data-testid=chapters] button:has-text('The Third Lamp')"); settled()
        across = page.evaluate("[...document.querySelectorAll('.reader > *, .reader-foot > *, .reader-top > *')].map((e) => Math.round(e.getBoundingClientRect().right))")
        check("a chapter with a long name fits the screen, buttons and all", where().startswith(sample_pdf.LONG[:20]) and max(across) <= 360, str(across))
        contents(); page.click("[data-testid=chapters] button:has-text('The First Lamp')"); settled()

        # --- A passage ---------------------------------------------------------------------
        box = leaf().locator("p").first.bounding_box()
        cdp = ctx.new_cdp_session(page)
        mouse = lambda kind, x, held: cdp.send("Input.dispatchMouseEvent", {"type": kind, "x": x, "y": box["y"] + 14, "button": "left", "buttons": held, "clickCount": 1})
        mouse("mousePressed", box["x"] + 30, 1)
        for i in range(1, 9): mouse("mouseMoved", box["x"] + 30 + i * 25, 1)
        mouse("mouseReleased", box["x"] + 230, 0)
        page.click("button:has-text('Save passage')")
        chosen = page.locator("dialog .passage-words").inner_text()
        page.click("dialog button:has-text('Send to the vault')")
        for _ in range(50):
            if notes(): break
            page.wait_for_timeout(100)
        text = repo[notes()[0]].decode() if notes() else ""
        check("a passage goes to the vault as from any book", len(chosen) > 5 and f"> {chosen}" in text and 'progress: "The First Lamp, ' in text, text)

        # --- A picture, and the printed pages -------------------------------------------------
        contents(); page.click("[data-testid=chapters] button:has-text('The Second Lamp')"); settled()
        for _ in range(8):
            shown = leaf().locator("figure img").bounding_box()
            if 0 <= shown["x"] < 360: break
            page.click("[aria-label='Next page']"); settled()
        found = drawn(5)
        page.wait_for_timeout(200)
        page.screenshot(path=str(SHOTS / "p3-picture.png"))
        check("a picture is shown among the words, in its own shape", found["src"] == "blob:" and abs(found["shape"] - 4 / 3) < 0.03 and found["colours"] > 5 and 120 < shown["width"] <= 340, f"{found} {shown}")
        contents(); page.click("dialog button:has-text('Printed pages')")
        page.wait_for_selector("[data-testid=where] >> text=Page 5 of 11")
        found = drawn(5)
        page.wait_for_timeout(200)
        page.screenshot(path=str(SHOTS / "p4-printed.png"))
        shown = leaf().locator("#page-5 img").bounding_box()
        check("the same page can be seen as it was printed", found["width"] >= 700 and abs(found["shape"] - 2 / 3) < 0.01 and found["colours"] > 5 and 0 <= shown["x"] < 40, f"{found} {shown}")
        page.touchscreen.tap(330, 400); settled()
        check("one tap turns one page", where() == "Page 6 of 11", where())
        two_fingers(40, 90)
        closer = page.evaluate("visualViewport.scale")
        two_fingers(150, 20)
        back = page.evaluate("visualViewport.scale")
        check("two fingers look closer at it, without turning it", closer > 1.5 and back == 1 and settled() == "Page 6 of 11", f"{closer} {back} {where()}")
        dialog = contents()
        page.screenshot(path=str(SHOTS / "p5-go-to-page.png"))
        page.fill("dialog input[type=number]", "11"); page.click("dialog button:has-text('Go to page')"); settled()
        check("any page can be gone to by its number", where() == "Page 11 of 11" and drawn(11)["colours"] > 1, where())
        before = leaf().evaluate("[...document.images].filter((i) => i.src.startsWith('blob:')).map((i) => +i.dataset.of)")
        check("pages far away aren't kept drawn", 1 not in before and 2 not in before and 11 in before, str(before))
        page.click("[aria-label='Close the book']"); card.wait_for()
        page.click("[data-testid=book-file] a:has-text('Open the book')")
        page.wait_for_selector("[data-testid=where]"); settled()
        check("it opens again as it was left", where() == "Page 11 of 11" and fetched(BLEAK) == 1, where())
        contents(); page.click("[data-testid=passages] button"); page.wait_for_timeout(500)
        page.wait_for_selector("[data-testid=where] >> text=The First Lamp"); settled()
        check("a saved passage is found in the words", leaf().locator("p").count() > 0 and page.evaluate("document.querySelector('foliate-view').renderer.getContents()[0].overlayer.element.children.length") == 1)
        used = len(workers)
        page.click("[aria-label='Close the book']"); card.wait_for()
        page.click("[data-testid=book-file] a:has-text('Open the book')")
        page.wait_for_selector("[data-testid=where]"); settled()
        check("a PDF is looked through only once", len(workers) == used and leaf().locator("p").count() > 0, f"{used} -> {len(workers)}")
        page.emulate_media(color_scheme="dark"); page.wait_for_timeout(400)
        colours = leaf().evaluate("[getComputedStyle(document.documentElement).backgroundColor, getComputedStyle(document.querySelector('p')).color]")
        check("the words follow the dark theme", colours == ["rgb(3, 11, 3)", "rgb(242, 225, 227)"], str(colours))
        contents(); page.click("[data-testid=chapters] button:has-text('The Third Lamp')"); settled()
        contents(); page.click("dialog button:has-text('Printed pages')"); page.wait_for_selector("[data-testid=where] >> text=Page"); settled(); drawn(8); page.wait_for_timeout(300)
        check("from a chapter that starts part-way down a page, that page is shown", where() == "Page 8 of 11", where())
        page.screenshot(path=str(SHOTS / "p6-printed-dark.png"))
        page.emulate_media(color_scheme="light")
        page.wait_for_timeout(500)
        check("nothing in a PDF runs, reaches the network or even connects", page.evaluate("window.__ran") is None and leaf().evaluate("window.__ran === undefined") and outside == [] and connections == [] and len(ctx.pages) == 1, f"{outside} {len(connections)}")
        policy = leaf().evaluate("document.querySelector('meta[http-equiv]')?.content")
        check("its pages carry the same lock as an EPUB's", policy.startswith("default-src 'none'") and page.evaluate("document.querySelector('foliate-view').renderer.getContents()[0].doc.defaultView.frameElement.getAttribute('sandbox')") == "allow-same-origin", policy)
        page.click("[aria-label='Close the book']")

        # --- A scan -----------------------------------------------------------------------------
        page.goto(URL + "#/book/middlemarch-george-eliot")
        page.click("button:has-text('Choose its file')")
        page.screenshot(path=str(SHOTS / "p7-picker.png"))
        page.click("dialog button:has-text('scan0042')")
        page.click("[data-testid=book-file] a:has-text('Open the book')")
        page.wait_for_selector("[data-testid=where]"); settled()
        found = drawn(1)
        check("a scan opens at its first page, drawn", where() == "Page 1 of 30" and found["colours"] > 1, f"{where()} {found}")
        page.wait_for_timeout(300)
        page.screenshot(path=str(SHOTS / "p8-scan.png"))
        page.click("[aria-label='Listen']")
        page.wait_for_selector("[data-testid=toast] >> text=no words to read aloud")
        check("asked to read it aloud, it says why it can't", True)
        dialog = contents()
        check("and offers no words", dialog.locator("button:text-is('Words')").count() == 0 and "pictures of pages" in dialog.inner_text())
        page.fill("dialog input[type=number]", "25"); page.click("dialog button:has-text('Go to page')"); settled()
        check("a page further on is in another part of the book, and still found", where() == "Page 25 of 30" and drawn(25)["colours"] > 1, where())
        page.touchscreen.tap(30, 400)
        check("and the one before it", settled() == "Page 24 of 30", where())
        page.click("[aria-label='Close the book']"); card.wait_for()
        check("a scan's book page doesn't offer to read it aloud", card.locator("text=Listen").count() == 0, card.inner_text().replace("\n", " "))

        # --- Not to be opened, and both kinds of file ----------------------------------------------
        open_book("the-waves-virginia-woolf")
        page.wait_for_selector(".reader-status[role=alert]")
        check("a PDF with a password says so", "locked with a password" in page.locator(".reader-status").inner_text(), page.locator(".reader-status").inner_text())
        repo["raw/the-waves-virginia-woolf.epub"] = sample()
        page.goto(URL); page.click("[data-nav=home]"); page.click("[data-testid=sync]"); page.wait_for_timeout(1000)
        page.goto(URL + "#/book/the-waves-virginia-woolf"); card.wait_for()
        check("when a book comes as both, the EPUB is opened", "EPUB" in card.inner_text(), card.inner_text().replace("\n", " "))
        page.goto(URL + "#/settings")
        books = page.locator("[data-testid=books-card]"); page.wait_for_selector("text=kept on this phone")
        check("Settings counts both kinds", "2 EPUBs and 3 PDFs" in books.inner_text(), books.inner_text().replace("\n", " "))
        check("no page errors", not errors, "; ".join(errors[:3]))
        ctx.close()

        # --- With the service worker, and then with no connection at all ------------------------------
        ctx = p.chromium.launch_persistent_context(
            tempfile.mkdtemp(), executable_path=CHROME, headless=True, viewport={"width": 360, "height": 780}, is_mobile=True, has_touch=True)
        ctx.set_default_timeout(8000)
        ctx.route("https://covers.openlibrary.org/**", lambda r: r.fulfill(status=404, body=""))
        ctx.route("https://api.github.com/**", fake_github(repo, calls, state))
        page = ctx.pages[0]
        page.goto(URL)
        page.fill("input[placeholder='owner/vault']", f"{OWNER}/{REPO}")
        page.fill("input[type=password]", TOKEN)
        page.click("button:has-text('Connect')")
        page.wait_for_selector("[data-testid=desk]")
        page.evaluate("navigator.serviceWorker.ready.then(() => 1)"); page.wait_for_timeout(500)
        page.reload(); page.wait_for_selector("[data-testid=desk]")
        found = []
        page.on("worker", lambda w: found.append(w))
        open_book("bleak-house-charles-dickens")
        page.wait_for_selector("[data-testid=where]"); settled()
        script = next(w for w in found if "pdf-worker" in w.url)
        held = script.evaluate("['indexedDB', 'caches', 'cookieStore'].filter((name) => name in self)")
        tried = script.evaluate("fetch('https://api.github.com/').then(() => 'connected', (e) => e.name)")
        check("the code that reads PDFs finds no storage, and can connect to nothing but this site", held == [] and tried == "TypeError", f"{held} {tried}")
        page.close(); server.stop(); state["offline_github"] = True
        page = ctx.new_page(); page.goto(URL)
        page.wait_for_selector("[data-testid=desk]")
        open_book("bleak-house-charles-dickens")
        page.wait_for_selector("[data-testid=where]"); settled()
        contents(); page.click("dialog button:has-text('Printed pages')"); page.wait_for_selector("[data-testid=where] >> text=Page"); settled()
        check("with the site and GitHub both gone, a PDF opens and its pages are drawn", drawn(1)["colours"] > 1)
        ctx.close()
finally:
    server.stop()

finish()

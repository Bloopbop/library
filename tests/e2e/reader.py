"""Browser test of the reader: opening an EPUB from the vault, turning pages, saving and copying passages.

Uses the fake GitHub and sample vault of companion.py, and small made-up books
from sample_epub.py, one page of which tries to run code and reach the network.
"""
import socket, sys, tempfile, threading
from pathlib import Path
from playwright.sync_api import sync_playwright
from harness import CHROME, OWNER, REPO, TOKEN, check, fake_github, finish, git_sha, sample_vault, serve
from sample_epub import sample

SHOTS = Path(sys.argv[1]); SHOTS.mkdir(exist_ok=True)
DIST = sys.argv[2] if len(sys.argv) > 2 else tempfile.mkdtemp(prefix="e2e-dist-")
PORT = 4202; URL = f"http://localhost:{PORT}/library/"
BLEAK, WAVES, MIDDLE = "raw/Bleak House - Charles Dickens.epub", "raw/the-waves-virginia-woolf.epub", "raw/scan0042.epub"

# Chrome can connect to a site without asking for anything, which no route sees. This counts every connection.
beacon, connections = socket.create_server(("127.0.0.1", 0)), []
def listen():
    while True:
        connection, _ = beacon.accept()
        connections.append(1); connection.close()
threading.Thread(target=listen, daemon=True).start()

repo = sample_vault()
repo[BLEAK] = sample(beacon=f"127.0.0.1:{beacon.getsockname()[1]}")
repo[WAVES] = sample(locked=True)
repo[MIDDLE] = sample() + b"\0"            # another file, whose name says nothing about the book
calls, outside = [], []
state = {"offline_github": False}

def fetched(path):
    return len([c for c in calls if c[1] == f"/git/blobs/{git_sha(repo[path])}"])

def notes(action="note"):
    return sorted(p for p in repo if p.startswith("inbox/") and f"-{action}-" in p and "2026-11-21" not in p)

server = serve(DIST, PORT)
try:
    with sync_playwright() as p:
        ctx = p.chromium.launch_persistent_context(
            tempfile.mkdtemp(), executable_path=CHROME, headless=True, viewport={"width": 360, "height": 780}, device_scale_factor=2,
            is_mobile=True, has_touch=True, service_workers="block", locale="en-GB", timezone_id="America/Toronto", color_scheme="light",
            permissions=["clipboard-read", "clipboard-write"])
        ctx.set_default_timeout(8000)
        # Anything but the app and GitHub is refused and noted: a book must not reach the network.
        ctx.route(lambda url: not url.startswith((URL, "blob:", "data:")), lambda r: (outside.append(r.request.url), r.abort()))
        ctx.route("https://covers.openlibrary.org/**", lambda r: r.fulfill(status=404, body=""))
        ctx.route("https://api.github.com/**", fake_github(repo, calls, state))
        page = ctx.pages[0] if ctx.pages else ctx.new_page()
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)[:300]))

        def leaf():
            """The frame showing the book's pages."""
            return next(f for f in page.frames if f.url.startswith("blob:"))

        def where():
            return page.locator("[data-testid=where]").inner_text()

        def settled():
            """Where the book is, once a page turn (0.3 s) has finished."""
            page.wait_for_timeout(400)
            before = None
            for _ in range(40):
                now = where() if page.locator("[data-testid=where]").count() else ""
                if now == before: return now
                before = now; page.wait_for_timeout(120)

        def swipe(x1, x2):
            cdp = ctx.new_cdp_session(page)
            touch = lambda kind, points: cdp.send("Input.dispatchTouchEvent", {"type": kind, "touchPoints": points})
            touch("touchStart", [{"x": x1, "y": 400}])
            for i in range(1, 9):
                touch("touchMove", [{"x": x1 + (x2 - x1) * i / 8, "y": 400}]); page.wait_for_timeout(16)
            touch("touchEnd", [])

        def spot(selector, part=0.5):
            """Where on the screen an element of the book is."""
            box = leaf().locator(selector).bounding_box()
            return box["x"] + box["width"] * part, box["y"] + min(box["height"] / 2, 12)

        def drag(x1, x2, y):
            """Selects words by dragging over them. Playwright's own mouse waits on a timer inside
            the frame, which never comes: nothing runs there. So the browser is told directly."""
            cdp = ctx.new_cdp_session(page)
            mouse = lambda kind, x, held: cdp.send("Input.dispatchMouseEvent", {"type": kind, "x": x, "y": y, "button": "left", "buttons": held, "clickCount": 1})
            mouse("mousePressed", x1, 1)
            for i in range(1, 9): mouse("mouseMoved", x1 + (x2 - x1) * i / 8, 1)
            mouse("mouseReleased", x2, 0)
            page.wait_for_selector("button:has-text('Save passage')")

        def select(selector):
            (x1, y), (x2, _) = spot(selector, 0.02), spot(selector, 0.6)
            drag(x1, x2, y)

        def open_book(slug):
            page.goto(f"{URL}#/book/{slug}")
            page.click("[data-testid=book-file] a:has-text('Open the book')")

        page.goto(URL)
        page.fill("input[placeholder='owner/vault']", f"{OWNER}/{REPO}")
        page.fill("input[type=password]", TOKEN)
        page.click("button:has-text('Connect')")
        page.wait_for_selector("[data-testid=desk]")

        # --- Finding the book --------------------------------------------------
        page.goto(URL + "#/book/bleak-house-charles-dickens")
        card = page.locator("[data-testid=book-file]")
        card.wait_for()
        check("a book page offers its EPUB, found by the file's name", "Open the book" in card.inner_text() and "EPUB, 0.1 MB" in card.inner_text(), card.inner_text().replace("\n", " "))
        check("a sync lists the EPUBs without fetching any", fetched(BLEAK) + fetched(WAVES) + fetched(MIDDLE) == 0)
        page.screenshot(path=str(SHOTS / "r1-book-page.png"))

        # --- Reading -----------------------------------------------------------
        page.click("[data-testid=book-file] a")
        page.wait_for_selector("[data-testid=where]")
        settled()
        check("the book opens at its beginning, with no nav over it", leaf().locator("h1").inner_text() == "The First Lamp" and page.locator(".lib-nav").count() == 0 and where().startswith("The First Lamp"), where())
        check("the book is fetched once, as a whole file", fetched(BLEAK) == 1)
        page.screenshot(path=str(SHOTS / "r2-first-page.png"))
        first = where()
        page.touchscreen.tap(330, 400); second = settled()
        check("a tap on the right turns the page", second != first, f"{first} -> {second}")
        page.touchscreen.tap(30, 400)
        check("a tap on the left turns it back", settled() == first)
        page.touchscreen.tap(180, 400)
        check("a tap in the middle does nothing", settled() == first)
        swipe(300, 60)
        check("a swipe turns the page", settled() == second, where())
        page.keyboard.press("ArrowLeft")
        check("so does an arrow key", settled() == first)
        page.click("[aria-label='Next page']")
        check("and the button", settled() == second)
        page.click("[aria-label='Previous page']"); settled()

        # --- Saving a passage --------------------------------------------------
        top = leaf().locator("#start").bounding_box()
        select("#start")
        after = leaf().locator("#start").bounding_box()
        check("selecting words offers Save and Copy, and doesn't move the page", page.locator("button:has-text('Copy for Claude')").count() == 1 and top == after, f"{top} {after}")
        page.screenshot(path=str(SHOTS / "r3-selected.png"))
        page.click("button:has-text('Save passage')")
        words = page.locator("dialog .passage-words").inner_text()
        check("the sheet shows the words selected", words != "" and words in "A marked sentence for the test1.", words)
        page.fill("dialog textarea", "Worth keeping.")
        page.screenshot(path=str(SHOTS / "r4-save-sheet.png"))
        page.click("dialog button:has-text('Send to the vault')")
        page.wait_for_selector("[data-testid=toast] >> text=Passage saved")
        for _ in range(50):
            if notes(): break
            page.wait_for_timeout(100)
        text = repo[notes()[0]].decode() if notes() else ""
        check("the passage goes to the vault as one note: the words, the place and the thought",
              "action: note" in text and "slug: bleak-house-charles-dickens" in text and 'progress: "The First Lamp, ' in text and text.endswith(f"---\n> {words}\n\nWorth keeping.\n"), text)
        page.wait_for_timeout(600)
        page.screenshot(path=str(SHOTS / "r5-highlighted.png"))
        page.touchscreen.tap(*spot("#start", 0.1))
        page.wait_for_selector("dialog h2:text-is('Passage')")
        check("a tap on the highlight opens the passage, with its thought", "Worth keeping." in page.locator("dialog").inner_text())
        page.click("dialog button:has-text('Copy for Claude')")
        page.wait_for_selector("[data-testid=toast] >> text=Copied")
        copied = page.evaluate("navigator.clipboard.readText()")
        check("Copy for Claude takes the words, the book, the place and a request not to spoil it",
              copied.startswith("From Bleak House by Charles Dickens (The First Lamp, ") and f"> {words}" in copied and "Worth keeping." in copied and copied.endswith("Please don't give away anything beyond this point."), copied)

        # --- Undo ----------------------------------------------------------------
        page.click("[aria-label='Next page']"); settled()
        drag(40, 250, 300)
        page.click("button:has-text('Copy for Claude')")
        page.wait_for_selector("[data-testid=where]")
        check("words can be copied without saving them", "Please don't give away" in page.evaluate("navigator.clipboard.readText()") and len(notes()) == 1)
        drag(40, 250, 300)
        page.click("button:has-text('Save passage')")
        page.click("dialog button:has-text('Send to the vault')")
        page.wait_for_selector("[data-testid=toast] >> text=Passage saved")
        for _ in range(50):
            if len(notes()) == 2: break
            page.wait_for_timeout(100)
        page.click("[aria-label='Contents and text size']")
        marked = page.locator("[data-testid=passages] li").count()
        page.click("dialog button:has-text('Close')")
        page.click("[data-testid=toast] >> text=Undo")
        page.wait_for_selector("[data-testid=toast] >> text=Taken back")
        page.click("[aria-label='Contents and text size']")
        check("Undo takes back the note and the highlight", marked == 2 and len(notes()) == 1 and page.locator("[data-testid=passages] li").count() == 1, f"{marked} {notes()}")

        # --- Contents and text size --------------------------------------------
        page.screenshot(path=str(SHOTS / "r6-contents.png"))
        size = lambda: leaf().evaluate("getComputedStyle(document.querySelector('p')).fontSize")
        before = size()
        page.click("dialog button:text-is('Large')")
        page.wait_for_timeout(400)
        check("the text size changes at once", before == "18px" and size() == "21px", f"{before} {size()}")
        page.click("dialog button:text-is('Medium')")
        page.click("[data-testid=chapters] button:has-text('The Second Lamp')")
        page.wait_for_function("() => document.querySelector('[data-testid=where]')?.innerText.startsWith('The Second Lamp')")
        check("Contents goes to a chapter", leaf().locator("h1").inner_text() == "The Second Lamp")
        # The page with the hostile markup: give a refresh or a late load time to happen.
        page.wait_for_timeout(1800)
        check("nothing in a book can run", page.evaluate("window.__ran") is None and leaf().locator("h1").inner_text() == "The Second Lamp", str(page.evaluate("window.__ran")))
        check("nothing in a book reaches the network, or even connects", outside == [] and connections == [], f"{outside} {len(connections)} connections")

        # --- The dark theme ------------------------------------------------------
        page.emulate_media(color_scheme="dark"); page.wait_for_timeout(400)
        colours = leaf().evaluate("[getComputedStyle(document.documentElement).backgroundColor, getComputedStyle(document.querySelector('p')).color]")
        check("the book follows the dark theme, whatever colours it asks for", colours == ["rgb(3, 11, 3)", "rgb(242, 225, 227)"], str(colours))
        page.screenshot(path=str(SHOTS / "r7-dark.png"))
        page.emulate_media(color_scheme="light")

        # --- Endnotes ------------------------------------------------------------
        page.click("[aria-label='Contents and text size']")
        page.click("[data-testid=passages] button")
        page.wait_for_function("() => document.querySelector('[data-testid=where]')?.innerText.startsWith('The First Lamp')")
        settled()
        page.touchscreen.tap(*spot("#ref"))
        page.wait_for_selector("button:has-text('Back to your page')")
        settled(); page.wait_for_timeout(500)
        there = leaf().locator("h1").inner_text()
        page.touchscreen.tap(*spot("a[href^='javascript']")); page.wait_for_timeout(300)
        check("a javascript: link does nothing", page.evaluate("window.__ran") is None and leaf().locator("h1").inner_text() == there and len(ctx.pages) == 1)
        page.click("[aria-label='Close the book']")
        card.wait_for()
        check("a look at an endnote doesn't move your place", there == "Notes" and "The First Lamp" in card.inner_text(), f"{there}: {card.inner_text()}".replace("\n", " "))

        # --- Coming back, offline --------------------------------------------------
        check("the book page says where you are, and that the book is on the phone", "% in" in card.inner_text() and "kept on this phone" in card.inner_text())
        chips = page.locator("[data-testid=waiting]").all_inner_texts()
        page.screenshot(path=str(SHOTS / "r8-book-page-after.png"))
        state["offline_github"] = True; ctx.set_offline(True)
        page.click("[data-testid=book-file] a")
        page.wait_for_selector("[data-testid=where]"); settled()
        for _ in range(3): page.click("[aria-label='Next page']"); settled()
        place = where()
        page.go_back(); card.wait_for()
        page.click("[data-testid=book-file] a")
        page.wait_for_selector("[data-testid=where]"); settled()
        check("offline, the book opens from the phone where you left it", where() == place and fetched(BLEAK) == 1, f"{place} -> {where()}")
        page.click("[aria-label='Contents and text size']")
        page.click("[data-testid=passages] button"); settled(); page.wait_for_timeout(500)
        page.touchscreen.tap(*spot("#start", 0.1))
        page.wait_for_selector("dialog h2:text-is('Passage')")
        check("and its highlights are still there", True)
        page.click("dialog button:has-text('Remove the highlight')")
        page.wait_for_timeout(300)
        page.click("[aria-label='Contents and text size']")
        check("a highlight can be removed, leaving its note", page.locator("[data-testid=passages]").count() == 0 and len(notes()) == 1)
        page.click("dialog button:has-text('Close')")
        page.go_back(); card.wait_for()

        # --- Books that can't be opened, and choosing a file ------------------------
        page.goto(URL + "#/book/the-waves-virginia-woolf")
        page.click("[data-testid=book-file] a:has-text('Open the book')")
        page.wait_for_selector(".reader-status[role=alert]")
        check("offline, a book not on the phone says why it can't open", "out of reach" in page.locator(".reader-status").inner_text())
        ctx.set_offline(False); state["offline_github"] = False
        page.click("button:has-text('Try again')")
        page.wait_for_selector(".reader-status >> text=locked")
        check("a locked EPUB says so", "locked by the shop or library" in page.locator(".reader-status").inner_text())
        page.goto(URL + "#/book/middlemarch-george-eliot")
        page.click("button:has-text('Choose its file')")
        page.wait_for_selector("dialog >> text=scan0042")
        page.screenshot(path=str(SHOTS / "r9-picker.png"))
        page.click("dialog button:has-text('scan0042')")
        page.click("[data-testid=book-file] a:has-text('Open the book')")
        page.wait_for_selector("[data-testid=where]")
        check("a file whose name doesn't match can be chosen", fetched(MIDDLE) == 1)
        page.click("[aria-label='Close the book']")

        # --- Many notes at once, and the copies on the phone ---------------------------
        for i in range(3):
            repo[f"inbox/2026-12-0{i + 1}T090000-note-bleak-house-charles-dickens.md"] = f'---\ntype: app-note\naction: note\ntitle: "Bleak House"\nauthor: "Charles Dickens"\nslug: bleak-house-charles-dickens\nsent: 2026-12-0{i + 1}T09:00:00-05:00\n---\nTest {i}.\n'.encode()
        page.click("[data-nav=home]"); page.click("[data-testid=sync]")
        page.wait_for_selector("[data-testid=desk] >> text=5 notes")
        folded = page.locator("[data-testid=desk] [data-testid=waiting]").count()
        page.click("[data-testid=desk] button:has-text('Show')")
        check("many notes for a book share a chip until it's opened", folded == 1 and page.locator("[data-testid=desk] [data-testid=waiting]").count() == 5, f"{folded}, before: {chips}")
        page.click("[data-nav=settings]")
        books = page.locator("[data-testid=books-card]")
        page.wait_for_selector("text=kept on this phone")
        said = books.inner_text()
        page.click("button:has-text('Remove the copies')")
        page.wait_for_function("() => !document.body.innerText.includes('kept on this phone')")
        check("Settings counts the books and removes the copies", "4 EPUBs" in said and "3 books kept" in said, said.replace("\n", " "))
        page.goto(URL + "#/book/bleak-house-charles-dickens"); card.wait_for()
        check("removing the copy keeps your place", "% in" in card.inner_text() and "kept on this phone" not in card.inner_text(), card.inner_text().replace("\n", " "))

        # A turn takes 0.3 s, and foliate-js goes on with it after the book is closed.
        before, closed = len(errors), 0
        for turn in (lambda: page.keyboard.press("ArrowRight"), lambda: swipe(300, 60)):
            for part in (0, 100, 200, 290):
                page.goto(URL + "#/read/bleak-house-charles-dickens"); page.wait_for_selector("[data-testid=where] >> text=%"); page.wait_for_timeout(150)
                turn(); page.wait_for_timeout(part); page.goto(URL + "#/book/bleak-house-charles-dickens"); card.wait_for(); page.wait_for_timeout(450)
                closed += 1
        check("a book can be closed at any point in a page turn", closed == 8 and len(errors) == before, "; ".join(errors[before:][:3]))

        check("no page errors", not errors, "; ".join(errors[:3]))
        ctx.close()

        # --- Starting the installed app with no connection at all ------------------------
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
        open_book("bleak-house-charles-dickens")
        page.wait_for_selector("[data-testid=where]"); settled()
        page.click("[aria-label='Next page']"); place = settled()
        page.evaluate("navigator.serviceWorker.ready.then(() => 1)")
        page.close(); server.stop(); state["offline_github"] = True
        page = ctx.new_page()
        page.goto(URL)
        page.wait_for_selector("[data-testid=desk]")
        open_book("bleak-house-charles-dickens")
        page.wait_for_selector("[data-testid=where]")
        check("with the site and GitHub both gone, the app starts and the book opens where you left it", settled() == place and leaf().locator("h1").count() == 1, f"{place} -> {where()}")
        ctx.close()
finally:
    server.stop()

finish()

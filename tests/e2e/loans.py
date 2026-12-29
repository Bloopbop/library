"""Browser test of loans: where a book can be borrowed, and passages from outside the app.

They're typed, pasted, read from a photo of a page, brought in from what Libby exports, or
shared by another app. Android's Share is a form sent to the app's address, so a page on
another local address sends one here. A stand-in for the model that reads photos answers
with a made-up page; the real worker is only asked what it can reach. It runs in Chrome at the
phone's size, then the main parts again in WebKit, Safari's engine, at the iPad's.
"""
import json, re, sys, tempfile, threading
from urllib.parse import unquote
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from playwright.sync_api import sync_playwright
from harness import CHROME, OWNER, REPO, TOKEN, check, fake_github, finish, sample_vault, serve

SHOTS = Path(sys.argv[1]); SHOTS.mkdir(exist_ok=True)
DIST = Path(sys.argv[2] if len(sys.argv) > 2 else tempfile.mkdtemp(prefix="e2e-dist-"))
PORT, OTHER = 4210, 4211
URL = f"http://localhost:{PORT}/library/"
BOOK = "bleak-house-charles-dickens"
HOST = "https://huggingface.co/PaddlePaddle/"
FILES = {f"{HOST}PP-OCRv6_small_det_onnx/resolve/28fe5895c24fd108c19eb3e8479f4ab385fbfc62/inference.onnx": 9880512,
         f"{HOST}PP-OCRv6_small_rec_onnx/resolve/b8f84f0b80c529de40b4fbb3544b84fa7233a513/inference.onnx": 21159378,
         f"{HOST}PP-OCRv6_small_rec_onnx/resolve/b8f84f0b80c529de40b4fbb3544b84fa7233a513/inference.yml": 150579}

# Reads the same page in every photo, then says how large the photo was.
READS = """self.onmessage = ({ data }) => { self.postMessage({ done: 0.5 });
  setTimeout(() => self.postMessage(data.photo.width < 50 ? { text: '' } : { text: `The lamps were lit early. Nobody in the lane had seen the visitor.\\n\\n“Come in,” said the clerk, and the size was ${data.photo.width} by ${data.photo.height}` }), 300); };"""

# What the worker's code would try, from inside.
TRY = """async () => {
  const reach = (url) => Promise.race([fetch(url).then(() => 'reached', () => 'refused'), new Promise((done) => setTimeout(() => done('sent'), 1500))]);
  return { storage: ['indexedDB', 'caches', 'cookieStore', 'localStorage'].filter((name) => name in self),
           github: await reach('https://api.github.com/user'), host: await reach('https://huggingface.co/'), own: await reach('/library/favicon.svg'),
           code: await import('data:text/javascript,export default 1').then(() => 'ran', () => 'refused') };
}"""

def libby(title, *marks):
    """What Libby's Export Reading Data gives, as JSON."""
    return json.dumps({"version": 1, "readingJourney": {"cover": {}, "title": {"text": title, "url": "https://share.libbyapp.com/title/1", "titleId": "1"}, "author": "Charles Dickens", "percent": 0.4},
                       "highlights": [{"timestamp": at, "chapter": chapter, "percent": percent, "color": "#FFB", "quote": quote, **({"note": note} if note else {})} for at, chapter, percent, quote, note in marks],
                       "bookmarks": [{"timestamp": 1, "chapter": "Cover", "percent": 0}], "circulation": []})
FIRST = [(2000, "A Second  Lamp", 0.2, "The second lamp smoked.", "Mine does too."), (1000, "A First Lamp", 0.1, "The first lamp was lit.", "")]
THEN = [*FIRST, (3000, "A Third Lamp", 0.3, "The third lamp was never found.", "")]

class Sharing(BaseHTTPRequestHandler):
    """Another site, whose form does what Android's Share does."""
    def do_GET(self):
        self.send_response(200); self.send_header("Content-Type", "text/html; charset=utf-8"); self.end_headers()
        self.wfile.write(f"""<form method="post" enctype="multipart/form-data" action="{URL}share"><input name="title"><textarea name="text"></textarea>
          <input name="url"><input name="files" type="file"><button>Share</button></form>""".encode())
    def log_message(self, *_): pass

outside = []

def opened(kind, size, **more):
    """The app on a new device, connected to a vault. Its profile is kept: WebKit has no room for files in a private window."""
    repo, errors, online = sample_vault(), [], {"offline_github": False}
    context = kind.launch_persistent_context(tempfile.mkdtemp(prefix="e2e-loans-"), viewport={"width": size[0], "height": size[1]}, device_scale_factor=2, has_touch=True, **more)
    context.set_default_timeout(8000)
    context.route(lambda u: not u.startswith((f"http://localhost:{PORT}/", f"http://localhost:{OTHER}/", "blob:", "data:")), lambda route: (outside.append(route.request.url), route.abort()))
    context.route("https://covers.openlibrary.org/**", lambda route: route.fulfill(status=404, body=""))
    context.route("https://api.github.com/**", fake_github(repo, [], online))
    page = context.pages[0]
    page.on("pageerror", lambda e: "access control checks" in str(e) or errors.append(str(e)[:300]))  # WebKit's word for a request the test turns away.
    page.goto(URL)
    page.get_by_label("Vault repository").fill(f"{OWNER}/{REPO}")
    page.get_by_label("GitHub token").fill(TOKEN)
    page.get_by_role("button", name="Connect").click()
    page.locator(".lib-nav").wait_for()
    return context, page, repo, errors, online

class Hands:
    """What the tests of both engines do and see."""
    def __init__(self, page, repo): self.page, self.repo, self.sheet = page, repo, page.locator("dialog[open]")
    def tap(self, name, exact=True): self.page.get_by_role("button", name=name, exact=exact).tap()
    def book(self, slug=BOOK): self.page.goto(f"{URL}#/book/{slug}"); self.page.get_by_test_id("elsewhere").wait_for()
    def undo(self): self.page.get_by_test_id("toast").get_by_role("button", name="Undo").tap(); self.page.wait_for_timeout(600)
    def holds(self, words):
        """Waits for the box to hold these words."""
        try: self.page.wait_for_function("(words) => [...document.querySelectorAll('dialog textarea')].some((box) => box.value.includes(words))", arg=words)
        except Exception: print("      the box holds:", self.words().input_value())
    def words(self): return self.page.get_by_role("textbox", name="The words")
    def seen(self, where, words):
        try: where.filter(has_text=words).first.wait_for(); return True
        except Exception: print(f"      waiting for “{words}”:", self.page.locator("body").inner_text()[-600:]); return False
    def toast(self, words): return self.seen(self.page.get_by_test_id("toast"), words)
    def alert(self, words): return self.seen(self.sheet.get_by_role("alert"), words)
    def note(self, words):
        """The note in the vault's inbox that holds these words, once it's there."""
        for _ in range(20):
            for f, data in self.repo.items():
                if f.startswith("inbox/") and words in data.decode(): return data.decode()
            self.page.wait_for_timeout(100)
        return ""
    def photo(self, data): self.page.get_by_test_id("photo-file").set_input_files({"name": "page.png", "mimeType": "image/png", "buffer": data})
    def picture(self, width, height):
        return bytes(self.page.evaluate("""async ([width, height]) => { const canvas = new OffscreenCanvas(width, height); canvas.getContext('2d').fillRect(0, 0, 9, 9);
          return [...new Uint8Array(await (await canvas.convertToBlob()).arrayBuffer())]; }""", [width, height]))
    def pick(self, first, last):
        words = self.page.get_by_test_id("pick").get_by_role("button")
        for word in (first, last): words.get_by_text(word, exact=True).first.tap()
    def model(self):
        """What reads photos is there already, as far as the app can tell."""
        self.page.evaluate("""async (files) => { const cache = await caches.open('library-photos');
          for (const [address, size] of Object.entries(files)) await cache.put(address, new Response(new Uint8Array(size))); }""", FILES)
    def libby(self, source, name="libbyjourney.json", kind="application/json"):
        self.page.get_by_test_id("libby-file").set_input_files({"name": name, "mimeType": kind, "buffer": source.encode()})

def core(do, name, shots):
    """A passage from a photo and highlights from Libby: what depends on the browser."""
    page = do.page
    do.model(); do.book(); do.tap("Save a passage"); do.photo(do.picture(4000, 1000))
    page.get_by_test_id("pick").wait_for()
    check(f"{name}: a photo is read, no larger than it needs to be", "the size was 3000 by 750" in " ".join(page.get_by_test_id("pick").inner_text().split()), page.get_by_test_id("pick").inner_text())
    do.pick("Nobody", "“Come"); page.screenshot(path=SHOTS / f"{shots}-1-pick.png")
    chosen = page.get_by_test_id("pick").locator("[aria-pressed=true]").all_inner_texts()
    check(f"{name}: two taps choose the words between them", chosen == "Nobody in the lane had seen the visitor. “Come".split(), str(chosen))
    do.tap("Use these words")
    check(f"{name}: which are put in the box, with their paragraphs", do.words().input_value() == "Nobody in the lane had seen the visitor.\n\n“Come", do.words().input_value())
    do.photo(do.picture(100, 100)); page.get_by_test_id("pick").wait_for(); do.pick("said", "in,”"); do.pick("said", "clerk,")
    chosen = " ".join(page.get_by_test_id("pick").locator("[aria-pressed=true]").all_inner_texts())
    check(f"{name}: an earlier word moves the start, and a later one the end", chosen == "in,” said the clerk,", chosen)
    do.tap("Use these words")
    check(f"{name}: a second photo carries on in the middle of the sentence", do.words().input_value().endswith("\n\n“Come in,” said the clerk,"), do.words().input_value())
    page.get_by_role("textbox", name="Where it is").fill(" page 112 "); page.get_by_role("textbox", name="A thought").fill("A thought about lamps.")
    page.screenshot(path=SHOTS / f"{shots}-2-passage.png")
    do.tap("Send to the vault")
    note = do.note("A thought about lamps.")
    check(f"{name}: the passage is an ordinary note: the words, the thought and the place", do.toast("Passage saved") and "action: note" in note and 'progress: "page 112"\n' in note
          and "> Nobody in the lane had seen the visitor.\n>\n> “Come in,” said the clerk,\n\nA thought about lamps." in note, note)

    do.tap("Bring in highlights from Libby")
    page.screenshot(path=SHOTS / f"{shots}-3-libby.png")
    do.libby("Not JSON", "notes.txt", "text/plain")
    check(f"{name}: a file that isn't Libby's is refused, saying which is", do.alert("choose Export Reading Data, then JSON"))
    do.libby(libby("Bleak House", *FIRST)); marks = do.sheet.get_by_test_id("marks"); marks.wait_for()
    check(f"{name}: Libby's highlights are shown in the book's order", re.sub(r"\s+", " ", marks.inner_text()).strip() == "A First Lamp, 10% in The first lamp was lit. A Second Lamp, 20% in The second lamp smoked. Mine does too.", marks.inner_text())
    page.screenshot(path=SHOTS / f"{shots}-4-marks.png")
    do.tap("Send 2 to the vault")
    note = do.note("The first lamp was lit.")
    check(f"{name}: and go to the vault as one note", do.toast("2 highlights saved") and 'progress: "40% in"\n' in note and note.rstrip().endswith(
        "(Highlights from Libby, 2 in all.)\n\nA First Lamp, 10% in:\n\n> The first lamp was lit.\n\nA Second Lamp, 20% in:\n\n> The second lamp smoked.\n\nMine does too."), note)

server = serve(str(DIST), PORT)
# The app gets the stand-in; the real worker is kept beside it, for the test alone.
[reader] = DIST.glob("workers/read-worker-*.js")
(DIST / "workers/real-read-worker.js").write_text(reader.read_text()); reader.write_text(READS)
other = ThreadingHTTPServer(("localhost", OTHER), Sharing); threading.Thread(target=other.serve_forever, daemon=True).start()
try:
    with sync_playwright() as p:
        # --- Chrome, at the phone's size ------------------------------------------------
        context, page, repo, errors, online = opened(p.chromium, (360, 780), is_mobile=True, executable_path=CHROME, permissions=["clipboard-read", "clipboard-write"])
        page.evaluate("navigator.serviceWorker.ready.then(() => 1)"); page.reload(); page.locator(".lib-nav").wait_for()
        do = Hands(page, repo)
        with page.expect_worker() as started: page.evaluate("() => { window.trial = new Worker('/library/workers/real-read-worker.js', { type: 'module' }); }")
        tried = started.value.evaluate(TRY)
        check("the worker that reads photos finds no storage and connects to nothing but this site",
              tried == {"storage": [], "github": "refused", "host": "refused", "own": "reached", "code": "refused"}, str(tried))
        page.evaluate("trial.terminate()")

        # Where a book can be borrowed or played.
        links = page.get_by_test_id("elsewhere").get_by_role("link")
        def places(): return dict(page.evaluate("[...document.querySelectorAll('[data-testid=elsewhere] a')].map((a) => [a.innerText.trim(), a.href])"))
        do.book("pale-fire-vladimir-nabokov")
        check("a book to read links to Spotify and YouTube, and asks for a library", places() == {"Spotify": "https://open.spotify.com/search/Pale%20Fire%20Vladimir%20Nabokov",
              "YouTube": "https://www.youtube.com/results?search_query=Pale%20Fire%20Vladimir%20Nabokov%20audiobook", "Add your library": f"{URL}#/settings"}, str(places()))
        check("a link opens outside the app, which it can't reach back into", links.first.get_attribute("target") == "_blank" and links.first.get_attribute("rel") == "noopener noreferrer")
        check("a book that isn't started has no passages to save", page.get_by_test_id("passages").count() == 0)
        links.filter(has_text="Add your library").tap(); card = page.get_by_test_id("borrow-card"); card.wait_for()
        address, add = card.get_by_label("Your library's address"), card.get_by_role("button", name="Add library")
        address.fill("www.example.com"); add.tap()
        check("an address that isn't a library's is refused", do.seen(card.get_by_role("alert"), "That isn't a library's address"))
        address.fill("https://anytown.overdrive.com/collections"); add.tap(); card.get_by_role("button", name="Remove Anytown").wait_for()
        card.get_by_role("button", name="Add another library").tap()
        address.fill("ebook.yourcloudlibrary.com/library/othertown/Featured"); card.get_by_label("What to call it").fill("The other one"); add.tap()
        card.get_by_role("button", name="Remove The other one").wait_for()
        card.get_by_label("hoopla").check(); card.get_by_label("Spotify").uncheck(); page.wait_for_timeout(300)
        card.scroll_into_view_if_needed(); page.screenshot(path=SHOTS / "loans-0-settings.png")
        page.reload(); do.book("the-handmaid-s-tale-margaret-atwood")
        check("the reader's own libraries and apps are linked, the libraries first, and kept", [(name, unquote(to)) for name, to in places().items()] == [
              ("Anytown", "https://libbyapp.com/search/anytown/search/query-The Handmaid's Tale Margaret Atwood/page-1"), ("The other one", "https://ebook.yourcloudlibrary.com/library/othertown/search?query=The Handmaid's Tale Margaret Atwood"),
              ("hoopla", "https://www.hoopladigital.com/search?q=The Handmaid's Tale Margaret Atwood"), ("YouTube", "https://www.youtube.com/results?search_query=The Handmaid's Tale Margaret Atwood audiobook")], str(places()))
        page.goto(f"{URL}#/settings"); card.get_by_role("button", name="Remove The other one").tap(); page.wait_for_timeout(300); do.book()
        check("and one can be removed", list(places()) == ["Anytown", "hoopla", "YouTube"], str(places()))
        page.get_by_test_id("elsewhere").scroll_into_view_if_needed(); page.screenshot(path=SHOTS / "loans-0-book.png")

        # Typed and pasted.
        do.tap("Save a passage")
        check("nothing can be sent before there's something to send", page.get_by_role("button", name="Send to the vault").is_disabled())
        page.evaluate("navigator.clipboard.writeText('“The lamps were\\r\\nlit early.”\\n\\nExcerpt From\\nA Made-up Book\\nSomebody\\nhttps://books.apple.com/ca/book/1\\nThis material may be protected by copyright.')"); do.tap("Paste"); do.holds("lamps")
        check("words pasted from Apple Books come without what it adds", do.words().input_value() in ("The lamps were\n\nlit early.", "The lamps were lit early."), do.words().input_value())
        do.words().fill("The lamps were lit early."); do.tap("Copy for Claude"); do.toast("Copied. Paste it into a chat with Claude.")
        copied = page.evaluate("navigator.clipboard.readText()")
        check("a passage is copied for Claude, without a place if none is given", copied == "From Bleak House by Charles Dickens:\n\n> The lamps were lit early.\n\nI'm still reading it. Please don't give away anything beyond this point.", copied)
        do.tap("Send to the vault"); saved = do.note("> The lamps were lit early.")
        do.undo()
        check("Undo takes the note back", saved and not any(b"The lamps were lit early." in d for f, d in repo.items() if f.startswith("inbox/")), saved)
        page.evaluate("(text) => navigator.clipboard.writeText(text)", libby("Bleak House", *FIRST)); do.tap("Save a passage"); do.tap("Paste")
        check("Libby's export, pasted there, opens as its highlights", do.seen(do.sheet.get_by_role("heading"), "Highlights from Libby") and do.sheet.get_by_test_id("marks").get_by_role("listitem").count() == 2)
        do.tap("Cancel")

        # What reads photos is downloaded first, and only if it's the right thing.
        do.tap("Save a passage"); do.photo(b"Not a picture"); offer = page.get_by_role("button", name="Download and read it"); offer.wait_for()
        check("the first photo says that reading it needs a download, and how large", "31.2 MB" in do.sheet.inner_text() and "never leaves this phone" in do.sheet.inner_text(), do.sheet.inner_text())
        page.screenshot(path=SHOTS / "loans-0-offer.png")
        offer.tap(); check("a file that can't be opened as a picture is refused before that", do.alert("A JPEG or a PNG will do.") and not outside, str(outside))
        do.tap("Cancel") if page.get_by_role("button", name="Cancel", exact=True).count() else do.tap("Not now")
        if do.sheet.count(): page.keyboard.press("Escape")
        do.tap("Save a passage"); do.photo(do.picture(100, 100)); offer.wait_for()
        held = []; context.route("https://huggingface.co/**", lambda route: route.fulfill(status=200, headers={"Access-Control-Allow-Origin": "*"}, body=b"x" * 150579) if route.request.url.endswith(".yml") else held.append(route))
        offer.tap()
        check("a file that isn't the one expected is refused", do.alert("A page reader file is not the one expected, so it was refused."), do.sheet.inner_text())
        for route in held: route.abort()
        do.tap("Not now"); page.keyboard.press("Escape")

        core(do, "Chrome", "loans")
        do.tap("Save a passage"); do.photo(do.picture(20, 20))
        check("a photo without words says so", do.alert("No words were found in that photo.")); do.tap("Cancel")
        do.tap("Bring in highlights from Libby"); do.libby(libby("Bleak House", *FIRST))
        check("highlights sent before aren't sent again", do.seen(do.sheet, "Nothing new since you last brought them in.") and do.sheet.get_by_role("button", name="to the vault").is_disabled())
        do.tap("Cancel"); do.tap("Bring in highlights from Libby"); do.libby(libby("Little Dorrit", *THEN))
        check("only the new ones are, unless they're asked for", do.seen(do.sheet, "2 highlights sent before are left out.") and do.sheet.get_by_test_id("marks").get_by_role("listitem").count() == 1)
        check("and a title that isn't this book's is pointed out", do.alert("Libby says these are from Little Dorrit."))
        do.tap("Bring them again"); check("which brings them all", do.sheet.get_by_test_id("marks").get_by_role("listitem").count() == 3)
        do.tap("Send 3 to the vault"); do.note("(Highlights from Libby, 3 in all.)"); do.undo()
        do.tap("Bring in highlights from Libby"); do.libby(libby("Bleak House", *THEN)); do.sheet.get_by_test_id("marks").wait_for()
        check("after Undo they count as new again", do.sheet.get_by_test_id("marks").get_by_role("listitem").count() == 1 and page.get_by_role("button", name="Send 1 to the vault").count() == 1); do.tap("Cancel")

        # Shared by another app.
        def share(**given):
            page.goto(f"http://localhost:{OTHER}/")
            for name, value in given.items():
                box = page.locator(f"[name={name}]"); box.set_input_files(value) if name == "files" else box.fill(value)
            page.get_by_role("button", name="Share").tap(); page.locator(".lib-nav").wait_for()
        share(title="A Made-up Page", text='"The visitor had no hat."\nhttps://example.com/lane#:~:text=hat')
        shared = page.get_by_test_id("shared"); shared.wait_for()
        check("words shared from another app are shown, and ask for their book", page.url == f"{URL}#/shared" and "The visitor had no hat." in shared.inner_text() and shared.get_by_role("button").all_inner_texts() == ["Bleak House Charles Dickens"], shared.inner_text())
        page.screenshot(path=SHOTS / "loans-5-shared.png")
        shared.get_by_role("searchbox").fill("atwood"); shared.get_by_role("button", name="The Handmaid's Tale").wait_for()
        inbox = len([f for f in repo if f.startswith("inbox/")]); shared.get_by_role("button").first.tap(); do.words().wait_for()
        check("choosing it puts them in the form, with the address they came from", do.words().input_value() == "The visitor had no hat." and page.get_by_role("textbox", name="Where it is").input_value() == "https://example.com/lane#:~:text=hat"
              and page.url.endswith("#/book/the-handmaid-s-tale-margaret-atwood"), f"{do.words().input_value()} {page.url}")
        page.wait_for_timeout(500); check("and sends nothing by itself", len([f for f in repo if f.startswith("inbox/")]) == inbox); do.tap("Cancel")
        page.go_back(); page.wait_for_timeout(300); check("Back doesn't return to it", "#/shared" not in page.url, page.url)
        page.goto(f"{URL}#/shared"); check("and it can't be opened twice", do.seen(page.locator(".empty"), "There's nothing here any more."))
        share(files={"name": "libbyjourney.json", "mimeType": "application/json", "buffer": libby("Bleak House: A Novel", *THEN).encode()})
        check("Libby's file, shared, goes straight to its book", do.seen(do.sheet, "Highlights from Libby") and page.url.endswith(BOOK) and "The third lamp was never found." in do.sheet.inner_text(), page.url); do.tap("Cancel")
        share(files={"name": "notes.json", "mimeType": "application/json", "buffer": b"{}"})
        check("another file says what's wrong with it", do.seen(page.locator(".empty"), "That isn't Libby's JSON file."))

        share(url="https://share.libbyapp.com/data/0000/libbyjourney-1-lamps.json")
        check("the link to Libby's file, shared in its place, says what to do instead", do.seen(page.locator(".empty"), "That's a link to Libby's file, not the file."))

        online["offline_github"] = True; server.stop()
        share(files={"name": "page.png", "mimeType": "image/png", "buffer": do.picture(60, 80)})
        shared.get_by_role("button", name="Bleak House").tap(); page.get_by_test_id("pick").wait_for()
        check("with the site shut down, a shared photo is still read", "the size was 60 by 80" in " ".join(page.get_by_test_id("pick").inner_text().split()))
        do.tap("Use the whole page"); check("and the whole page can be used", do.words().input_value().startswith("The lamps were lit early. Nobody in the lane had seen the visitor.\n\n“Come in,”"), do.words().input_value()); do.tap("Cancel")
        page.goto(f"{URL}#/settings"); card = page.get_by_test_id("photos-card"); card.get_by_role("button", name="Remove that download").tap(); page.wait_for_timeout(300)
        check("Settings lets what reads photos go", "The first time, it downloads 31.2 MB" in card.inner_text() and not page.evaluate("caches.has('library-photos')"), card.inner_text())
        overflow = page.evaluate("document.documentElement.scrollWidth - innerWidth"); check("nothing is wider than the phone's screen", overflow <= 0, str(overflow))
        check("no error on the page", not errors, " | ".join(errors))
        check("nothing else was asked for from elsewhere", not outside, str(outside[:4])); outside.clear()
        context.close()

        # --- Safari's engine, at the iPad's size -------------------------------------------
        server = serve(str(DIST), PORT, build=False)
        context, page, repo, errors, _ = opened(p.webkit, (820, 1180), service_workers="block", color_scheme="dark")
        do = Hands(page, repo); core(do, "Safari's engine", "loans-ipad")
        do.book(); check("Safari's engine: the links are there too", page.get_by_test_id("elsewhere").get_by_role("link").count() == 3)
        check("Safari's engine: no error on the page", not errors, " | ".join(errors))
        context.close()
finally:
    server.stop(); other.shutdown()
finish()

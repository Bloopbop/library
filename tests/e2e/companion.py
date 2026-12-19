"""Browser test of Library against a fake vault.

GitHub and Open Library are stood in for with Playwright routes over the
hand-written sample vault in tests/sample-vault (no real vault data). The
camera is Chrome's fake device and the barcode reader a scripted stand-in.
Checks setup, reading the vault, every kind of note, taking notes back, Claude
filing them, the Passed titles from Open Library, the dark theme, scanning, offline use, the device check, and that
forgetting the vault leaves other apps' storage on the same site alone.
"""
import base64, hashlib, json, os, re, subprocess, sys, tempfile, time
from pathlib import Path
from urllib.parse import urlparse, parse_qs, unquote
from playwright.sync_api import sync_playwright

SHOTS = Path(sys.argv[1]); SHOTS.mkdir(exist_ok=True)
DIST = sys.argv[2] if len(sys.argv) > 2 else tempfile.mkdtemp(prefix="e2e-dist-")
APP = Path(__file__).resolve().parents[2]
# The test was written against Google Chrome: CHROME_PATH, else the usual Linux install,
# else Playwright's own Chromium (`python3 -m playwright install chromium`).
CHROME = os.environ.get("CHROME_PATH") or ("/usr/bin/google-chrome" if os.path.exists("/usr/bin/google-chrome") else None)
PORT = 4201; URL = f"http://localhost:{PORT}/library/"
OWNER, REPO, TOKEN = "reader", "vault", "test-token"

results = []
def check(name, ok, detail=""):
    results.append((name, bool(ok))); print(f"{'PASS' if ok else 'FAIL'}  {name}{('  — ' + detail) if detail else ''}", flush=True)

def isbn13(first12):
    total = sum(int(d) * (3 if i % 2 else 1) for i, d in enumerate(first12))
    return first12 + str((10 - total % 10) % 10)

# Hand-written Open Library answers.
MIDDLEMARCH = "9780141439549"            # matches the cover link on the shelved Middlemarch page
NEW_BOOK = isbn13("978000000001")       # a book new to the vault
UNKNOWN = isbn13("978000000002")        # Open Library doesn't know it
SAMPLE = "9780141439518"                # the device check's sample
OL_BOOKS = {
    MIDDLEMARCH: {"key": "/works/OL1W", "title": "Middlemarch", "author_name": ["George Eliot"], "first_publish_year": 1871, "cover_i": 11},
    NEW_BOOK: {"key": "/works/OL2W", "title": "The Rings of Saturn", "author_name": ["W. G. Sebald"], "first_publish_year": 1995, "cover_i": 12},
    SAMPLE: {"key": "/works/OL3W", "title": "Pride and Prejudice", "author_name": ["Jane Austen"], "first_publish_year": 1813},
}

def git_sha(data: bytes):
    return hashlib.sha1(b"blob %d\0" % len(data) + data).hexdigest()

root = APP / "tests/sample-vault"
repo = {str(p.relative_to(root)): p.read_bytes() for p in root.rglob("*") if p.is_file()}
calls = []
ol_calls = []
state = {"offline_github": False}

CORS = {"Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Authorization, Content-Type, Accept",
        "Access-Control-Allow-Methods": "GET, PUT, DELETE, OPTIONS"}

def reply(route, status, data):
    route.fulfill(status=status, headers={**CORS, "Content-Type": "application/json"}, body=json.dumps(data))

def github(route):
    req = route.request
    if req.method == "OPTIONS":
        return route.fulfill(status=204, headers=CORS)
    if state["offline_github"]:
        return route.abort("internetdisconnected")
    url = urlparse(req.url)
    prefix = f"/repos/{OWNER}/{REPO}"
    if req.headers.get("authorization") != f"Bearer {TOKEN}":
        return reply(route, 401, {"message": "Bad credentials"})
    if not url.path.startswith(prefix):
        return reply(route, 404, {"message": "Not Found"})
    path = url.path[len(prefix):]
    body = json.loads(req.post_data) if req.post_data else None
    calls.append((req.method, path, body))
    if req.method == "GET" and path == "":
        return reply(route, 200, {"default_branch": "main"})
    if req.method == "GET" and path == "/git/trees/main":
        tree = [{"path": p, "type": "blob", "sha": git_sha(d)} for p, d in sorted(repo.items())]
        return reply(route, 200, {"sha": git_sha("".join(t["path"] + t["sha"] for t in tree).encode()), "tree": tree, "truncated": False})
    if req.method == "GET" and path.startswith("/git/blobs/"):
        sha = path.rsplit("/", 1)[1]
        for d in repo.values():
            if git_sha(d) == sha:
                return reply(route, 200, {"sha": sha, "encoding": "base64", "content": base64.b64encode(d).decode()})
        return reply(route, 404, {"message": "Not Found"})
    if path.startswith("/contents/"):
        fp = unquote(path[len("/contents/"):])
        if req.method == "PUT":
            if fp in repo:
                return reply(route, 422, {"message": "sha wasn't supplied"})
            repo[fp] = base64.b64decode(body["content"])
            return reply(route, 201, {"content": {"path": fp, "sha": git_sha(repo[fp])}})
        if req.method == "DELETE":
            if fp not in repo:
                return reply(route, 404, {"message": "Not Found"})
            if git_sha(repo[fp]) != body["sha"]:
                return reply(route, 409, {"message": "does not match"})
            del repo[fp]
            return reply(route, 200, {"commit": {"sha": "c0ffee"}})
    return reply(route, 404, {"message": "Not Found"})

def openlibrary(route):
    url = urlparse(route.request.url); q = parse_qs(url.query)
    ol_calls.append(route.request.url)
    if url.path == "/search.json":
        query = q.get("q", [""])[0]
        m = re.match(r"isbn:(\d+)", query)
        if m:
            doc = OL_BOOKS.get(m.group(1))
            return reply(route, 200, {"numFound": 1 if doc else 0, "docs": [doc] if doc else []})
        if "title" in q:
            return reply(route, 200, {"docs": [{"title": q["title"][0], "cover_i": 99}]})
        # Passed books: dismissed.csv keeps only the slug, so the app asks by the slug's words.
        if query == "the great gatsby f scott fitzgerald":
            return reply(route, 200, {"docs": [{"title": "The Great Gatsby: A Reader's Guide", "author_name": ["A. Reader"]}, {"title": "The Great Gatsby", "author_name": ["F. Scott Fitzgerald"]}]})
        if query == "ulysses james joyce":
            return reply(route, 200, {"docs": [{"title": "Ulysses", "author_name": ["James Joyce"]}]})
        if "rings of saturn" in query.lower():
            return reply(route, 200, {"docs": [OL_BOOKS[NEW_BOOK], {"key": "/works/OL4W", "title": "Saturn's Rings", "author_name": ["Someone Else"]}]})
        return reply(route, 200, {"docs": []})
    return reply(route, 404, {})

PNG = base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mN8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==")

FAKE_SCANNER = """
window.__barcode = null;
window.__barcodeFail = null;
window.BarcodeDetector = class {
  constructor(options) { this.formats = options && options.formats; }
  static async getSupportedFormats() { return ['ean_13', 'qr_code']; }
  async detect() {
    if (window.__barcodeFail) throw new DOMException(window.__barcodeFail, 'NotSupportedError');
    const code = window.__barcode; window.__barcode = null;
    return code ? [{ rawValue: code, format: 'ean_13' }] : [];
  }
};
"""

def note_files():
    return sorted(p for p in repo if p.startswith("inbox/"))

def note(path):
    return repo[path].decode()

def wait_note(page, action, contains=""):
    """The newest note for this action whose path contains the text, once the app has written it."""
    for _ in range(100):
        found = [f for f in note_files() if f"-{action}-" in f and contains in f]
        if found:
            return found[-1]
        page.wait_for_timeout(100)
    return None

def newest(action):
    found = [p for p in note_files() if f"-{action}-" in p]
    return found[-1] if found else None

subprocess.run(["npx", "vite", "build", "--outDir", DIST, "--emptyOutDir"], cwd=APP, env={**os.environ, "BASE_PATH": "/library/"},
               check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
server = subprocess.Popen(["npx", "vite", "preview", "--outDir", DIST, "--port", str(PORT), "--strictPort"], cwd=APP,
                          env={**os.environ, "BASE_PATH": "/library/"},
                          stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)
time.sleep(3)
try:
    with sync_playwright() as p:
        ctx = p.chromium.launch_persistent_context(
            tempfile.mkdtemp(), executable_path=CHROME, headless=True,
            viewport={"width": 360, "height": 780}, device_scale_factor=2, service_workers="block", locale="en-GB", timezone_id="America/Toronto",
            args=["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"], permissions=["camera"])
        ctx.add_init_script(FAKE_SCANNER)
        ctx.route("https://api.github.com/**", github)
        ctx.route("https://openlibrary.org/**", openlibrary)
        # No cover images: the app falls back to coloured spines, as it does offline.
        ctx.route("https://covers.openlibrary.org/**", lambda r: r.fulfill(status=404, body=""))
        page = ctx.pages[0] if ctx.pages else ctx.new_page()
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)[:300]))
        page.on("console", lambda m: m.type == "error" and errors.append("console: " + m.text[:300]))

        # Another app on the same site, to prove "Forget" leaves it alone.
        page.goto(URL)
        page.evaluate("""() => new Promise((ok) => { localStorage.setItem('other-app', 'kept');
            const r = indexedDB.open('household', 1); r.onupgradeneeded = () => r.result.createObjectStore('x'); r.onsuccess = () => { r.result.close(); ok(); }; })""")

        # --- Setup -------------------------------------------------------
        page.wait_for_selector("text=Library reads your reading vault")
        check("first run asks for the vault, with no nav yet", page.locator(".lib-nav").count() == 0)
        page.fill("input[placeholder='owner/vault']", "not a repo")
        page.fill("input[type=password]", TOKEN)
        page.click("button:has-text('Connect')")
        notices = page.locator(".notice").all_inner_texts()
        check("a malformed repository name is explained", any("Enter the vault repository as owner/name" in n for n in notices), str(notices))
        page.fill("input[placeholder='owner/vault']", f"https://github.com/{OWNER}/{REPO}")
        page.fill("input[type=password]", "wrong-token")
        page.click("button:has-text('Connect')")
        page.wait_for_selector("text=refused the token")
        check("a refused token is explained", True)
        page.click("[data-nav=settings]")
        page.click("text=Change vault or token")
        page.fill("input[type=password]", TOKEN)
        page.get_by_label("The vault's name in Obsidian").fill("test-vault")
        page.click("button:has-text('Save')")
        page.wait_for_function("() => document.body.innerText.includes('4 books read')")
        summary = page.locator("[data-testid=vault-summary]").inner_text()
        check("the vault syncs with a good token", "4 books read" in summary and "3 to read" in summary and "1 on the desk" in summary, summary)
        blob_paths = [c for c in calls if c[1].startswith("/git/blobs/")]
        check("only vault files are fetched, never raw/", len(blob_paths) == len([p for p in repo if not p.startswith("raw/") and p != "README.md"]))

        # --- Library (home) ------------------------------------------------
        page.click("[data-nav=home]")
        page.wait_for_selector("[data-testid=desk]")
        desk = page.locator("[data-testid=desk]").inner_text()
        check("the desk shows the book in progress", "Bleak House" in desk and "Charles Dickens" in desk and "started Nov 2" in desk and "Nov 19: through chapter 30" in desk, desk.replace("\n", " "))
        check("a note already in the inbox shows as waiting for Claude", "Note · waiting for Claude" in desk.replace("\n", " "), desk.replace("\n", " "))
        check("the scout shelf counts picks to screen", "2 picks to screen, 1 held" in page.locator("[data-testid=scout-line]").inner_text())
        check("the nav badge counts picks to screen", page.locator("[data-testid=scout-badge]").inner_text() == "2")
        read_spines = page.locator("[data-testid=read-shelf] [data-testid=spine]")
        check("the read shelf stands as spines, the rating on top", read_spines.count() == 4 and read_spines.nth(0).get_attribute("aria-label") == "Middlemarch by George Eliot, rated 9", str(read_spines.nth(0).get_attribute("aria-label")))
        check("the home screen has no Ready to start shelf: books on hand stand on To read", page.locator("[data-testid=ready-shelf]").count() == 0)
        tones = page.evaluate("() => [...document.querySelectorAll('[data-testid=spine]')].map((s) => getComputedStyle(s).backgroundColor)")
        check("spines take their colour from the vault's genre, in palette tones", len(set(tones)) >= 2 and "rgba(0, 0, 0, 0)" not in tones, str(tones))
        page.screenshot(path=str(SHOTS / "1-home.png"), full_page=True)

        page.click("[data-testid=desk] h2 a")
        page.wait_for_selector("[data-testid=book]")
        check("a book page opened from the desk keeps Library lit in the nav", page.locator("[data-nav=home][aria-current=page]").count() == 1)
        obsidian = page.locator("a:has-text('Open in Obsidian')").get_attribute("href")
        check("the book page opens the note in Obsidian", obsidian == "obsidian://open?vault=test-vault&file=wiki%2Fcurrently-reading%2Fbleak-house-charles-dickens", str(obsidian))
        page.click("button.back")
        page.wait_for_selector("[data-testid=desk]")
        check("Back on a book page returns to the desk", page.evaluate("location.hash") in ("#/", ""))

        # --- Scout -----------------------------------------------------------
        page.click("[data-nav=scout]")
        page.wait_for_selector(".pager [data-testid=candidate] >> text=The Age of Innocence")
        cards = page.locator(".pager [data-testid=candidate]")
        check("picks to screen come first, then held ones", [c.get_attribute("aria-label") for c in cards.all()] == ["The Age of Innocence by Edith Wharton", "Hell's Angels by Hunter S. Thompson", "Hunger by Knut Hamsun"], str([c.get_attribute("aria-label") for c in cards.all()]))
        angels = cards.filter(has_text="Hell's Angels")
        check("a contrarian pick is marked, and its author read without the marker", "Contrarian pick" in angels.inner_text() and "Hunter S. Thompson · 1966" in angels.inner_text(), angels.inner_text().replace("\n", " "))
        moby = page.locator("section [data-testid=candidate]").filter(has_text="Moby-Dick")
        check("a pick passed on before is listed under Already on your shelves", "Passed on Jun 11" in moby.inner_text() and moby.locator("button").count() == 0, moby.inner_text().replace("\n", " "))
        check("a held pick says so, with Hold already pressed", cards.filter(has_text="Hunger").locator("button[aria-pressed=true]:has-text('Held')").count() == 1)
        age = cards.filter(has_text="The Age of Innocence")
        age.locator("button:text-is('Want to read')").click()
        page.wait_for_selector("[data-testid=toast] >> text=Want to read: The Age of Innocence")
        path = wait_note(page, "watch", "age-of-innocence")
        text = note(path) if path else ""
        check("Want to read on a pick writes a watch note to inbox/", path is not None and re.match(r"inbox/\d{4}-\d{2}-\d{2}T\d{6}-watch-the-age-of-innocence-edith-wharton\.md$", path) is not None, str(path))
        check("the note carries action, title, author and slug", all(s in text for s in ["type: app-note", "action: watch", 'title: "The Age of Innocence"', 'author: "Edith Wharton"', "slug: the-age-of-innocence-edith-wharton"]), text)
        check("the commit message names the action", any(c[0] == "PUT" and c[2]["message"] == "app: watch The Age of Innocence" for c in calls))
        check("the pick shows its waiting note instead of buttons", age.locator("button:text-is('Want to read')").count() == 0 and age.locator("[data-testid=waiting] >> text=Undo").count() == 1)
        page.click("[data-testid=toast] >> text=Undo")
        page.wait_for_function("() => !document.querySelector('[data-testid=toast]')")
        for _ in range(50):
            if newest("watch") is None: break
            page.wait_for_timeout(100)
        check("Undo deletes the note from the vault", newest("watch") is None and any(c[0] == "DELETE" for c in calls))
        page.wait_for_selector(".pager [data-testid=candidate]:has-text('The Age of Innocence') button:text-is('Want to read')")
        check("the pick's buttons come back", True)

        angels.locator("button:text-is('Pass')").click()
        page.wait_for_selector("dialog[open]")
        chips = page.locator("dialog .lib-chip").all_inner_texts()
        check("Pass offers the reasons used most in dismissed.csv first", chips[:2] == ["length", "tone"], str(chips))
        page.screenshot(path=str(SHOTS / "2-pass-sheet.png"))
        page.click("dialog .lib-chip:has-text('length')")
        page.click("dialog button[type=submit]")
        path = wait_note(page, "pass", "hells-angels")
        text = note(path) if path else ""
        check("Pass writes the reason", "action: pass" in text and 'reason: "length"' in text and "slug: hells-angels-hunter-s-thompson" in text, text)
        age.locator("button:text-is('Want to read')").click()
        wait_note(page, "watch", "age-of-innocence")
        cards.filter(has_text="Hunger").locator("button:text-is('Want to read')").click()
        check("held picks can be wanted too", wait_note(page, "watch", "hunger-knut-hamsun") is not None)
        page.click("[data-nav=home]")
        page.click("[data-testid=sync]")
        page.wait_for_function("() => !document.querySelector('[data-testid=sync]').disabled")
        page.click("[data-nav=scout]")
        page.wait_for_selector(".pager [data-testid=candidate]")
        check("after a sync, sent notes show as waiting for Claude", cards.filter(has_text="The Age of Innocence").locator("text=waiting for Claude").count() == 1)
        check("the nav badge drops screened picks", page.locator("[data-testid=scout-badge]").count() == 0)
        page.screenshot(path=str(SHOTS / "3-scout.png"))

        # --- Shelves ---------------------------------------------------------
        page.click("[data-nav=shelf]")
        page.wait_for_selector(".grid3 [data-testid=cover]")
        covers = page.locator(".grid3 [data-testid=cover]")
        labels = [c.get_attribute("aria-label") for c in covers.all()]
        check("To read shows wanted books as ghosts first, then the shelf newest first",
              sorted(labels[:2]) == ["Hunger by Knut Hamsun", "The Age of Innocence by Edith Wharton"] and labels[2:] == ["Pale Fire by Vladimir Nabokov", "North and South by Elizabeth Gaskell", "The Waves by Virginia Woolf"], str(labels))
        check("ghost covers are marked as waiting", page.locator(".grid3 .lib-book.is-waiting").count() == 2)
        boxes = [page.locator(f".tabs a[href$='/{t}']").bounding_box() for t in ["to-read", "read", "passed"]]
        check("the three shelf tabs fit a 360-pixel screen, and On hand is no longer a tab", all(b and b["x"] >= 0 and b["x"] + b["width"] <= 360 and b["height"] >= 48 for b in boxes) and page.locator(".tabs a[href$='/on-hand']").count() == 0, str(boxes))
        chips = [c.bounding_box() for c in page.locator(".chip-row .lib-chip").all()]
        check("Newest, Author and On hand fit one row of a 360-pixel screen", len(chips) == 3 and all(b["x"] >= 0 and b["x"] + b["width"] <= 360 for b in chips) and len({round(b["y"]) for b in chips}) == 1, str(chips))
        page.screenshot(path=str(SHOTS / "4-to-read.png"))
        page.click("button.lib-chip:text-is('Author')")
        labels = [c.get_attribute("aria-label") for c in page.locator(".grid3 [data-testid=cover]").all()]
        check("To read can be ordered by author, ghosts still first", labels[2:] == ["North and South by Elizabeth Gaskell", "The Waves by Virginia Woolf", "Pale Fire by Vladimir Nabokov"], str(labels))
        on_hand = page.locator("button.lib-chip:has-text('On hand')")
        check("the On hand chip counts the books on hand from their pages", on_hand.inner_text() == "On hand · 2", on_hand.inner_text())
        on_hand.click()
        labels = [c.get_attribute("aria-label") for c in page.locator(".grid3 [data-testid=cover]").all()]
        check("On hand narrows To read to the books on hand, keeping the order", labels == ["North and South by Elizabeth Gaskell", "Pale Fire by Vladimir Nabokov"] and on_hand.get_attribute("aria-pressed") == "true", str(labels))
        page.screenshot(path=str(SHOTS / "4b-to-read-on-hand.png"))
        page.click("[aria-label='Search the shelves']")
        page.fill("input[type=search]", "experimental")
        labels = [c.get_attribute("aria-label") for c in page.locator(".grid3 [data-testid=cover]").all()]
        check("To read can be searched by genre", labels == ["Pale Fire by Vladimir Nabokov"], str(labels))
        page.click("[aria-label='Close search']")
        on_hand.click()
        page.click("button.lib-chip:text-is('Newest')")
        labels = [c.get_attribute("aria-label") for c in page.locator(".grid3 [data-testid=cover]").all()]
        check("On hand and Author can be turned off again", labels[2:] == ["Pale Fire by Vladimir Nabokov", "North and South by Elizabeth Gaskell", "The Waves by Virginia Woolf"], str(labels))
        page.click(".grid3 a[aria-label='The Waves by Virginia Woolf']")
        page.click("button:has-text('Start reading')")
        page.fill("dialog textarea", "Opening the first soliloquies.")
        page.click("dialog button[type=submit]")
        path = wait_note(page, "start", "the-waves")
        text = note(path) if path else ""
        check("Start writes the first thoughts as the body", "action: start" in text and text.rstrip().endswith("Opening the first soliloquies."), text)

        page.goto(URL + "#/shelf/read")
        page.wait_for_selector(".is-read [data-testid=spine]")
        spines = [s.get_attribute("aria-label") for s in page.locator("[data-testid=spine]").all()]
        check("Read lists the most recent first", spines[0] == "Middlemarch by George Eliot, rated 9" and spines[1].startswith("The Life and Opinions of Tristram Shandy"), str(spines))
        page.click("[data-testid=spine][aria-label^='Middlemarch']")
        peek = page.locator("[data-testid=peek]").inner_text()
        check("tapping a spine pulls it out and shows the rating and date", "Middlemarch" in peek and "9 out of 10" in peek and "read Mar 2" in peek, peek.replace("\n", " "))
        check("the pulled spine is marked pressed", page.locator("[data-testid=spine][aria-pressed=true]").count() == 1)
        page.screenshot(path=str(SHOTS / "5-read.png"))
        page.click("[data-testid=peek] a:has-text('Open')")
        page.wait_for_selector("[data-testid=book]")
        book = page.locator("[data-testid=book]").inner_text()
        check("a read book's page shows your words, the recommendation and its neighbours", "Test text." in book and "If someone asks" in book and "The Handmaid's Tale" in book and "Test text: a town as a system" in book, book.replace("\n", " ")[:300])
        page.screenshot(path=str(SHOTS / "5b-book.png"), full_page=True)
        page.go_back()
        page.wait_for_selector("[data-testid=peek]")
        page.click("button.lib-chip:text-is('By rating')")
        order = [s.get_attribute("aria-label").split(" by ")[0] for s in page.locator("[data-testid=spine]").all()]
        check("Read can be ordered by rating", order[:2] == ["Middlemarch", "The Handmaid's Tale"], str(order))
        page.click("[aria-label='Search the shelves']")
        page.fill("input[type=search]", "atwood")
        check("Read can be searched", page.locator("[data-testid=spine]").count() == 1)
        page.goto(URL + "#/shelf/on-hand")
        page.wait_for_selector(".tabs a[aria-current=page]")
        check("an old link to the On hand shelf opens To read", page.locator(".tabs a[href$='/to-read'][aria-current=page]").count() == 1)
        page.click(".tabs a[href$='/passed']")
        page.wait_for_selector("[data-testid=passed]")
        page.wait_for_function("() => document.body.innerText.includes('F. Scott Fitzgerald') && document.body.innerText.includes('James Joyce')", timeout=10000)
        passed = page.locator("[data-testid=passed]").all_inner_texts()
        check("Passed lists dismissed.csv, newest first", len(passed) == 3 and passed[0].startswith("Ulysses"), str(passed))
        check("Passed names books the vault knows, and looks the rest up on Open Library by slug",
              any("Moby-Dick" in r and "Herman Melville" in r for r in passed) and any(r.startswith("The Great Gatsby\n") and "F. Scott Fitzgerald" in r for r in passed), str(passed))
        check("Passed groups by month and shows the reason", page.locator("h2.month").all_inner_texts()[:2] == ["July", "June"] and "length" in passed[0], str(page.locator("h2.month").all_inner_texts()))
        page.screenshot(path=str(SHOTS / "6-passed.png"))
        lookups = len([u for u in ol_calls if "great%20gatsby" in u])
        page.reload(); page.wait_for_selector("[data-testid=passed] >> text=F. Scott Fitzgerald")
        check("a passed title is looked up once, then kept on the phone", lookups == 1 and len([u for u in ol_calls if "great%20gatsby" in u]) == 1)

        # --- Finished, with a rating -----------------------------------------
        page.click("[data-nav=home]")
        page.click("[data-testid=desk] button:has-text('Finished')")
        page.wait_for_selector("dialog[open] .lib-rating")
        page.focus("dialog .lib-rating")
        page.keyboard.press("End"); page.keyboard.press("ArrowLeft"); page.keyboard.press("ArrowLeft")
        check("the rating moves by half points from the keyboard", page.locator("[data-testid=rating-figure]").inner_text() == "9")
        box = page.locator("dialog .lib-rating-bar").bounding_box()
        page.mouse.click(box["x"] + box["width"] * 0.83, box["y"] + box["height"] / 2)
        check("a tap on the bar sets a half point", page.locator("[data-testid=rating-figure]").inner_text() == "8½" and page.locator("dialog .lib-rating").get_attribute("aria-valuetext") == "8 and a half out of 10")
        page.fill("dialog textarea", "Esther's chapters carried it.")
        page.screenshot(path=str(SHOTS / "7-finish-sheet.png"))
        page.click("dialog button[type=submit]")
        path = wait_note(page, "finish", "bleak-house")
        text = note(path) if path else ""
        check("Finish writes the rating and the words", "action: finish" in text and "rating: 8.5" in text and "Esther's chapters carried it." in text, text)
        check("a finished book keeps no buttons while the note waits", page.locator("[data-testid=desk] button:has-text('Finished')").count() == 0)

        # --- Claude files the notes ------------------------------------------
        page.click("[data-testid=sync]")
        try:
            page.wait_for_function("() => /Finished, 8½\\s*· waiting for Claude/.test(document.body.innerText)", timeout=8000)
        except Exception:
            print("DEBUG:", page.locator("main").inner_text()[:600].replace("\n", " | "))
            raise
        check("once listed in the vault, sent notes wait for Claude", page.locator("text=sent to the vault").count() == 0)
        feed = repo["feed/latest.md"].decode()
        for path in note_files():
            text = note(path)
            if "action: watch" in text:
                slug = re.search(r"^slug: (.+)$", text, re.M).group(1)
                title = re.search(r'^title: "(.+)"$', text, re.M).group(1)
                author = re.search(r'^author: "(.+)"$', text, re.M).group(1)
                repo[f"wiki/to-be-read/{slug}.md"] = f'---\ntitle: "{title}"\nauthor: "{author}"\ntype: to-be-read\ndate_added: 2026-11-24\nrecommended_by: feed\n---\n\n**Logline.** Test text.\n'.encode()
                feed = re.sub(rf"### {re.escape(title)} — .*?(?=\n### |\Z)", "", feed, flags=re.S)
            if "action: pass" in text:
                slug = re.search(r"^slug: (.+)$", text, re.M).group(1)
                repo["dismissed.csv"] += f"{slug},2026-11-24,length\n".encode()
                title = re.search(r'^title: "(.+)"$', text, re.M).group(1)
                feed = re.sub(rf"### {re.escape(title)} — .*?(?=\n### |\Z)", "", feed, flags=re.S)
            if "action: finish" in text:
                repo["wiki/shelved/bleak-house-charles-dickens.md"] = repo.pop("wiki/currently-reading/bleak-house-charles-dickens.md").replace(b"type: currently-reading", b"type: shelved\ndate_read: 2026-11-24\nrating: 8.5")
            if "action: start" in text:
                repo["wiki/currently-reading/the-waves-virginia-woolf.md"] = repo.pop("wiki/to-be-read/the-waves-virginia-woolf.md").replace(b"type: to-be-read", b"type: currently-reading\ndate_started: 2026-11-24")
            del repo[path]
        repo["feed/latest.md"] = feed.encode()
        page.click("[data-testid=sync]")
        page.wait_for_selector("[data-testid=desk] >> text=The Waves")
        home = page.locator("main").inner_text()
        check("after filing, the desk shows the new book and nothing waits", "Bleak House" not in page.locator("[data-testid=desk]").inner_text() and "waiting for Claude" not in home and "sent to the vault" not in home, home[:300].replace("\n", " "))
        check("after filing, the scout has nothing left to screen", page.locator("[data-testid=scout-badge]").count() == 0 and "Nothing new to screen" in page.locator("[data-testid=scout-line]").inner_text())
        check("the finished book stands on the read shelf with its rating", page.locator("[data-testid=read-shelf] [data-testid=spine][aria-label='Bleak House by Charles Dickens, rated 8½']").count() == 1)
        page.click("[data-nav=scout]")
        page.wait_for_selector("[data-testid=all-screened]")
        check("with nothing left to screen, the scout says so", "Nothing new to screen" in page.locator("main").inner_text())

        # --- Rating older reads ------------------------------------------------
        page.click("[data-nav=home]")
        page.wait_for_selector("[data-testid=rate-prompt]")
        check("the read shelf says how many older reads have no rating", "1 older read has no rating" in page.locator("[data-testid=rate-prompt]").inner_text())
        page.click("[data-testid=rate-prompt] a")
        page.wait_for_selector("[data-testid=rate-book]")
        rb = page.locator("[data-testid=rate-book]").inner_text()
        check("the rating run shows an unrated read with the words from its page", "Wide Sargasso Sea" in rb and "Read 2017" in rb and "Test text from long ago." in rb, rb.replace("\n", " "))
        check("unfinished books are left out of the run", page.locator("[data-testid=rate-left]").inner_text().startswith("1 book without a rating"))
        check("the run keeps Shelves lit in the nav", page.locator("[data-nav=shelf][aria-current=page]").count() == 1)
        check("Save waits for a rating", page.locator("button:has-text('Choose a rating')").is_disabled())
        page.focus("[data-testid=rate-book] .lib-rating")
        page.keyboard.press("End"); page.keyboard.press("ArrowLeft"); page.keyboard.press("ArrowLeft")
        page.screenshot(path=str(SHOTS / "11-rate.png"), full_page=True)
        page.click("button:has-text('Save 9')")
        path = wait_note(page, "rate", "wide-sargasso-sea")
        text = note(path) if path else ""
        check("Save writes a rate note with the rating and the page's slug", "action: rate" in text and "rating: 9" in text and "slug: wide-sargasso-sea-jean-rhys" in text, text)
        page.wait_for_selector("[data-testid=rate-done]")
        check("with every older read rated, the run says so", "1 rating sent" in page.locator("[data-testid=rate-done]").inner_text())
        page.click("[data-testid=toast] >> text=Undo")
        page.wait_for_selector("[data-testid=rate-book]")
        for _ in range(50):
            if newest("rate") is None: break
            page.wait_for_timeout(100)
        check("Undo takes the rating back, and the book returns to the run", newest("rate") is None)
        page.click("button:has-text(\"Don't remember it\")")
        page.wait_for_selector("[data-testid=rate-done] >> text=you didn't remember")
        check("a book you don't remember leaves the run, with a way to put it back", page.locator("[data-testid=rate-book]").count() == 0)
        page.click("[data-testid=rate-done] button:has-text('Put back')")
        page.wait_for_selector("[data-testid=rate-book]")
        page.focus("[data-testid=rate-book] .lib-rating")
        page.keyboard.press("End")
        for _ in range(4): page.keyboard.press("ArrowLeft")
        page.click("button:has-text('Save 8')")
        check("a book put back can be rated", wait_note(page, "rate", "wide-sargasso-sea") is not None)

        page.goto(URL + "#/book/middlemarch-george-eliot")
        page.wait_for_selector("[data-testid=book]")
        page.click("button:has-text('Change rating')")
        page.wait_for_selector("dialog[open] .lib-rating")
        check("Change rating starts from the book's rating", page.locator("[data-testid=rating-figure]").inner_text() == "9" and page.locator("dialog h2").inner_text() == "Change rating")
        page.focus("dialog .lib-rating")
        page.keyboard.press("ArrowLeft")
        page.click("dialog button[type=submit]")
        path = wait_note(page, "rate", "middlemarch")
        check("a changed rating goes to the vault as a rate note", path is not None and "rating: 8.5" in note(path))
        hero = page.locator("[data-testid=book] .hero").inner_text()
        check("the book page shows the new rating as waiting for Claude", "8½" in hero and "waiting for Claude" in hero, hero.replace("\n", " "))
        page.goto(URL + "#/shelf/read")
        page.wait_for_selector(".is-read [data-testid=spine]")
        check("ratings on their way stand on their spines, marked as waiting",
              page.locator("[data-testid=spine][aria-label='Middlemarch by George Eliot, rated 8½, waiting for Claude'] .lib-spine-rate.is-pending").count() == 1)

        page.click("[data-nav=home]")
        page.click("[data-testid=sync]")
        page.wait_for_function("() => !document.querySelector('[data-testid=sync]').disabled")
        for path in note_files():
            text = note(path)
            if "action: rate" in text:
                slug = re.search(r"^slug: (.+)$", text, re.M).group(1)
                rating = re.search(r"^rating: (.+)$", text, re.M).group(1)
                page_path = f"wiki/shelved/{slug}.md"
                repo[page_path] = re.sub(rb"(?m)^rating: .*$", f"rating: {rating}".encode(), repo[page_path])
                del repo[path]
        page.click("[data-nav=home]")
        page.click("[data-testid=sync]")
        page.wait_for_selector("[data-testid=read-shelf] [data-testid=spine][aria-label='Wide Sargasso Sea by Jean Rhys, rated 8']")
        check("once Claude files the ratings, they stand on the shelf and nothing waits",
              page.locator("[data-testid=rate-prompt]").count() == 0 and page.locator(".lib-spine-rate.is-pending").count() == 0
              and page.locator("[data-testid=read-shelf] [data-testid=spine][aria-label='Middlemarch by George Eliot, rated 8½']").count() == 1)

        # --- Scan --------------------------------------------------------------
        page.click("[data-nav=scan]")
        page.click("button:has-text('Scan a barcode')")
        page.wait_for_selector("[data-testid=scan-status]")
        check("the camera opens", page.locator(".camera.on").count() == 1)
        check("the camera says it's looking", "Looking for a barcode" in page.locator("[data-testid=scan-status]").inner_text())
        page.evaluate("window.__barcode = '4006381333931'")
        page.wait_for_selector("[data-testid=scan-status] >> text=isn't a book's ISBN")
        check("a barcode that isn't an ISBN is explained", page.locator(".camera.on").count() == 1)
        page.evaluate(f"window.__barcode = '{MIDDLEMARCH}'")
        page.wait_for_selector("[data-testid=found]")
        found = page.locator("[data-testid=found]").inner_text()
        check("a scanned book on the shelf is recognised by its ISBN, with its changed rating", "Middlemarch" in found and "Read Mar 2" in found and "8½ out of 10" in found, found.replace("\n", " "))
        check("the camera stops after a read", page.locator(".camera.on").count() == 0 and page.evaluate("() => document.querySelector('video').srcObject === null"))
        page.fill("input[type=search]", "12345")
        page.click("button:has-text('Look up')")
        check("a bad ISBN is explained", page.locator("text=isn't a valid ISBN").count() == 1)
        page.fill("input[type=search]", UNKNOWN)
        page.click("button:has-text('Look up')")
        page.wait_for_selector("text=doesn't know ISBN")
        check("an unknown ISBN is explained", True)
        page.fill("input[type=search]", "rings of saturn")
        page.click("button:has-text('Look up')")
        page.wait_for_selector(".result")
        check("a title search lists matches", page.locator(".result").count() == 2)
        page.click(".result >> text=The Rings of Saturn")
        found = page.locator("[data-testid=found]").inner_text()
        check("a new book says so", "New to your library" in found)
        page.screenshot(path=str(SHOTS / "8-scan-found.png"), full_page=True)
        page.click("[data-testid=found] button:has-text('Read it before')")
        page.wait_for_selector("dialog[open] .lib-rating")
        page.focus("dialog .lib-rating")
        page.keyboard.press("End")
        for _ in range(6): page.keyboard.press("ArrowLeft")
        page.fill("dialog textarea", "Read it in 2019.")
        page.click("dialog button[type=submit]")
        path = wait_note(page, "read", "rings-of-saturn")
        text = note(path) if path else ""
        check("Read before writes rating and words, with no slug for a new book", "action: read" in text and "rating: 7" in text and "slug:" not in text and "Read it in 2019." in text, text)
        page.click("[data-nav=home]")
        page.wait_for_selector("[data-testid=read-shelf] [data-testid=spine]")
        ghost = page.locator("[data-testid=read-shelf] [data-testid=spine].is-waiting")
        check("a book read before stands on the read shelf as a ghost until Claude files it", ghost.count() == 1 and "The Rings of Saturn" in ghost.get_attribute("aria-label"))
        page.click("[data-nav=scan]")
        page.click("button:has-text('Scan a barcode')")
        page.evaluate(f"window.__barcode = '{NEW_BOOK}'")
        page.wait_for_selector("[data-testid=found]")
        check("a book with a note waiting shows it after a scan", page.locator("[data-testid=found] [data-testid=waiting] >> text=Undo").count() == 1)
        page.evaluate("window.__barcodeFail = 'Barcode detection is unavailable'")
        page.click("button:has-text('Scan a barcode')")
        page.wait_for_selector("[data-testid=scan-status] >> text=isn't working on this phone", timeout=10000)
        check("a reader that fails on every frame says so, with its error", "Barcode detection is unavailable" in page.locator("[data-testid=scan-status]").inner_text())
        page.evaluate("window.__barcodeFail = null")
        page.click("button:has-text('Stop camera')")
        check("Stop camera closes it", page.locator(".camera.on").count() == 0 and page.evaluate("() => document.querySelector('video').srcObject === null"))

        # --- Working without GitHub ------------------------------------------------
        state["offline_github"] = True
        page.goto(URL + "#/book/pale-fire-vladimir-nabokov")
        page.wait_for_selector("[data-testid=about]")
        about = page.locator("[data-testid=about]").inner_text()
        check("a book page gives the genre and says the book is on hand", about == "Experimental · on hand", about)
        blurb = page.locator("section.block:has(h2:text-is('The book')) p.body").inner_text()
        check("a blurb leaves out the vault's source note", blurb == "A poem in four cantos and a commentary that takes it over. Test text.", blurb)
        before = len(note_files())
        page.click("button:has-text('Not for me')")
        page.click("dialog button[type=submit]")
        page.wait_for_timeout(800)
        check("with GitHub out of reach, a note waits on the phone", len(note_files()) == before)
        page.reload()
        page.wait_for_selector("h1:has-text('Pale Fire')")
        check("with GitHub out of reach, the vault opens from the phone's cache", page.locator("text=not sent yet").count() > 0)
        check("an unreachable GitHub isn't shown as an error", page.locator("[role=alert]").count() == 0)
        state["offline_github"] = False
        page.click("[data-nav=home]")
        page.click("[data-testid=sync]")
        page.wait_for_function("() => !document.body.innerText.includes('not sent yet')", timeout=15000)
        check("once GitHub answers, the note goes out", wait_note(page, "pass", "pale-fire-vladimir-nabokov") is not None)

        ctx.set_offline(True)
        page.wait_for_function("() => document.body.innerText.includes('Offline')")
        page.click("[data-nav=shelf]")
        page.click(".tabs a[href$='/to-read']")
        page.click(".grid3 a[aria-label='North and South by Elizabeth Gaskell']")
        page.click("button:has-text('Start reading')")
        page.fill("dialog textarea", "Saw it on the shelf.")
        page.click("dialog button[type=submit]")
        page.wait_for_function("() => document.body.innerText.includes('not sent yet')")
        ctx.set_offline(False)
        check("back online, waiting notes go out by themselves", wait_note(page, "start", "north-and-south") is not None)

        # --- Settings: appearance, device check and forgetting -----------------------
        page.click("[data-nav=settings]")
        page.click("button:text-is('Dark')")
        check("Appearance can be set to dark", page.evaluate("document.documentElement.dataset.theme") == "dark" and page.evaluate("getComputedStyle(document.body).backgroundColor") == "rgb(3, 11, 3)")
        page.click("[data-nav=home]")
        page.wait_for_selector("[data-testid=desk]")
        page.screenshot(path=str(SHOTS / "9-home-dark.png"), full_page=True)
        page.reload(); page.wait_for_selector("[data-testid=desk]")
        check("the appearance is kept on the phone", page.evaluate("document.documentElement.dataset.theme") == "dark")
        page.click("[data-nav=settings]")
        page.click("button:text-is('Match phone')")
        check("Match phone follows the phone again", page.evaluate("document.documentElement.dataset.theme") is None)
        page.click("button:has-text('Run the check')")
        page.wait_for_selector("[data-testid=checks]", timeout=20000)
        checks = page.locator("[data-testid=checks] li").all_inner_texts()
        statuses = {c.split("\n")[0][2:]: c[0] for c in checks}
        check("device check: vault, writing, barcodes and lookups pass", all(statuses.get(n) == "✓" for n in ["Reading the vault", "Writing notes", "Barcode scanning", "Book lookups"]), str(checks))
        check("device check leaves nothing behind", ".library-app-check" not in repo)
        page.screenshot(path=str(SHOTS / "10-settings.png"), full_page=True)

        page.click("text=Forget this vault on this phone")
        page.click("button:has-text('Forget it')")
        page.wait_for_selector("button:has-text('Connect')")
        kept = page.evaluate("""() => new Promise((ok) => indexedDB.databases().then((dbs) => ok({ dbs: dbs.map((d) => d.name), ls: localStorage.getItem('other-app') })))""")
        check("Forget deletes only this app's storage", "household" in kept["dbs"] and "library-app" not in kept["dbs"] and kept["ls"] == "kept", str(kept))

        # Failed loads are expected here: the wrong token, the unknown ISBN, the offline steps.
        real_errors = [e for e in errors if not e.startswith("console: Failed to load resource")]
        check("no page errors", not real_errors, "; ".join(real_errors[:3]))
        ctx.close()
finally:
    import signal
    os.killpg(server.pid, signal.SIGTERM)

failed = [n for n, ok in results if not ok]
print(f"\n{len(results) - len(failed)}/{len(results)} passed")
sys.exit(1 if failed else 0)

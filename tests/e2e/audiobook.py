"""Browser test of audiobooks: adding files, playing them, and saving the last 30 seconds.

The recordings are hums whose pitch says which second it is (make_sounds.py), so the
test can hear whether what was joined or cut holds the right seconds. A stand-in for the
speech model does the same, and answers with the seconds it heard. The real workers
are only asked what they can reach. It all runs in Chrome at the phone's size, then
the main parts again in WebKit, Safari's engine, at the iPad's.
"""
import base64, re, shutil, sys, tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright
from harness import APP, CHROME, OWNER, REPO, TOKEN, check, fake_github, finish, sample_vault, serve

SHOTS = Path(sys.argv[1]); SHOTS.mkdir(exist_ok=True)
DIST = Path(sys.argv[2] if len(sys.argv) > 2 else tempfile.mkdtemp(prefix="e2e-dist-"))
PORT, HEARING = 4208, 4209
SLUG = "bleak-house-charles-dickens"
SOUNDS = APP / "tests/e2e/sounds"
THREE = [SOUNDS / f"hum-{n}.mp3" for n in (10, 2, 1)]  # Chosen in no particular order.
MODEL = "https://huggingface.co/OpenVoiceOS-Model-Exports/nvidia-parakeet-tdt_ctc-110m-onnx/resolve/40cd0e28e787fc8a2635abf5258e0f886b5304a9/"
SIZES = {"encoder-model.int8.onnx": 131112569, "decoder_joint-model.int8.onnx": 5367901, "vocab.txt": 9953}

# Which second a stretch of humming is from. It counts how often the sound rises through zero.
PITCH = """(sound, rate, at) => {
  let [first, last, rises] = [0, 0, 0];
  for (let i = Math.round((at + 0.2) * rate); i < (at + 0.8) * rate; i++) if (sound[i] <= 0 && sound[i + 1] > 0) {
    const exact = i - sound[i] / (sound[i + 1] - sound[i]);
    if (rises++) last = exact; else first = exact;
  }
  return Math.round((((rises - 1) * rate) / (last - first) - 300) / 20);
}"""
HEARS = f"""const pitch = {PITCH};
self.onmessage = ({{ data }}) => {{
  const length = data.sound.length / 16000;
  setTimeout(() => self.postMessage({{ text: `Seconds ${{pitch(data.sound, 16000, 0.1)}} to ${{pitch(data.sound, 16000, length - 1.1)}}, mister Hum.` }}), 400);
}};"""

# Lets the test see what plays, and look in the app's storage.
SPY = """
window.sounds = []; const Sound = window.Audio;
window.Audio = function (...given) { const a = new Sound(...given); sounds.push(a); return a; };
window.kept = (store, key) => new Promise((done, failed) => { const open = indexedDB.open('library-app');
  open.onsuccess = () => { const all = open.result.transaction(store).objectStore(store); const get = key ? all.get(key) : all.getAll();
    get.onsuccess = () => { open.result.close(); done(get.result); }; get.onerror = failed; }; });
window.secondsIn = async (blob, ...at) => { const heard = await new OfflineAudioContext(1, 1, 16000).decodeAudioData(await blob.arrayBuffer());
  return at.map((s) => (%s)(heard.getChannelData(0), 16000, s < 0 ? heard.duration + s : s)); };
""" % PITCH

# What the workers' code would try, from inside.
TRY = """async () => {
  const reach = (url) => Promise.race([fetch(url).then(() => 'reached', () => 'refused'), new Promise((done) => setTimeout(() => done('sent'), 1500))]);
  return { storage: ['indexedDB', 'caches', 'cookieStore', 'localStorage'].filter((name) => name in self),
           github: await reach('https://api.github.com/user'), host: await reach('https://huggingface.co/'), own: await reach('/library/favicon.svg'),
           code: await import('data:text/javascript,export default 1').then(() => 'ran', () => 'refused') };
}"""

outside = []

def opened(kind, url, size, **more):
    """The app on a new device, connected to a vault and opened a second time. Its profile is kept: WebKit has no room for files in a private window."""
    repo, errors, online = sample_vault(), [], {"offline_github": False}
    context = kind.launch_persistent_context(tempfile.mkdtemp(prefix="e2e-hums-"), viewport={"width": size[0], "height": size[1]}, device_scale_factor=2, has_touch=True, **more)
    context.set_default_timeout(8000)
    context.add_init_script(SPY)
    context.route(lambda u: not u.startswith((url, "blob:", "data:")), lambda route: (outside.append(route.request.url), route.abort()))
    context.route("https://covers.openlibrary.org/**", lambda route: route.fulfill(status=404, body=""))
    context.route("https://api.github.com/**", fake_github(repo, [], online))
    page = context.pages[0]
    page.on("pageerror", lambda e: "access control checks" in str(e) or errors.append(str(e)[:300]))  # WebKit's word for a request the test turns away.
    page.goto(url)
    page.get_by_label("Vault repository").fill(f"{OWNER}/{REPO}")
    page.get_by_label("GitHub token").fill(TOKEN)
    page.get_by_role("button", name="Connect").click()
    page.locator(".lib-nav").wait_for()
    return context, page, repo, errors, online

class Hands:
    """What the tests of both engines do and see."""
    def __init__(self, page):
        self.page, self.book = page, page.get_by_test_id("audiobook")
        self.player, self.sheet = page.get_by_test_id("player"), page.locator("dialog[open]")
    def tap(self, name, exact=True): self.page.get_by_role("button", name=name, exact=exact).tap()
    def add(self, *files):
        self.page.get_by_test_id("audiobook-files").set_input_files([str(f) for f in files])
    def until(self, what, script, *given, **limit):
        try: self.page.wait_for_function(script, arg=given[0] if given else None, **limit); return True
        except Exception as e: print(f"      waiting for {what}: {str(e).splitlines()[0]}"); return False
    def toast(self, words):
        try: self.page.get_by_test_id("toast").filter(has_text=words).wait_for(); return True
        except Exception: print("      toast:", self.page.get_by_test_id("toast").all_inner_texts()); return False
    def at(self): return self.page.evaluate("() => { const a = sounds.findLast((s) => s.src.startsWith('blob:') && s.duration > 40); return a ? a.currentTime : -1; }")
    def plays(self): return self.page.evaluate("() => sounds.some((s) => !s.paused && s.currentSrc)")
    def close(self): self.sheet.get_by_role("button", name="Close", exact=True).tap()
    def jump(self, chapter):
        self.tap("Chapters and passages"); self.sheet.get_by_test_id("chapters").get_by_role("button", name=chapter).tap()

def core(engine, page, repo, shots):
    """Adding, playing, and a passage: everything that depends on the browser."""
    do, name = Hands(page), {"chromium": "Chrome", "webkit": "Safari's engine"}[engine]
    page.goto(page.url.split("#")[0] + f"#/book/{SLUG}")
    do.add(*THREE)
    check(f"{name}: three MP3 files become one audiobook, in the order of their numbers", do.toast("Audiobook added: 2 min, 3 chapters"))
    audiobook = page.evaluate("async () => (await kept('audiobooks'))[0]")
    check(f"{name}: they're kept as one sound, so nothing has to start between files", len(audiobook["tracks"]) == 1 and 100 <= audiobook["seconds"] < 101, str(audiobook["tracks"]))
    heard = page.evaluate("async (id) => secondsIn(await kept('sounds', id), 1, 20, 38, 41, 60, 73, 76, 98)", audiobook["tracks"][0]["id"])
    check(f"{name}: every second is where it was, on both sides of each join", heard == [1, 20, 38, 41, 60, 73, 76, 98], str(heard))
    page.screenshot(path=SHOTS / f"{shots}-1-added.png")

    page.get_by_role("link", name="Play the audiobook").tap()
    check(f"{name}: Play the audiobook starts it at once", do.until("sound", "() => sounds.some((s) => s.currentTime > 0.5)"))
    check(f"{name}: with the chapter shown", page.get_by_test_id("chapter").inner_text() == "The first hum")
    do.tap("On 30 seconds"); page.wait_for_timeout(700); there = do.at()
    do.tap("Back 15 seconds"); page.wait_for_timeout(700)
    check(f"{name}: on 30 seconds and back 15", there > 30 and 14 < there - do.at() < 15.5, f"{there:.1f}, {do.at():.1f}")
    do.jump("The second hum")
    check(f"{name}: a chapter can be gone to", do.until("the second chapter", "() => sounds.some((s) => s.currentTime > 40.3 && s.currentTime < 44)") and page.get_by_test_id("chapter").inner_text() == "The second hum")
    page.screenshot(path=SHOTS / f"{shots}-2-player.png")
    page.get_by_role("slider").evaluate("(bar) => { bar.value = 70; bar.dispatchEvent(new Event('input', { bubbles: true })); bar.dispatchEvent(new Event('change', { bubbles: true })); }")
    check(f"{name}: and a place in it, by the slider", do.until("that place", "() => sounds.some((s) => s.currentTime > 70.3 && s.currentTime < 74)"))

    # The model that writes down speech is there already, as far as the app can tell.
    page.evaluate("""async ([base, sizes]) => { const cache = await caches.open('library-speech');
      for (const [file, size] of Object.entries(sizes)) await cache.put(base + file, new Response(new Uint8Array(size))); }""", [MODEL, SIZES])
    do.tap("Pause"); was = do.at()
    do.tap("Save the last 30 seconds")
    words = page.get_by_role("textbox", name="What was said")
    words.wait_for(timeout=20000)
    said = words.input_value(); seconds = [int(n) for n in re.findall(r"\d+", said)]
    check(f"{name}: what's written down is the last 30 seconds, and no others", abs(seconds[0] - (was - 30)) < 1.6 and abs(seconds[1] - (was - 1)) < 1.6, f"at {was:.1f}: {said}")
    page.screenshot(path=SHOTS / f"{shots}-3-clip.png")
    words.fill("Fog everywhere, Mr. Hum.\nFog up the river.")
    page.get_by_role("textbox", name="A thought").fill("A thought about hums.")
    do.tap("Send to the vault")
    check(f"{name}: a passage is saved", do.toast("Passage saved"))
    clip = page.evaluate("async () => { const [book] = await kept('audiobooks'); return { ...book.clips[0], heard: await secondsIn(await kept('sounds', book.clips[0].id), 0.1, -1.1) }; }")
    check(f"{name}: with its sound, for this device alone", abs(clip["heard"][0] - clip["from"]) < 1.6 and abs(clip["heard"][1] - clip["to"] + 1) < 1.6, str(clip))
    page.wait_for_timeout(300)
    note = next((repo[f].decode() for f in sorted(repo, reverse=True) if f.startswith("inbox/") and b"river" in repo[f]), "")
    return do, clip, note

real = serve(str(DIST), PORT)
hearing = Path(f"{DIST}-hearing")
shutil.rmtree(hearing, ignore_errors=True); shutil.copytree(DIST, hearing)
for file in hearing.glob("workers/hear-worker-*.js"): file.write_text(HEARS)
stand_in = serve(str(hearing), HEARING, build=False)
try:
    with sync_playwright() as p:
        phone = {"is_mobile": True, "executable_path": CHROME, "args": ["--autoplay-policy=user-gesture-required"], "permissions": ["clipboard-read", "clipboard-write"]}

        # --- The real workers ---------------------------------------------------------
        URL = f"http://localhost:{PORT}/library/"
        context, page, repo, errors, _ = opened(p.chromium, URL, (360, 780), **phone)
        page.evaluate("navigator.serviceWorker.ready.then(() => 1)"); page.reload(); page.locator(".lib-nav").wait_for()
        for kind in ("look", "hear"):
            file = next(DIST.glob(f"workers/{kind}-worker-*.js")).name
            with page.expect_worker() as started: page.evaluate("(file) => { window.trial = new Worker('/library/workers/' + file, { type: 'module' }); }", file)
            tried = started.value.evaluate(TRY)
            check(f"the worker that {kind}s finds no storage and connects to nothing but this site",
                  tried == {"storage": [], "github": "refused", "host": "refused", "own": "reached", "code": "refused"}, str(tried))
            page.evaluate("trial.terminate()")

        do = Hands(page)
        page.goto(f"{URL}#/book/{SLUG}"); do.book.wait_for()
        page.screenshot(path=SHOTS / "audiobook-0-add.png")
        with tempfile.TemporaryDirectory() as folder:
            wrong = {"Notes.txt": (b"Not a sound at all. " * 200, "Library can't play Notes.txt"), "Book.zip": (b"PK\x03\x04" + bytes(400), "Book.zip is a zip file"),
                     "Shop.aax": (b"\x00\x00\x00\x20ftypaax " + bytes(400), "Shop.aax is locked by the shop")}
            for file, (data, says) in wrong.items():
                Path(folder, file).write_bytes(data); do.add(Path(folder, file))
                try: do.book.get_by_role("alert").filter(has_text=says).wait_for(); ok = True
                except Exception: ok = False
                check(f"{file} is refused, saying why", ok and page.evaluate("async () => (await kept('sounds')).length") == 0, "" if ok else do.book.inner_text())
        do.add(SOUNDS / "hum-1.mp3", SOUNDS / "hum-two-channels.mp3")
        check("files that can't be joined play one after another", do.toast("Audiobook added") and len(page.evaluate("async () => (await kept('audiobooks'))[0].tracks")) == 2
              and "It's in 2 parts" in do.book.inner_text(), do.book.inner_text())
        page.get_by_role("link", name="Play the audiobook").tap()
        do.until("sound", "() => sounds.some((s) => s.currentTime > 0.3)")
        page.get_by_role("slider").evaluate("(bar) => { bar.value = 39; bar.dispatchEvent(new Event('change', { bubbles: true })); }")
        check("and the second follows the first by itself", do.until("the second file", "() => sounds.some((s) => !s.paused && s.duration < 6 && s.currentTime > 0.5)"))
        do.tap("Save the last 30 seconds")
        page.get_by_role("button", name="Download and write it down").wait_for(); clip = do.sheet.inner_text()
        check("a clip says that writing it down needs a download, and how large", "136.5 MB" in clip and "Wi-Fi" in clip)
        page.screenshot(path=SHOTS / "audiobook-4-offer.png")
        page.wait_for_timeout(300)
        held = []; context.route("https://huggingface.co/**", lambda route: route.fulfill(status=200, headers={"Access-Control-Allow-Origin": "*"}, body=b"x" * 9953) if route.request.url.endswith("vocab.txt") else held.append(route))
        do.tap("Download and write it down")
        try: do.sheet.get_by_role("alert").filter(has_text="A speech model file is not the one expected, so it was refused.").wait_for(); ok = True
        except Exception: ok = False
        check("a file that isn't the one expected is refused", ok and "Download and write it down" in do.sheet.inner_text(), do.sheet.inner_text())
        for route in held: route.abort()
        page.get_by_role("textbox", name="A thought").fill("Only a thought.")
        do.tap("Send to the vault")
        check("a thought can be sent without the words", do.toast("Passage saved")); page.wait_for_timeout(400)
        note = next((repo[f].decode() for f in repo if f.startswith("inbox/") and b"Only a thought." in repo[f]), "")
        check("and doesn't claim to have heard any", note.rstrip().endswith("---\n\nOnly a thought.") or ("Written down" not in note and "Only a thought." in note), note)
        check("no error on the page", not errors, " | ".join(errors))
        check("nothing but the speech model was asked for from elsewhere", all(u.startswith(MODEL) for u in outside), str(outside[:4])); outside.clear()
        context.close(); real.stop()

        # --- With the stand-in: Chrome ------------------------------------------------
        URL = f"http://localhost:{HEARING}/library/"
        context, page, repo, errors, online = opened(p.chromium, URL, (360, 780), **phone)
        page.evaluate("navigator.serviceWorker.ready.then(() => 1)"); page.reload(); page.locator(".lib-nav").wait_for()
        do, clip, note = core("chromium", page, repo, "audiobook")
        place = f"{clip['from'] // 60:.0f}:{clip['from'] % 60 // 1:02.0f}"
        check("the note is an ordinary one: the words, how they were written down, the thought and the place",
              "action: note" in note and "> Fog everywhere, Mr. Hum.\n" in note and "Written down from the audiobook by the app" in note and "A thought about hums." in note
              and f"{clip['chapter']}, {place} into the audiobook" in note, note)
        do.tap("Chapters and passages"); do.sheet.get_by_test_id("clips").get_by_role("button").tap()
        do.tap("Hear it", exact=False)
        check("a saved passage can be heard again", do.until("the clip", "() => sounds.at(-1).currentTime > 0.3"))
        page.screenshot(path=SHOTS / "audiobook-5-passage.png")
        do.tap("Copy for Claude"); do.toast("Copied. Paste it into a chat with Claude.")
        copied = page.evaluate("navigator.clipboard.readText()")
        check("and copied for Claude, with the place and a request not to spoil it",
              copied.startswith(f"From Bleak House by Charles Dickens ({clip['chapter']}, {place} into the audiobook):\n\n> Fog everywhere") and "Please don't give away anything beyond this point." in copied, copied)
        check("closing the passage stops it", do.until("quiet", "() => sounds.every((s) => s.paused)"))

        do.jump("The first hum"); do.tap("Undo")
        check("Undo goes back to where it was", do.until("the place", "() => sounds.some((s) => s.currentTime > 60)"))
        do.tap("Save the last 30 seconds"); page.get_by_role("textbox", name="What was said").wait_for(timeout=20000)
        do.tap("Send to the vault"); do.toast("Passage saved"); do.tap("Undo"); page.wait_for_timeout(800)
        check("Undo takes back a passage: its note and its sound", len(page.evaluate("async () => (await kept('audiobooks'))[0].clips")) == 1 and page.evaluate("async () => (await kept('sounds')).length") == 2
              and not any(b"mister Hum" in d or b"Seconds " in d for f, d in repo.items() if f.startswith("inbox/")))

        page.get_by_role("slider").evaluate("(bar) => { bar.value = 72; bar.dispatchEvent(new Event('change', { bubbles: true })); }")
        page.get_by_test_id("speed").tap(); do.tap("2×"); do.tap("End of chapter")
        page.screenshot(path=SHOTS / "audiobook-6-speed.png"); do.close()
        do.tap("Play")
        check("the speed changes, and the sleep timer stops it at the end of the chapter",
              do.until("its end", "() => sounds.some((s) => s.playbackRate === 2 && !s.paused)") and do.until("quiet", "() => sounds.every((s) => s.paused)") and 74.5 < do.at() < 76, f"{do.at():.2f}")
        check("the lock screen has the chapter, the book and its buttons", page.evaluate("[navigator.mediaSession.metadata?.artist, navigator.mediaSession.metadata?.album, navigator.mediaSession.playbackState]") == ["Charles Dickens", "Bleak House", "paused"])
        do.jump("The last hum"); do.tap("Play"); do.until("the end", "() => sounds.some((s) => s.ended)", timeout=20000)
        check("at the end of the book it says so", "The end of the book" in page.get_by_test_id("left").inner_text())
        do.tap("Play")
        check("and Play starts it again", do.until("the start", "() => sounds.some((s) => !s.paused && s.currentTime > 0.3 && s.currentTime < 5)"))

        was = do.at(); page.evaluate("() => sounds.findLast((s) => !s.paused).dispatchEvent(new Event('error'))"); page.wait_for_timeout(400)
        check("if the browser loses hold of the file, it's opened again and plays on", do.until("sound again", "(was) => sounds.some((s) => !s.paused && s.currentTime > was + 0.3 && s.currentTime < was + 5)", was) and not do.player.get_by_role("alert").count())
        overflow = page.evaluate("document.documentElement.scrollWidth - innerWidth")
        bar = page.locator(".lib-nav").bounding_box()["y"]; last = page.get_by_test_id("speed").bounding_box()
        check("every button fits on the phone's screen, over the bar", overflow <= 0 and last["y"] + last["height"] < bar, f"{last}, {bar}")
        page.get_by_role("link", name="Shelves").tap(); bar = page.get_by_test_id("now-playing"); bar.wait_for(); before = do.at(); page.wait_for_timeout(700)
        check("it plays on over the other pages, in a bar", do.at() > before and "Bleak House" in bar.inner_text())
        page.screenshot(path=SHOTS / "audiobook-7-bar.png")
        bar.get_by_role("button", name="Pause").tap(); check("which pauses it", do.until("quiet", "() => sounds.every((s) => s.paused)"))
        bar.get_by_role("link").tap(); do.player.wait_for(); do.jump("The second hum"); do.tap("Play"); page.wait_for_timeout(900); do.tap("Pause"); left = do.at()
        page.get_by_role("button", name="Back", exact=True).tap()

        stand_in.stop(); online["offline_github"] = True
        page.goto("about:blank"); page.goto(f"{URL}#/book/{SLUG}"); do.book.get_by_role("link").wait_for()
        check("with the site shut down, the book page says where it was left", "The second hum, 0:4" in do.book.inner_text(), do.book.inner_text())
        page.get_by_role("link", name="Play the audiobook").tap()
        check("and it plays on from there, at the speed chosen", do.until("sound", "(left) => sounds.some((s) => !s.paused && s.playbackRate === 2 && s.currentTime > left && s.currentTime < left + 4)", left))
        page.goto(f"{URL}#/settings"); card = page.get_by_test_id("audiobooks-card"); page.wait_for_timeout(400)
        check("Settings says what they take", "1 audiobook on this phone, 0.1 MB" in card.inner_text() and "download for that takes 136.5 MB" in card.inner_text(), card.inner_text())
        card.scroll_into_view_if_needed(); page.screenshot(path=SHOTS / "audiobook-8-settings.png")
        card.get_by_role("button", name="Remove that download").tap(); page.wait_for_timeout(300)
        check("and lets what writes down speech go", "The first time, it downloads" in card.inner_text() and not page.evaluate("caches.has('library-speech')"))
        page.goto(f"{URL}#/book/{SLUG}"); do.book.get_by_role("button", name="Remove").tap(); do.tap("Remove it")
        do.toast("Removed from this phone. Your place and passages are kept.")
        gone = page.evaluate("async () => { const [book] = await kept('audiobooks'); return [book.tracks.length, book.clips.length, book.at > 40, (await kept('sounds')).length]; }")
        check("removing an audiobook keeps the place and the passages", gone == [0, 1, True, 1] and page.get_by_test_id("now-playing").count() == 0, str(gone))
        do.add(SOUNDS / "hums.m4b"); do.toast("Audiobook added: 2 min, 3 chapters"); again = page.evaluate("async () => (await kept('audiobooks'))[0]")
        check("added again, as one M4B with its own chapters, it goes on from there", [c["title"] for c in again["chapters"]] == ["The first hum", "The second hum", "The last hum"] and again["at"] > 40 and len(again["clips"]) == 1, str(again))
        page.emulate_media(color_scheme="dark"); page.get_by_role("link", name="Play the audiobook").tap(); do.until("sound", "(left) => sounds.some((s) => !s.paused && s.currentTime > left)", left)
        check("which plays too", do.plays()); page.wait_for_timeout(300); page.screenshot(path=SHOTS / "audiobook-9-dark.png")
        check("no error on the page", not errors, " | ".join(errors))
        check("nothing was asked for from elsewhere", not outside, str(outside[:4])); outside.clear()
        context.close()

        # --- With the stand-in: Safari's engine ----------------------------------------
        stand_in = serve(str(hearing), HEARING, build=False)
        context, page, repo, errors, _ = opened(p.webkit, URL, (820, 1180), service_workers="block")
        do, clip, note = core("webkit", page, repo, "audiobook-ipad")
        check("Safari's engine: the note arrives", "> Fog everywhere, Mr. Hum.\n" in note and "Written down from the audiobook by the app" in note, note)
        page.get_by_role("button", name="Back", exact=True).tap()
        do.add(SOUNDS / "hums.m4b"); do.toast("Audiobook added"); page.get_by_role("link", name="Play the audiobook").tap()
        check("Safari's engine: an M4B plays, from the place kept", do.until("sound", "() => sounds.some((s) => !s.paused && s.currentTime > 70 && s.currentTime < 80)"))
        do.tap("Save the last 30 seconds"); words = page.get_by_role("textbox", name="What was said"); words.wait_for(timeout=20000)
        seconds = [int(n) for n in re.findall(r"\d+", words.input_value())]
        check("Safari's engine: and is cut in the right place", 27 <= seconds[1] - seconds[0] <= 30 and seconds[1] >= 69, words.input_value())
        do.tap("Cancel"); page.set_viewport_size({"width": 1180, "height": 820}); page.wait_for_timeout(500)
        last, bar = page.get_by_test_id("speed").bounding_box(), page.locator(".lib-nav").bounding_box()["y"]
        check("Safari's engine: every button fits with the iPad held sideways", last["y"] + last["height"] < bar, f"{last}, {bar}")
        page.screenshot(path=SHOTS / "audiobook-ipad-4-sideways.png")
        check("Safari's engine: no error on the page", not errors, " | ".join(errors))
        context.close()
finally:
    real.stop(); stand_in.stop()
finish()

"""Browser test of the voice test page: it keeps to itself, and the voices' code can't reach the app's token.

No voice is downloaded: Hugging Face is stood in for, with files that aren't the
ones expected, and the phone's own voices are a script that says nothing.
"""
import sys, tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright
from harness import CHROME, OWNER, REPO, TOKEN, check, fake_github, finish, sample_vault, serve

SHOTS = Path(sys.argv[1]); SHOTS.mkdir(exist_ok=True)
DIST = sys.argv[2] if len(sys.argv) > 2 else tempfile.mkdtemp(prefix="e2e-dist-")
PORT = 4203; URL = f"http://localhost:{PORT}/library/"

# Three voices, one not English. Each sentence takes a twentieth of a second.
PHONE_VOICES = """
const voices = [['Phone A', 'en-GB'], ['Phone B', 'en-US'], ['Phone C', 'fr-FR']].map(([name, lang]) => ({ name, lang, voiceURI: name, localService: true }));
window.said = [];
window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
Object.defineProperty(window, 'speechSynthesis', { value: Object.assign(new EventTarget(), {
  getVoices: () => voices, cancel() {},
  speak(words) { said.push([words.voice.name, words.text]); setTimeout(() => { words.onstart(); setTimeout(() => words.onend(), 50); }); },
}) });
"""
# What the voices' code would try, from inside the worker where it runs.
TRY = """async () => {
  const reach = (url) => Promise.race([fetch(url).then(() => 'reached', () => 'refused'), new Promise((done) => setTimeout(() => done('sent'), 1500))]);
  return { storage: ['indexedDB', 'caches', 'cookieStore', 'localStorage'].filter((name) => name in self),
           github: await reach('https://api.github.com/user'), host: await reach('https://huggingface.co/'), own: await reach('/library/favicon.svg'),
           code: await import('data:text/javascript,export default 1').then(() => 'ran', () => 'refused') };
}"""

outside, held = [], []

def hugging_face(route):
    """Holds each download until `let_go`, so the worker can be looked at while it waits."""
    held.append(route)

def let_go():
    while held:
        held.pop().fulfill(status=200, headers={"Access-Control-Allow-Origin": "*"}, body=b"x" * 24381)

site = serve(DIST, PORT)
try:
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=CHROME)
        context = browser.new_context(viewport={"width": 360, "height": 780}, device_scale_factor=2, permissions=["clipboard-read", "clipboard-write"])
        context.set_default_timeout(8000)
        context.add_init_script(PHONE_VOICES)
        context.route(lambda url: not url.startswith(URL), lambda route: (outside.append(route.request.url), route.abort()))
        context.route("https://covers.openlibrary.org/**", lambda route: route.fulfill(status=404, body=""))
        context.route("https://api.github.com/**", fake_github(sample_vault(), [], {"offline_github": False}))
        context.route("https://huggingface.co/**", hugging_face)
        page = context.new_page()
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))

        # From the app, with a token on the phone.
        page.goto(URL)
        page.get_by_label("Vault repository").fill(f"{OWNER}/{REPO}")
        page.get_by_label("GitHub token").fill(TOKEN)
        page.get_by_role("button", name="Connect").click()
        page.locator(".lib-nav").wait_for()
        page.evaluate("navigator.serviceWorker.ready")
        page.click("[data-nav=settings]")
        page.get_by_role("link", name="Open the voice test").click()
        page.get_by_role("heading", name="Voice test").wait_for()
        check("Settings opens the voice test, not the app again", page.url == URL + "voices/")
        check("The page may use several processor cores", page.evaluate("crossOriginIsolated"))
        check("Three free engines and the phone's own voices are offered",
              page.locator(".test h2").all_inner_texts()[:4] == ["Pocket TTS", "Supertonic 3", "Kokoro", "This phone's own voices"])
        check("Each says how much it downloads", "125.5 MB" in page.get_by_test_id("pocket").inner_text() and "398.4 MB" in page.get_by_test_id("supertonic").inner_text())
        check("Nothing sticks out on a 360-pixel screen", page.evaluate("document.documentElement.scrollWidth") == 360)
        page.screenshot(path=SHOTS / "voices.png", full_page=True)

        # What a voice's code can reach.
        pocket = page.get_by_test_id("pocket")
        with page.expect_worker() as started:
            pocket.get_by_role("button", name="Play").click()
        pocket.get_by_role("button", name="Stop").wait_for()
        page.wait_for_timeout(500)
        got = started.value.evaluate(TRY)
        check("The voices' code finds no storage", got["storage"] == [], str(got["storage"]))
        check("It can't connect to GitHub or anywhere else", got["github"] == got["host"] == "refused", str(got))
        check("It can load its own parts from this site", got["own"] == "reached")
        check("It can't bring in code from elsewhere", got["code"] == "refused")

        # A file that isn't the one expected.
        let_go()
        pocket.get_by_text("not the one expected").wait_for()
        check("A changed voice file is refused", True)
        check("A refused file isn't kept", page.evaluate("caches.open('library-voice-test').then((c) => c.keys()).then((k) => k.length)") == 0)

        # The phone's own voices.
        phone = page.get_by_test_id("phone")
        check("Only English voices are offered", phone.locator("option").all_inner_texts() == ["Phone A", "Phone B"])
        phone.locator("select").select_option("Phone B")
        phone.get_by_role("button", name="Play").click()
        phone.get_by_text("First words after").wait_for()
        said = page.evaluate("said")
        check("A phone voice reads the passage", len(said) == 3 and all(v == "Phone B" for v, _ in said) and "a million to one" in said[2][1])
        page.get_by_role("button", name="Start with Phone B").click()
        page.get_by_test_id("screen-off").get_by_text("less than 20 seconds").wait_for()
        check("The screen-off test reads the longer passage, and says when the screen stayed on", len(page.evaluate("said")) == 3 + 11)

        page.get_by_role("button", name="Copy the results").click()
        page.get_by_role("button", name="Copied").wait_for()
        copied = page.evaluate("navigator.clipboard.readText()")
        check("The results copy as text", "This phone, Phone B\n- First words after" in copied and "Pocket TTS, Peter Yearsley\n- A voice file" in copied, copied[:80])

        # The phone closed the page during the test.
        page.evaluate("localStorage.setItem('library-voice-test', JSON.stringify({ voices: {}, testing: 'This phone, Phone A' }))")
        page.goto("about:blank"); page.goto(URL + "voices/")
        phone.get_by_text("the phone closed the page").wait_for()
        check("A page the phone closed part way says so", True)

        page.evaluate("caches.open('library-voice-test').then((c) => c.put('/library/x', new Response('x')))")
        others = page.evaluate("caches.keys()")
        page.get_by_role("button", name="Remove voices and results").click()
        page.get_by_role("button", name="Remove voices and results").wait_for(state="detached")
        left = page.evaluate("caches.keys()")
        check("Removing the voices leaves the app's own files alone", len(left) > 0 and set(others) - set(left) == {"library-voice-test"}, f"{others} -> {left}")

        # The app is as it was.
        kept = page.evaluate("""async () => {
          const urls = [];
          for (const name of await caches.keys()) for (const { url } of await (await caches.open(name)).keys()) urls.push(url);
          return urls;
        }""")
        check("The app keeps none of the voice test for offline use", len(kept) > 10 and not [u for u in kept if "voices" in u], str([u for u in kept if "voices" in u]))
        page.get_by_role("link", name="Back to Library").click()
        page.locator(".lib-nav").wait_for()
        check("The way back opens the app, still connected", page.url == URL and page.get_by_label("GitHub token").count() == 0)
        site.stop()
        page.reload(); page.locator(".lib-nav").wait_for()
        check("The app still starts with the site shut down", True)
        check("Nothing outside was contacted", outside == [], str(outside))
        check("No errors on the page", errors == [], str(errors))
        browser.close()
finally:
    site.stop()
finish()

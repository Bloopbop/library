"""What the browser tests share: a fake GitHub over the sample vault, the built app, and the tally of checks."""
import base64, hashlib, json, os, signal, subprocess, sys, time, urllib.request
from pathlib import Path
from urllib.parse import unquote, urlparse

APP = Path(__file__).resolve().parents[2]
# The tests were written against Google Chrome: CHROME_PATH, else the usual Linux install,
# else Playwright's own Chromium (`python3 -m playwright install chromium`).
CHROME = os.environ.get("CHROME_PATH") or ("/usr/bin/google-chrome" if os.path.exists("/usr/bin/google-chrome") else None)
OWNER, REPO, TOKEN = "reader", "vault", "test-token"
CORS = {"Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Authorization, Content-Type, Accept",
        "Access-Control-Allow-Methods": "GET, PUT, DELETE, OPTIONS"}

# Hums for a hundredth of a second a letter, and tells the page what it was asked to say.
HUM = """const channel = new BroadcastChannel('narrator-test');
let broken = false;
channel.onmessage = ({ data }) => (broken = data === 'break');
self.onmessage = ({ data }) => {
  if (data.load) return self.postMessage({ ready: true });
  if (broken) return self.postMessage({ error: 'The stand-in broke.' });
  const samples = new Float32Array(240 * data.say.length).map((_, i) => 0.2 * Math.sin(i / 10));
  channel.postMessage([data.voice, data.say]);
  self.postMessage({ sound: { samples, rate: 24000 }, seconds: 0.01 }, [samples.buffer]);
};"""

results = []

def check(name, ok, detail=""):
    results.append((name, bool(ok))); print(f"{'PASS' if ok else 'FAIL'}  {name}{('  — ' + detail) if detail else ''}", flush=True)

def finish():
    """Prints the tally and exits, with an error if any check failed."""
    failed = [n for n, ok in results if not ok]
    print(f"\n{len(results) - len(failed)}/{len(results)} passed")
    sys.exit(1 if failed else 0)

def git_sha(data: bytes):
    return hashlib.sha1(b"blob %d\0" % len(data) + data).hexdigest()

def sample_vault():
    root = APP / "tests/sample-vault"
    return {str(p.relative_to(root)): p.read_bytes() for p in root.rglob("*") if p.is_file()}

def reply(route, status, data):
    route.fulfill(status=status, headers={**CORS, "Content-Type": "application/json"}, body=json.dumps(data))

def fake_github(repo, calls, state):
    """A handler for api.github.com over `repo` (path to bytes). Records each call in `calls`."""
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
            tree = [{"path": p, "type": "blob", "sha": git_sha(d), "size": len(d)} for p, d in sorted(repo.items())]
            return reply(route, 200, {"sha": git_sha("".join(t["path"] + t["sha"] for t in tree).encode()), "tree": tree, "truncated": False})
        if req.method == "GET" and path.startswith("/git/blobs/"):
            sha = path.rsplit("/", 1)[1]
            for d in repo.values():
                if git_sha(d) == sha:
                    if "raw" in req.headers.get("accept", ""):
                        return route.fulfill(status=200, headers={**CORS, "Content-Type": "application/octet-stream"}, body=d)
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
    return github

class serve:
    """Builds the app as GitHub Pages serves it, unless `dist` holds it already, and serves it until stop()."""
    def __init__(self, dist, port, build=True):
        env = {**os.environ, "BASE_PATH": "/library/"}
        quiet = {"stdout": subprocess.DEVNULL, "stderr": subprocess.DEVNULL}
        if build: subprocess.run(["npx", "vite", "build", "--outDir", dist, "--emptyOutDir"], cwd=APP, env=env, check=True, **quiet)
        self.process = subprocess.Popen(["npx", "vite", "preview", "--outDir", dist, "--port", str(port), "--strictPort"], cwd=APP, env=env,
                                        start_new_session=True, **quiet)
        for _ in range(100):
            try:
                return urllib.request.build_opener(urllib.request.ProxyHandler({})).open(f"http://localhost:{port}/library/").close()
            except OSError:
                time.sleep(0.1)
        self.stop()
        raise RuntimeError("The built app didn't start.")

    def stop(self):
        if self.process.poll() is None:
            os.killpg(self.process.pid, signal.SIGTERM); self.process.wait()

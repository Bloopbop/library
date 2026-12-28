"""Small EPUBs for the reader's browser test. Every word is made up for testing."""
import base64, io, zipfile

PIXEL = base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mN8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==")
# Ways a page could try to run code, load something from the network or send the frame elsewhere.
# Any that works sets __ran on the app's window, or connects to BEACON.
HOSTILE_HEAD = """<script>parent.__ran = 'inline script'</script>
<script src="https://BEACON/a.js"></script><script src="/library/ran.js"></script>
<meta http-equiv="refresh" content="1;url=https://BEACON/refresh"/>
<link rel="stylesheet" href="https://BEACON/a.css"/><link rel="preconnect" href="https://BEACON"/>"""
HOSTILE_BODY = """<img src="missing.png" alt="" onerror="parent.__ran = 'onerror'"/><img src="https://BEACON/pixel.png" alt=""/>
<iframe src="https://BEACON/frame"></iframe>
<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1" onload="parent.__ran = 'svg onload'"></svg>"""

# Printed page numbers and hidden words, which the narrator leaves out, and a sentence it doesn't cut at "St.".
UNREAD = """<p>He met<span epub:type="pagebreak" title="12">12</span> St. Ives,
at the\u00a0door. <span hidden="hidden">Hidden words.</span>“Is it late?” he asked.</p>"""

def page(title, body, head=""):
    return f"""<?xml version="1.0" encoding="utf-8"?>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><head><title>{title}</title>
<link rel="stylesheet" type="text/css" href="style.css"/>{head}</head><body>{body}</body></html>"""

def words(name, count):
    return "".join(f"<p>Paragraph {name} {i}. The lamp was lit early and the street stayed quiet, so she read on by the window until the page turned itself.</p>" for i in range(1, count + 1))

def sample(locked=False, beacon="evil.example"):
    chapters = {
        "one.xhtml": page("One", '<h1>The First Lamp</h1><p id="start">A marked sentence for the test<a id="ref" href="notes.xhtml#n1"><sup>1</sup></a>.</p>' + words("one", 24)),
        "two.xhtml": page("Two", "<h1>The Second Lamp</h1><p><img src='dot.png' alt=''/></p>" + UNREAD + words("two", 24) + HOSTILE_BODY.replace("BEACON", beacon), HOSTILE_HEAD.replace("BEACON", beacon)),
        "notes.xhtml": page("Notes", '<h1>Notes</h1><p id="n1">1. A note kept at the back of the book. <a href="javascript:parent.__ran=1">A bad link</a></p>'),
    }
    manifest = "".join(f'<item id="i{i}" href="{name}" media-type="application/xhtml+xml"/>' for i, name in enumerate(chapters))
    spine = "".join(f'<itemref idref="i{i}"/>' for i in range(len(chapters)))
    files = {
        "META-INF/container.xml": '<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="EPUB/package.opf" media-type="application/oebps-package+xml"/></rootfiles></container>',
        "EPUB/package.opf": f"""<?xml version="1.0"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id">
<metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="id">test-book</dc:identifier><dc:title>Test Book</dc:title><dc:language>en</dc:language></metadata>
<manifest>{manifest}<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/><item id="css" href="style.css" media-type="text/css"/><item id="dot" href="dot.png" media-type="image/png"/></manifest>
<spine>{spine}</spine></package>""",
        "EPUB/nav.xhtml": page("Contents", """<nav epub:type="toc"><ol><li><a href="one.xhtml">The First Lamp</a></li><li><a href="two.xhtml">The Second Lamp</a></li><li><a href="notes.xhtml">Notes</a></li></ol></nav>"""),
        # Dark words on white paper, as many books ask for: unreadable in the dark theme if obeyed.
        "EPUB/style.css": "body { background: #ffffff; color: #111111 } p { color: #000000; margin: 0 0 1em }",
        "EPUB/dot.png": PIXEL,
        **{f"EPUB/{name}": text for name, text in chapters.items()},
    }
    if locked:
        files["META-INF/encryption.xml"] = '<encryption xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><EncryptedData xmlns="http://www.w3.org/2001/04/xmlenc#"><EncryptionMethod Algorithm="http://www.w3.org/2001/04/xmlenc#aes128-cbc"/></EncryptedData></encryption>'
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("mimetype", "application/epub+zip", zipfile.ZIP_STORED)
        for name, data in files.items():
            z.writestr(name, data)
    return out.getvalue()

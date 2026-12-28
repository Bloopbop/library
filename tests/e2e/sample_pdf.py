"""Small PDFs for the browser tests, written by hand. Every word in them is made up.

`book` is laid out as printed books are, with everything that gets in the way of reading
one aloud: a running title and a number on each page, words divided between lines,
paragraphs that run over the page, a note at the foot, and a picture. It also tries to
run code and reach the network. `scan` has pages that are only pictures, and
`locked` needs a password.
"""
import textwrap, zlib

WIDTH, HEIGHT, MARGIN = 400, 600, 50
# Courier: every letter is 0.6 of its size wide, so a line of 10-point text holds 50.
SIZE, STEP, ACROSS = 10, 14, 50
WORDS = "lamp river quiet window morning carefully against yellow beyond the garden kept a letter under every stone and nobody asked".split()

FIRST = ("A marked sentence for the test<sup>1</sup>. The road went on past the harbour, and the lamplighter kept a well-known pace. "
         "Nobody had seen the understanding between them, or the half-forgotten letter.")
HOSTILE = "It said <script>window.__ran = 1</script> & <img src=x onerror=alert(1)> on the wall, in plain letters."


# As the PDF's own contents have it: too long for a phone's screen.
LONG = "The Third Lamp, and What Became of Everyone Who Had Ever Stood Beneath It"


def paragraph(n, words=70):
    text = " ".join(WORDS[(n * 7 + i * 5 + i // 6) % len(WORDS)] for i in range(words))
    return f"{text[0].upper()}{text[1:]}, in paragraph {n}."


def lines(text):
    """Words broken into lines, some divided with a hyphen as printers do."""
    room, out, line = ACROSS - 2, [], ""
    for word in text.split():
        if len(line) + len(word) + bool(line) <= room:
            line += (" " if line else "") + word
            continue
        left = room - len(line) - 2
        if word.isalpha() and len(word) >= 8 and left >= 3:
            out.append(f"{line} {word[:left]}-"); line = word[left:]
        else:
            out.append(line); line = word
        room = ACROSS
    return out + [line]


def show(text, x, y, size=SIZE, font="F1"):
    escaped = text.replace("\\", r"\\").replace("(", r"\(").replace(")", r"\)")
    return f"BT /{font} {size} Tf {x:g} {HEIGHT - y:g} Td ({escaped}) Tj ET"


def body(text, y, indent=True):
    """A line of the book, with a raised number for <sup>."""
    before, _, rest = text.partition("<sup>")
    number, _, after = rest.partition("</sup>")
    x = MARGIN + (12 if indent else 0)
    out = [show(before, x, y)]
    if number:
        x += len(before) * 6
        out += [show(number, x, y - 4, 6), show(after, x + 3.6, y)]
    return out


def book_pages():
    """The pages as drawing instructions, and where each chapter starts: its page, and how far down."""
    pages, starts = [[show("The Three Lamps", 100, 200, 22, "F2"), show("A. N. Other", 160, 240, 12)]], {}
    for number, name in enumerate(["The First Lamp", "The Second Lamp", "The Third Lamp"], 1):
        # The last starts below the end of the one before it.
        page, top = (pages.pop(), y + 60) if number == 3 else ([], 110)
        starts[name] = (len(pages) + 1, top - 20)
        page += [show(f"Chapter {number}", 150, top, 12), show(name, 100, top + 30, 18, "F2")]; y = top + 80
        texts = [paragraph(number * 20 + i) for i in range(9)]
        if number == 1: texts[0], texts[1] = FIRST, HOSTILE
        note, picture = number == 1, number == 2
        for text in texts:
            for i, line in enumerate(lines(text)):
                if y > (500 if note else 530):
                    if note:
                        page += [show("1. A note at the foot of the page, which is not", MARGIN, 524, 8), show("read aloud with the story.", MARGIN, 534, 8)]
                        note = False
                    pages.append(page); page, y = [], 80
                page += body(line, y, i == 0); y += STEP
            if picture and y < 360:
                page.append(f"q 160 0 0 120 120 {HEIGHT - y - 126} cm /Im1 Do Q"); y += 154; picture = False
        pages.append(page)
    for i, page in enumerate(pages[1:], 2):
        name = [n for n, (start, top) in starts.items() if start < i or (start == i and top < 100)][-1]
        if (i, 90) not in starts.values(): page.insert(0, show("THE THREE LAMPS" if i % 2 == 0 else name.upper(), 150, 45, 8))
        page.append(show(str(i), 195, 565, 8))
    return pages, starts


def write(pages, starts, beacon=None, scan=False, locked=False):
    objects = []
    def add(text, stream=None):
        data = text.encode("latin-1")
        if stream is not None: data = data[:-2] + b" /Length %d >>\nstream\n" % len(stream) + stream + b"\nendstream"
        objects.append(data)
        return len(objects)
    catalog, tree = add(""), add("")
    fonts = " ".join(f"/F{i} {add(f'<< /Type /Font /Subtype /Type1 /BaseFont /{name} /Encoding /WinAnsiEncoding >>')} 0 R" for i, name in enumerate(["Courier", "Courier-Bold"], 1))
    if scan:   # A page of grey bars, as writing looks from far away.
        w, h = 200, 300
        dots = b"".join(bytes(60 if y % 12 < 5 and 20 < x < 180 - (y // 12) % 4 * 20 and 20 < y < 280 else 240 for x in range(w)) for y in range(h))
        space = "/DeviceGray"
    else:
        w, h = 32, 24
        dots = b"".join(bytes([x * 8, y * 10, 120]) for y in range(h) for x in range(w))
        space = "/DeviceRGB"
    image = add(f"<< /Type /XObject /Subtype /Image /Width {w} /Height {h} /ColorSpace {space} /BitsPerComponent 8 /Filter /FlateDecode >>", zlib.compress(dots))
    link = ""
    if beacon:
        web = f"http://{beacon}/"
        script = add(f"<< /S /JavaScript /JS (app.launchURL\\('{web}js'\\); window.__ran = 1; this.submitForm\\('{web}form'\\);) >>")
        far = add(f"<< /Type /XObject /Subtype /Image /Width 8 /Height 8 /ColorSpace /DeviceGray /BitsPerComponent 8 /F << /FS /URL /F ({web}image) >> /FFilter /DCTDecode >>", b"")
        actions = [f"<< /S /URI /URI ({web}link) >>", "<< /S /URI /URI (javascript:window.__ran=1) >>", f"{script} 0 R", f"<< /S /Launch /F ({web}launch) >>"]
        link = f"/Annots [{' '.join(f'<< /Type /Annot /Subtype /Link /Rect [50 {380 - i * 14} 350 {394 - i * 14}] /Border [0 0 0] /A {a} /AA << /PO {a} >> >>' for i, a in enumerate(actions))}] /AA << /O {script} 0 R >>"
        pages[1].append(f"q 1 0 0 1 10 10 cm /Far Do Q")
    kids = []
    for i, page in enumerate(pages):
        contents = add("<< /Filter /FlateDecode >>", zlib.compress("\n".join(page).encode("latin-1")))
        more = f" /Far {far} 0 R" if link else ""
        kids.append(add(f"<< /Type /Page /Parent {tree} 0 R /MediaBox [0 0 {WIDTH} {HEIGHT}] /Contents {contents} 0 R /Resources << /Font << {fonts} >> /XObject << /Im1 {image} 0 R{more} >> >> {link if i == 1 else ''} >>"))
    objects[tree - 1] = f"<< /Type /Pages /Count {len(kids)} /Kids [{' '.join(f'{k} 0 R' for k in kids)}] >>".encode()
    extra = ""
    if starts:
        first = len(objects) + 2
        outline = add(f"<< /Type /Outlines /First {first} 0 R /Last {first + len(starts) - 1} 0 R /Count {len(starts)} >>")
        for i, (name, (page, top)) in enumerate(starts.items()):
            near = (f" /Prev {first + i - 1} 0 R" if i else "") + (f" /Next {first + i + 1} 0 R" if i < len(starts) - 1 else "")
            add(f"<< /Title ({LONG if name == 'The Third Lamp' else name}) /Parent {outline} 0 R /Dest [{kids[page - 1]} 0 R /XYZ 0 {HEIGHT - top} 0]{near} >>")
        extra += f" /Outlines {outline} 0 R /Lang (en-GB)"
    if beacon: extra += f" /OpenAction {script} 0 R /Names << /JavaScript << /Names [(run) {script} 0 R] >> >>"
    objects[catalog - 1] = f"<< /Type /Catalog /Pages {tree} 0 R{extra} >>".encode()
    out, places = b"%PDF-1.7\n", []
    for n, data in enumerate(objects, 1):
        places.append(len(out)); out += b"%d 0 obj\n" % n + data + b"\nendobj\n"
    start = len(out)
    out += b"xref\n0 %d\n0000000000 65535 f \n" % (len(objects) + 1) + b"".join(b"%010d 00000 n \n" % p for p in places)
    lock = f" /ID [<{'00' * 16}> <{'00' * 16}>] /Encrypt << /Filter /Standard /V 1 /R 2 /P -4 /O <{'5a' * 32}> /U <{'a5' * 32}> >>" if locked else ""
    return out + f"trailer\n<< /Size {len(objects) + 1} /Root {catalog} 0 R{lock} >>\nstartxref\n{start}\n%%EOF\n".encode()


def book(beacon=None):
    return write(*book_pages(), beacon=beacon)


def scan(pages=30):
    return write([[f"q {WIDTH} 0 0 {HEIGHT} 0 0 cm /Im1 Do Q"] for _ in range(pages)], {}, scan=True)


def locked():
    return write(*book_pages(), locked=True)

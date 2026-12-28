"""Makes the audiobook test's recordings, in tests/e2e/sounds/. They're hums: the pitch says which second it is.

Only needed again if they have to change. Takes the path to an ffmpeg with libmp3lame:
    python3 tests/e2e/make_sounds.py ffmpeg
"""
import array, math, subprocess, sys, tempfile
from pathlib import Path

FFMPEG = sys.argv[1]
OUT = Path(__file__).parent / "sounds"
RATE = 16000

def hum(first, seconds, channels=1):
    """Second n hums at 300 + 20n Hz."""
    samples = array.array("h")
    for second in range(first, first + seconds):
        step = 2 * math.pi * (300 + 20 * second) / RATE
        for i in range(RATE):
            samples.extend([int(9000 * math.sin(step * i))] * channels)
    return samples.tobytes()

def make(name, first, seconds, *options, channels=1):
    subprocess.run([FFMPEG, "-v", "error", "-y", "-f", "s16le", "-ar", str(RATE), "-ac", str(channels), "-i", "-", *options, str(OUT / name)],
                   input=hum(first, seconds, channels), check=True)

mp3 = ["-c:a", "libmp3lame", "-q:a", "9"]  # The size of each frame varies, which makes places in it hard to find.
make("hum-1.mp3", 0, 40, *mp3, "-metadata", "title=The first hum", "-metadata", "album=Hums")
make("hum-2.mp3", 40, 35, *mp3, "-metadata", "title=The second hum", "-metadata", "album=Hums")
make("hum-10.mp3", 75, 25, *mp3, "-metadata", "title=The last hum", "-metadata", "album=Hums")
make("hum-two-channels.mp3", 75, 5, *mp3, channels=2)
with tempfile.NamedTemporaryFile("w", suffix=".txt") as chapters:
    chapters.write(";FFMETADATA1\ntitle=Hums\nalbum=Hums\n")
    for start, end, title in ((0, 40, "The first hum"), (40, 75, "The second hum"), (75, 100, "The last hum")):
        chapters.write(f"[CHAPTER]\nTIMEBASE=1/1\nSTART={start}\nEND={end}\ntitle={title}\n")
    chapters.flush()
    make("hums.m4b", 0, 100, "-i", chapters.name, "-map", "0:a", "-map_metadata", "1", "-map_chapters", "1", "-c:a", "aac", "-b:a", "16k", "-f", "mp4")

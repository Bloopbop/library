# /// script
# requires-python = ">=3.10,<3.15"
# dependencies = ["pocket-tts==4.0.1", "numpy>=2"]
#
# [tool.uv]
# # Libraries as they were when pocket-tts 4.0.1 came out (2026-10-21). It doesn't
# # cap its own: tokenizers 1.0 (2026-12-15) stopped it loading.
# exclude-newer = "2026-10-22T00:00:00Z"
# ///
"""A short trial of full-cast narration, to run on a Mac with an Apple chip.

Reads one scene of "Alice's Adventures in Wonderland" (Lewis Carroll, 1865,
public domain) twice: with a voice for each character, and with one narrator.
Saves both to Downloads/Library trial and says how fast they were made. Free:
the voices run on the Mac. The first run downloads them.

    uv run tools/full-cast-trial.py
    uv run tools/full-cast-trial.py Hatter=javert Alice=eve    # try other voices
"""

import subprocess
import sys
import time
import wave
from pathlib import Path

import numpy as np

# Names from Pocket TTS's own list: https://pypi.org/project/pocket-tts/
VOICES = {
    "Narrator": "peter_yearsley",
    "Alice": "anna",
    "Hatter": "charles",
    "Hare": "paul",
    "Dormouse": "george",
}

# Who says each line, as Claude would mark it. A blank line ends a paragraph.
SCENE = """
Narrator: There was a table set out under a tree in front of the house, and the March Hare and the Hatter were having tea at it: a Dormouse was sitting between them, fast asleep, and the other two were using it as a cushion, resting their elbows on it, and talking over its head.
Alice: Very uncomfortable for the Dormouse,
Narrator: thought Alice;
Alice: only, as it's asleep, I suppose it doesn't mind.

Narrator: The table was a large one, but the three were all crowded together at one corner of it:
Hare: No room!
Hatter: No room!
Narrator: they cried out when they saw Alice coming.
Alice: There's plenty of room!
Narrator: said Alice indignantly, and she sat down in a large arm-chair at one end of the table.

Hare: Have some wine,
Narrator: the March Hare said in an encouraging tone.

Narrator: Alice looked all round the table, but there was nothing on it but tea.
Alice: I don't see any wine,
Narrator: she remarked.

Hare: There isn't any,
Narrator: said the March Hare.

Alice: Then it wasn't very civil of you to offer it,
Narrator: said Alice angrily.

Hare: It wasn't very civil of you to sit down without being invited,
Narrator: said the March Hare.

Alice: I didn't know it was your table,
Narrator: said Alice;
Alice: it's laid for a great many more than three.

Hatter: Your hair wants cutting,
Narrator: said the Hatter. He had been looking at Alice for some time with great curiosity, and this was his first speech.

Alice: You should learn not to make personal remarks,
Narrator: Alice said with some severity;
Alice: it's very rude.

Narrator: The Hatter opened his eyes very wide on hearing this; but all he said was,
Hatter: Why is a raven like a writing-desk?

Alice: Come, we shall have some fun now!
Narrator: thought Alice.
Alice: I'm glad they've begun asking riddles. I believe I can guess that,
Narrator: she added aloud.

Hare: Do you mean that you think you can find out the answer to it?
Narrator: said the March Hare.

Alice: Exactly so,
Narrator: said Alice.

Hare: Then you should say what you mean,
Narrator: the March Hare went on.

Alice: I do,
Narrator: Alice hastily replied;
Alice: at least, at least I mean what I say. That's the same thing, you know.

Hatter: Not the same thing a bit!
Narrator: said the Hatter.
Hatter: You might just as well say that I see what I eat is the same thing as I eat what I see!

Hare: You might just as well say,
Narrator: added the March Hare,
Hare: that I like what I get is the same thing as I get what I like!

Dormouse: You might just as well say,
Narrator: added the Dormouse, who seemed to be talking in his sleep,
Dormouse: that I breathe when I sleep is the same thing as I sleep when I breathe!

Hatter: It is the same thing with you,
Narrator: said the Hatter, and here the conversation dropped, and the party sat silent for a minute, while Alice thought over all she could remember about ravens and writing-desks, which wasn't much.
"""

LINE_GAP = 0.15  # seconds
PARAGRAPH_GAP = 0.55


def parse(scene: str) -> list[list[tuple[str, str]]]:
    """Paragraphs, each a list of (speaker, words)."""
    paragraphs = []
    for block in scene.strip().split("\n\n"):
        lines = []
        for line in block.splitlines():
            speaker, words = line.split(": ", 1)
            if speaker not in VOICES:
                raise SystemExit(f"No voice for {speaker!r}")
            lines.append((speaker, words))
        paragraphs.append(lines)
    return paragraphs


def render(model, voices, paragraphs) -> tuple[np.ndarray, float]:
    """The sound, and how many times faster than speech it was made."""
    rate = model.sample_rate
    parts = []
    spoken = 0
    started = time.monotonic()
    for number, lines in enumerate(paragraphs, 1):
        print(f"\r  paragraph {number} of {len(paragraphs)}", end="", flush=True)
        for speaker, words in lines:
            sound = model.generate_audio(voices[speaker], words).detach().cpu().numpy()
            spoken += len(sound)
            parts += [sound, np.zeros(int(rate * LINE_GAP), dtype=np.float32)]
        parts.append(np.zeros(int(rate * PARAGRAPH_GAP), dtype=np.float32))
    print()
    return np.concatenate(parts), spoken / rate / (time.monotonic() - started)


def save(path: Path, sound: np.ndarray, rate: int) -> None:
    with wave.open(str(path), "wb") as out:
        out.setnchannels(1)
        out.setsampwidth(2)
        out.setframerate(rate)
        out.writeframes((np.clip(sound, -1, 1) * 32767).astype("<i2").tobytes())


def main() -> None:
    for change in sys.argv[1:]:
        speaker, _, voice = change.partition("=")
        if speaker not in VOICES or not voice:
            raise SystemExit(f"Use Name=voice, where Name is one of: {', '.join(VOICES)}")
        VOICES[speaker] = voice

    print("Getting the voices ready. The first run downloads them, which can take a few minutes.")
    from pocket_tts import TTSModel

    model = TTSModel.load_model()
    voices = {speaker: model.get_state_for_audio_prompt(name) for speaker, name in VOICES.items()}

    cast = parse(SCENE)
    alone = [[("Narrator", " ".join(words for _, words in lines))] for lines in cast]

    folder = Path.home() / "Downloads" / "Library trial"
    folder.mkdir(parents=True, exist_ok=True)
    for name, paragraphs in (("full-cast", cast), ("one-narrator", alone)):
        print(f"Making {name}.wav")
        sound, speed = render(model, voices, paragraphs)
        save(folder / f"{name}.wav", sound, model.sample_rate)
        length = len(sound) / model.sample_rate
        print(f"  {length / 60:.1f} minutes long, made {speed:.1f} times faster than speech.")
        print(f"  At that speed a 13-hour book takes about {13 / speed:.1f} hours.")

    print(f"Done. Both are in {folder}")
    if sys.platform == "darwin":
        subprocess.run(["open", str(folder)], check=False)


if __name__ == "__main__":
    main()

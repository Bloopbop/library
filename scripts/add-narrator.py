"""Makes a narrator for Library from a recording of someone reading. See docs/narrator.md.

    pip install numpy onnxruntime scipy
    python3 scripts/add-narrator.py reading.wav jane_doe "Jane Doe" "Irish, brisk"

Use only a voice you may use: your own, one whose owner agreed, or a recording
given to the public domain, as LibriVox's are.
"""
import hashlib, sys, urllib.request
from math import gcd
from pathlib import Path

import numpy as np
import onnxruntime
from scipy.io import wavfile
from scipy.signal import resample_poly

# Pocket TTS's own encoder, which turns a voice into the numbers the speech is made from.
# From the same version as the model in src/narrator/voices.ts: change both together.
ENCODER = "https://huggingface.co/KevinAHM/pocket-tts-onnx/resolve/58a6d00cf13d239b6748cb0769f35c580a8f606c/onnx/english_2026-04/mimi_encoder.onnx"
SHA256 = "853e2ca623b8782d94c3745ec6133bfdff7ce33d9b11128bd29ea03f28d76e3d"
RATE = 24_000
ROOT = Path(__file__).resolve().parents[1]


def encoder() -> bytes:
    kept = ROOT / "node_modules/.cache/library" / Path(ENCODER).name
    data = kept.read_bytes() if kept.exists() else urllib.request.urlopen(ENCODER).read()
    if hashlib.sha256(data).hexdigest() != SHA256:
        sys.exit("The encoder isn't the one expected, so it wasn't used.")
    kept.parent.mkdir(parents=True, exist_ok=True)
    kept.write_bytes(data)
    return data


def sound(path: str) -> np.ndarray:
    rate, samples = wavfile.read(path)
    if np.issubdtype(samples.dtype, np.integer):
        samples = samples / -float(np.iinfo(samples.dtype).min)
    if samples.ndim > 1:
        samples = samples.mean(axis=1)
    seconds = len(samples) / rate
    if not 5 <= seconds <= 30:
        sys.exit(f"The recording lasts {seconds:.0f} seconds. Cut it to one clear stretch of 5 to 30, 10 is plenty.")
    shared = gcd(rate, RATE)
    return resample_poly(samples.astype(np.float32), RATE // shared, rate // shared).astype(np.float32)


def main() -> None:
    if len(sys.argv) != 5:
        sys.exit(__doc__)
    _, recording, id, name, about = sys.argv
    if not id.replace("_", "").isalnum() or id != id.lower():
        sys.exit("The second word names the file: small letters, digits and _ only.")
    session = onnxruntime.InferenceSession(encoder())
    voice = session.run(None, {session.get_inputs()[0].name: sound(recording)[None, None]})[0].astype("<f4")
    file = ROOT / f"public/narrators/{id}.npy"
    np.save(file, voice)
    data = file.read_bytes()
    print(f"Made {file.relative_to(ROOT)}. Now add this line to VOICES in src/narrator/voices.ts:\n")
    print(f"  {{ id: '{id}', name: '{name}', about: '{about}', file: here('{id}.npy', {len(data)}, '{hashlib.sha256(data).hexdigest()}') }},")


main()

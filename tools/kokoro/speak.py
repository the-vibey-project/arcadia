"""Speak a lesson's text with Kokoro into a WAV, for `arcadia audio`.

    uv run --project tools/kokoro python tools/kokoro/speak.py <text-file> <out.wav> [voice]

Prints the WAV's length in seconds as the last line of stdout. The voice defaults to
am_michael (the site's config sets narration.voice). Chunking and pause are fixed, so every
generated lesson sounds the same. Runs locally on Apple silicon (MLX); nothing is sent anywhere.
"""

from __future__ import annotations

import re
import sys
from pathlib import Path

MODEL = "mlx-community/Kokoro-82M-bf16"
VOICE = "am_michael"
LANG = "a"
SAMPLE_RATE = 24_000
PAUSE_SECONDS = 0.35


def chunks(text: str, limit: int = 420) -> list[str]:
    """Split spoken text at sentence ends, keeping each piece under `limit` characters."""
    pieces: list[str] = []
    for paragraph in text.split("\n\n"):
        current = ""
        for sentence in re.split(r"(?<=[.!?])\s+", paragraph):
            if current and len(current) + 1 + len(sentence) > limit:
                pieces.append(current)
                current = sentence
            else:
                current = f"{current} {sentence}".strip()
        if current:
            pieces.append(current)
    return pieces


def main() -> int:
    if len(sys.argv) not in (3, 4):
        print(__doc__, file=sys.stderr)
        return 2
    import numpy as np
    import soundfile as sf
    from mlx_audio.tts.utils import load_model

    text = Path(sys.argv[1]).read_text(encoding="utf-8")
    voice = sys.argv[3] if len(sys.argv) == 4 else VOICE
    model = load_model(MODEL)
    pause = np.zeros(int(SAMPLE_RATE * PAUSE_SECONDS), dtype="float32")
    parts = []
    for piece in chunks(text):
        for result in model.generate(text=piece, voice=voice, speed=1.0, lang_code=LANG):
            parts.append(np.array(result.audio, dtype="float32").reshape(-1))
        parts.append(pause)
    samples = np.concatenate(parts)
    sf.write(sys.argv[2], samples, SAMPLE_RATE)
    print(f"{len(samples) / SAMPLE_RATE:.3f}")
    return 0


if __name__ == "__main__":
    sys.exit(main())

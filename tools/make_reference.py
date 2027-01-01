#!/usr/bin/env python3
"""Writes an English reference subtitle from a film's speech, using Whisper.

    pip install faster-whisper "av<17"
    python tools/make_reference.py film.mp4

Add the resulting film.reference.srt to taplign under "match to a subtitle that
already fits". Only its timing is used. Runs locally; the model is downloaded on
first use.
"""
import argparse
import pathlib

from faster_whisper import WhisperModel


def stamp(seconds):
    ms = round(seconds * 1000)
    return f"{ms // 3600000:02}:{ms // 60000 % 60:02}:{ms // 1000 % 60:02},{ms % 1000:03}"


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("media", type=pathlib.Path)
    parser.add_argument("--model", default="base", help="model name or folder (default: base)")
    parser.add_argument("--language", default="en", help="spoken language (default: en)")
    args = parser.parse_args()

    model = WhisperModel(args.model, device="cpu", compute_type="int8")
    segments, info = model.transcribe(
        str(args.media), language=args.language, vad_filter=True,
        word_timestamps=True, condition_on_previous_text=False,
    )
    lines, current, shown = [], [], 0
    for segment in segments:
        for word in segment.words or []:
            # A new line after a pause, a sentence end, or six seconds.
            if current and (word.start - current[-1].end > 0.6
                            or current[-1].word.rstrip().endswith((".", "?", "!"))
                            or word.end - current[0].start > 6):
                lines.append(current)
                current = []
            current.append(word)
        if segment.end - shown > 600:
            shown = segment.end
            print(f"{segment.end / 60:.0f} of {info.duration / 60:.0f} min", flush=True)
    if current:
        lines.append(current)

    out = args.media.with_suffix(".reference.srt")
    with open(out, "w", encoding="utf-8") as f:
        for number, words in enumerate(lines, 1):
            start = words[0].start
            end = max(words[-1].end, start + 0.8)
            text = "".join(w.word for w in words).strip()
            f.write(f"{number}\n{stamp(start)} --> {stamp(end)}\n{text}\n\n")
    print(f"Wrote {len(lines)} lines to {out}")


if __name__ == "__main__":
    main()

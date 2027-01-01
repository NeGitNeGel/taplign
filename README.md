# taplign

**Subtitles out of sync? Fix them in one click.** taplign listens for speech in your video and moves the subtitle lines to match, right in your browser.

**[Open taplign](https://negitnegel.github.io/taplign/)** and press “Try the demo”. No install, no account, no upload.

![taplign showing a video, the sync controls and the subtitle list](docs/screenshot.jpg)

## Automatic

1. Press **Add video** and **Add subtitle** (or drag both files onto the page).
2. Press **Sync automatically**.
3. Play a few lines to check, then download.

It finds the shift (up to 5 minutes either way) and the usual frame rate mismatches (23.976 / 24 / 25). It needs no internet and no AI model: it compares *when* there is speech-like sound with *when* the subtitle has text, so it works in any language.

When the best match does not clearly stand out, it says so and changes nothing unless you press **Apply anyway**.

**Large films work.** For MP4/MOV and MKV/WebM, taplign reads only the audio track, piece by piece, so the file never has to fit in memory.

Measured on a synthesized 3-hour recording with 1,746 lines, in a Chromium browser on a desktop PC:

| File | Time to sync | Largest error |
| --- | --- | --- |
| 2.3 GB MP4, stereo AAC | about 50 s | 6 ms |
| 2.6 GB MKV, 5.1 AAC | about 50 s | 6 ms |

That is clean synthesized speech. Real films have music and effects, and have not been measured. In shorter tests with added noise and tones the error stayed under 60 ms, and very loud noise or music gave "not sure".

### If your audio is AC-3 or DTS

Many browsers cannot decode these. Make an AAC copy of the audio with [ffmpeg](https://ffmpeg.org/) and drop that file with your subtitle:

```sh
ffmpeg -i film.mkv -vn -ac 2 -c:a aac audio.m4a
```

## Subtitles made for another release

When the offset changes along the film, one shift cannot fix it.

- **From the audio:** taplign places each line on its own. The result is approximate, and it only follows changes within 30 s of the main offset: in the film below the opening minutes stayed wrong.
- **No fitting subtitle at hand?** `tools/make_reference.py` writes one from the film's speech with [faster-whisper](https://github.com/SYSTRAN/faster-whisper), on your computer (`pip install faster-whisper "av<17"`, then `python tools/make_reference.py film.mp4`). The words do not need to be right, only the timing. It took about 12 minutes for a 2 h 52 min film on a laptop CPU.
- **From a reference subtitle:** if you have one that already fits the film, in any language, add it under the button. Your lines take its timing. This is instant, needs no audio and is more accurate.

Measured once on one real 2 h 52 min film with a subtitle made for a different release, counting lines that start within 0.5 s of a line in a subtitle known to fit:

| | Lines |
| --- | --- |
| Unchanged (same as chance) | 18% |
| One shift for the whole film | 34% |
| Line by line, from the audio | 68–69% |
| From a reference made by Whisper (`base` model) | 76% |
| From a reference subtitle | 80–81% |

Lines that the two translations split differently cannot match, so 100% is not reachable with this measure.

## By hand

For the cases automatic sync cannot solve:

1. Play until you hear a line near the start, then press **Now** on that line.
2. Do the same for a line near the end.
3. Download the fixed subtitles.

One tap shifts everything. With taps far apart, taplign also recognises **drift** from a frame rate mismatch (23.976 / 24 / 25). It never stretches by an arbitrary amount, so a slightly late tap cannot pile up into minutes of error. Taps that still disagree are treated as a cut in the video: each line follows the nearest tap.

## Also

- **Broken letters** such as `þ`, `ð` or `Ä±` instead of Turkish characters: the encoding is detected and the download is UTF-8. You can pick the encoding yourself if the guess is wrong.
- Converts between SRT and WebVTT.
- Fine tune in 0.1 s steps.
- The interface is in English, or Turkish if your browser is set to Turkish.

## Privacy

Everything runs in your browser. The page's Content Security Policy sets `connect-src 'none'`, so its scripts cannot send your files anywhere.

## Limits

- The preview needs a video your browser can play. Automatic sync can read the audio of many MKV files even when the preview cannot show them.
- Formats other than MP4/MOV and MKV/WebM are limited to 600 MB for automatic sync.
- Automatic sync cannot fix a video with a cut or an added scene in the middle. Use taps for that.
- Your tap includes your reaction time. Use the fine tune buttons if everything feels slightly late.
- Styling tags inside cues are kept in the download but not drawn in the preview. ASS/SSA files are not supported.
- Encoding detection is a guess for older files.

## Run it yourself

No dependencies and no build step. Serve the folder with any static server:

```sh
git clone https://github.com/NeGitNeGel/taplign.git
cd taplign
python -m http.server 8000
```

Then open <http://localhost:8000>. Tests need Node.js 20 or newer:

```sh
npm test
```

## License

[MIT](LICENSE)

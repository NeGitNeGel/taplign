# taplign

**Subtitles out of sync? Fix them in one click.** taplign listens for speech in your video and moves the subtitle lines to match, right in your browser.

**[Open taplign](https://negitnegel.github.io/taplign/)** and press “Try the demo”. No install, no account, no upload.

![taplign showing a video, the sync controls and the subtitle list](docs/screenshot.jpg)

## Automatic

1. Drop your video (or audio) and your `.srt` / `.vtt` file.
2. Press **Sync automatically**.
3. Play a few lines to check, then download.

It finds the shift (up to 5 minutes either way) and the usual frame rate mismatches (23.976 / 24 / 25). It needs no internet and no AI model: it compares *when* there is speech-like sound with *when* the subtitle has text, so it works in any language.

When the best match does not clearly stand out, it says so and changes nothing unless you press **Apply anyway**.

Measured on 4 minutes of synthesized speech with mixed-in noise and tones: typical error was under 60 ms for clean, moderately noisy and quiet-music audio, and it reported "not sure" for very loud noise, loud music and an unrelated subtitle. It has not been measured on real films.

## By hand

For the cases automatic sync cannot solve:

1. Play until you hear a line near the start, then press **Now** on that line.
2. Do the same for a line near the end.
3. Download the fixed subtitles.

One tap shifts everything. Two taps that are far apart also fix **drift**, where subtitles start fine and slowly slip (a frame rate mismatch, for example). Extra taps in between handle videos with a cut in the middle.

## Also

- **Broken letters** such as `þ`, `ð` or `Ä±` instead of Turkish characters: the encoding is detected and the download is UTF-8. You can pick the encoding yourself if the guess is wrong.
- Converts between SRT and WebVTT.
- Fine tune in 0.1 s steps.
- The interface is in English, or Turkish if your browser is set to Turkish.

## Privacy

Everything runs in your browser. The page's Content Security Policy sets `connect-src 'none'`, so its scripts cannot send your files anywhere.

## Limits

- The browser must be able to play your video. MP4 and WebM usually work; many MKV and AVI files do not.
- Automatic sync reads the whole file into memory, so very large videos may fail. An audio-only file of the same cut works too.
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

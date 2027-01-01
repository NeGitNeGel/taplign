# taplign

**Subtitles out of sync? Tap the line you hear.**

**[Open taplign](https://negitnegel.github.io/taplign/)** and press “Try the demo”. No install, no account, no upload.

![taplign showing a video, the sync controls and the subtitle list](docs/screenshot.jpg)

## How it works

1. Drop your video (or audio) and your `.srt` / `.vtt` file.
2. Play until you hear a line near the start, then press **Now** on that line.
3. Do the same for a line near the end.
4. Download the fixed subtitles.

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

// A generated demo: a beep marks where each line belongs, and the subtitle times are
// deliberately wrong. No media files needed.
const LINES = ['First beep', 'Second beep', 'Third beep', 'Fourth beep', 'Fifth beep', 'Sixth beep', 'Last beep'];
const AT = [2000, 7000, 16000, 31000, 48000, 66000, 78000];

export function demoSubtitles() {
  const wrong = (t) => Math.round(t * 1.04 + 3500);
  return AT.map((t, i) => ({ start: wrong(t), end: wrong(t + 1800), text: LINES[i] }));
}

export function demoAudio(rate = 8000, seconds = 82) {
  const samples = rate * seconds;
  const view = new DataView(new ArrayBuffer(44 + samples * 2));
  const str = (o, s) => [...s].forEach((c, i) => view.setUint8(o + i, c.charCodeAt(0)));
  str(0, 'RIFF'); view.setUint32(4, 36 + samples * 2, true); str(8, 'WAVEfmt ');
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, rate, true); view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true); view.setUint16(34, 16, true);
  str(36, 'data'); view.setUint32(40, samples * 2, true);
  for (const at of AT) {
    const from = (at / 1000) * rate;
    for (let i = 0; i < rate * 0.35; i++) view.setInt16(44 + (from + i) * 2, Math.sin((i * 2 * Math.PI * 660) / rate) * 9000, true);
  }
  return new Blob([view.buffer], { type: 'audio/wav' });
}

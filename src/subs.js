// Pure subtitle logic: decoding, parsing, retiming, writing. Times are milliseconds.

export const ENCODINGS = ['utf-8', 'utf-16le', 'utf-16be', 'windows-1254', 'windows-1252', 'windows-1250', 'windows-1251'];

const decode = (bytes, encoding, fatal = false) => new TextDecoder(encoding, { fatal }).decode(bytes);

// Best guess for a legacy single-byte file. The user can always override it.
function guessLegacy(bytes) {
  let high = 0, pairs = 0, turkish = 0, central = 0, letters = 0;
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i];
    if ((b | 32) >= 97 && (b | 32) <= 122) letters++;
    if (b >= 0xc0) { high++; if (bytes[i + 1] >= 0xc0) pairs++; }
    if (b === 0xfd || b === 0xfe || b === 0xf0 || b === 0xdd) turkish++;
    if (b === 0x9c || b === 0x9e || b === 0x9a || b === 0xb9 || b === 0xbf || b === 0xb3) central++;
  }
  if (high > letters && pairs > high / 2) return 'windows-1251';
  if (turkish > central) return 'windows-1254';
  if (central > 2) return 'windows-1250';
  return 'windows-1252';
}

// windows-1252 characters for bytes 0x80-0x9F; a space marks an unused byte.
const CP1252_HIGH = '\u20ac \u201a\u0192\u201e\u2026\u2020\u2021\u02c6\u2030\u0160\u2039\u0152 \u017d  \u2018\u2019\u201c\u201d\u2022\u2013\u2014\u02dc\u2122\u0161\u203a\u0153 \u017e\u0178';

// Repairs UTF-8 text that was once read as windows-1252 and saved again ("Ä±" -> "ı").
export function repairMojibake(text) {
  const marks = /Ã[\u0080-\u00bf‚-™Œ-žˆ˜]|Ä[±°ŸžŸ]|Å[ŸžÿƒÂ¸]/g;
  if ((text.match(marks) || []).length < 2) return text;
  // Some Node versions decode windows-1252 as Latin-1, so the 0x80-0x9F range is spelled out.
  const table = new Map();
  for (let i = 0; i < 256; i++) table.set(String.fromCharCode(i), i);
  [...CP1252_HIGH].forEach((ch, i) => { if (ch !== ' ') table.set(ch, 0x80 + i); });
  const out = [];
  for (const ch of text) {
    if (!table.has(ch)) return text;
    out.push(table.get(ch));
  }
  try { return decode(Uint8Array.from(out), 'utf-8', true); } catch { return text; }
}

export function decodeBytes(bytes, encoding = 'auto') {
  if (encoding !== 'auto') return { text: decode(bytes, encoding).replace(/^\uFEFF/, ''), encoding };
  let guess;
  if (bytes[0] === 0xff && bytes[1] === 0xfe) guess = 'utf-16le';
  else if (bytes[0] === 0xfe && bytes[1] === 0xff) guess = 'utf-16be';
  else {
    try { decode(bytes, 'utf-8', true); guess = 'utf-8'; } catch { guess = guessLegacy(bytes); }
  }
  let text = decode(bytes, guess).replace(/^\uFEFF/, '');
  if (guess === 'utf-8') text = repairMojibake(text);
  return { text, encoding: guess };
}

const TIME = String.raw`(?:(\d+):)?(\d{1,2}):(\d{1,2})[,.](\d{1,3})`;
const LINE = new RegExp(`^\\s*${TIME}\\s*-->\\s*${TIME}`);
const toMs = (h, m, s, f) => ((+(h || 0) * 60 + +m) * 60 + +s) * 1000 + +f.padEnd(3, '0');

// Reads SRT and WebVTT. Blocks without a timing line (headers, notes) are ignored.
export function parseSubtitles(text) {
  const cues = [];
  for (const block of text.replace(/\r\n?/g, '\n').split(/\n[ \t]*\n/)) {
    const lines = block.split('\n');
    const at = lines.findIndex((l) => LINE.test(l));
    if (at < 0) continue;
    const m = LINE.exec(lines[at]);
    const body = lines.slice(at + 1).join('\n').trim();
    if (body) cues.push({ start: toMs(m[1], m[2], m[3], m[4]), end: toMs(m[5], m[6], m[7], m[8]), text: body });
  }
  return cues.sort((a, b) => a.start - b.start);
}

// Anchors are { from: time in the file, to: time in the video }.
// Returns a function mapping file time to video time, plus the overall speed.
export function makeMapper(anchors) {
  const pts = [...anchors].sort((a, b) => a.from - b.from);
  const shift = (d) => Object.assign((t) => t + d, { speed: 1, uneven: false });
  if (!pts.length) return shift(0);
  const first = pts[0], last = pts[pts.length - 1];
  // Points close together cannot measure speed: one tap of error would dominate.
  if (last.from - first.from < 60000) return shift(pts.reduce((s, p) => s + p.to - p.from, 0) / pts.length);
  const slope = (a, b) => (b.to - a.to) / (b.from - a.from || 1);
  const overall = slope(first, last);
  const uneven = pts.slice(1).some((p, i) => Math.abs(slope(pts[i], p) - 1) > 0.08);
  const map = (t) => {
    if (t <= first.from) return first.to + (t - first.from) * overall;
    if (t >= last.from) return last.to + (t - last.from) * overall;
    const i = pts.findIndex((p) => p.from > t);
    return pts[i - 1].to + (t - pts[i - 1].from) * slope(pts[i - 1], pts[i]);
  };
  return Object.assign(map, { speed: 1 / overall, uneven });
}

// Applies anchors and a fine nudge. Cues that end before 0:00 are dropped.
export function retime(cues, anchors, nudge = 0) {
  const map = makeMapper(anchors);
  const out = [];
  for (const cue of cues) {
    const end = Math.round(map(cue.end) + nudge);
    if (end <= 0) continue;
    out.push({ start: Math.max(0, Math.round(map(cue.start) + nudge)), end, text: cue.text });
  }
  return out;
}

export function formatTime(ms, sep = ',') {
  const t = Math.max(0, Math.round(ms));
  const p = (n, w = 2) => String(n).padStart(w, '0');
  return `${p(Math.floor(t / 3600000))}:${p(Math.floor(t / 60000) % 60)}:${p(Math.floor(t / 1000) % 60)}${sep}${p(t % 1000, 3)}`;
}

export const toSrt = (cues) =>
  cues.map((c, i) => `${i + 1}\n${formatTime(c.start)} --> ${formatTime(c.end)}\n${c.text}\n`).join('\n');

export const toVtt = (cues) =>
  'WEBVTT\n\n' + cues.map((c) => `${formatTime(c.start, '.')} --> ${formatTime(c.end, '.')}\n${c.text}\n`).join('\n');

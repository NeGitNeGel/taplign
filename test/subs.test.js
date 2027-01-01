import test from 'node:test';
import assert from 'node:assert/strict';
import { decodeBytes, repairMojibake, parseSubtitles, makeMapper, retime, toSrt, toVtt } from '../src/subs.js';

const srt = '1\r\n00:00:01,000 --> 00:00:02,500\r\nHello\r\nworld\r\n\r\n2\r\n00:10:00,000 --> 00:10:02,000\r\nBye\r\n';

test('parses SRT with CRLF and multi-line cues', () => {
  assert.deepEqual(parseSubtitles(srt), [
    { start: 1000, end: 2500, text: 'Hello\nworld' },
    { start: 600000, end: 602000, text: 'Bye' },
  ]);
});

test('parses WebVTT with header, notes, short times and cue settings', () => {
  const vtt = 'WEBVTT\n\nNOTE hi\n\nintro\n00:01.5 --> 00:03.000 align:start\nHi';
  assert.deepEqual(parseSubtitles(vtt), [{ start: 1500, end: 3000, text: 'Hi' }]);
});

test('writing then parsing keeps the cues', () => {
  const cues = parseSubtitles(srt);
  assert.deepEqual(parseSubtitles(toSrt(cues)), cues);
  assert.deepEqual(parseSubtitles(toVtt(cues)), cues);
});

test('no anchors keeps times, one anchor shifts', () => {
  assert.equal(makeMapper([])(5000), 5000);
  assert.equal(makeMapper([{ from: 1000, to: 4200 }])(600000), 603200);
});

test('two far anchors correct drift', () => {
  const k = 25 / 23.976;
  const truth = (t) => t * k + 2000;
  const map = makeMapper([0, 3600000].map((from) => ({ from, to: truth(from) })));
  assert.ok(Math.abs(map(1800000) - truth(1800000)) < 1e-6);
  assert.ok(Math.abs(map(5000000) - truth(5000000)) < 1e-6);
  assert.ok(Math.abs(map.speed - 1 / k) < 1e-9);
});

test('close anchors average the shift instead of stretching', () => {
  const map = makeMapper([{ from: 1000, to: 2000 }, { from: 3000, to: 4400 }]);
  assert.equal(map(10000), 11200);
  assert.equal(map.speed, 1);
});

test('a cut in the middle is handled and flagged', () => {
  const map = makeMapper([{ from: 0, to: 0 }, { from: 600000, to: 600000 }, { from: 700000, to: 760000 }]);
  assert.equal(map(300000), 300000);
  assert.equal(map.uneven, true);
});

test('retime clamps at zero and drops cues that end before it', () => {
  const cues = [{ start: 0, end: 900, text: 'a' }, { start: 800, end: 3000, text: 'b' }];
  assert.deepEqual(retime(cues, [], -1000), [{ start: 0, end: 2000, text: 'b' }]);
});

test('detects windows-1254 Turkish', () => {
  // "Işık yağmuru şimdi" in windows-1254
  const bytes = Uint8Array.from([0x49, 0xfe, 0xfd, 0x6b, 0x20, 0x79, 0x61, 0xf0, 0x6d, 0x75, 0x72, 0x75, 0x20, 0xfe, 0x69, 0x6d, 0x64, 0x69]);
  assert.deepEqual(decodeBytes(bytes), { text: 'Işık yağmuru şimdi', encoding: 'windows-1254' });
});

test('detects UTF-8, UTF-16 and Cyrillic', () => {
  assert.equal(decodeBytes(new TextEncoder().encode('ağaç')).text, 'ağaç');
  assert.equal(decodeBytes(Uint8Array.from([0xff, 0xfe, 0x41, 0x00])).text, 'A');
  assert.equal(decodeBytes(Uint8Array.from([0xcf, 0xf0, 0xe8, 0xe2, 0xe5, 0xf2])).text, 'Привет');
});

test('repairs double-encoded Turkish and leaves good text alone', () => {
  assert.equal(repairMojibake('IÅŸÄ±k yaÄŸmuru'), 'Işık yağmuru');
  assert.equal(repairMojibake('Güzel bir gün, Ärger'), 'Güzel bir gün, Ärger');
});

const many = Array.from({ length: 200 }, (_, i) => ({ start: i * 50000, end: i * 50000 + 2000, text: String(i) }));

test('taps made while the video is paused never squash or lose lines', () => {
  const out = retime(many, [{ from: 0, to: 5000 }, { from: 500000, to: 6000 }, { from: 5000000, to: 7000 }]);
  assert.ok(out.length > 100);
  assert.ok(out.every((c) => c.end - c.start === 2000));
});

test('slightly late taps close together do not invent drift', () => {
  const out = retime(many, [{ from: 0, to: 0 }, { from: 150000, to: 150600 }]);
  assert.equal(out[199].start - many[199].start, 300);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { speechActivity, findSync, applySync, alignPieces, applyPieces, alignToReference } from '../src/auto.js';

const RATE = 8000;

// Deterministic pseudo-random numbers so the test never flakes.
function random(seed) {
  return () => ((seed = (seed * 48271) % 2147483647) / 2147483647);
}

// Bursts of a 700 Hz tone over quiet noise, plus the cue times that describe them.
function scene(seed, count = 40) {
  const rnd = random(seed);
  const cues = [];
  let at = 2000;
  for (let i = 0; i < count; i++) {
    const length = 800 + rnd() * 2200;
    cues.push({ start: Math.round(at), end: Math.round(at + length), text: String(i) });
    at += length + 500 + rnd() * 5000;
  }
  const samples = new Float32Array(Math.ceil(((at + 3000) / 1000) * RATE));
  for (let i = 0; i < samples.length; i++) samples[i] = (rnd() - 0.5) * 0.01;
  for (const c of cues) {
    for (let i = (c.start / 1000) * RATE; i < (c.end / 1000) * RATE; i++) {
      samples[Math.floor(i)] += 0.3 * Math.sin((2 * Math.PI * 700 * i) / RATE);
    }
  }
  return { cues, samples };
}

for (const [name, shift, ratio] of [['late', 7300, 1], ['early', -12800, 1], ['frame rate', 3500, 25 / 23.976]]) {
  test(`recovers a subtitle that is ${name}`, () => {
    const { cues, samples } = scene(11);
    const broken = cues.map((c) => ({ ...c, start: c.start * ratio + shift, end: c.end * ratio + shift }));
    const found = findSync(broken, speechActivity(samples, RATE));
    assert.equal(found.confident, true);
    const fixed = applySync(broken, found);
    for (const i of [0, 20, 39]) assert.ok(Math.abs(fixed[i].start - cues[i].start) <= 150, `cue ${i}: ${fixed[i].start - cues[i].start}`);
  });
}

test('is not confident when the subtitle belongs to something else', () => {
  const found = findSync(scene(99).cues, speechActivity(scene(5).samples, RATE));
  assert.equal(found.confident, false);
});

test('is not confident on silence or constant noise', () => {
  const silent = speechActivity(new Float32Array(RATE * 60), RATE);
  assert.equal(findSync(scene(1).cues, silent).confident, false);
});

const within = (got, want, ms) => got.filter((c, i) => Math.abs(c.start - want[i].start) <= ms).length / got.length;
const cut = (cues) => cues.map((c, i) => {
  const extra = i < 15 ? 4000 : i < 28 ? 13000 : 7000;
  return { ...c, start: c.start + extra, end: c.end + extra };
});

test('follows an offset that changes along the film', () => {
  const { cues, samples } = scene(23);
  const broken = cut(cues);
  const activity = speechActivity(samples, RATE);
  const offsets = alignPieces(broken, activity, -8000);
  assert.ok(within(applyPieces(broken, offsets), cues, 300) >= 0.9, String(within(applyPieces(broken, offsets), cues, 300)));
});

test('aligns to a fitting subtitle in another language exactly', () => {
  const { cues } = scene(31, 120);
  const reference = cues.map((c) => ({ ...c, text: 'other language' }));
  const jittered = cut(cues).map((c, i) => ({ ...c, start: c.start + ((i % 5) - 2) * 80 }));
  const result = alignToReference(jittered, reference);
  assert.ok(result.matched >= 0.95, String(result.matched));
  assert.ok(within(result.cues, cues, 20) >= 0.95);
});

test('with a reference, follows a jump of more than a minute', () => {
  const { cues } = scene(47, 120);
  const broken = cues.map((c, i) => ({ ...c, start: c.start + (i < 12 ? 5000 : 75000), end: c.end + (i < 12 ? 5000 : 75000) }));
  const result = alignToReference(broken, cues);
  assert.ok(within(result.cues, cues, 50) >= 0.95, String(within(result.cues, cues, 50)));
});

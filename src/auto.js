// Automatic sync: find where speech is in the audio, then slide (and stretch) the
// subtitle timeline until the cues cover it best. Pure functions, times in ms.

import { RATIOS } from './subs.js';

export const FRAME_MS = 50;


// Collects speech-band loudness per frame from audio fed in small pieces.
export class Meter {
  sum = [];
  count = [];
  clock = null;
  prev = 0;
  high = 0;
  low = 0;

  push(samples, rate, time) {
    // Follow our own clock while the audio is continuous; jump on real gaps.
    if (this.clock === null || Math.abs(time - this.clock) > 0.5) this.clock = time;
    // One-pole high-pass at 300 Hz followed by a one-pole low-pass at 3000 Hz.
    const hp = Math.exp((-2 * Math.PI * 300) / rate);
    const lp = 1 - Math.exp((-2 * Math.PI * Math.min(3000, rate * 0.45)) / rate);
    const perFrame = (rate * FRAME_MS) / 1000;
    const from = this.clock * (1000 / FRAME_MS);
    let { prev, high, low } = this;
    for (let i = 0; i < samples.length; i++) {
      const x = samples[i];
      high = hp * (high + x - prev);
      prev = x;
      low += lp * (high - low);
      const f = Math.floor(from + i / perFrame);
      if (f < 0) continue;
      while (this.sum.length <= f) { this.sum.push(0); this.count.push(0); }
      this.sum[f] += low * low;
      this.count[f]++;
    }
    Object.assign(this, { prev, high, low });
    this.clock += samples.length / rate;
  }

  // One value per frame: how far the speech band stands out above the quiet
  // level around it, from 0 to 1.
  finish() {
    const level = Float32Array.from(this.sum, (v, f) => (this.count[f] ? 10 * Math.log10(v / this.count[f] + 1e-9) : -90));
    // Noise floor: the 15th percentile of each 10 s block.
    const block = Math.round(10000 / FRAME_MS);
    const out = new Float32Array(level.length);
    for (let from = 0; from < level.length; from += block) {
      const part = level.slice(from, from + block).sort();
      const floor = Math.max(part[Math.floor(part.length * 0.15)], -60);
      for (let f = from; f < from + part.length; f++) out[f] = Math.min(1, Math.max(0, (level[f] - floor - 6) / 12));
    }
    return out;
  }
}

export function speechActivity(samples, rate) {
  const meter = new Meter();
  meter.push(samples, rate, 0);
  return meter.finish();
}

// Finds { shift, ratio } so that time * ratio + shift matches the speech.
// `score` is a correlation (higher is better) and `confident` says whether the
// best match clearly beats every other position.
export function findSync(cues, activity, { maxShift = 300000, halves = true, ratios = RATIOS } = {}) {
  const n = activity.length;
  const mean = activity.reduce((s, v) => s + v, 0) / (n || 1);
  // Prefix sums of the centred signal make each cue lookup constant time.
  const sum = new Float64Array(n + 1);
  let variance = 0;
  for (let i = 0; i < n; i++) {
    const v = activity[i] - mean;
    sum[i + 1] = sum[i] + v;
    variance += v * v;
  }
  const none = { shift: 0, ratio: 1, score: 0, confident: false };
  if (!cues.length || !variance) return none;

  const steps = Math.round(maxShift / FRAME_MS);
  const all = [];
  for (const ratio of ratios) {
    const starts = cues.map((c) => Math.round((c.start * ratio) / FRAME_MS));
    const ends = cues.map((c) => Math.round((c.end * ratio) / FRAME_MS));
    const scores = new Float32Array(steps * 2 + 1);
    for (let k = -steps; k <= steps; k++) {
      let hit = 0, length = 0;
      for (let i = 0; i < starts.length; i++) {
        const a = Math.max(0, starts[i] + k), b = Math.min(n, ends[i] + k);
        if (b > a) { hit += sum[b] - sum[a]; length += b - a; }
      }
      // Require most of the subtitle to still fall inside the audio.
      const p = length / n;
      scores[k + steps] = length && p < 1 ? hit / Math.sqrt(variance * n * p * (1 - p)) : 0;
    }
    all.push({ ratio, scores });
  }

  let best = { ...none, score: -Infinity };
  for (const { ratio, scores } of all) {
    scores.forEach((score, i) => {
      if (score > best.score) best = { shift: (i - steps) * FRAME_MS, ratio, score };
    });
  }
  // The strongest rival: any position more than 2 s away from the winner.
  let rival = 0;
  for (const { scores } of all) {
    scores.forEach((score, i) => {
      if (Math.abs((i - steps) * FRAME_MS - best.shift) > 2000 && score > rival) rival = score;
    });
  }
  best.confident = best.score > 0.2 && best.score > rival * 1.15;
  if (!best.confident && halves && cues.length >= 100 && best.score > 0.06) {
    const middle = cues.length >> 1;
    best.confident = [cues.slice(0, middle), cues.slice(middle)].every((half) => {
      const own = findSync(half, activity, { maxShift, halves: false, ratios: [best.ratio] });
      return Math.abs(own.shift - best.shift) <= 300;
    });
  }
  return best;
}

export const applySync = (cues, { shift, ratio }) =>
  cues.map((c) => ({ ...c, start: Math.round(c.start * ratio + shift), end: Math.round(c.end * ratio + shift) }));

// For subtitles made for another release: the offset changes along the film.
// Picks one offset per cue, around `base`, changing it only when that pays for
// itself: small drifts cost a little per second, a jump costs a fixed amount.
export function alignPieces(cues, activity, base, { range = 30000, step = 100, jump = 6, slope = 0.8 } = {}) {
  const n = activity.length;
  const mean = activity.reduce((s, v) => s + v, 0) / (n || 1);
  const sum = new Float64Array(n + 1);
  let variance = 0;
  for (let i = 0; i < n; i++) {
    sum[i + 1] = sum[i] + activity[i] - mean;
    variance += (activity[i] - mean) ** 2;
  }
  if (!cues.length || !variance) return cues.map(() => base);
  const unit = Math.sqrt(variance / n) * (2000 / FRAME_MS);
  const at = (i) => sum[Math.max(0, Math.min(n, i))];
  const states = Math.round((2 * range) / step) + 1;
  const drift = (slope * step) / 1000;
  let score = new Float64Array(states);
  const back = [];
  const prefix = new Int32Array(states);
  let previous = cues[0].start;
  for (const cue of cues) {
    // Lines keep their order, so the offset cannot fall by more than the gap.
    const room = Math.floor(Math.max(0, cue.start - previous) / step);
    previous = cue.start;
    const value = score.slice();
    const from = new Int32Array(states).map((_, i) => i);
    const take = (i, j, cost) => {
      if (value[j] - cost > value[i]) { value[i] = value[j] - cost; from[i] = from[j]; }
    };
    for (let i = 1; i < states; i++) take(i, i - 1, drift);
    for (let i = states - 2; i >= 0; i--) take(i, i + 1, drift);
    for (let i = 1; i < states; i++) prefix[i] = score[i] > score[prefix[i - 1]] ? i : prefix[i - 1];
    for (let i = 0; i < states; i++) {
      const best = prefix[Math.min(states - 1, i + room)];
      if (score[best] - jump > value[i]) { value[i] = score[best] - jump; from[i] = best; }
      const offset = base - range + i * step;
      const a = Math.round((cue.start + offset) / FRAME_MS), b = Math.round((cue.end + offset) / FRAME_MS);
      // Speech under the cue, plus a bonus when speech starts where the cue starts.
      const onset = at(a + 12) - at(a) - (at(a) - at(a - 12));
      value[i] += (at(b) - at(a) + onset) / unit;
    }
    score = value;
    back.push(from);
  }
  let i = 0;
  for (let k = 1; k < states; k++) if (score[k] > score[i]) i = k;
  const offsets = new Array(cues.length);
  for (let c = cues.length - 1; c >= 0; c--) {
    offsets[c] = base - range + i * step;
    i = back[c][i];
  }
  return offsets;
}

// Moves each cue by its own offset and trims overlaps with the next line.
export function applyPieces(cues, offsets, ratio = 1) {
  const out = cues.map((c, i) => {
    const start = Math.round(c.start * ratio + offsets[i]);
    return { ...c, start, end: Math.round(start + (c.end - c.start) * ratio) };
  });
  out.forEach((c, i) => {
    const next = out[i + 1];
    if (next && next.start > c.start && c.end > next.start) c.end = next.start;
  });
  return out;
}

// Aligns to a subtitle that already fits the film (any language). Its timing is
// exact, so lines that land close to one of its lines take that start time.
export function alignToReference(cues, reference, { snap = 700 } = {}) {
  const signal = new Float32Array(Math.ceil((Math.max(...reference.map((c) => c.end)) + 1000) / FRAME_MS));
  for (const c of reference) signal.fill(1, Math.max(0, Math.round(c.start / FRAME_MS)), Math.round(c.end / FRAME_MS));
  const { shift, ratio } = findSync(cues, signal, { maxShift: 600000, halves: false });
  const scaled = cues.map((c) => ({ ...c, start: c.start * ratio, end: c.end * ratio }));
  // A clean signal can be searched widely: releases differ by minutes, not seconds.
  const moved = applyPieces(cues, alignPieces(scaled, signal, shift, { range: 180000, jump: 4 }), ratio);
  const starts = reference.map((c) => c.start).sort((a, b) => a - b);
  let matched = 0, j = 0;
  for (const cue of moved) {
    while (j + 1 < starts.length && Math.abs(starts[j + 1] - cue.start) <= Math.abs(starts[j] - cue.start)) j++;
    while (j > 0 && Math.abs(starts[j - 1] - cue.start) < Math.abs(starts[j] - cue.start)) j--;
    if (Math.abs(starts[j] - cue.start) <= snap) {
      cue.end += starts[j] - cue.start;
      cue.start = starts[j];
      matched++;
    }
  }
  return { cues: moved, matched: matched / (cues.length || 1) };
}

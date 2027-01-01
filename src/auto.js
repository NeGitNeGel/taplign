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

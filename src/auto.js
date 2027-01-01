// Automatic sync: find where speech is in the audio, then slide (and stretch) the
// subtitle timeline until the cues cover it best. Pure functions, times in ms.

export const FRAME_MS = 50;

// Common frame rate mismatches, as "file time x ratio = video time".
export const RATIOS = [1, 25 / 23.976, 23.976 / 25, 25 / 24, 24 / 25, 24 / 23.976, 23.976 / 24];

// Returns one value per frame: how much the speech band (about 300-3000 Hz) stands
// out above the quiet level around it, from 0 to 1.
export function speechActivity(samples, rate) {
  const size = Math.round((rate * FRAME_MS) / 1000);
  const frames = Math.floor(samples.length / size);
  const level = new Float32Array(frames);
  // One-pole high-pass at 300 Hz followed by a one-pole low-pass at 3000 Hz.
  const hp = Math.exp((-2 * Math.PI * 300) / rate);
  const lp = 1 - Math.exp((-2 * Math.PI * Math.min(3000, rate * 0.45)) / rate);
  let prev = 0, high = 0, low = 0;
  for (let f = 0; f < frames; f++) {
    let sum = 0;
    for (let i = f * size; i < (f + 1) * size; i++) {
      const x = samples[i];
      high = hp * (high + x - prev);
      prev = x;
      low += lp * (high - low);
      sum += low * low;
    }
    level[f] = 10 * Math.log10(sum / size + 1e-9);
  }

  // Noise floor: the 15th percentile of each 10 s block.
  const block = Math.round(10000 / FRAME_MS);
  const out = new Float32Array(frames);
  for (let from = 0; from < frames; from += block) {
    const part = Array.from(level.subarray(from, from + block)).sort((a, b) => a - b);
    const floor = Math.max(part[Math.floor(part.length * 0.15)], -60);
    for (let f = from; f < from + part.length; f++) out[f] = Math.min(1, Math.max(0, (level[f] - floor - 6) / 12));
  }
  return out;
}

// Finds { shift, ratio } so that time * ratio + shift matches the speech.
// `score` is a correlation (higher is better) and `confident` says whether the
// best match clearly beats every other position.
export function findSync(cues, activity, { maxShift = 300000 } = {}) {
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
  for (const ratio of RATIOS) {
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
  return best;
}

export const applySync = (cues, { shift, ratio }) =>
  cues.map((c) => ({ ...c, start: Math.round(c.start * ratio + shift), end: Math.round(c.end * ratio + shift) }));

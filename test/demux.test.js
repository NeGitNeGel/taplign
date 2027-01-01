import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { openAudio, frames } from '../src/demux.js';

// Two-second tone files made with ffmpeg.
const load = (name) => new Blob([readFileSync(new URL(`fixtures/${name}`, import.meta.url))]);

for (const [file, codec] of [['tone.mp4', 'mp4a.40.2'], ['tone.mkv', 'opus']]) {
  test(`reads the audio track of ${file}`, async () => {
    const track = await openAudio(load(file));
    assert.equal(track.codec, codec);
    assert.equal(track.channels, 1);
    const times = [];
    for await (const packet of track.packets()) {
      assert.ok(packet.data.length > 0);
      times.push(packet.time);
    }
    assert.ok(times.length > 20);
    assert.ok(times.at(-1) > 1.8 && times.at(-1) < 2.2, `ends at ${times.at(-1)}`);
  });
}

test('returns null for files it does not understand', async () => {
  assert.equal(await openAudio(new Blob(['RIFF....WAVEfmt nothing'])), null);
});

test('undoes Xiph, EBML and fixed lacing', () => {
  const body = [1, 2, 3, 4, 5, 6];
  const sizes = (u8, flags) => frames(Uint8Array.from(u8), flags).map((f) => f.length);
  assert.deepEqual(sizes([2, 1, 2, ...body], 2), [1, 2, 3]);
  assert.deepEqual(sizes([2, 0x81, 0xc0, ...body], 6), [1, 2, 3]);
  assert.deepEqual(sizes([2, ...body], 4), [2, 2, 2]);
});

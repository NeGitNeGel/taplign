// Browser side: turn a media file into a speech activity track.
import { openAudio } from './demux.js';
import { Meter } from './auto.js';

const WHOLE_FILE_LIMIT = 600 * 1024 * 1024;

export class AudioError extends Error {
  constructor(reason, codec = '') {
    super(`${reason} ${codec}`.trim());
    this.reason = reason;
    this.codec = codec;
  }
}

// Dialogue sits in the centre channel of surround audio; otherwise mix everything.
function mono(length, channels, plane) {
  if (channels >= 6) return plane(2);
  const out = new Float32Array(length);
  for (let c = 0; c < channels; c++) {
    const data = plane(c);
    for (let i = 0; i < length; i++) out[i] += data[i] / channels;
  }
  return out;
}

async function streamed(track, onProgress, signal) {
  const meter = new Meter();
  let failure = null;
  const decoder = new AudioDecoder({
    output(audio) {
      const plane = (planeIndex) => {
        const data = new Float32Array(audio.numberOfFrames);
        audio.copyTo(data, { planeIndex, format: 'f32-planar' });
        return data;
      };
      meter.push(mono(audio.numberOfFrames, audio.numberOfChannels, plane), audio.sampleRate, audio.timestamp / 1e6);
      audio.close();
    },
    error(error) { failure = error; },
  });
  const config = { codec: track.codec, sampleRate: Math.round(track.sampleRate), numberOfChannels: track.channels };
  if (track.description) config.description = track.description;
  const support = await AudioDecoder.isConfigSupported(config).catch(() => null);
  if (!support?.supported) throw new AudioError('codec', track.codec);
  decoder.configure(config);
  let shown = 0;
  for await (const packet of track.packets()) {
    if (failure || signal.aborted) break;
    decoder.decode(new EncodedAudioChunk({ type: 'key', timestamp: Math.round(packet.time * 1e6), data: packet.data }));
    // Wait on the decoder's own event: timers are slowed to a crawl in background tabs.
    while (decoder.decodeQueueSize > 200 && !failure && decoder.state === 'configured') {
      await new Promise((r) => decoder.addEventListener('dequeue', r, { once: true }));
    }
    if (packet.progress - shown >= 0.01) onProgress((shown = packet.progress));
  }
  if (!failure && !signal.aborted) await decoder.flush().catch((error) => { failure = error; });
  if (decoder.state !== 'closed') decoder.close();
  if (failure) throw new AudioError('codec', track.codec);
  return meter.finish();
}

async function wholeFile(file) {
  if (file.size > WHOLE_FILE_LIMIT) throw new AudioError('size');
  const context = new OfflineAudioContext(1, 1, 8000);
  const audio = await context.decodeAudioData(await file.arrayBuffer()).catch(() => { throw new AudioError('format'); });
  const meter = new Meter();
  meter.push(mono(audio.length, audio.numberOfChannels, (c) => audio.getChannelData(c)), audio.sampleRate, 0);
  return meter.finish();
}

export async function listen(file, { onProgress = () => {}, signal = {} } = {}) {
  const track = 'AudioDecoder' in globalThis ? await openAudio(file).catch(() => null) : null;
  if (!track) return wholeFile(file);
  try {
    return await streamed(track, onProgress, signal);
  } catch (error) {
    // Small files get a second chance with the browser's own whole-file decoder.
    if (file.size > WHOLE_FILE_LIMIT) throw error;
    return wholeFile(file).catch(() => { throw error; });
  }
}

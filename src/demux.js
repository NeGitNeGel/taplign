// Reads only the audio track of an MP4/MOV or MKV/WebM file, piece by piece, so a
// film of many gigabytes never has to fit in memory.
// openAudio(blob) -> { codec, description, sampleRate, channels, packets() } or null.
// packets() yields { data: Uint8Array, time: seconds, progress: 0..1 }.

const bytes = async (blob, from, to) => new Uint8Array(await blob.slice(from, to).arrayBuffer());
const view = (u8) => new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
const ascii = (u8, from, n) => String.fromCharCode(...u8.subarray(from, from + n));

export async function openAudio(blob) {
  const head = await bytes(blob, 0, 12);
  if (head.length < 12) return null;
  if (head[0] === 0x1a && head[1] === 0x45 && head[2] === 0xdf && head[3] === 0xa3) return openMkv(blob);
  if (['ftyp', 'moov', 'mdat', 'wide', 'free'].includes(ascii(head, 4, 4))) return openMp4(blob);
  return null;
}

// ---------------------------------------------------------------- MP4 / MOV

function boxes(u8) {
  const out = [];
  const v = view(u8);
  for (let at = 0; at + 8 <= u8.length; ) {
    let size = v.getUint32(at), header = 8;
    if (size === 1) { size = Number(v.getBigUint64(at + 8)); header = 16; }
    if (size === 0) size = u8.length - at;
    if (size < header) break;
    out.push({ type: ascii(u8, at + 4, 4), data: u8.subarray(at + header, at + size) });
    at += size;
  }
  return out;
}
const child = (u8, ...path) => path.reduce((data, type) => data && boxes(data).find((b) => b.type === type)?.data, u8);

async function openMp4(blob) {
  let moov;
  for (let at = 0; at + 8 <= blob.size; ) {
    const h = await bytes(blob, at, at + 16);
    let size = view(h).getUint32(0), header = 8;
    if (size === 1) { size = Number(view(h).getBigUint64(8)); header = 16; }
    if (size === 0) size = blob.size - at;
    if (size < header) break;
    if (ascii(h, 4, 4) === 'moov') { moov = await bytes(blob, at + header, at + size); break; }
    at += size;
  }
  if (!moov) return null;
  for (const trak of boxes(moov).filter((b) => b.type === 'trak')) {
    const mdia = child(trak.data, 'mdia');
    const hdlr = mdia && child(mdia, 'hdlr');
    if (!hdlr || ascii(hdlr, 8, 4) !== 'soun') continue;
    const track = mp4Track(blob, mdia);
    if (track) return track;
  }
  return null;
}

// Descriptor tags inside 'esds' use a variable-length size.
function descriptor(u8, at) {
  const tag = u8[at++];
  let size = 0, b;
  do { b = u8[at++]; size = size * 128 + (b & 127); } while (b & 128);
  return { tag, at, size };
}

function mp4Codec(type, entry) {
  if (type === 'ac-3' || type === 'ec-3') return { codec: type };
  if (type === '.mp3') return { codec: 'mp3' };
  if (type !== 'mp4a') return { codec: type };
  const version = view(entry).getUint16(8);
  const rest = entry.subarray(28 + (version === 1 ? 16 : version === 2 ? 36 : 0));
  const esds = child(rest, 'esds') || child(rest, 'wave', 'esds');
  if (!esds) return { codec: 'mp4a' };
  const es = descriptor(esds, 4);
  const flags = esds[es.at + 2];
  let at = es.at + 3 + (flags & 0x80 ? 2 : 0) + (flags & 0x20 ? 2 : 0);
  if (flags & 0x40) at += esds[at] + 1;
  const config = descriptor(esds, at);
  const kind = esds[config.at];
  if (kind === 0x6b || kind === 0x69) return { codec: 'mp3' };
  if (kind === 0xa5) return { codec: 'ac-3' };
  if (kind === 0xa6) return { codec: 'ec-3' };
  if (kind === 0xa9) return { codec: 'dts' };
  const specific = descriptor(esds, config.at + 13);
  const description = esds.slice(specific.at, specific.at + specific.size);
  return { codec: `mp4a.40.${description[0] >> 3}`, description };
}

function mp4Track(blob, mdia) {
  const mdhd = child(mdia, 'mdhd');
  const stbl = child(mdia, 'minf', 'stbl');
  if (!mdhd || !stbl) return null;
  const table = (type) => child(stbl, type);
  const timescale = view(mdhd).getUint32(mdhd[0] === 1 ? 20 : 12);
  const stsd = table('stsd'), stsz = table('stsz'), stsc = table('stsc'), stts = table('stts');
  const stco = table('stco'), co64 = table('co64');
  if (!stsd || !stsz || !stsc || !stts || !(stco || co64)) return null;

  const entry = boxes(stsd.subarray(8))[0];
  const e = view(entry.data);
  const count = view(stsz).getUint32(8);
  if (!count) return null; // fragmented files keep their samples elsewhere
  const fixed = view(stsz).getUint32(4);
  const size = (i) => fixed || view(stsz).getUint32(12 + i * 4);

  const chunkCount = view(stco || co64).getUint32(4);
  const chunkAt = (i) => (stco ? view(stco).getUint32(8 + i * 4) : Number(view(co64).getBigUint64(8 + i * 8)));
  const runs = [];
  for (let i = 0; i < view(stsc).getUint32(4); i++) runs.push([view(stsc).getUint32(8 + i * 12) - 1, view(stsc).getUint32(12 + i * 12)]);

  const offsets = new Float64Array(count), times = new Float64Array(count);
  for (let chunk = 0, sample = 0, run = 0; chunk < chunkCount && sample < count; chunk++) {
    if (run + 1 < runs.length && chunk >= runs[run + 1][0]) run++;
    let at = chunkAt(chunk);
    for (let k = 0; k < runs[run][1] && sample < count; k++, sample++) { offsets[sample] = at; at += size(sample); }
  }
  for (let i = 0, sample = 0, ticks = 0; i < view(stts).getUint32(4); i++) {
    const n = view(stts).getUint32(8 + i * 8), delta = view(stts).getUint32(12 + i * 8);
    for (let k = 0; k < n && sample < count; k++, sample++, ticks += delta) times[sample] = ticks / timescale;
  }

  return {
    ...mp4Codec(entry.type, entry.data),
    channels: e.getUint16(16),
    sampleRate: e.getUint32(24) >>> 16 || timescale,
    async *packets() {
      const read = reader(blob);
      for (let i = 0; i < count; i++) {
        yield { data: await read(offsets[i], size(i)), time: times[i], progress: (i + 1) / count };
      }
    },
  };
}

// ---------------------------------------------------------------- Matroska

const ID = { segment: 0x18538067, info: 0x1549a966, scale: 0x2ad7b1, tracks: 0x1654ae6b, entry: 0xae, cluster: 0x1f43b675, timecode: 0xe7, simple: 0xa3, group: 0xa0, block: 0xa1 };

// A window over the file, so that thousands of small reads stay fast.
function reader(blob) {
  let from = 0, data = new Uint8Array(0);
  return async (at, length) => {
    const to = Math.min(blob.size, at + length);
    if (at < from || to > from + data.length) {
      from = at;
      data = await bytes(blob, at, Math.max(to, at + (1 << 22)));
    }
    return data.subarray(at - from, to - from);
  };
}

// EBML variable-length integer. IDs keep their marker bit, sizes drop it.
function vint(u8, at, keepMarker = false) {
  const first = u8[at];
  if (!first) return null;
  const length = Math.clz32(first) - 23;
  let value = keepMarker ? first : first & (0xff >> length);
  let unknown = !keepMarker && value === 0xff >> length;
  for (let i = 1; i < length; i++) {
    value = value * 256 + u8[at + i];
    unknown = unknown && u8[at + i] === 0xff;
  }
  return { value, length, unknown };
}

function* elements(u8) {
  for (let at = 0; at < u8.length; ) {
    const id = vint(u8, at, true);
    const size = id && vint(u8, at + id.length);
    if (!size) return;
    const start = at + id.length + size.length;
    yield { id: id.value, data: u8.subarray(start, start + size.value) };
    at = start + size.value;
  }
}
const find = (u8, id) => u8 && [...elements(u8)].find((x) => x.id === id)?.data;
const uint = (u8) => u8.reduce((n, b) => n * 256 + b, 0);

const MKV_CODECS = { A_OPUS: 'opus', A_VORBIS: 'vorbis', 'A_MPEG/L3': 'mp3', A_FLAC: 'flac', A_AC3: 'ac-3', A_EAC3: 'ec-3', A_DTS: 'dts', A_TRUEHD: 'truehd' };

function mkvTrack(data) {
  if (uint(find(data, 0x83) || []) !== 2) return null;
  const id = String.fromCharCode(...(find(data, 0x86) || [])).replace(/\0+$/, '');
  const priv = find(data, 0x63a2)?.slice();
  const audio = find(data, 0xe1);
  const rate = audio && find(audio, 0xb5);
  const compression = find(find(find(data, 0x6d80), 0x6240), 0x5034);
  const codec = id.startsWith('A_AAC') ? `mp4a.40.${priv ? priv[0] >> 3 : 2}` : MKV_CODECS[id] || id;
  return {
    number: uint(find(data, 0xd7) || []),
    codec,
    description: ['mp3', 'ac-3', 'ec-3'].includes(codec) ? undefined : priv,
    sampleRate: rate ? (rate.length === 4 ? view(rate).getFloat32(0) : view(rate).getFloat64(0)) : 8000,
    channels: uint(find(audio || new Uint8Array(0), 0x9f) || [1]),
    // mkvmerge may strip a common prefix from every frame ("header stripping").
    prefix: compression ? (uint(find(compression, 0x4254) || []) === 3 ? find(compression, 0x4255)?.slice() : null) : undefined,
  };
}

// Splits a block into frames, undoing Xiph, EBML or fixed-size lacing.
export function frames(u8, flags) {
  const lacing = flags & 6;
  if (!lacing) return [u8];
  const count = u8[0] + 1;
  const sizes = [];
  let at = 1;
  if (lacing === 2) {
    for (let i = 0; i < count - 1; i++) {
      let n = 0;
      while (u8[at] === 255) { n += 255; at++; }
      sizes.push(n + u8[at++]);
    }
  } else if (lacing === 6) {
    let first = vint(u8, at);
    sizes.push(first.value);
    at += first.length;
    for (let i = 1; i < count - 1; i++) {
      const d = vint(u8, at);
      sizes.push(sizes[i - 1] + d.value - (2 ** (7 * d.length - 1) - 1));
      at += d.length;
    }
  } else {
    for (let i = 0; i < count - 1; i++) sizes.push((u8.length - 1) / count);
  }
  const out = [];
  for (const n of sizes) { out.push(u8.subarray(at, at + n)); at += n; }
  out.push(u8.subarray(at));
  return out;
}

async function openMkv(blob) {
  const read = reader(blob);
  const header = async (at) => {
    const h = await read(at, 16);
    const id = h.length && vint(h, 0, true);
    const size = id && vint(h, id.length);
    return size ? { id: id.value, start: at + id.length + size.length, size: size.unknown ? 0 : size.value } : null;
  };
  let scale = 1e6, track = null, first = 0;
  for (let at = 0; at < blob.size; ) {
    const el = await header(at);
    if (!el) break;
    if (el.id === ID.segment) { at = el.start; continue; }
    if (el.id === ID.cluster) { first = at; break; }
    if (el.id === ID.info) scale = uint(find(await read(el.start, el.size), ID.scale) || [15, 66, 64]);
    if (el.id === ID.tracks) {
      for (const entry of elements(await read(el.start, el.size))) track ||= entry.id === ID.entry && mkvTrack(entry.data);
    }
    at = el.start + el.size;
  }
  if (!track || !first) return null;
  if (track.prefix === null) return { ...track, codec: 'compressed' };

  return {
    ...track,
    async *packets() {
      let cluster = 0;
      for (let at = first; at < blob.size; ) {
        const el = await header(at);
        if (!el) break;
        // Enter containers instead of skipping them; this also copes with unknown sizes.
        if (el.id === ID.segment || el.id === ID.cluster || el.id === ID.group) { at = el.start; continue; }
        at = el.start + el.size;
        if (el.id === ID.timecode) cluster = uint(await read(el.start, el.size));
        if (el.id !== ID.simple && el.id !== ID.block) continue;
        const start = await read(el.start, 12);
        const number = vint(start, 0);
        if (!number || number.value !== track.number) continue;
        const block = await read(el.start, el.size);
        const skip = number.length;
        const time = ((cluster + view(block).getInt16(skip)) * scale) / 1e9;
        for (let data of frames(block.subarray(skip + 3), block[skip + 2])) {
          if (track.prefix) data = Uint8Array.from([...track.prefix, ...data]);
          yield { data: data.slice(), time, progress: at / blob.size };
        }
      }
    },
  };
}

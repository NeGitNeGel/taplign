import { ENCODINGS, decodeBytes, parseSubtitles, makeMapper, retime, formatTime, toSrt, toVtt } from './subs.js';
import { demoAudio, demoSubtitles } from './demo.js';
import { findSync, applySync, alignPieces, applyPieces, alignToReference } from './auto.js';
import { listen } from './listen.js';
import { t, translatePage } from './i18n.js';

const $ = (id) => document.getElementById(id);
const video = $('video');
const state = { job: null, source: [], media: null, ratio: 1, pieces: false, cues: [], timed: [], anchors: [], nudge: 0, bytes: null, name: 'subtitles', url: '', active: -1 };

const say = (key) => { $('message').textContent = key ? t(key) : ''; };
const clock = (ms) => formatTime(ms, '.').slice(0, -2);

function setMedia(blob) {
  state.job?.abort();
  state.media = blob;
  URL.revokeObjectURL(state.url);
  state.url = URL.createObjectURL(blob);
  video.src = state.url;
}

function setCues(cues) {
  state.source = state.cues = cues;
  state.ratio = 1;
  state.pieces = false;
  $('undo').hidden = true;
  state.anchors = [];
  state.nudge = 0;
  renderList();
  update();
}

function readSubtitle() {
  const { text, encoding } = decodeBytes(state.bytes, $('encoding').value);
  $('encoding').options[0].textContent = `${t('auto')}${$('encoding').value === 'auto' ? ` (${encoding})` : ''}`;
  return parseSubtitles(text);
}

// Shows on both sets of buttons which file is loaded.
function named(kind, name) {
  for (const el of document.querySelectorAll(`[data-name="${kind}"]`)) {
    el.textContent = name;
    el.removeAttribute('data-t');
    el.closest('.slot').classList.add('filled');
  }
}

async function load(files) {
  let problem = '';
  for (const file of files) {
    if (/\.(srt|vtt)$/i.test(file.name)) {
      state.bytes = new Uint8Array(await file.arrayBuffer());
      state.name = file.name.replace(/\.(srt|vtt)$/i, '');
      $('encoding').value = 'auto';
      const cues = readSubtitle();
      setCues(cues);
      if (cues.length) named('sub', file.name);
      else problem = 'noCues';
    } else {
      setMedia(file);
      named('video', file.name);
    }
  }
  if (!files.length) return;
  // Move on once both are there.
  const ready = Boolean(video.getAttribute('src')) && state.cues.length > 0;
  if (ready) show(true);
  $('startMessage').textContent = problem ? t(problem) : '';
  say(problem);
}

function show(working) {
  $('start').hidden = working;
  $('work').hidden = !working;
}

// Rows show the corrected time, so a tap visibly moves the whole list.
function renderList() {
  const rows = state.cues.map((cue, i) => {
    const li = document.createElement('li');
    const text = document.createElement('button');
    text.type = 'button';
    text.className = 'text';
    text.dataset.seek = i;
    text.append(document.createElement('time'), cue.text.replace(/<[^>]*>|\{[^}]*\}/g, ''));
    const now = document.createElement('button');
    now.type = 'button';
    now.dataset.now = i;
    now.textContent = t('now');
    li.append(text, now);
    return li;
  });
  $('cues').replaceChildren(...rows);
  filter();
}

function update() {
  const map = makeMapper(state.anchors);
  state.timed = state.cues.map((c) => {
    const start = map(c.start) + state.nudge;
    return { start, end: start + (c.end - c.start) * map.ratio };
  });
  const anchored = new Set(state.anchors.map((a) => a.index));
  [...$('cues').children].forEach((li, i) => {
    li.querySelector('time').textContent = clock(state.timed[i].start);
    li.classList.toggle('anchored', anchored.has(i));
  });
  $('anchors').replaceChildren(...state.anchors.map((a, i) => {
    const li = document.createElement('li');
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.remove = i;
    b.title = t('remove');
    b.textContent = `#${a.index + 1} → ${clock(a.to)} ✕`;
    li.append(b);
    return li;
  }));
  const first = state.cues[0];
  const shift = first ? (state.timed[0].start - state.source[0].start) / 1000 : 0;
  let amount = `${shift >= 0 ? '+' : ''}${shift.toFixed(2)}s`;
  if (state.pieces && state.timed.length) {
    const moved = state.timed.map((c, i) => (c.start - state.source[i].start) / 1000).sort((x, y) => x - y);
    amount = `${moved[0].toFixed(1)}s … ${moved[moved.length - 1].toFixed(1)}s`;
  }
  $('stats').textContent = `${t('shift')} ${amount}` + (state.pieces ? '' : ` · ${t('speed')} ×${(map.speed / state.ratio).toFixed(4)}`);
  if (map.uneven) say('uneven');
  else if ($('message').textContent === t('uneven')) say('');
  $('saveSrt').disabled = $('saveVtt').disabled = !state.cues.length;
  paint();
}

function paint() {
  const ms = video.currentTime * 1000;
  const active = state.timed.findIndex((c) => ms >= c.start && ms < c.end);
  const rows = $('cues').children;
  rows[state.active]?.classList.remove('active');
  rows[active]?.classList.add('active');
  state.active = active;
  $('overlay').textContent = active < 0 ? '' : state.cues[active].text.replace(/<[^>]*>|\{[^}]*\}/g, '');
}

function tap(index) {
  const to = video.currentTime * 1000 - state.nudge;
  // Two lines cannot both start at the same moment: the newest tap wins.
  state.anchors = state.anchors.filter((a) => a.index !== index && Math.abs(a.to - to) > 2000);
  state.anchors.push({ index, from: state.cues[index].start, to });
  state.anchors.sort((a, b) => a.from - b.from);
  update();
}

function save(ext, write) {
  const out = retime(state.cues, state.anchors, state.nudge);
  const url = URL.createObjectURL(new Blob([write(out)], { type: 'text/plain;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `${state.name}.synced.${ext}`;
  say('saved');
  $('message').textContent += ` ${out.length}/${state.cues.length}`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function useCues(cues, ratio, pieces = false) {
  state.cues = cues;
  state.ratio = ratio;
  state.pieces = pieces;
  state.anchors = [];
  state.nudge = 0;
  $('undo').hidden = false;
  update();
}

// Aligns to a subtitle that is known to fit the film: no listening needed.
async function useReference(file) {
  if (!state.source.length) return say('needBoth');
  say('matching');
  const reference = parseSubtitles(decodeBytes(new Uint8Array(await file.arrayBuffer())).text);
  if (!reference.length) return say('noCues');
  await new Promise((resolve) => setTimeout(resolve, 30));
  const result = alignToReference(state.source, reference);
  useCues(result.cues, 1, true);
  say(result.matched >= 0.5 ? 'referenced' : 'weakReference');
  $('message').textContent += ` %${Math.round(result.matched * 100)}`;
}

async function autoSync() {
  if (state.job) return state.job.abort();
  const { media, source } = state;
  if (!media || !source.length) return say('needBoth');
  const job = (state.job = new AbortController());
  $('auto').textContent = t('cancel');
  say('working');
  try {
    const onProgress = (p) => { $('message').textContent = `${t('working')} %${Math.round(p * 100)}`; };
    const activity = await listen(media, { onProgress, signal: job.signal });
    // The user may have cancelled or loaded another file while we listened.
    if (job.signal.aborted || media !== state.media || source !== state.source) return say('');
    say('matching');
    await new Promise((resolve) => setTimeout(resolve, 30));
    const found = findSync(source, activity);
    if (found.confident) {
      useCues(applySync(source, found), found.ratio);
      // Tell people when nothing moved, so it does not look like a failure.
      say(Math.abs(found.shift) <= 200 && found.ratio === 1 ? 'alreadyFits' : 'synced');
    } else if (found.score > 0.12) {
      // Probably made for another release: let the offset vary along the film.
      const scaled = applySync(source, { shift: 0, ratio: found.ratio });
      useCues(applyPieces(source, alignPieces(scaled, activity, found.shift), found.ratio), found.ratio, true);
      say('approximate');
    } else {
      say('unsure');
    }
  } catch (error) {
    console.warn(error);
    say(error.reason === 'codec' ? 'badCodec' : error.reason === 'size' ? 'tooBig' : 'noAudio');
    if (error.codec) $('message').textContent += ` (${error.codec})`;
  } finally {
    state.job = null;
    $('auto').textContent = t('auto_');
  }
}

function filter() {
  const q = $('search').value.toLocaleLowerCase();
  [...$('cues').children].forEach((li, i) => { li.hidden = !state.cues[i].text.toLocaleLowerCase().includes(q); });
}

translatePage();
$('search').placeholder = t('search');
$('search').setAttribute('aria-label', t('search'));
$('encoding').append(new Option(t('auto'), 'auto'), ...ENCODINGS.map((e) => new Option(e, e)));

for (const id of ['videoFile', 'subFile', 'videoFile2', 'subFile2']) {
  $(id).addEventListener('change', (e) => { load([...e.target.files]); e.target.value = ''; });
}
for (const slot of document.querySelectorAll('.slot')) {
  slot.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); slot.querySelector('input').click(); }
  });
}
addEventListener('dragover', (e) => { e.preventDefault(); document.body.classList.add('dragging'); });
addEventListener('dragleave', (e) => { if (!e.relatedTarget) document.body.classList.remove('dragging'); });
addEventListener('drop', (e) => { e.preventDefault(); document.body.classList.remove('dragging'); load([...e.dataTransfer.files]); });

$('demo').addEventListener('click', () => {
  state.name = 'demo';
  state.bytes = new TextEncoder().encode(toSrt(demoSubtitles()));
  $('encoding').value = 'auto';
  setMedia(demoAudio());
  named('video', 'demo.wav');
  named('sub', 'demo.srt');
  setCues(readSubtitle());
  show(true);
  say('demoNote');
});

$('cues').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.now) tap(+b.dataset.now);
  else video.currentTime = Math.max(0, state.timed[+b.dataset.seek].start / 1000 - 1);
});
$('anchors').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (b) { state.anchors.splice(+b.dataset.remove, 1); update(); }
});
$('nudges').addEventListener('click', (e) => {
  const step = e.target.dataset.nudge;
  if (step) { state.nudge += +step; update(); }
});
$('encoding').addEventListener('change', () => {
  if (!state.bytes) return;
  const cues = readSubtitle();
  const keep = cues.length === state.cues.length;
  state.source = state.cues = cues;
  state.ratio = 1;
  $('undo').hidden = true;
  if (!keep) state.anchors = [];
  renderList();
  update();
});
$('search').addEventListener('input', filter);
$('auto').addEventListener('click', autoSync);
$('reference').addEventListener('change', (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (file) useReference(file);
});
$('undo').addEventListener('click', () => {
  state.cues = state.source;
  state.ratio = 1;
  state.pieces = false;
  state.anchors = [];
  state.nudge = 0;
  $('undo').hidden = true;
  update();
  say('');
});
$('saveSrt').addEventListener('click', () => save('srt', toSrt));
$('saveVtt').addEventListener('click', () => save('vtt', toVtt));
$('reset').addEventListener('click', () => location.reload());
video.addEventListener('timeupdate', paint);
video.addEventListener('seeked', paint);
video.addEventListener('error', () => { if (video.getAttribute('src')) say('badVideo'); });
video.addEventListener('loadedmetadata', () => { if (state.cues.length && $('message').textContent === t('needVideo')) say(''); });

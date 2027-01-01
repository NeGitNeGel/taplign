const TR = {
  title: 'Altyazı kaymış mı? Duyduğun repliğe dokun.',
  lead: 'Videonu ve altyazı dosyanı bırak. Hiçbir şey yüklenmez.',
  drop: 'Dosyaları buraya bırak ya da seçmek için tıkla',
  dropHint: 'Video veya ses + .srt / .vtt',
  demo: 'Örneği dene',
  step1: 'Başlara yakın bir repliği duyana kadar oynat.',
  step2: 'Replik başladığı anda o satırda “Şimdi”ye bas.',
  step3: 'Sona yakın bir replikte tekrarla. Giderek artan kayma da düzelir.',
  nudge: 'İnce ayar', saveSrt: '.srt indir', reset: 'Baştan başla',
  encoding: 'Harfler bozuk mu? Kodlama', add: 'Başka dosya ekle',
  search: 'Satırlarda ara', now: 'Şimdi', auto: 'Otomatik',
  shift: 'Kaydırma', speed: 'Hız',
  uneven: 'Dokunuşlar birbiriyle uyuşmuyor. Birini silip tekrar dene (arada sahne kesiği yoksa).',
  needSub: 'Şimdi altyazı dosyasını (.srt veya .vtt) ekle.',
  needVideo: 'Şimdi video ya da ses dosyasını ekle.',
  badVideo: 'Tarayıcı bu videoyu oynatamıyor. MP4 veya WebM dene. İnce ayar ve indirme yine çalışır.',
  noCues: 'Bu dosyada altyazı satırı bulunamadı.',
  demoNote: 'Örnek: her bip bir satırın yeridir. Bipi duyunca o satırda “Şimdi”ye bas.',
  remove: 'Sil',
};
const EN = {
  search: 'Search lines', now: 'Now', auto: 'Automatic', shift: 'Shift', speed: 'Speed',
  uneven: 'Your taps disagree. Remove one and try again (unless the video has a cut).',
  needSub: 'Now add the subtitle file (.srt or .vtt).',
  needVideo: 'Now add the video or audio file.',
  badVideo: 'Your browser cannot play this video. Try MP4 or WebM. Fine tuning and download still work.',
  noCues: 'No subtitle lines found in this file.',
  demoNote: 'Demo: each beep is where a line belongs. When you hear one, press “Now” on its line.',
  remove: 'Remove',
};

const lang = new URLSearchParams(location.search).get('lang') || navigator.language || '';
export const turkish = lang.toLowerCase().startsWith('tr');
export const t = (key) => (turkish ? TR[key] : EN[key]) ?? key;

export function translatePage() {
  if (!turkish) return;
  document.documentElement.lang = 'tr';
  for (const el of document.querySelectorAll('[data-t]')) el.textContent = TR[el.dataset.t];
}

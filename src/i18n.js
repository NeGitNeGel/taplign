const TR = {
  reference: 'Ya da filme oturan bir altyazıya göre eşle (dili fark etmez)',
  approximate: 'Bu altyazı filmin başka bir sürümü için görünüyor; satırlar tek tek yerleştirildi. Çoğu oturur, hepsi değil (özellikle açılışı kontrol et). Çok daha doğru sonuç için filme oturan bir altyazı ekle (dili fark etmez); yoksa README’deki betikle filmden üretebilirsin.',
  referenced: 'Referansa göre eşlendi. Birebir eşleşen satır oranı:', weakReference: 'Çok az satır eşleşti. Referansın bu filme oturduğunu kontrol et:',
  title: 'Altyazı kaymış mı? Tek tıkla düzelt.',
  lead: 'Videonu ve altyazı dosyanı bırak. taplign konuşmaları dinleyip satırları yerine taşır. Hiçbir şey yüklenmez.',
  auto_: '⚡ Otomatik eşle', force: 'Yine de uygula', undo: 'Geri al', manual: 'Ya da elle yap:',
  working: 'Ses dinleniyor…', synced: 'Otomatik eşlendi. Birkaç satırı oynatıp kontrol et.',
  unsure: 'Emin değilim. Bu altyazı büyük olasılıkla filmin başka bir sürümü için; aynı sürüm adını taşıyan (BluRay, WEB vb.) başka bir altyazı dene. Ya da aşağıdan elle eşle.',
  alreadyFits: 'Bu altyazı zaten filme oturuyor, kaydırmaya gerek yok. Olduğu gibi kullanabilirsin.',
  noAudio: 'Bu dosyanın sesi okunamadı. MP4 ya da MKV dene, ya da elle eşle.',
  badCodec: 'Tarayıcın bu ses biçimini çözemiyor. Sesi AAC’ye çevirip tekrar dene (README’de komut var) ya da elle eşle.',
  tooBig: 'Bu biçim yalnızca 600 MB’a kadar okunabiliyor. MP4 ya da MKV kullan.',
  cancel: 'Durdur', matching: 'Satırlar eşleştiriliyor…', saved: 'İndirildi. Satır sayısı:',
  needBoth: 'Önce hem video/ses hem altyazı dosyasını ekle.',
  addVideo: 'Video ekle', videoHint: 'Video ya da ses dosyası',
  addSub: 'Altyazı ekle', subHint: '.srt ya da .vtt dosyası',
  dropHint: 'İki dosyayı sayfaya sürükleyip de bırakabilirsin.',
  demo: 'Örneği dene',
  step1: 'Başlara yakın bir repliği duyana kadar oynat.',
  step2: 'Replik başladığı anda o satırda “Şimdi”ye bas.',
  step3: 'Sona yakın bir replikte tekrarla. Giderek artan kayma da düzelir.',
  nudge: 'İnce ayar', saveSrt: '.srt indir', reset: 'Baştan başla',
  encoding: 'Harfler bozuk mu? Kodlama',
  search: 'Satırlarda ara', now: 'Şimdi', auto: 'Otomatik',
  shift: 'Kaydırma', speed: 'Hız',
  uneven: 'Dokunuşlar birbiriyle uyuşmuyor. Birini silip tekrar dene (arada sahne kesiği yoksa).',
  needSub: 'Şimdi altyazı dosyasını (.srt veya .vtt) ekle.',
  needVideo: 'Şimdi video ya da ses dosyasını ekle.',
  badVideo: 'Tarayıcı bu videoyu oynatamıyor. MP4 veya WebM dene. İnce ayar ve indirme yine çalışır.',
  noCues: 'Bu dosyada altyazı satırı bulunamadı.',
  demoNote: 'Örnek: her ses bir satırın yeridir ve altyazı bilerek kaydırıldı. “Otomatik eşle”ye bas.',
  remove: 'Sil',
};
const EN = {
  approximate: 'This subtitle seems made for another release, so each line was placed on its own. Expect most lines to fit, not all (check the opening). For a much better result, add a subtitle that already fits (any language), or make one from the film with the script in the README.',
  referenced: 'Matched to the reference. Lines matched exactly:', weakReference: 'Only a few lines matched. Check that the reference fits this film:',
  working: 'Listening to the audio…', synced: 'Synced automatically. Play a few lines to check.',
  unsure: 'I am not sure. This subtitle is probably for a different release of the film; try one that names the same release (BluRay, WEB and so on), or sync by hand below.',
  alreadyFits: 'This subtitle already fits the film, so nothing needed to move. You can use it as it is.',
  noAudio: 'Could not read the audio of this file. Try MP4 or MKV, or sync by hand.',
  badCodec: 'Your browser cannot decode this audio format. Convert the audio to AAC (command in the README) or sync by hand.',
  tooBig: 'This format can only be read up to 600 MB. Use MP4 or MKV.',
  cancel: 'Stop', matching: 'Matching the lines…', saved: 'Downloaded. Lines:',
  auto_: '⚡ Sync automatically',
  needBoth: 'Add both the video or audio and the subtitle file first.',
  search: 'Search lines', now: 'Now', auto: 'Automatic', shift: 'Shift', speed: 'Speed',
  uneven: 'Your taps disagree. Remove one and try again (unless the video has a cut).',
  needSub: 'Now add the subtitle file (.srt or .vtt).',
  needVideo: 'Now add the video or audio file.',
  badVideo: 'Your browser cannot play this video. Try MP4 or WebM. Fine tuning and download still work.',
  noCues: 'No subtitle lines found in this file.',
  demoNote: 'Demo: each tone is where a line belongs, and the subtitle is off on purpose. Press “Sync automatically”.',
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

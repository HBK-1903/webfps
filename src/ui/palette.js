/**
 * SIFIR NOKTA — renk paleti.
 *
 * Her renk bir PANTONE referansıdır. Ekran değerleri Pantone'un yayımladığı
 * sRGB karşılıklarıdır; Pantone renkleri fiziksel mürekkep/kumaş için
 * tanımlandığı için bunlar yaklaşıklıktır, baskı eşleşmesi değildir.
 *
 * Palet keyfi seçilmedi. Her karar aşağıdaki üç ölçümle verildi ve değerler
 * `tools/palette-check.mjs` tarafından denetlenir:
 *
 *   1. WCAG 2.1 kontrast oranı (metin okunabilirliği),
 *   2. Brettel/Viénot renk körlüğü benzetimi altında ayrışma
 *      (deuteranopi + protanopi; takım renkleri birbirine karışmamalı),
 *   3. yüzey albedosunun algılanan parlaklığı (sahne kararmamalı).
 *
 * Neden takım renkleri mavi ve kırmızı: ikisi de koyu zeminde yüksek kontrast
 * veriyor, aralarındaki parlaklık farkı 1.92:1 ve renk körlüğü benzetiminde
 * ayrışma 0.61/0.68 — ölçülen çiftler içinde en iyisi. Sarı + kahve (Pantone
 * 2025 "Subtle Contrasts" paleti) parlaklıkta neredeyse eşitti (1.07:1) ve
 * deuteranopide birbirine yaklaşıyordu; iki takımı ayırt edememek sahada
 * oynanışı bozar.
 */

export const PANTONE = {
  // ── zemin ve yüzeyler ────────────────────────────────────────────────────
  // 539 C en koyu katman: menü arka planı ve sahne ufku.
  ink: '#00263A', // PANTONE 539 C
  // 532 C panel zemini. 539 C'den bir tık açık; panel sınırı okunsun diye.
  slate: '#1C1F2A', // PANTONE 532 C
  // 18-4417 Tapestry: çizgi ve ikincil metin tonu.
  tapestry: '#436573', // PANTONE 18-4417 TCX

  // ── metin ────────────────────────────────────────────────────────────────
  // 11-0604 Gardenia. Koyu zeminde 12.96:1, AAA.
  text: '#F1E8DF', // PANTONE 11-0604 TCX
  // 17-0610 Laurel Oak. 4.67:1 — AA'yı geçen en sönük ton, o yüzden ikincil
  // metin bu. Daha koyu bir gri seçmek okunabilirliği bozardı.
  dim: '#918C7E', // PANTONE 17-0610 TCX

  // ── vurgu ve durum ───────────────────────────────────────────────────────
  // 15-4825 Blue Curacao. Arayüz vurgusu ve A takımı.
  accent: '#32BECC', // PANTONE 15-4825 TCX
  // 17-1564 Fiesta. Tehlike/uyarı. Koyu zeminde 3.64:1 — büyük metin için AA.
  // 18-1664 Fiery Red (2.89:1) reddedildi: metin olarak AA'yı geçmiyordu.
  danger: '#DD4132', // PANTONE 17-1564 TCX
  // 14-0952 Spicy Mustard. Uyarı (düşük mermi). 7.52:1.
  warn: '#D8AE48', // PANTONE 14-0952 TCX
  // 16-6340 Classic Green. Sağlık çubuğu. 5.13:1.
  health: '#39A845', // PANTONE 16-6340 TCX

  // ── takımlar ─────────────────────────────────────────────────────────────
  teamA: '#32BECC', // PANTONE 15-4825 TCX (Blue Curacao)
  teamB: '#DD4132', // PANTONE 17-1564 TCX (Fiesta)
};

/**
 * Sahne albedoları.
 *
 * Bunlar Pantone renklerinin doğrudan kopyası DEĞİL. Sebebi ölçümle sabit:
 * 425563 duvarı (Pantone 7545 C) doğrudan kullanıldığında algılanan parlaklık
 * 112/255'ten 83/255'e düşüyordu; repoda bu tam olarak bir kez yaşanmış bir
 * hata ("duvarlar siyah görünüyordu", scene.js'teki uzun not). Bu yüzden her
 * yüzey Pantone tonunu koruyup parlaklığı eski değerde sabitlenerek üretildi —
 * sapma en fazla 1/255. Üretim betiği: tools/palette-check.mjs.
 */
export const SURFACE = {
  boundary: 0x354d61, // 539 C / 7546 C tonu, eski parlaklıkta
  wall: 0x5b7486, // 7545 C tonu, eski parlaklıkta
  cover: 0x69859a, // 7545 C tonu, eski parlaklıkta
  crate: 0x8c877a, // 17-0610 Laurel Oak tonu, eski parlaklıkta
  pillar: 0x658094, // 7545 C tonu, eski parlaklıkta
  center: 0x46647d, // 539 C / 7546 C tonu, eski parlaklıkta
  tower: 0x425a68, // 7546 C / 445 C tonu, eski parlaklıkta
};

/**
 * Şerit (lane) renkleri. Kuzey/güney zıt uçlarda, orta nötr.
 *
 * Bunlar SURFACE gibi parlaklığı sabitlenmiş tonlar DEĞİL: şeritler zemine
 * 0.16 opaklıkta karışıyor, dolayısıyla albedo parlaklığı burada anlamlı bir
 * ölçüt değil. Önemsenen şey zemin üstündeki katkı; ölçüldüğünde görünür
 * katkı eskisinden biraz daha belirgin (zemine göre kontrast 1.11–1.15 →
 * 1.17–1.23). Alanın çoğu zemine yakın kaldığı için bu artış bilinçli: şerit
 * zeminden ayrışmalı, ama zemini boyamamalı.
 */
export const LANE = {
  north: 0xa8885a, // sıcak, Spicy Mustard yönünde
  mid: 0x8a9466, // nötr, Laurel Oak yönünde
  south: 0x4f8199, // soğuk, Blue Curacao yönünde
};

/** `0xRRGGBB` → `#rrggbb`, CSS ve canvas için. */
export function toCss(value) {
  return `#${value.toString(16).padStart(6, '0')}`;
}

# QA RAPORU — SIFIR NOKTA

Üretim: `node tools/qa.mjs` · 2026-12-02 05:37 UTC

| Geçti | Uyarı | Hata |
|---|---|---|
| 35 | 0 | 0 |

> Bu rapor otomatik üretilir. Core senaryoları renderer olmadan maç mantığını,
> uygulama senaryoları ise gerçek `src/main.js` kabuğunu jsdom içinde sürer.


## maç/easy

| Durum | Senaryo | Ölçüm |
|---|---|---|
| ✅ PASS | tamamlanma | 4/4 maç bitti · skorlar 3-1, 1-3, 3-1, 2-3 |
| ✅ PASS | raund süresi | ort 47.0 s · en uzun 80.0 s |
| ✅ PASS | tıkanma oranı | 2/17 raund süre limitiyle karara bağlandı |

## maç/normal

| Durum | Senaryo | Ölçüm |
|---|---|---|
| ✅ PASS | tamamlanma | 4/4 maç bitti · skorlar 2-3, 2-3, 3-2, 3-2 |
| ✅ PASS | raund süresi | ort 32.9 s · en uzun 76.1 s |
| ✅ PASS | tıkanma oranı | 0/20 raund süre limitiyle karara bağlandı |

## maç/hard

| Durum | Senaryo | Ölçüm |
|---|---|---|
| ✅ PASS | tamamlanma | 4/4 maç bitti · skorlar 2-3, 1-3, 0-3, 0-3 |
| ✅ PASS | raund süresi | ort 29.1 s · en uzun 48.4 s |
| ✅ PASS | tıkanma oranı | 0/15 raund süre limitiyle karara bağlandı |

## zorluk

| Durum | Senaryo | Ölçüm |
|---|---|---|
| ✅ PASS | bot isabet oranı | kolay 28% (275/973) · normal 23% (151/663) · zor 29% (156/536) |
| ✅ PASS | ayrışma | hasar/bot-dk kolay 229 · normal 283 · zor 356 (+55%) |
| ✅ PASS | hata payı | zor botlar da kaçırıyor (LOS ve nişan hatası korunuyor) |
| ✅ PASS | canlı geçiş | tüm botlar yeni profile geçti |
| ✅ PASS | hasar sabitliği | maks can 100/100 (zorluk hasarı değiştirmiyor) |

## raund

| Durum | Senaryo | Ölçüm |
|---|---|---|
| ✅ PASS | canlı oyuncu sayısı | 10/10 (yeniden doğma yok) |
| ✅ PASS | yeniden doğma | canlı 10 → 9, ölüm 0 → 1 |
| ✅ PASS | çift ölüm | oyuncu başına en fazla 1 ölüm/raund |

## duraklatma

| Durum | Senaryo | Ölçüm |
|---|---|---|
| ✅ PASS | donma | 3 s boyunca hiçbir aktör hareket etmedi / hasar almadı |
| ✅ PASS | devam | sayaç devam etti |
| ✅ PASS | Esc | oyun durakladı |
| ✅ PASS | HUD sabit | duraklamada HUD değişmedi |

## akış

| Durum | Senaryo | Ölçüm |
|---|---|---|
| ✅ PASS | ana menü | açılışta menü görünür |
| ✅ PASS | ayarlar | menüden açılıyor |
| ✅ PASS | ayarlar dönüş | menüye dönüldü |
| ✅ PASS | kontroller | liste görünür |
| ✅ PASS | zorluk ekranı | görünür |
| ✅ PASS | maç başlangıcı | HUD açıldı, oyun nesnesi var |

## maç

| Durum | Senaryo | Ölçüm |
|---|---|---|
| ✅ PASS | geri sayım kilidi | geri sayımda ateş/hasar yok |
| ✅ PASS | ateş | 25 atış yapıldı |
| ✅ PASS | hareket | oyuncu spawn'dan 19.2 m uzaklaştı |
| ✅ PASS | maç sonu | skor 3-0 |

## HUD

| Durum | Senaryo | Ölçüm |
|---|---|---|
| ✅ PASS | can göstergesi | 100 = 100 |
| ✅ PASS | zırh göstergesi | 50 |

## konsol

| Durum | Senaryo | Ölçüm |
|---|---|---|
| ✅ PASS | çalışma zamanı hatası | yok |

## bellek

| Durum | Senaryo | Ölçüm |
|---|---|---|
| ✅ PASS | renderer örneği | 1 WebGLRenderer oluşturuldu (1 beklenir) |

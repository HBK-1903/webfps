# Test presetleri

`npm test` her şeyi çalıştırır ve ~35 saniye sürer. Her değişiklik için o kadar
beklemek gereksiz: aşağıdaki presetler, dokunduğun dosyaya göre **hangi testlerin
gerçekten bir şey söyleyeceğini** seçer.

Ölçüm: bütün testlerin toplamı ~33 s; en ağır ikisi `ai.test.js` (11 s) ve
`maps.test.js` (8 s). Presetler bu ikisini ayırır.

## Presetler

| Komut | Süre | Ne çalışır | Ne zaman |
|---|---|---|---|
| `npm run check` | ~3 s | ESLint + palet denetimi | Her değişiklikten sonra. Sözdizimi ve renk sözleşmesi |
| `npm run check:ai` | ~12 s | `ai.test.js`, `aim.test.js` | `src/core/bot.js`, `player.js`, `cover.js`, `combat.js` |
| `npm run check:map` | ~10 s | `map-audit.mjs` + `maps.test.js`, `nav.test.js` | `src/core/map.js`, `src/core/maps/**`, `navgrid.js`, `cover.js` |
| `npm run check:feel` | ~1 s | `weapons.js`, `aim.js`, `render-math.js`, `damage.js` testleri | `weapon.js`, `config.js` silah sayıları, `render/*.js` |
| `npm run check:ui` | ~2 s | `ui`, `crosshair`, `tacticalmap` testleri | `src/ui/**`, `src/main.js`, `index.html` |
| `npm run check:fast` | ~18 s | `check` + AI/feel/nav/match/integration | Commit öncesi. Tarayıcı ve görsel test yok |
| `npm run check:full` | ~20 dk | `verify` + `qa` + `visual` | **Sadece PR açmadan önce** |

## Hangi değişiklik hangi preseti ister

| Değiştirdiğin şey | Preset |
|---|---|
| Bot algısı, nişan, siper, devriye | `check:ai` |
| Harita geometrisi, spawn, rota | `check:map` (`node tools/map-audit.mjs --svg screenshots` tepeden şema üretir) |
| Silah sayıları, recoil, hasar | `check:feel` |
| HUD, menü, ayarlar, palet | `check` + `check:ui` |
| Render katmanı (sahne, viewmodel, fx) | `check:feel` |
| Birden fazlası | `check:fast` |

## Neden `check:full` bu kadar uzun

`check:full` üç ağır adımı da çalıştırır ve bunlar gerçek bir tarayıcı ister:

- `npm run verify` — lint + 357 test + a11y (axe-core, jsdom) + üretim build'i
- `npm run qa` — 35 kontrol, gerçek WebGL bağlamı ile
- `npm run visual` — 41 adımlık oynanış, ekran görüntüleri

Sandbox'ta `visual` ~2 FPS'lik SwiftShader ile çalıştığı için süre gerçek
donanımdan çok daha uzun. Bu sayı oyunun performansı değil.

## Kural

Bir preset kırmızıysa **sonraki adıma geçme**. `check:fast` yeşilse commit
edebilirsin; `check:full` sadece PR öncesi.

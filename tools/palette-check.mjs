// Palet denetimi: her iddiayı ölçer, hiçbirini varsaymaz.
//
// Palet kararları üç ölçüte dayanıyordu; bu betik onları yeniden hesaplar ve
// eşiklerin altına düşen bir şey olursa sıfırdan farklı kodla çıkar. Tema
// değiştiğinde yorumdaki sayıların sessizce yanlışa dönmesini engeller.
//
//   node tools/palette-check.mjs

import { PANTONE, SURFACE, LANE } from '../src/ui/palette.js';

const toRgb = (h) => {
  const s = h.replace('#', '');
  return [0, 2, 4].map((i) => parseInt(s.slice(i, i + 2), 16) / 255);
};
const toLinear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const relLum = (h) => {
  const [r, g, b] = toRgb(h).map(toLinear);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => {
  const [hi, lo] = [relLum(a), relLum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

// ── renk körlüğü benzetimi (Viénot/Brettel, lineer RGB'de LMS düzlemi) ─────
const toLMS = ([r, g, b]) => [
  0.05059983 * r + 0.08585369 * g + 0.0095242 * b,
  0.01893033 * r + 0.08984782 * g + 0.00845 * b,
  0.00561065 * b,
];
const fromLMS = ([l, m, s]) => [
  32.6855708 * l - 24.9711892 * m + 0.6812553 * s,
  -10.770217 * l + 23.108269 * m - 1.3663529 * s,
  177.760088 * s,
];
const clamp01 = (c) => Math.max(0, Math.min(1, c));
const gamma = (c) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);

function simulate(hex, type) {
  const [l0, m0, s0] = toLMS(toRgb(hex).map(toLinear));
  let l = l0;
  let m = m0;
  let s = s0;
  if (type === 'deuteranopia') m = 0.9513092 * l + 0.04866992 * s;
  if (type === 'protanopia') l = 1.05118294 * m - 0.05116099 * s;
  const rgb = fromLMS([l, m, s]).map((c) => Math.round(gamma(clamp01(c)) * 255));
  return rgb;
}

// Simüle edilmiş iki rengin sRGB uzayındaki uzaklığı (0–441, normalize 0–1.73)
const separation = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) / 255;

const failures = [];
const check = (ok, label, detail) => {
  console.log(`${ok ? '  ✓' : '  ✗'} ${label}${detail ? ` — ${detail}` : ''}`);
  if (!ok) failures.push(label);
};

const BG = PANTONE.ink;
const PANEL = PANTONE.slate;

console.log('\nPalet denetimi — PANTONE referanslı tema\n');

// ── 1. Metin kontrastı ────────────────────────────────────────────────────
// AA normal metin 4.5, büyük metin 3.0. Bir renk metin olarak kullanılıyorsa
// en az AA'yı geçmek zorunda; aksi halde "renk güzel" olması bir şey demiyor.
console.log('1) WCAG 2.1 kontrast (AA: normal metin 4.5, büyük metin 3.0)');
const TEXT_MIN = 4.5;
const LARGE_MIN = 3.0;
const textRoles = ['text', 'dim', 'accent', 'warn', 'health'];
for (const key of textRoles) {
  const r = contrast(PANTONE[key], BG);
  check(r >= TEXT_MIN, `${key} (${PANTONE[key]}) zemin`, `${r.toFixed(2)}:1`);
}
for (const [key, min] of [
  ['danger', LARGE_MIN],
  ['teamB', LARGE_MIN],
]) {
  const r = contrast(PANTONE[key], BG);
  check(r >= min, `${key} (${PANTONE[key]}) zemin — büyük metin`, `${r.toFixed(2)}:1`);
}
for (const key of ['text', 'accent', 'warn']) {
  const r = contrast(PANTONE[key], PANEL);
  check(r >= TEXT_MIN, `${key} panel`, `${r.toFixed(2)}:1`);
}

// ── 2. Takım renkleri ayrışması ───────────────────────────────────────────
// Sahada iki takımı ayırt edememek estetik bir sorun değil, oynanış hatası.
// Ölçüt: parlaklık farkı VE renk körlüğü benzetimi altında ayrışma birlikte.
console.log('\n2) Takım renkleri ayrışması');
const pairLum = contrast(PANTONE.teamA, PANTONE.teamB);
check(pairLum >= 1.7, 'parlaklık farkı', `${pairLum.toFixed(2)}:1 (eski tema 1.04, sarı+kahve 1.07)`);
for (const type of ['deuteranopia', 'protanopia']) {
  const sep = separation(simulate(PANTONE.teamA, type), simulate(PANTONE.teamB, type));
  check(sep >= 0.5, `${type} altında ayrışma`, sep.toFixed(3));
}

// ── 3. Sahne parlaklığı ───────────────────────────────────────────────────
// Repoda bir kez "duvarlar siyah görünüyordu" hatası yaşandı ve düzeltmesi
// scene.js'te uzun bir notla korunuyor. Yeni albedo o düzeltmeyi bozmamalı:
// algılanan parlaklık eski değerin ±3/255 bandında kalmalı.
console.log('\n3) Sahne albedosu — eski parlaklık korunuyor mu');
const perceived = (v) => Math.round(relLum(`#${v.toString(16).padStart(6, '0')}`) ** (1 / 2.2) * 255);
const REFERENCE = {
  boundary: 76,
  wall: 112,
  cover: 128,
  crate: 134,
  pillar: 124,
  center: 97,
  tower: 88,
};
for (const [key, expected] of Object.entries(REFERENCE)) {
  const got = perceived(SURFACE[key]);
  check(Math.abs(got - expected) <= 3, `${key}`, `${got}/255 (hedef ${expected})`);
}

// ── 4. Panel / zemin ayrımı ───────────────────────────────────────────────
// Kullanıcı panelin nerede başladığını görebilmeli; iki koyu ton üst üste
// binince ekran tek bir kutuya dönüşüyor.
console.log('\n4) Panel ile zemin ayrımı');
const panelSep = contrast(PANEL, BG);
check(panelSep >= 1.04, 'panel/zemin', `${panelSep.toFixed(3)}:1`);

// ── 5. Şerit katkısı ─────────────────────────────────────────────────────
// Şeritler zemine 0.16 opaklıkta karışıyor; albedo parlaklığı değil, zemin
// üstündeki görünür katkı önemli. Çok zayıf olursa şerit kaybolur, çok güçlü
// olursa zemini boyar ve haritayı kirletir.
console.log('\n5) Şerit katkısı (zemin üstünde, 0.16 opaklık)');
const FLOOR = 0x2c3d46;
const rgbOf = (v) => [16, 8, 0].map((sh) => (v >> sh) & 0xff);
const mixOver = (v, a) => rgbOf(v).map((c, i) => c * a + rgbOf(FLOOR)[i] * (1 - a));
const lumRgb = (rgb) =>
  0.2126 * toLinear(rgb[0] / 255) + 0.7152 * toLinear(rgb[1] / 255) + 0.0722 * toLinear(rgb[2] / 255);
const ratioRgb = (a, b) => {
  const [hi, lo] = [lumRgb(a), lumRgb(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
for (const key of ['north', 'mid', 'south']) {
  const r = ratioRgb(mixOver(LANE[key], 0.16), rgbOf(FLOOR));
  check(r >= 1.15, `şerit ${key} zemine karşı`, `${r.toFixed(3)}:1`);
}

console.log(
  failures.length === 0
    ? '\nSonuç: tüm palet iddiaları tuttu.\n'
    : `\nSonuç: ${failures.length} iddia tutmadı: ${failures.join(', ')}\n`,
);
process.exit(failures.length === 0 ? 0 : 1);

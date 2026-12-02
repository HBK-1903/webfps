// Şerit kapsaması: her rotanın *üzerinde* yürürken en yakın siper ne kadar uzak?
//
//   node tools/lane-audit.mjs
//
// `map-audit.mjs` siper sayısını z bantlarına göre sayar (z < -6 kuzey). Sayı
// doğru olabilir ve rota yine de çorak olabilir: arena'da kuzey bandında 26
// nokta var, ama kuzey rotası z ≈ -18'den geçiyor ve orada 14 nokta kalıyor,
// rotanın tam ortasında (x ≈ 0) hiç yok. Oyuncunun yaşadığı şey bant sayısı
// değil, koşarken ne kadar açıkta kaldığı. Bu betik rotayı 1 m adımlarla
// yürür ve her adımda en yakın siperi ölçer.

import { MAPS } from '../src/core/maps/index.js';
import { buildCoverPoints } from '../src/core/cover.js';

const LANES = ['north', 'mid', 'south'];
// İki eşik, iki ayrı soruyu yanıtlar.
//
// `MAX_GAP` 7 m: rotanın herhangi bir noktasından sipere yürüme mesafesi. 7 m,
// koşarken (6.6 m/s) bir saniyeden biraz fazla; bunun üstü açık alanda kalma
// demek ve oyuncu bunu "burada siper yok" diye hisseder.
//
// `MAX_MEDIAN` 4 m: tipik durum. En kötü nokta 7 m olabilir -- bir köşe dönüşü,
// bir kapı -- ama rotanın *yarısından* fazlası 4 m'den uzakta olursa şerit
// gerçekten çoraktır, tek tek kötü noktalar değil.
const MAX_GAP = 7.0;
const MAX_MEDIAN = 4.0;
let failures = 0;

console.log('\nŞerit kapsaması\n');

for (const map of MAPS) {
  const cover = buildCoverPoints(map.aabbs, map.bounds);
  const rows = [];
  for (const lane of LANES) {
    const route = map.routes.A[lane];
    if (!route) continue;
    // Rotayı waypoint'ler arasında 1 m'lik adımlara böl.
    const samples = [];
    for (let i = 0; i < route.length - 1; i++) {
      const a = route[i];
      const b = route[i + 1];
      const len = Math.hypot(b.x - a.x, b.z - a.z);
      const n = Math.max(1, Math.round(len));
      for (let k = 0; k < n; k++) {
        samples.push({ x: a.x + ((b.x - a.x) * k) / n, z: a.z + ((b.z - a.z) * k) / n });
      }
    }
    let worst = 0;
    let worstAt = samples[0];
    const gaps = [];
    for (const s of samples) {
      let best = Infinity;
      for (const c of cover) {
        const d = Math.hypot(c.x - s.x, c.z - s.z);
        if (d < best) best = d;
      }
      gaps.push(best);
      if (best > worst) { worst = best; worstAt = s; }
    }
    gaps.sort((a, b) => a - b);
    rows.push({
      lane,
      points: samples.length,
      median: gaps[Math.floor(gaps.length / 2)],
      worst,
      at: worstAt,
    });
  }
  const ok = rows.every((r) => r.worst <= MAX_GAP && r.median <= MAX_MEDIAN);
  if (!ok) failures++;
  console.log(`${ok ? '✓' : '✗'} ${map.id.padEnd(9)} ` + rows.map((r) =>
    `${r.lane} ort ${r.median.toFixed(1)} m · en uzak ${r.worst.toFixed(1)} m (${r.at.x.toFixed(0)},${r.at.z.toFixed(0)})`).join(' · '));
}

console.log(failures ? `\n${failures} haritada rota açıkta kalıyor` : '\nRotalar siperle kapsanmış');
process.exit(failures ? 1 : 0);

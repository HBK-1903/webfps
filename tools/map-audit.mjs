// Harita denetimi: her iddiayı ölçer, hiçbirini varsaymaz.
//
//   node tools/map-audit.mjs            # ölçüm tablosu
//   node tools/map-audit.mjs --svg DIR  # + tepeden şema (SVG, tarayıcı gerekmez)
//
// Her harita için baktığı şeyler:
//
//   1. gömülü kutu      — başka bir kutunun tamamen içinde kalan geometri.
//                         Görünmez, çarpışması var, siper üretmez. Arena'da
//                         dört sandık böyleydi: 3.1 m2 ölü çarpışma.
//   2. bağlantı         — bir spawn'dan diğerine yaya yol var mı, kaç hücre
//                         erişilebilir.
//   3. siper / şerit    — her şeritte kaç kullanılabilir siper noktası var.
//                         Arena'nın orta bandı sıfırdı.
//   4. yalan siper      — tehdit sondası duvarın *içine* düşen nokta. O yüzden
//                         kimse gelemez, yani o nokta hiçbir şeyi korumuyor.
//   5. görüş mesafesi   — en uzun açık hat; haritanın kimliğini bu belirliyor.
//
// Bu değerlerin hepsi `tests/maps.test.js` içinde eşik olarak da duruyor;
// buradaki tablo, bir eşik kırıldığında nedenini görebilmek için.

import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { MAPS } from '../src/core/maps/index.js';
import { NavGrid } from '../src/core/navgrid.js';
import { buildCoverPoints } from '../src/core/cover.js';

const LANES = ['north', 'mid', 'south'];
const args = process.argv.slice(2);
const svgDir = args.includes('--svg') ? args[args.indexOf('--svg') + 1] : null;

/** Kutu içinde mi? (gövde yarıçapı yok — nokta gerçekten içeride mi) */
const inBox = (x, z, boxes) => boxes.some((b) => x > b.minX && x < b.maxX && z > b.minZ && z < b.maxZ);

/** Bir noktadan `ang` yönünde, 1.6 m üstündeki engellere kadar görüş. */
function sight(aabbs, bounds, x, z, ang, maxD = 80, step = 0.5) {
  const rad = (ang * Math.PI) / 180;
  const dx = Math.cos(rad);
  const dz = Math.sin(rad);
  for (let d = 0; d < maxD; d += step) {
    const px = x + dx * d;
    const pz = z + dz * d;
    if (px < bounds.minX || px > bounds.maxX || pz < bounds.minZ || pz > bounds.maxZ) return d;
    if (aabbs.some((b) => px > b.minX && px < b.maxX && pz > b.minZ && pz < b.maxZ && b.maxY > 1.6)) return d;
  }
  return maxD;
}

/** Erişilebilir hücre sayısı (spawn A'dan flood fill). */
function reachable(grid, from) {
  const seen = new Set([`${from.c},${from.r}`]);
  const stack = [from];
  while (stack.length) {
    const { c, r } = stack.pop();
    for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const k = `${c + dc},${r + dr}`;
      if (seen.has(k) || !grid.isWalkable(c + dc, r + dr)) continue;
      seen.add(k);
      stack.push({ c: c + dc, r: r + dr });
    }
  }
  return seen;
}

const KCOL = {
  boundary: '#1b2b33', wall: '#8fa6b3', cover: '#a8bcc7', crate: '#b5a98d',
  pillar: '#9fb3c0', center: '#4fa3b8', tower: '#3f7f92',
};

function svgFor(map, coverPoints, W = 760) {
  const B = map.bounds;
  const pad = 26;
  const s = Math.min((W - pad * 2) / (B.maxX - B.minX), (W - pad * 2) / (B.maxZ - B.minZ));
  const H = Math.round((B.maxZ - B.minZ) * s + pad * 2);
  const X = (x) => pad + (x - B.minX) * s;
  const Z = (z) => pad + (z - B.minZ) * s;
  let out = `<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg" style="background:#0d1a22">`;
  for (let x = Math.ceil(B.minX / 5) * 5; x <= B.maxX; x += 5)
    out += `<line x1="${X(x)}" y1="${Z(B.minZ)}" x2="${X(x)}" y2="${Z(B.maxZ)}" stroke="#17303a"/>`;
  for (let z = Math.ceil(B.minZ / 5) * 5; z <= B.maxZ; z += 5)
    out += `<line x1="${X(B.minX)}" y1="${Z(z)}" x2="${X(B.maxX)}" y2="${Z(z)}" stroke="#17303a"/>`;
  for (const team of ['A', 'B']) {
    for (const [lane, pts] of Object.entries(map.routes[team])) {
      const col = { north: '#d8ae48', mid: '#8a9466', south: '#4f8199' }[lane];
      out += `<polyline points="${pts.map((p) => `${X(p.x)},${Z(p.z)}`).join(' ')}" fill="none" stroke="${col}" stroke-width="2"${team === 'B' ? ' stroke-dasharray="5 4"' : ''} opacity="0.85"/>`;
    }
  }
  for (const b of map.aabbs) {
    const h = b.maxY - b.minY;
    const fill = KCOL[b.kind] || '#888';
    out += `<rect x="${X(b.minX)}" y="${Z(b.minZ)}" width="${(b.maxX - b.minX) * s}" height="${(b.maxZ - b.minZ) * s}" fill="${fill}" opacity="${h >= 2.4 ? 0.95 : h >= 1.2 ? 0.6 : 0.32}" stroke="${fill}" stroke-width="0.6"/>`;
  }
  for (const p of coverPoints)
    out += `<circle cx="${X(p.x)}" cy="${Z(p.z)}" r="2.6" fill="${p.quality >= 1 ? '#39a845' : '#7a8f78'}"/>`;
  for (const team of ['A', 'B']) {
    for (const sp of map.spawns[team])
      out += `<circle cx="${X(sp.x)}" cy="${Z(sp.z)}" r="5" fill="${team === 'A' ? '#32becc' : '#dd4132'}"/>`;
  }
  out += `<text x="10" y="18" fill="#f1e8df" font-family="monospace" font-size="13">${map.name} · ${map.size.x}x${map.size.z} m · ${map.boxes.length} kutu</text></svg>`;
  return { svg: out, H };
}

let failures = 0;
console.log('\nHarita denetimi\n');

for (const map of MAPS) {
  const A = map.aabbs;
  const B = map.bounds;
  const grid = new NavGrid(A, { bounds: B });
  const cover = buildCoverPoints(A, B);

  // 1 — gömülü kutu
  const buried = A.filter((b) => b.kind !== 'boundary' && A.some((o) =>
    o !== b && o.kind !== 'boundary' &&
    o.minX <= b.minX + 0.01 && o.maxX >= b.maxX - 0.01 &&
    o.minZ <= b.minZ + 0.01 && o.maxZ >= b.maxZ - 0.01 &&
    o.maxY >= b.maxY - 0.01));

  // 2 — bağlantı
  const sa = grid.cellOf(map.spawns.A[0].x, map.spawns.A[0].z);
  const sb = grid.cellOf(map.spawns.B[0].x, map.spawns.B[0].z);
  const reach = reachable(grid, sa);
  let walk = 0;
  for (let r = 0; r < grid.rows; r++) for (let c = 0; c < grid.cols; c++) if (grid.isWalkable(c, r)) walk++;
  const connected = reach.has(`${sb.c},${sb.r}`);

  // 3 — şerit başına siper
  const bands = { north: 0, mid: 0, south: 0 };
  for (const p of cover) {
    const key = p.z < -6 ? 'north' : p.z > 6 ? 'south' : 'mid';
    bands[key]++;
  }

  // 4 — yalan siper
  const bogus = cover.filter((p) => inBox(p.x + p.faceX * 5, p.z + p.faceZ * 5, A));

  // 5 — en uzun görüş
  let longest = { d: 0 };
  for (let x = B.minX + 3; x < B.maxX - 3; x += 3) {
    for (let z = B.minZ + 3; z < B.maxZ - 3; z += 3) {
      if (!grid.isWalkableAt(x, z)) continue;
      for (let a = 0; a < 360; a += 10) {
        const d = sight(A, B, x, z, a);
        if (d > longest.d) longest = { d, x: Math.round(x), z: Math.round(z) };
      }
    }
  }

  const ok = buried.length === 0 && connected && reach.size === walk && bogus.length === 0 &&
    LANES.every((l) => bands[l] >= 8);
  if (!ok) failures++;
  console.log(`${ok ? '✓' : '✗'} ${map.id.padEnd(9)} ${String(A.length).padStart(3)} kutu · ` +
    `erişim ${connected ? (reach.size === walk ? 'tam' : `${reach.size}/${walk}`) : 'KOPUK'} · ` +
    `siper ${cover.length} (K${bands.north}/O${bands.mid}/G${bands.south}) · ` +
    `gömülü ${buried.length} · yalan ${bogus.length} · ` +
    `en uzun görüş ${longest.d.toFixed(1)} m (${longest.x},${longest.z})`);
  for (const b of buried) {
    console.log(`    ! gömülü ${b.kind} (${((b.minX + b.maxX) / 2).toFixed(1)}, ${((b.minZ + b.maxZ) / 2).toFixed(1)})`);
  }
  for (const p of bogus.slice(0, 6)) {
    console.log(`    ! yalan siper (${p.x}, ${p.z}) yüz (${p.faceX}, ${p.faceZ}) kutu içine bakıyor`);
  }

  if (svgDir) {
    mkdirSync(svgDir, { recursive: true });
    const { svg } = svgFor(map, cover);
    const file = path.join(svgDir, `map-${map.id}.svg`);
    writeFileSync(file, svg);
    console.log(`    şema → ${path.relative(process.cwd(), file)}`);
  }
}

console.log(failures ? `\n${failures} haritada sorun var` : '\nTüm haritalar temiz');
process.exit(failures ? 1 : 0);

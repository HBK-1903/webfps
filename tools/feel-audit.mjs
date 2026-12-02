// Hareket hissiyatı denetimi — headless, deterministik.
//
//   node tools/feel-audit.mjs
//
// "Hissiyat" ölçülemez sanılır; ölçülemeyen şey *zevk*. Ölçülebilen şey şu:
// belirli bir girdiye karakterin kaç saniyede, kaç metreyle ve hangi hız
// eğrisiyle tepki verdiği. Bu sayılar Quake/Source ailesinin yayımlanmış
// sabitleriyle karşılaştırılabilir, ve karşılaştırma özneldir değil.
//
// Ölçtükleri:
//   1. kalkış   — 0'dan yürüme hızının %90'ına kaç saniyede
//   2. duruş    — tuş bırakıldıktan sonra 0.1 m/s altına kaç saniyede
//   3. kayma    — duvara 45° yürürken korunan hız (ideal: cos45 × hız)
//   4. sıçrama  — çömelik yürüme ve ADS hızları beklendiği gibi mi
//   5. kare    — 30/60/144 FPS'te aynı mesafe mi (kare hızından bağımsızlık)

import { createGame, updateGame } from '../src/core/game.js';
import { PLAYER } from '../src/core/config.js';

const DT = 1 / 60;
let failures = 0;
const check = (ok, label, detail) => {
  console.log(`${ok ? '  ✓' : '  ✗'} ${label}${detail ? ` — ${detail}` : ''}`);
  if (!ok) failures++;
};

/** Yeni bir maç, canlı faz, istenirse engeller temizlenmiş. */
function fresh({ free = false } = {}) {
  const g = createGame({ difficulty: 'normal', seed: 11 });
  g.paused = false;
  g.match.phase = 'freeze';
  g.match.phaseTime = 0;
  updateGame(g, DT);
  // Measure movement, not combat. Without this the slide test reported 0.00 m/s
  // twice: the player had been shot dead 29 frames in, and a corpse has no
  // velocity. The movement code was correct both times -- the harness was lying.
  // Killing the enemies instead ends the round by elimination, so they stay
  // alive and simply lose their brains and their position in the fight.
  for (const a of g.match.actors) {
    if (a.team === g.player.team) continue;
    a.brain = null;
    a.x = 0;
    a.z = 0;
    a.alive = true;
  }
  if (free) g.map.aabbs = g.map.aabbs.filter((b) => b.kind === 'boundary');
  return g;
}

function drive(g, input, seconds, onTick) {
  const steps = Math.round(seconds / DT);
  for (let i = 0; i < steps; i++) {
    Object.assign(g.input, input, { fire: false });
    updateGame(g, DT);
    if (onTick) onTick(g, i * DT);
  }
}

const speedOf = (p) => Math.hypot(p.vx, p.vz);

console.log('\nHareket hissiyatı denetimi\n');

// ── 1. kalkış ───────────────────────────────────────────────────────────────
{
  const g = fresh({ free: true });
  const target = PLAYER.walkSpeed * 0.9;
  let t = null;
  drive(g, { forward: 1, right: 0, sprint: false, crouch: false }, 1.2, (gg, time) => {
    if (t === null && speedOf(gg.player) >= target) t = time + DT;
  });
  check(t !== null && t < 0.3, 'kalkış: %90 yürüme hızı', t ? `${t.toFixed(3)} s` : 'ulaşmadı');
}

// ── 2. duruş ────────────────────────────────────────────────────────────────
{
  const g = fresh({ free: true });
  drive(g, { forward: 1, right: 0, sprint: true }, 1.0);
  const top = speedOf(g.player);
  let t = null;
  drive(g, { forward: 0, right: 0, sprint: false }, 1.5, (gg, time) => {
    if (t === null && speedOf(gg.player) < 0.1) t = time + DT;
  });
  // Quake: ~0.55 s from a run. Below 0.35 the stop reads as a switch; above 0.9
  // it reads as ice.
  check(t !== null && t > 0.3 && t < 0.9, 'duruş: koşudan 0.1 m/s altına',
    `${t ? t.toFixed(3) : '>1.5'} s (tepe ${top.toFixed(2)} m/s)`);
}

// ── 3. duvar kayması ────────────────────────────────────────────────────────
{
  const g = fresh();
  const p = g.player;
  const wall = g.map.aabbs
    .filter((b) => b.kind === 'boundary' && b.maxX - b.minX < 2)
    .sort((a, b) => b.maxX - a.maxX)[0];
  // A zero X is exactly on the map's symmetry axis, and the rotated twin of the
  // wall starts there: the player wedges into the corner between two boundary
  // boxes and no amount of correct sliding helps. Offset first.
  p.x = wall.minX - 2.0;
  p.z = 3.0;
  p.vx = 0;
  p.vz = 0;
  p.yaw = Math.PI / 2; // +x yönüne, yani duvara bakıyor
  drive(g, { forward: 1, right: 1, sprint: false, crouch: false }, 1.0); // settle
  // Distance actually travelled *along* the wall over the next half second, not
  // the length of the velocity vector: the vector still carries the into-wall
  // component, because Quake re-accelerates it every frame and the collision
  // cancels it every frame. What a player feels is the metres gained sideways.
  const z0 = p.z;
  drive(g, { forward: 1, right: 1, sprint: false, crouch: false }, 0.5);
  const kept = Math.abs(p.z - z0) / 0.5;
  const ideal = PLAYER.walkSpeed * Math.cos(Math.PI / 4);
  check(kept > ideal * 0.9, 'duvar kayması: 45° açıyla duvar boyunca ilerleme',
    `${kept.toFixed(2)} m/s (ideal ${ideal.toFixed(2)}, eski kod 0.00)`);
  check(speedOf(p) < PLAYER.walkSpeed * 1.05, 'duvar hız kazandırmıyor',
    `|v| ${speedOf(p).toFixed(2)} m/s`);
  const atWall = Math.abs(p.x - (wall.minX - PLAYER.radius)) < 0.02;
  check(atWall, 'duvara yapışmıyor, yüzeyde kalıyor', `x ${p.x.toFixed(2)}`);
}

// ── 4. hız merdiveni ────────────────────────────────────────────────────────
{
  const speeds = {};
  for (const [name, input] of [
    ['walk', { forward: 1, right: 0, sprint: false, crouch: false }],
    ['sprint', { forward: 1, right: 0, sprint: true, crouch: false }],
    ['crouch', { forward: 1, right: 0, sprint: false, crouch: true }],
  ]) {
    const g = fresh({ free: true });
    drive(g, input, 1.2);
    speeds[name] = speedOf(g.player);
  }
  check(Math.abs(speeds.walk - PLAYER.walkSpeed) < 0.08, 'yürüme tepe hızı',
    `${speeds.walk.toFixed(2)} / ${PLAYER.walkSpeed}`);
  check(Math.abs(speeds.sprint - PLAYER.sprintSpeed) < 0.08, 'koşma tepe hızı',
    `${speeds.sprint.toFixed(2)} / ${PLAYER.sprintSpeed}`);
  // Çömelik hız 2.5 m/s hedefi, ama çömelme eğrisi 9/s ile oturuyor: ölçüm
  // hedefin biraz altında çıkabilir ve bu bir hata değil.
  check(speeds.crouch < PLAYER.walkSpeed * 0.75 && speeds.crouch > 1.8, 'çömelik hız',
    `${speeds.crouch.toFixed(2)} m/s`);
}

// ── 5. kare hızı bağımsızlığı ───────────────────────────────────────────────
{
  // Aynı 1 saniyelik girdi, üç farklı dt ile: kat edilen mesafe kare hızına
  // bağlı olmamalı. Quake'in hız-ekleme formülü bunu kendiliğinden sağlar;
  // eski lerp modeli sağlamıyordu (dt'ye doğrudan bağlıydı).
  const dist = {};
  for (const dt of [1 / 30, 1 / 60, 1 / 144]) {
    const g = createGame({ difficulty: 'normal', seed: 11 });
    g.paused = false;
    g.match.phase = 'freeze';
    g.match.phaseTime = 0;
    updateGame(g, dt);
    g.map.aabbs = g.map.aabbs.filter((b) => b.kind === 'boundary');
    const x0 = g.player.x;
    const z0 = g.player.z;
    for (let t = 0; t < 1; t += dt) {
      Object.assign(g.input, { forward: 1, right: 0, fire: false });
      updateGame(g, dt);
    }
    dist[dt.toFixed(4)] = Math.hypot(g.player.x - x0, g.player.z - z0);
  }
  const vals = Object.values(dist);
  const spread = (Math.max(...vals) - Math.min(...vals)) / Math.max(...vals);
  check(spread < 0.06, 'kare hızından bağımsız mesafe',
    `${vals.map((v) => v.toFixed(2)).join(' / ')} m · sapma ${(spread * 100).toFixed(1)}%`);
}

console.log(failures ? `\n${failures} ölçüm eşiği tutmadı` : '\nHareket hissiyatı temiz');
process.exit(failures ? 1 : 0);

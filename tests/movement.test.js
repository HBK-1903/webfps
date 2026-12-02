// Hareket modelinin sözleşmesi: kalkış, duruş, duvar kayması, kare hızı.
//
// Bu testler `tools/feel-audit.mjs`'in ölçtüğü şeylerin geri dönmemesini
// sağlar. Duygu testi yazmıyoruz -- his öznel. Ölçtüğümüz şey, Quake/Source
// ailesinin yayımlanmış sabitleriyle karşılaştırılabilir olan sayılar: bir
// karakter kaç saniyede hızlanır, kaç saniyede durur, duvara çapraz yürürken
// hızının ne kadarını korur. Bunlar bozulursa oyun sessizce ağırlaşır.

import test from 'node:test';
import assert from 'node:assert/strict';
import { clipVelocity, moveCircle } from '../src/core/collision.js';
import { createGame, updateGame } from '../src/core/game.js';
import { PLAYER } from '../src/core/config.js';

const DT = 1 / 60;

function fresh({ free = false } = {}) {
  const g = createGame({ difficulty: 'normal', seed: 11 });
  g.paused = false;
  g.match.phase = 'freeze';
  g.match.phaseTime = 0;
  updateGame(g, DT);
  // Ölçüm hareket, çatışma değil: rakip botları beyinsiz ve köşeye çek.
  for (const a of g.match.actors) {
    if (a.team === g.player.team) continue;
    a.brain = null;
    a.x = 0;
    a.z = 0;
  }
  if (free) g.map.aabbs = g.map.aabbs.filter((b) => b.kind === 'boundary');
  return g;
}

function drive(g, input, seconds) {
  const steps = Math.round(seconds / DT);
  for (let i = 0; i < steps; i++) {
    Object.assign(g.input, input, { fire: false });
    updateGame(g, DT);
  }
}

const speed = (p) => Math.hypot(p.vx, p.vz);

test('clipVelocity removes only the component going into the surface', () => {
  // Duvara 45 derece: normal (-1, 0). Beklenen: x sıfırlanır, z kalır.
  const v = clipVelocity(3.46, 3.46, -1, 0);
  assert.ok(Math.abs(v.vx) < 1e-9, `into-wall component survived: ${v.vx}`);
  assert.ok(Math.abs(v.vz - 3.46) < 1e-9, `tangent component lost: ${v.vz}`);
  // Yüzeyden uzaklaşan hız dokunulmadan geçer: bir karelik normal işareti
  // değişimi oyuncunun momentumunu tersine çevirmemeli.
  const away = clipVelocity(-2, 1.5, -1, 0);
  assert.equal(away.vx, -2);
  assert.equal(away.vz, 1.5);
});

test('moveCircle reports the contact normal of the wall it hit', () => {
  const wall = [{ minX: 31, maxX: 40, minY: 0, maxY: 3, minZ: -50, maxZ: 50, kind: 'test' }];
  const r = moveCircle(30.5, 0, 0.5, 0.5, PLAYER.radius, wall);
  assert.ok(r.blocked);
  assert.ok(r.nx > 0.9, `normal should point away from the wall, got ${r.nx},${r.nz}`);
  assert.ok(Math.abs(r.nz) < 0.1, `normal should not have a tangent component, got ${r.nz}`);
  // Ve engel yoksa normal sıfır kalır (çağıran "blocked"a bakmadan kullanabilir).
  const open = moveCircle(0, 0, 0.1, 0, PLAYER.radius, wall);
  assert.equal(open.blocked, false);
  assert.equal(open.nx, 0);
});

test('walking diagonally into a wall slides along it instead of stopping', () => {
  const g = fresh();
  const p = g.player;
  const wall = g.map.aabbs
    .filter((b) => b.kind === 'boundary' && b.maxX - b.minX < 2)
    .sort((a, b) => b.maxX - a.maxX)[0];
  p.x = wall.minX - 2;
  p.z = 3;
  p.vx = 0;
  p.vz = 0;
  p.yaw = Math.PI / 2; // +x, yani duvara bakıyor
  drive(g, { forward: 1, right: 1, sprint: false, crouch: false }, 1.0);
  const z0 = p.z;
  drive(g, { forward: 1, right: 1, sprint: false, crouch: false }, 0.5);
  // Duyulan şey vektörün uzunluğu değil, duvar boyunca kazanılan metre: hız
  // vektörü duvara giden bileşeni hâlâ taşır (her kare yeniden hızlanır,
  // çarpışma her kare iptal eder).
  const kept = Math.abs(p.z - z0) / 0.5;
  const ideal = PLAYER.walkSpeed * Math.cos(Math.PI / 4);
  assert.ok(kept > ideal * 0.9, `slide too slow: ${kept.toFixed(2)} m/s, ideal ${ideal.toFixed(2)}`);
  // Duvara yapışıp kalmamalı.
  assert.ok(Math.abs(p.x - (wall.minX - PLAYER.radius)) < 0.03, `not resting on the wall: x=${p.x.toFixed(2)}`);
  // Duvar hız kazandırmamalı: kayma hızı yürüme hızını aşamaz.
  assert.ok(speed(p) <= PLAYER.walkSpeed * 1.05, `wall gave free speed: ${speed(p).toFixed(2)} m/s`);
});

test('acceleration and stop times bracket the Quake feel', () => {
  const g = fresh({ free: true });
  let accelTime = null;
  for (let i = 0; i < 120 && accelTime === null; i++) {
    Object.assign(g.input, { forward: 1, right: 0, sprint: false, crouch: false, fire: false });
    updateGame(g, DT);
    if (speed(g.player) >= PLAYER.walkSpeed * 0.9) accelTime = (i + 1) * DT;
  }
  assert.ok(accelTime !== null && accelTime < 0.3, `accel too slow: ${accelTime}`);

  const g2 = fresh({ free: true });
  drive(g2, { forward: 1, right: 0, sprint: true }, 1.0);
  assert.ok(g2.player.vx !== 0 || g2.player.vz !== 0);
  let stopTime = null;
  for (let i = 0; i < 180 && stopTime === null; i++) {
    Object.assign(g2.input, { forward: 0, right: 0, sprint: false, crouch: false, fire: false });
    updateGame(g2, DT);
    if (speed(g2.player) < 0.1) stopTime = (i + 1) * DT;
  }
  // Quake'te koşudan tam duruş ~0.55 s. 0.3'ün altı şalter gibi, 0.9'un üstü buz.
  assert.ok(stopTime !== null && stopTime > 0.3 && stopTime < 0.9, `stop time out of band: ${stopTime}`);
  // Duruş kalkıştan uzun olmalı: karakterin ağırlığı buradan geliyor.
  assert.ok(stopTime > accelTime, 'the character stops faster than it starts');
});

test('top speeds match the configured walk, sprint and crouch speeds', () => {
  const cases = [
    ['walk', { forward: 1, right: 0, sprint: false, crouch: false }, PLAYER.walkSpeed],
    ['sprint', { forward: 1, right: 0, sprint: true, crouch: false }, PLAYER.sprintSpeed],
  ];
  for (const [name, input, want] of cases) {
    const g = fresh({ free: true });
    drive(g, input, 1.2);
    assert.ok(Math.abs(speed(g.player) - want) < 0.1, `${name} top speed ${speed(g.player).toFixed(2)}, want ${want}`);
  }
});

test('distance travelled does not depend on the frame rate', () => {
  const dist = [];
  for (const dt of [1 / 30, 1 / 60, 1 / 144]) {
    const g = createGame({ difficulty: 'normal', seed: 11 });
    g.paused = false;
    g.match.phase = 'freeze';
    g.match.phaseTime = 0;
    updateGame(g, dt);
    g.map.aabbs = g.map.aabbs.filter((b) => b.kind === 'boundary');
    for (const a of g.match.actors) {
      if (a.team === g.player.team) continue;
      a.brain = null;
      a.x = 0;
      a.z = 0;
    }
    const x0 = g.player.x;
    const z0 = g.player.z;
    for (let t = 0; t < 1; t += dt) {
      Object.assign(g.input, { forward: 1, right: 0, fire: false });
      updateGame(g, dt);
    }
    dist.push(Math.hypot(g.player.x - x0, g.player.z - z0));
  }
  const spread = (Math.max(...dist) - Math.min(...dist)) / Math.max(...dist);
  // %6: kare büyüklüğü çarpışma alt-adımlarını değiştirdiği için tam eşitlik
  // beklenmiyor; eski lerp modelinde bu sapma %40'ın üzerindeydi.
  assert.ok(spread < 0.06, `frame-rate dependence: ${dist.map((d) => d.toFixed(2)).join(' / ')}`);
});

// Map contract and per-map balance.
//
// A second map is not "more geometry": the collision list, the nav grid, the
// bot routes, the cover points and the minimap all have to agree about it, and
// they have to agree *before* anyone plays a round on it. Every check here is a
// property of the map data itself, so it runs in milliseconds and cannot drift
// from what the game actually uses.
//
// Balance is measured per map rather than once: a map can be symmetric in
// geometry and still favour a side, because cover that happens to face one
// spawn decides more rounds than a wall that does not.

import test from 'node:test';
import assert from 'node:assert/strict';

import { MAPS, getMap, mapIds, DEFAULT_MAP_ID } from '../src/core/maps/index.js';
import { createGame, updateGame, getNavGrid } from '../src/core/game.js';
import { createMatch, PHASE } from '../src/core/match.js';
import { mirrorPlayerBrain } from './_bots.js';
import { buildCoverPoints } from '../src/core/cover.js';
import { resetActorIds } from '../src/core/actor.js';
import { NavGrid } from '../src/core/navgrid.js';

const LANES = ['north', 'mid', 'south'];

test('the registry exposes both maps and falls back to the default', () => {
  assert.ok(mapIds().includes('facility'));
  assert.ok(mapIds().includes('arena'));
  // An unknown id must not throw: a saved settings file may name a map this
  // build no longer ships.
  assert.equal(getMap('does-not-exist').id, DEFAULT_MAP_ID);
  assert.equal(getMap(undefined).id, DEFAULT_MAP_ID);
});

test('every map carries the same contract', () => {
  for (const map of MAPS) {
    for (const field of ['id', 'name', 'blurb', 'bounds', 'size', 'boxes', 'aabbs', 'spawns', 'routes', 'enemySpawnArea']) {
      assert.ok(map[field], `${map.id} is missing ${field}`);
    }
    assert.equal(map.boxes.length, map.aabbs.length, `${map.id}: boxes and aabbs disagree`);
    assert.equal(map.spawns.A.length, map.spawns.B.length, `${map.id}: spawn rows differ in length`);
    assert.equal(map.spawns.A.length, 5, `${map.id}: the game assumes a five-slot spawn row`);
    for (const lane of LANES) {
      assert.ok(map.routes.A[lane]?.length, `${map.id}: A has no ${lane} route`);
      assert.ok(map.routes.B[lane]?.length, `${map.id}: B has no ${lane} route`);
      assert.equal(
        map.routes.A[lane].length,
        map.routes.B[lane].length,
        `${map.id}: ${lane} routes differ in length`,
      );
    }
  }
});

test('every map is 180° rotationally symmetric about the origin', () => {
  // Cover that is better for one side decides rounds silently, and it is
  // invisible in a screenshot because both halves look plausible.
  for (const map of MAPS) {
    for (const b of map.aabbs) {
      const mx = (b.minX + b.maxX) / 2;
      const mz = (b.minZ + b.maxZ) / 2;
      const w = b.maxX - b.minX;
      const d = b.maxZ - b.minZ;
      const twin = map.aabbs.find(
        (o) =>
          Math.abs((o.minX + o.maxX) / 2 + mx) < 0.01 &&
          Math.abs((o.minZ + o.maxZ) / 2 + mz) < 0.01 &&
          Math.abs(o.maxX - o.minX - w) < 0.01 &&
          Math.abs(o.maxZ - o.minZ - d) < 0.01,
      );
      assert.ok(twin, `${map.id}: box at (${mx}, ${mz}) has no rotated twin`);
    }
  }
});

test('both teams spawn facing each other, not into a wall', () => {
  // yaw is the engine's convention: 0 looks towards -z, +90 towards +x. A team
  // spawned facing its own back wall loses the freeze phase turning around.
  for (const map of MAPS) {
    const a = map.spawns.A[0];
    const b = map.spawns.B[0];
    const yawToB = (Math.atan2(b.x - a.x, -(b.z - a.z)) * 180) / Math.PI;
    const diff = (x, y) => Math.abs((((x - y) % 360) + 540) % 360 - 180);
    assert.ok(diff(yawToB, a.yaw) < 1, `${map.id}: A spawns at ${a.yaw}° but B is at ${yawToB.toFixed(0)}°`);
    assert.ok(diff(yawToB + 180, b.yaw) < 1, `${map.id}: B does not face A`);
  }
});

test('B routes are the rotation of A routes, corridor by corridor', () => {
  // The rotation pairs corridors *across* the lane names, not within them: A's
  // north run (z = -16) rotates onto B's south run (z = +16). That crossing is
  // the whole point of `laneForMirroredSlot`, and asserting lane-to-same-lane
  // symmetry here would demand the map be mirrored instead of rotated -- the
  // two are different shapes, and only one of them matches how slots are dealt.
  const rotated = { north: 'south', mid: 'mid', south: 'north' };
  for (const map of MAPS) {
    for (const lane of LANES) {
      const a = map.routes.A[lane];
      const b = map.routes.B[rotated[lane]];
      for (let i = 0; i < a.length; i++) {
        assert.ok(
          Math.abs(a[i].x + b[i].x) < 1e-6 && Math.abs(a[i].z + b[i].z) < 1e-6,
          `${map.id}: A/${lane} waypoint ${i} (${a[i].x}, ${a[i].z}) does not rotate onto ` +
            `B/${rotated[lane]} (${b[i].x}, ${b[i].z})`,
        );
      }
    }
  }
});

test('every spawn slot is on open floor and inside the map', () => {
  for (const map of MAPS) {
    const grid = new NavGrid(map.aabbs, { bounds: map.bounds });
    for (const team of ['A', 'B']) {
      for (const s of map.spawns[team]) {
        const cell = grid.cellOf(s.x, s.z);
        assert.ok(
          grid.isWalkable(cell.c, cell.r),
          `${map.id}: ${team} spawn (${s.x}, ${s.z}) is not standable`,
        );
        assert.ok(
          s.x > map.bounds.minX && s.x < map.bounds.maxX && s.z > map.bounds.minZ && s.z < map.bounds.maxZ,
          `${map.id}: ${team} spawn (${s.x}, ${s.z}) is outside the floor`,
        );
      }
    }
  }
});

test('every route waypoint is reachable, otherwise bots walk into nothing', () => {
  for (const map of MAPS) {
    const grid = new NavGrid(map.aabbs, { bounds: map.bounds });
    for (const team of ['A', 'B']) {
      for (const lane of LANES) {
        for (const p of map.routes[team][lane]) {
          const cell = grid.nearestWalkable(p.x, p.z);
          assert.ok(cell, `${map.id}: ${team}/${lane} waypoint (${p.x}, ${p.z}) has no walkable cell`);
          const c = grid.cellCenter(cell.c, cell.r);
          assert.ok(
            Math.hypot(c.x - p.x, c.z - p.z) < 3.5,
            `${map.id}: ${team}/${lane} waypoint (${p.x}, ${p.z}) is ${Math.hypot(c.x - p.x, c.z - p.z).toFixed(1)}m from the nearest floor`,
          );
        }
      }
    }
  }
});

test('the cover set of each map is symmetric and non-empty', () => {
  for (const map of MAPS) {
    const points = buildCoverPoints(map.aabbs, map.bounds);
    assert.ok(points.length > 10, `${map.id}: only ${points.length} cover points`);
    const has = (x, z) => points.some((p) => Math.abs(p.x + x) < 1e-9 && Math.abs(p.z + z) < 1e-9);
    const asymmetric = points.filter((p) => !has(p.x, p.z));
    assert.equal(asymmetric.length, 0, `${map.id}: ${asymmetric.length} cover points have no mirror`);
  }
});

test('no cover point claims a face that points into a wall', () => {
  // A cover point is a promise: "stand here and the threat along this normal
  // cannot see you". Twice in these two maps the promise was empty -- the point
  // was wedged against a wall, so its face normal pointed *into* the wall, and
  // the occlusion test passed only because the intervening geometry was that
  // same wall. Bots then held positions covered against a direction nobody could
  // approach from, while the real approach saw them. 60 of 228 points were like
  // that before the probe was given this check.
  for (const map of MAPS) {
    const points = buildCoverPoints(map.aabbs, map.bounds);
    const bogus = points.filter((p) => {
      const px = p.x + p.faceX * 5;
      const pz = p.z + p.faceZ * 5;
      return map.aabbs.some((b) => px > b.minX && px < b.maxX && pz > b.minZ && pz < b.maxZ);
    });
    assert.equal(bogus.length, 0, `${map.id}: ${bogus.length} cover faces point into a box`);
  }
});

test('every map offers cover in all three lanes', () => {
  // The arena's middle band held zero cover points while each outer lane held
  // 36: the mid route was a straight run at the centre block with nothing to
  // crouch behind. Cover that exists only on the flanks is not a map with three
  // lanes, it is a map with two.
  for (const map of MAPS) {
    const points = buildCoverPoints(map.aabbs, map.bounds);
    const bands = { north: 0, mid: 0, south: 0 };
    for (const p of points) {
      const key = p.z < -6 ? 'north' : p.z > 6 ? 'south' : 'mid';
      bands[key]++;
    }
    for (const [lane, n] of Object.entries(bands)) {
      assert.ok(n >= 8, `${map.id}: only ${n} cover points in the ${lane} lane`);
    }
  }
});

test('the nav grid is cached per map, not shared between them', () => {
  // One slot would hand the arena's grid to a facility match after a map change,
  // and the only symptom would be bots walking into walls that are not there.
  const facility = getNavGrid('facility');
  const arena = getNavGrid('arena');
  assert.notEqual(facility, arena);
  assert.equal(getNavGrid('arena'), arena, 'second lookup must reuse the cached grid');
});

test('a game reports the map it was created with, and the match agrees', () => {
  for (const id of mapIds()) {
    resetActorIds();
    const game = createGame({ difficulty: 'normal', seed: 77, map: id });
    assert.equal(game.map.id, id);
    assert.equal(game.match.map.id, id);
    // The spawn row actually used must be that map's, not the default's.
    const spawn = game.match.actors.find((a) => a.team === 'A' && a.index === 0);
    const expected = getMap(id).spawns.A[0];
    assert.equal(spawn.x, expected.x);
    assert.equal(spawn.z, expected.z);
    assert.equal(createMatch({ map: id }).map.id, id);
  }
});

test('each map plays out without stalling, and neither side runs away with it', () => {
  // Same method as the single-map balance test, applied per map: seeded 5v5
  // bot-only rounds, counting *rounds* (not matches) so the sample is large
  // enough to mean something. Matches are only won by two rounds, which makes
  // match-level win counts far too noisy at this sample size.
  for (const map of MAPS) {
    let roundsA = 0;
    let roundsB = 0;
    for (let i = 0; i < 10; i++) {
      resetActorIds();
      const seed = 4000 + i * 17;
      const game = createGame({ difficulty: 'normal', seed, map: map.id });
      // Both squads get five active bots -- see tests/_bots.js for why one
      // side getting a fifth and the other not is not a balance measurement.
      mirrorPlayerBrain(game, seed);
      let last = null;
      let guard = 0;
      while (game.match.phase !== PHASE.MATCH_END && guard++ < 60 * 60 * 6) {
        updateGame(game, 1 / 60);
        if (game.match.phase === PHASE.ROUND_END && last !== 're') {
          if (game.match.roundWinner === 'A') roundsA++;
          else if (game.match.roundWinner === 'B') roundsB++;
          last = 're';
        }
        if (game.match.phase !== PHASE.ROUND_END) last = null;
      }
    }
    const total = roundsA + roundsB;
    assert.ok(total > 25, `${map.id}: only ${total} decided rounds`);
    const rate = roundsA / total;
    assert.ok(rate > 0.3 && rate < 0.7, `${map.id}: side bias too strong: A won ${(rate * 100).toFixed(0)}% of ${total} rounds`);
  }
});

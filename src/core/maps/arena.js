// ARENA "ÇARPIŞMA" — the second map.
//
// Same contract as the training facility (see maps/facility.js): axis-aligned
// boxes on a flat floor, outposts facing each other along x, three lanes, and a
// 180° rotation about the origin so neither side gets better cover.
//
// The difference is the shape of the space, not the rules. The facility is built
// from corridors: long walls divide the floor into three sealed strips, and a
// fight is decided by who controls a lane mouth. This map removes the corridor
// walls entirely and replaces them with a field of *isolated* cover -- pillars,
// crates and low blocks with open ground on every side. Nothing blocks a sight
// line for more than a few metres, so engagements start at longer range and from
// unexpected angles, and the central block is the only thing worth holding.
//
// That is a real trade, and it is why this map is not just the facility with
// different numbers: cover that has no wall behind it can be flanked from any
// direction, which makes the bots' cover-seeking and the human's positioning
// both matter more.

export const ARENA = {
  id: 'arena',
  name: 'ARENA "ÇARPIŞMA"',
  bounds: { minX: -29, maxX: 29, minZ: -29, maxZ: 29 },
  size: { x: 60, z: 60 },
  spawnRoom: { aWallX: -19.5, bWallX: 19.5 },
};

/** Quarter geometry (x <= 0, z <= 0). `y` is the box centre height. */
// Measured before this pass (`node tools/_mapcheck.mjs`), the old layout had
// three problems that were invisible from a screenshot:
//
//   1. Four crates sat *entirely inside* pillars -- `(-24,-13)`, `(24,-13)` and
//      their rotations. 3.1 m2 of collision that could never be seen, used or
//      shot. Cover the map believes in and the player cannot reach is worse than
//      no cover: it is a lie the nav grid repeats.
//   2. The middle band (|z| < 6) held **zero** cover points while north and
//      south held 36 each. Every mid route therefore crossed open ground with
//      nothing to crouch behind, which is exactly the "long-range duel down the
//      middle" this map was not supposed to be.
//   3. The inner ring of eight 2.6 m pillars sat 2 m apart. That is not cover,
//      it is a thicket: the gap between neighbours is narrower than a body plus
//      its clearance, so the bot cover finder returned no points for six of the
//      eight -- they occluded without ever being usable.
//
// The rewrite keeps the identity (isolated cover, long sight lines, one centre
// landmark) and fixes all three: dead crates are gone, the middle now has two
// staggered pieces per quadrant, and the inner thicket is one pillar you can
// actually stand beside.
const QUARTER = [
  // --- outer ring: tall pillars that break long sight lines without walling off
  { x: -22, y: 1.5, z: -22, w: 3.0, h: 3.0, d: 3.0, kind: 'pillar' },
  { x: -13, y: 1.5, z: -24, w: 2.2, h: 3.0, d: 2.2, kind: 'pillar' },
  { x: -24, y: 1.5, z: -13, w: 2.2, h: 3.0, d: 2.2, kind: 'pillar' },
  // --- mid ring: waist-high blocks you fight over rather than hide behind
  { x: -16, y: 0.6, z: -16, w: 3.0, h: 1.2, d: 3.0, kind: 'cover' },
  { x: -9, y: 0.7, z: -19, w: 2.6, h: 1.4, d: 2.0, kind: 'cover' },
  { x: -19, y: 0.7, z: -9, w: 2.0, h: 1.4, d: 2.6, kind: 'cover' },
  // --- inner: one peekable pillar, not a ring of them
  { x: -8, y: 1.3, z: -8, w: 1.6, h: 2.6, d: 1.6, kind: 'pillar' },
  // --- middle band: staggered cover across the A-B axis. These are what the
  // middle lane was missing; the stagger means neither side can hold the whole
  // band from one spot.
  { x: -15, y: 0.7, z: -1.6, w: 2.2, h: 1.4, d: 2.2, kind: 'cover' },
  { x: -9.0, y: 0.6, z: -4.8, w: 2.6, h: 1.2, d: 1.6, kind: 'crate' },
  { x: -3.5, y: 1.3, z: -6.0, w: 1.5, h: 2.6, d: 1.5, kind: 'pillar' },
  // A low barrier parallel to the spawn lines. One block per quadrant in the
  // middle band left the lane with six cover points against forty-eight in each
  // outer lane: the mid route was a straight run at the centre block. Placement
  // and size were swept rather than guessed (`tools/_sweep.mjs`, now deleted):
  // this piece takes the band from 6 to 32 usable points, and it is low enough
  // to shoot over from standing.
  { x: -11, y: 0.75, z: -2, w: 3.0, h: 1.5, d: 1.0, kind: 'cover' },
  // --- flank crates between the middle and outer rings (moved off the pillars)
  { x: -25.0, y: 0.6, z: -17.5, w: 1.4, h: 1.2, d: 3.0, kind: 'crate' },
  { x: -4, y: 0.6, z: -25, w: 3.0, h: 1.2, d: 1.4, kind: 'crate' },
  { x: -21, y: 0.6, z: -6, w: 2.0, h: 1.2, d: 2.0, kind: 'crate' },
  // --- spawn approach: a single block, so a squad cannot be pinned in its room
  { x: -26, y: 0.9, z: -10, w: 1.6, h: 1.8, d: 2.4, kind: 'cover' },
  // --- outer lanes, the part the lane count did not catch. `tools/lane-audit.mjs`
  // walks each route in 1 m steps and asks how far the nearest cover point is;
  // before these two pieces the north route was 67% of its length further than
  // 4 m from cover, with a 7.9 m hole in the middle. The band counts looked fine
  // (26 points north) because they were concentrated at the two ends, next to
  // spawn. The pieces are staggered -- one behind the route's centre waypoint and
  // one ahead of it -- so neither side can hold the lane from a single angle, and
  // both are low (1.4 m) so the lane stays a sight line rather than a corridor.
  { x: -3.5, y: 0.7, z: -18.0, w: 2.4, h: 1.4, d: 1.6, kind: 'cover' },
  { x: -5.0, y: 0.7, z: -13.5, w: 3.0, h: 1.4, d: 1.2, kind: 'cover' },
  // --- mid lane, same story: 52% of the mid route was more than 4 m from cover
  // and the worst hole was 12.3 m, in the open between the centre block and the
  // north ring. Staggered against the existing `(-9,-4.8)` crate so the two
  // halves of the band are covered from different angles.
  { x: 6.0, y: 0.7, z: 3.0, w: 1.8, h: 1.4, d: 1.8, kind: 'cover' },
];

function expandQuarter(boxes) {
  const out = [];
  const seen = new Set();
  for (const b of boxes) {
    for (const sx of [1, -1]) {
      for (const sz of [1, -1]) {
        const x = round(b.x * sx);
        const z = round(b.z * sz);
        const key = `${x}|${b.y}|${z}|${b.w}|${b.h}|${b.d}`;
        if (seen.has(key)) continue;
        seen.add(key);
        out.push({ ...b, x, z });
      }
    }
  }
  return out;
}

function round(v) {
  return Math.round(v * 1000) / 1000;
}

/** Perimeter walls (single instance each, they sit on the symmetry axes). */
const PERIMETER = [
  { x: 0, y: 1.75, z: -29.5, w: 60, h: 3.5, d: 1.0, kind: 'boundary' },
  { x: 0, y: 1.75, z: 29.5, w: 60, h: 3.5, d: 1.0, kind: 'boundary' },
  { x: -29.5, y: 1.75, z: 0, w: 1.0, h: 3.5, d: 60, kind: 'boundary' },
  { x: 29.5, y: 1.75, z: 0, w: 1.0, h: 3.5, d: 60, kind: 'boundary' },
];

/** The one landmark: a central block, climbable cover's replacement since
 *  there is no jumping. Holding it splits the enemy squad. */
const LANDMARKS = [
  { x: 0, y: 0.9, z: 0, w: 6.0, h: 1.8, d: 6.0, kind: 'center' },
];

export const ARENA_BOXES = [...PERIMETER, ...LANDMARKS, ...expandQuarter(QUARTER)];

export const ARENA_SPAWNS = {
  // yaw is the engine's convention: 0 looks towards -z, +90 towards +x.
  // A watches +x, B watches -x, so both teams start facing each other down the
  // long axis. Getting this wrong is not cosmetic: a team spawned facing the
  // back wall spends the freeze phase turning, and in a bot-only measurement
  // that alone was worth 12 rounds to 0.
  A: [
    { x: -23.5, z: -8.0, yaw: 90 },
    { x: -23.5, z: -4.0, yaw: 90 },
    { x: -23.5, z: 0.0, yaw: 90 },
    { x: -23.5, z: 4.0, yaw: 90 },
    { x: -23.5, z: 8.0, yaw: 90 },
  ],
  B: [
    { x: 23.5, z: -8.0, yaw: -90 },
    { x: 23.5, z: -4.0, yaw: -90 },
    { x: 23.5, z: 0.0, yaw: -90 },
    { x: 23.5, z: 4.0, yaw: -90 },
    { x: 23.5, z: 8.0, yaw: -90 },
  ],
};

/**
 * Team A's routes. Team B's are the exact negation of these, not a second
 * hand-authored list: the map is rotationally symmetric, so a hand-written B
 * could disagree with the geometry and only show up as a slow side advantage.
 *
 * The three lanes are not corridors here -- they are three *angles of approach*
 * across open ground: down the middle past the central block, round the north
 * edge, round the south edge.
 */
const ARENA_ROUTES_A = {
  mid: [
    { x: -21, z: 0 },
    { x: -15, z: 5 },
    { x: -8, z: 8 },
    { x: 0, z: 9 },
    { x: 8, z: 6 },
    { x: 16, z: 2 },
  ],
  north: [
    { x: -22, z: -18 },
    { x: -16, z: -21 },
    { x: -8, z: -16 },
    { x: 0, z: -20 },
    { x: 9, z: -17 },
    { x: 17, z: -19 },
  ],
  south: [
    { x: -22, z: 18 },
    { x: -16, z: 21 },
    { x: -8, z: 16 },
    { x: 0, z: 20 },
    { x: 9, z: 17 },
    { x: 17, z: 19 },
  ],
};

function negateRoute(route) {
  return route.map((p) => ({ x: -p.x, z: -p.z }));
}

export const ARENA_ROUTES = {
  A: ARENA_ROUTES_A,
  // 180° rotation, corridor *across* the lane names: A's north run becomes B's
  // south run. This is not the same as negating each lane into itself -- that
  // would be a mirrored map, which is a different shape, and it silently breaks
  // `laneForMirroredSlot`, whose whole job is pairing A's slot s with B's
  // rotated corridor. Copying the facility's pairing keeps one rule for both
  // maps; tests/maps.test.js asserts the across-lane form directly.
  B: {
    mid: negateRoute(ARENA_ROUTES_A.mid),
    north: negateRoute(ARENA_ROUTES_A.south),
    south: negateRoute(ARENA_ROUTES_A.north),
  },
};

export const ARENA_ENEMY_SPAWN_AREA = {
  A: { minX: 18, maxX: 27, minZ: -10, maxZ: 10 },
  B: { minX: -27, maxX: -18, minZ: -10, maxZ: 10 },
};

// Map registry.
//
// A map is *data*, not a module-level constant: geometry, spawn row, lane
// routes and lane rotation all travel together, so a match can be played on any
// of them without the rest of the game knowing which one it is.
//
// Before this file existed, `MAP_AABBS` and `ROUTES` were imported directly by
// eight modules. That worked with one map and could not survive a second one:
// the collision list, the nav grid, the bot routes and the minimap would all
// have had to agree at import time, which is before the player has chosen
// anything. A map object is now threaded through instead.
//
// Every map must be built the same way, and the invariants are checked in
// tests/maps.test.js rather than trusted:
//
//   1. 180° rotational symmetry about the origin. Cover that is better for one
//      side decides rounds silently; the earlier facility had a one-slot spawn
//      skew worth ~22 percentage points of win rate and nobody noticed for weeks.
//   2. Spawn rows face each other along -x/+x and every slot is on open floor.
//   3. Three lanes reach the enemy half, and the B route is the rotation of A's
//      rather than a second hand-written list that can drift from the geometry.
//   4. The floor is single-storey. There is no jump, so anything that cannot be
//      reached by walking does not exist.

import { MAP, MAP_BOXES, MAP_AABBS, SPAWNS, ROUTES, ENEMY_SPAWN_AREA, LANE_PATTERN } from '../map.js';
import {
  ARENA,
  ARENA_BOXES,
  ARENA_SPAWNS,
  ARENA_ROUTES,
  ARENA_ENEMY_SPAWN_AREA,
} from './arena.js';

/**
 * @typedef {object} MapDef
 * @property {string} id             stable key, used in settings and history
 * @property {string} name           shown in the menu
 * @property {string} blurb          one line on what makes it play differently
 * @property {{minX:number,maxX:number,minZ:number,maxZ:number}} bounds
 * @property {{x:number,z:number}} size
 * @property {Array} boxes           visual + collision + occlusion, one list
 * @property {Array} aabbs           the same boxes in collision form
 * @property {{A:Array,B:Array}} spawns
 * @property {object} routes         per-team, per-lane waypoints
 * @property {object} enemySpawnArea per-team hunt zone
 * @property {string[]} lanePattern  how slots are dealt across the lanes
 */

const FACILITY = {
  ...MAP,
  blurb: 'Üç kapalı şerit, uzun duvarlar: koridorları tutan kazanır.',
  boxes: MAP_BOXES,
  aabbs: MAP_AABBS,
  spawns: SPAWNS,
  routes: ROUTES,
  enemySpawnArea: ENEMY_SPAWN_AREA,
  lanePattern: LANE_PATTERN,
};

const ARENA_MAP = {
  ...ARENA,
  blurb: 'Açık alan, dağınık siper: hiçbir yön güvenli değil.',
  boxes: ARENA_BOXES,
  aabbs: ARENA_BOXES.map((b) => ({
    minX: b.x - b.w / 2,
    maxX: b.x + b.w / 2,
    minY: b.y - b.h / 2,
    maxY: b.y + b.h / 2,
    minZ: b.z - b.d / 2,
    maxZ: b.z + b.d / 2,
    kind: b.kind,
  })),
  spawns: ARENA_SPAWNS,
  routes: ARENA_ROUTES,
  enemySpawnArea: ARENA_ENEMY_SPAWN_AREA,
  // Same dealing order on both maps. Changing it here would change which slot
  // walks which lane, and that is a squad-shape decision, not a map decision.
  lanePattern: LANE_PATTERN,
};

/** Menu order. The facility first: it is the one the tutorial is written for. */
export const MAPS = [FACILITY, ARENA_MAP];

const BY_ID = new Map(MAPS.map((m) => [m.id, m]));

export const DEFAULT_MAP_ID = 'facility';

/**
 * Look a map up by id, falling back to the default rather than throwing.
 *
 * A saved settings file can name a map this build no longer ships (or one from
 * a newer build). Refusing to start over that would be a worse failure than
 * quietly playing the default, which is what every other unknown setting does.
 */
export function getMap(id) {
  return BY_ID.get(id) || BY_ID.get(DEFAULT_MAP_ID);
}

export function mapIds() {
  return MAPS.map((m) => m.id);
}

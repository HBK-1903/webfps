// Shared helper for "5v5 bot-only" measurements.
//
// The tempting one-liner is `game.player.isPlayer = false; game.player.brain =
// createBrain(...)`, which yields four bots on BRAVO and five on ALFA. That is
// not a symmetric experiment, and it does not fail loudly -- it just produces a
// side bias that looks exactly like a map asymmetry:
//
//   measured over 10 seeded matches per configuration (facility)
//     five bots vs four   -> ALFA won 61% of rounds
//     four vs five        -> ALFA won 26%
//     five vs five        -> ALFA won 49%
//
// The 49% is the number that says anything about the map, and getting it
// required giving the mirrored slot on the other team the same brain. Use this
// helper rather than writing the setup by hand.
//
// The brain's RNG is derived from the actor id, mirroring what the engine does
// for a real bot (`game.js` reseeds with `seed + from.id * 7919`), so the two
// extra brains are drawn from the same stream family as everyone else instead of
// being a hand-picked seed that happens to play well.

import { createBrain } from '../src/core/bot.js';
import { mulberry32 } from '../src/core/game.js';

/**
 * Give the player's actor a brain *and* give the mirrored actor on the other
 * team one, so both squads have five active bots.
 *
 * @param {object} game a game created with `createGame`
 * @param {number} seed match seed, used to derive both brains' RNG
 * @returns {object} the game, for chaining
 */
export function mirrorPlayerBrain(game, seed) {
  const p = game.player;
  p.isPlayer = false;
  p.brain = createBrain(p, game.match.profile, { rng: mulberry32(seed + p.id * 7919), lane: 'mid' });
  // The mirror of slot 0 is the other team's slot 0 (see mirrorSlot in map.js).
  const twin = game.match.actors.find((a) => a.team !== p.team && a.index === p.index);
  if (twin && !twin.brain) {
    twin.brain = createBrain(twin, game.match.profile, { rng: mulberry32(seed + twin.id * 7919), lane: 'mid' });
  }
  return game;
}

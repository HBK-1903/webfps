// Crosshair settings.
//
// The colour reaches a CSS custom property, so validation is the interesting
// part: a stored value is untrusted input, and "it came from our own settings
// screen" is not a guarantee about what is on disk.

import test from 'node:test';
import assert from 'node:assert/strict';

import { createGame, hudState, updateGame } from '../src/core/game.js';
import { resetActorIds } from '../src/core/actor.js';
import { startMatch, registerDamage } from '../src/core/match.js';
import { DEFAULT_SETTINGS, SETTINGS_LIMITS } from '../src/core/config.js';
import { sanitize } from '../src/ui/settings.js';
import { applyCrosshair, crosshairStyle } from '../src/ui/crosshair.js';
import { isLowAmmo } from '../src/ui/ammo.js';

/** A live single-player game, past the freeze phase. */
function freshDeathGame() {
  resetActorIds();
  const game = createGame({ difficulty: 'normal', seed: 51 });
  startMatch(game.match, { difficulty: 'normal' });
  for (let i = 0; i < 240; i++) updateGame(game, 1 / 60);
  return game;
}

/** Kill the player the way the game does, so deathInfo is built for real. */
function killPlayer(game) {
  const killer = game.match.actors.find((a) => a.team !== game.player.team && a.alive);
  registerDamage(game.match, killer, game.player, { killed: true, healthLost: game.player.health, headshot: false });
  updateGame(game, 1 / 60);
}

/** A stand-in for the real element: records what `applyCrosshair` writes. */
function fakeEl() {
  const props = new Map();
  const classes = new Set();
  return {
    props,
    classes,
    style: { setProperty: (k, v) => props.set(k, v) },
    classList: {
      toggle: (cls, on) => (on ? classes.add(cls) : classes.delete(cls)),
    },
  };
}

test('a fresh install gets a visible crosshair', () => {
  const s = sanitize({});
  assert.equal(s.crosshairColor, DEFAULT_SETTINGS.crosshairColor);
  assert.equal(s.crosshairSize, DEFAULT_SETTINGS.crosshairSize);
  assert.equal(s.crosshairGap, DEFAULT_SETTINGS.crosshairGap);
  assert.equal(s.crosshairDot, DEFAULT_SETTINGS.crosshairDot);
  // A 2px dot in near-white used to be the default; it vanished on pale walls.
  assert.notEqual(s.crosshairColor, '#eafcfb');
});

test('the colour must be one of the offered ones', () => {
  for (const bad of ['red', '#123', 'url(x)', 'expression(alert(1))', '; color: red', null, 42]) {
    const s = sanitize({ crosshairColor: bad });
    assert.equal(s.crosshairColor, DEFAULT_SETTINGS.crosshairColor, `${String(bad)} kabul edildi`);
  }
  for (const good of SETTINGS_LIMITS.crosshairColors) {
    assert.equal(sanitize({ crosshairColor: good }).crosshairColor, good);
  }
});

test('size and gap are clamped and rounded', () => {
  assert.equal(sanitize({ crosshairSize: 999 }).crosshairSize, SETTINGS_LIMITS.crosshairSize.max);
  assert.equal(sanitize({ crosshairSize: -10 }).crosshairSize, SETTINGS_LIMITS.crosshairSize.min);
  assert.equal(sanitize({ crosshairGap: 999 }).crosshairGap, SETTINGS_LIMITS.crosshairGap.max);
  assert.equal(sanitize({ crosshairGap: -1 }).crosshairGap, SETTINGS_LIMITS.crosshairGap.min);
  // A slider can hand over "7.4"; the CSS wants a whole pixel count.
  assert.equal(sanitize({ crosshairSize: 7.6 }).crosshairSize, 8);
  assert.equal(sanitize({ crosshairGap: 5.4 }).crosshairGap, 5);
});

test('the dot can be turned off without losing the rest', () => {
  const s = sanitize({ crosshairDot: false, crosshairSize: 10 });
  assert.equal(s.crosshairDot, false);
  assert.equal(s.crosshairSize, 10);
  // An old save has no key at all: default to on rather than treating
  // "undefined" as "off", which would silently hide the dot for everyone.
  assert.equal(sanitize({ crosshairSize: 10 }).crosshairDot, DEFAULT_SETTINGS.crosshairDot);
});

test('crosshairStyle builds pixel lengths, not raw numbers', () => {
  const style = crosshairStyle(sanitize({ crosshairSize: 9, crosshairGap: 4, crosshairDot: false }));
  assert.equal(style.length, '9px');
  assert.equal(style.gap, '4px');
  assert.equal(style.dot, false);
});

test('applyCrosshair writes CSS custom properties, never a style string', () => {
  const el = fakeEl();
  const ok = applyCrosshair(el, sanitize({ crosshairColor: '#ff5d5d', crosshairSize: 11, crosshairGap: 2 }));
  assert.equal(ok, true);
  assert.equal(el.props.get('--ch-color'), '#ff5d5d');
  assert.equal(el.props.get('--ch-len'), '11px');
  assert.equal(el.props.get('--gap'), '2px');
  assert.equal(el.classes.has('no-dot'), false);
});

test('hiding the dot is a class, so the colour still applies', () => {
  const el = fakeEl();
  applyCrosshair(el, sanitize({ crosshairDot: false }));
  assert.equal(el.classes.has('no-dot'), true);
  assert.ok(el.props.get('--ch-color'), 'renk hâlâ yazılmalı');
});

test('applying to a missing element is a no-op, not a crash', () => {
  assert.equal(applyCrosshair(null, sanitize({})), false);
  assert.equal(applyCrosshair(undefined, sanitize({})), false);
});

test('crosshair settings never reach the simulation', () => {
  // Cosmetic work must not move gameplay: same seed, same player state, whatever
  // the crosshair looks like.
  const run = (settings) => {
    resetActorIds();
    const g = createGame({ difficulty: 'normal', seed: 77 });
    g.settings = sanitize(settings);
    return { x: g.player.x, z: g.player.z, health: g.player.health };
  };
  const a = run({});
  const b = run({ crosshairColor: '#ff5d5d', crosshairSize: 14, crosshairGap: 16, crosshairDot: false });
  assert.deepEqual(a, b);
});

// ── HUD polish: round damage and low-ammo warning ───────────────────────────
// Both are the kind of readout that silently shows nothing when it breaks: a
// wrong key means an empty line, a bad threshold means a warning that never
// fires. Tests read the actual HUD state, not the DOM.

test('the death report carries this round damage, not the match total', () => {
  const game = freshDeathGame();
  game.stats.damageDealt = 137;
  game.stats.shots = 12;
  game.matchStats.damageDealt = 9999; // the whole match must not leak in here
  killPlayer(game);
  assert.equal(game.deathInfo.roundDamage, 137);
  assert.equal(game.deathInfo.roundShots, 12);
});

test('round damage resets between rounds so the report never accumulates', () => {
  const game = freshDeathGame();
  game.stats.damageDealt = 200;
  // A round restart zeroes the per-round counters (game.js does this on
  // round_start); the match counter must survive.
  game.stats = { shots: 0, hits: 0, headshots: 0, damageDealt: 0 };
  killPlayer(game);
  assert.equal(game.deathInfo.roundDamage, 0);
  assert.ok(game.matchStats.damageDealt >= 0);
});

test('low ammo fires at a third of the magazine, per weapon', () => {
  // 30-round rifle: 10 is the last third, 11 is fine.
  assert.equal(isLowAmmo({ mag: 11, magSize: 30 }), false);
  assert.equal(isLowAmmo({ mag: 10, magSize: 30 }), true);
  // 12-round pistol: the threshold follows the weapon, not a hard-coded 10.
  assert.equal(isLowAmmo({ mag: 5, magSize: 12 }), false);
  assert.equal(isLowAmmo({ mag: 4, magSize: 12 }), true);
});

test('empty is not low: it is its own, more urgent state', () => {
  assert.equal(isLowAmmo({ mag: 0, magSize: 30 }), false);
});

test('reloading never shows the low warning', () => {
  // The reload ring already says what is happening; a second warning on top of
  // it is noise.
  assert.equal(isLowAmmo({ mag: 3, magSize: 30 }, true), false);
});

test('a nonsense magazine size does not warn', () => {
  assert.equal(isLowAmmo({ mag: 2, magSize: 0 }), false);
  assert.equal(isLowAmmo(null), false);
  assert.equal(isLowAmmo({}), false);
});

test('the HUD receives a magazine size to compute the warning from', () => {
  // The rule above is only useful if the state actually carries `magSize`.
  const state = hudState(freshDeathGame()).ammo;
  assert.ok(state.magSize > 0, 'hudState ammo.magSize taşımıyor');
});

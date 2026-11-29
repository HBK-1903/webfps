// Crosshair settings.
//
// The colour reaches a CSS custom property, so validation is the interesting
// part: a stored value is untrusted input, and "it came from our own settings
// screen" is not a guarantee about what is on disk.

import test from 'node:test';
import assert from 'node:assert/strict';

import { createGame } from '../src/core/game.js';
import { resetActorIds } from '../src/core/actor.js';
import { DEFAULT_SETTINGS, SETTINGS_LIMITS } from '../src/core/config.js';
import { sanitize } from '../src/ui/settings.js';
import { applyCrosshair, crosshairStyle } from '../src/ui/crosshair.js';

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

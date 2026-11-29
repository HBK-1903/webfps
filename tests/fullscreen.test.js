// Fullscreen + Keyboard Lock.
//
// This module talks to browser APIs that do not exist in Node (requestFullscreen,
// navigator.keyboard.lock), so every test drives it with a fake. What matters is
// the contract: never throw, always report what really happened, and never claim
// a lock that was refused.

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  LOCKED_KEYS,
  enterGameFullscreen,
  exitGameFullscreen,
  isFullscreen,
  keyboardLockSupported,
  watchFullscreen,
} from '../src/ui/fullscreen.js';

/**
 * A browser-shaped fake.
 *
 * @param {object} opts
 * @param {boolean} [opts.fullscreenWorks] requestFullscreen resolves
 * @param {boolean} [opts.hasKeyboard] navigator.keyboard exists
 * @param {boolean} [opts.lockWorks] keyboard.lock resolves
 */
function fakeBrowser({ fullscreenWorks = true, hasKeyboard = true, lockWorks = true } = {}) {
  const calls = [];
  const el = {
    async requestFullscreen() {
      calls.push('requestFullscreen');
      if (!fullscreenWorks) throw new Error('denied');
      doc.fullscreenElement = el;
    },
  };
  const doc = {
    documentElement: el,
    fullscreenElement: null,
    listeners: {},
    async exitFullscreen() {
      calls.push('exitFullscreen');
      doc.fullscreenElement = null;
    },
    addEventListener(type, fn) {
      (doc.listeners[type] ||= []).push(fn);
    },
    removeEventListener(type, fn) {
      doc.listeners[type] = (doc.listeners[type] || []).filter((f) => f !== fn);
    },
    dispatch(type) {
      for (const fn of doc.listeners[type] || []) fn();
    },
  };
  const nav = {};
  if (hasKeyboard) {
    nav.keyboard = {
      async lock(keys) {
        calls.push(['lock', keys]);
        if (!lockWorks) throw new Error('refused');
      },
      unlock() {
        calls.push('unlock');
      },
    };
  }
  const win = { navigator: nav };
  return { doc, win, calls, el };
}

test('a browser without the Keyboard Lock API is detected as such', () => {
  assert.equal(keyboardLockSupported({ navigator: {} }), false);
  assert.equal(keyboardLockSupported({}), false);
  assert.equal(keyboardLockSupported(null), false);
  assert.equal(keyboardLockSupported({ navigator: { keyboard: { lock() {} } } }), true);
});

test('a browser without requestFullscreen is reported, not crashed on', async () => {
  const res = await enterGameFullscreen({ doc: { documentElement: {} }, win: {} });
  assert.deepEqual(res, { fullscreen: false, locked: false, reason: 'unsupported' });
});

test('fullscreen plus lock: both reported as taken', async () => {
  const { doc, win, calls } = fakeBrowser();
  const res = await enterGameFullscreen({ doc, win });
  assert.deepEqual(res, { fullscreen: true, locked: true, reason: null });
  assert.ok(calls.includes('requestFullscreen'));
  assert.ok(Array.isArray(calls.find((c) => Array.isArray(c))?.[1]), 'lock() called with a key list');
});

test('the locked key list contains the keys the browser would steal', () => {
  // Ctrl+W is the one that matters: crouch-walk forward used to close the tab.
  assert.ok(LOCKED_KEYS.includes('KeyW'));
  // Escape is locked so a pause keypress reaches the game; holding it still
  // leaves fullscreen, which is the browser's own rule.
  assert.ok(LOCKED_KEYS.includes('Escape'));
  assert.ok(LOCKED_KEYS.includes('Tab'));
});

test('a refused fullscreen request is returned, not thrown', async () => {
  const { doc, win } = fakeBrowser({ fullscreenWorks: false });
  const res = await enterGameFullscreen({ doc, win });
  assert.equal(res.fullscreen, false);
  assert.equal(res.locked, false);
  assert.ok(res.reason, 'refusal must say why');
});

test('fullscreen without the lock API still succeeds, and says so', async () => {
  // Firefox and Safari land here: fullscreen works, the lock does not exist.
  const { doc, win } = fakeBrowser({ hasKeyboard: false });
  const res = await enterGameFullscreen({ doc, win });
  assert.equal(res.fullscreen, true);
  assert.equal(res.locked, false);
  assert.equal(res.reason, 'no-keyboard-lock');
});

test('a refused keyboard lock does not undo fullscreen', async () => {
  const { doc, win } = fakeBrowser({ lockWorks: false });
  const res = await enterGameFullscreen({ doc, win });
  assert.equal(res.fullscreen, true, 'fullscreen is still worth having');
  assert.equal(res.locked, false);
  assert.equal(doc.fullscreenElement, doc.documentElement, 'fullscreen must survive a lock refusal');
});

test('leaving fullscreen unlocks the keyboard first and reports the result', async () => {
  const { doc, win, calls } = fakeBrowser();
  await enterGameFullscreen({ doc, win });
  const out = await exitGameFullscreen({ doc, win });
  assert.equal(out, true);
  assert.ok(calls.includes('unlock'), 'unlock must be attempted');
  assert.ok(calls.includes('exitFullscreen'));
  assert.equal(isFullscreen(doc), false);
});

test('leaving when nothing is fullscreen is a no-op that returns true', async () => {
  const { doc, win } = fakeBrowser();
  const out = await exitGameFullscreen({ doc, win });
  assert.equal(out, true);
  assert.equal(isFullscreen(doc), false);
});

test('an exitFullscreen that throws is swallowed', async () => {
  const { doc, win } = fakeBrowser();
  await enterGameFullscreen({ doc, win });
  doc.exitFullscreen = async () => {
    throw new Error('nope');
  };
  const out = await exitGameFullscreen({ doc, win });
  assert.equal(out, false, 'a failed exit must be reported, not thrown');
});

test('watchFullscreen reports the real state, including leaving by other means', () => {
  const { doc } = fakeBrowser();
  const seen = [];
  const stop = watchFullscreen((fs) => seen.push(fs), { doc });

  // Someone enters fullscreen through the browser's own UI.
  doc.fullscreenElement = doc.documentElement;
  doc.dispatch('fullscreenchange');
  assert.deepEqual(seen, [true]);

  // And leaves it with F11, without going through our code.
  doc.fullscreenElement = null;
  doc.dispatch('fullscreenchange');
  assert.deepEqual(seen, [true, false]);

  stop();
  doc.dispatch('fullscreenchange');
  assert.equal(seen.length, 2, 'unsubscribed listener must not fire again');
});

test('watchFullscreen on a document with no listener support is harmless', () => {
  const stop = watchFullscreen(() => {}, { doc: {} });
  assert.equal(typeof stop, 'function');
  stop();
});

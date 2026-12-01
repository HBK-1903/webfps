// Fullscreen + Keyboard Lock.
//
// Browser FPS games hit a wall that no amount of preventDefault() can break:
// a handful of shortcuts (Ctrl+W, Ctrl+T, Ctrl+N, Ctrl+Tab) are reserved by the
// browser and never reach page script. The only sanctioned way around it is the
// Keyboard Lock API, and that API only works while the document is in fullscreen
// that *the page itself* requested, from a secure origin.
//
// Support is Chromium-only. Firefox and Safari have no navigator.keyboard, so
// there fullscreen is the whole gain and the reserved combos stay out of reach;
// that is a browser limitation, not something this module can paper over. Every
// entry point therefore reports what actually happened instead of assuming.

/**
 * Does this browser expose the Keyboard Lock API at all?
 *
 * Checked as a capability of `navigator`, not of the document: without it the
 * feature is simply absent and the caller should not offer it.
 */
export function keyboardLockSupported(win = globalThis) {
  return Boolean(win?.navigator?.keyboard?.lock);
}

/** Is the page currently rendering fullscreen? */
export function isFullscreen(doc = globalThis.document) {
  return Boolean(doc?.fullscreenElement);
}

/**
 * Keys to lock while playing.
 *
 * Only the ones the browser would otherwise keep for itself need listing; the
 * rest already reach the game through ordinary keydown events. Locking `KeyW`
 * is what turns Ctrl+W from "close the tab" into "crouch-walk forward".
 */
export const LOCKED_KEYS = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyT', 'KeyN', 'Tab', 'Escape'];

/**
 * Enter fullscreen and take the keyboard if the browser allows it.
 *
 * Must be called from a user gesture (a click or a key press) — browsers reject
 * fullscreen requests that arrive without one. Never throws: a refusal is a
 * normal outcome (Firefox, Safari, a page not focused, a second request while
 * one is pending) and the caller gets it as a value.
 *
 * @returns {Promise<{fullscreen:boolean, locked:boolean, reason:string|null}>}
 */
export async function enterGameFullscreen({ doc = globalThis.document, win = globalThis } = {}) {
  const el = doc?.documentElement || doc?.body;
  if (!el?.requestFullscreen) {
    return { fullscreen: false, locked: false, reason: 'unsupported' };
  }

  let fullscreen = false;
  try {
    await el.requestFullscreen({ navigationUI: 'hide' });
    fullscreen = true;
  } catch (err) {
    // A rejected promise here is usually "not a user gesture" or "denied by
    // policy". Both are normal; report and let the game run windowed.
    return { fullscreen: false, locked: false, reason: err?.name || 'rejected' };
  }

  if (!keyboardLockSupported(win)) {
    // Fullscreen alone still helps: the page owns the whole screen, and Escape
    // leaves fullscreen before it reaches the game.
    return { fullscreen, locked: false, reason: 'no-keyboard-lock' };
  }

  try {
    await win.navigator.keyboard.lock(LOCKED_KEYS);
    return { fullscreen, locked: true, reason: null };
  } catch (err) {
    return { fullscreen, locked: false, reason: err?.name || 'lock-rejected' };
  }
}

/**
 * Leave fullscreen and give the keyboard back.
 *
 * Exiting fullscreen releases a keyboard lock implicitly, but browsers differ
 * on the timing, so an explicit unlock is issued first where available. Never
 * throws: leaving fullscreen is never worth an exception mid-match.
 *
 * @returns {Promise<boolean>} whether the document is out of fullscreen after
 *   the attempt.
 */
export async function exitGameFullscreen({ doc = globalThis.document, win = globalThis } = {}) {
  try {
    win?.navigator?.keyboard?.unlock?.();
  } catch {
    /* nothing to unlock, or the API is missing */
  }
  if (!doc?.fullscreenElement || !doc.exitFullscreen) return !doc?.fullscreenElement;
  try {
    await doc.exitFullscreen();
  } catch {
    return false;
  }
  return !doc.fullscreenElement;
}

/**
 * Keep the keyboard lock honest across fullscreen changes.
 *
 * A player can leave fullscreen without going through us — F11, Escape, the
 * browser's own UI. When that happens the lock is gone, so the reported state
 * is corrected here rather than drifting out of sync with reality.
 *
 * @returns {() => void} unsubscribe
 */
export function watchFullscreen(onChange, { doc = globalThis.document } = {}) {
  if (!doc?.addEventListener) return () => {};
  const handler = () => onChange(isFullscreen(doc));
  doc.addEventListener('fullscreenchange', handler);
  return () => doc.removeEventListener('fullscreenchange', handler);
}

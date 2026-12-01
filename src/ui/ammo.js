// Ammo readouts that the HUD colours differently.
//
// Kept as a pure function rather than a condition buried in the render loop:
// "when does low ammo start" is a rule worth stating once and testing directly,
// and a threshold that never fires is invisible in a screenshot.

/**
 * Is the magazine low enough to warn about?
 *
 * A third of the magazine, derived from the weapon rather than hard-coded, so a
 * 12-round pistol warns at 4 and a 30-round rifle at 10. Empty is a different
 * state and is never "low" — the HUD shows it in the danger colour instead, and
 * while reloading the ring already explains what is happening.
 *
 * @param {{mag:number, magSize:number}} ammo
 * @param {boolean} [reloading]
 * @returns {boolean}
 */
export function isLowAmmo(ammo, reloading = false) {
  if (!ammo || reloading) return false;
  const mag = Number(ammo.mag) || 0;
  if (mag <= 0) return false;
  const magSize = Number(ammo.magSize) || 0;
  if (magSize <= 0) return false;
  return mag <= Math.max(1, Math.floor(magSize / 3));
}

// Settings persistence (localStorage) with validation, so a corrupt or old
// payload can never wedge the game.

import { DEFAULT_SETTINGS, SETTINGS_LIMITS } from '../core/config.js';
import { mapIds, DEFAULT_MAP_ID } from '../core/maps/index.js';

const KEY = 'sifirnokta.settings.v1';

export function loadSettings() {
  const settings = { ...DEFAULT_SETTINGS };
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return settings;
    const parsed = JSON.parse(raw);
    return sanitize({ ...settings, ...parsed });
  } catch {
    return settings;
  }
}

export function sanitize(input) {
  const out = { ...DEFAULT_SETTINGS };
  if (typeof input !== 'object' || !input) return out;
  const clamp = (v, { min, max }, fallback) => {
    const n = Number(v);
    if (!Number.isFinite(n)) return fallback;
    return Math.max(min, Math.min(max, n));
  };
  out.sensitivity = clamp(input.sensitivity, SETTINGS_LIMITS.sensitivity, DEFAULT_SETTINGS.sensitivity);
  out.volume = clamp(input.volume, SETTINGS_LIMITS.volume, DEFAULT_SETTINGS.volume);
  out.fov = clamp(input.fov, SETTINGS_LIMITS.fov, DEFAULT_SETTINGS.fov);
  out.quality = SETTINGS_LIMITS.qualities.includes(input.quality) ? input.quality : DEFAULT_SETTINGS.quality;
  out.shake = Boolean(input.shake);
  // Absent means "off"/default rather than false-y garbage: an old save file
  // written before these existed must not come back as NaN sensitivity.
  out.invertY = Boolean(input.invertY);
  out.adsSensitivity = clamp(input.adsSensitivity, SETTINGS_LIMITS.adsSensitivity, DEFAULT_SETTINGS.adsSensitivity);
  // The colour is validated against a known set, never passed through: it lands
  // on a CSS custom property, and an arbitrary string there is not a config
  // value, it is an injection point.
  out.crosshairColor = SETTINGS_LIMITS.crosshairColors.includes(input.crosshairColor)
    ? input.crosshairColor
    : DEFAULT_SETTINGS.crosshairColor;
  out.crosshairSize = Math.round(clamp(input.crosshairSize, SETTINGS_LIMITS.crosshairSize, DEFAULT_SETTINGS.crosshairSize));
  out.crosshairGap = Math.round(clamp(input.crosshairGap, SETTINGS_LIMITS.crosshairGap, DEFAULT_SETTINGS.crosshairGap));
  out.crosshairDot = input.crosshairDot === undefined ? DEFAULT_SETTINGS.crosshairDot : Boolean(input.crosshairDot);
  out.difficulty = ['easy', 'normal', 'hard'].includes(input.difficulty) ? input.difficulty : DEFAULT_SETTINGS.difficulty;
  // Validated against the registry, not passed through: a save file from a build
  // that shipped a map this one does not have must fall back rather than hand
  // `createGame` an id it will reject.
  out.map = mapIds().includes(input.map) ? input.map : DEFAULT_MAP_ID;
  return out;
}

export function saveSettings(settings) {
  try {
    localStorage.setItem(KEY, JSON.stringify(sanitize(settings)));
    return true;
  } catch {
    return false;
  }
}


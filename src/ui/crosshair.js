// Applying crosshair settings to the DOM.
//
// Kept out of main.js so it can be tested without booting the whole app: the
// interesting part is not "set a CSS variable", it is the validation. The colour
// lands on a CSS custom property, so a value from localStorage must never reach
// it unchecked.

/** Values the crosshair can take, after validation. */
export function crosshairStyle(settings) {
  const colour = settings.crosshairColor;
  return {
    color: colour,
    length: `${settings.crosshairSize}px`,
    gap: `${settings.crosshairGap}px`,
    dot: Boolean(settings.crosshairDot),
  };
}

/**
 * Write a crosshair style onto an element via CSS custom properties.
 *
 * Properties are set with `setProperty`, never by building a `style` attribute
 * string: a colour that somehow slipped past validation then becomes an invalid
 * property value (ignored by the browser) rather than a new declaration.
 *
 * @returns {boolean} false when there is no element to style
 */
export function applyCrosshair(el, settings) {
  if (!el) return false;
  const style = crosshairStyle(settings);
  el.style.setProperty('--ch-color', style.color);
  el.style.setProperty('--ch-len', style.length);
  el.style.setProperty('--gap', style.gap);
  el.classList.toggle('no-dot', !style.dot);
  return true;
}

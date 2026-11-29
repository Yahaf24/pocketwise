// App setting (D11): the user can turn celebration animations off, even when the operating system's
// "reduce motion" is not on. Stored in LocalStorage (V1 storage). Default: on.
// When off, the goal light and the "הגעת ליעד!" message still show; only the moving effects
// (party lights, fireworks, confetti, emoji, money rain, the flashing dot) are skipped.

const KEY = "pocketwise.settings.celebrationAnimations";

/** The user's in-app choice. True unless they turned it off. */
export function celebrationAnimationsEnabled() {
  try {
    return localStorage.getItem(KEY) !== "off";
  } catch {
    return true; // storage blocked: fall back to the default
  }
}

/** Save the user's in-app choice. */
export function setCelebrationAnimationsEnabled(enabled) {
  try {
    localStorage.setItem(KEY, enabled ? "on" : "off");
  } catch {
    // storage blocked: the choice lasts only until the page is reloaded
  }
  document.documentElement.classList.toggle("pw-no-celebration-motion", !enabled);
}

/** Moving celebration effects may run only if the app setting is on AND the OS doesn't ask for reduced motion. */
export function celebrationMotionAllowed() {
  const osReduced = typeof window.matchMedia === "function"
    && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  return celebrationAnimationsEnabled() && !osReduced;
}

// Apply the saved choice to the page as soon as this module loads (used by the CSS for the flashing dot).
document.documentElement.classList.toggle("pw-no-celebration-motion", !celebrationAnimationsEnabled());

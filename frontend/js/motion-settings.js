// App settings, each on its own: celebration animations and celebration sounds. The first covers every moving effect (money rain, party lights,
// fireworks, confetti, emoji, the flashing dot), even when the operating system's "reduce motion" is not on.
// Saved in this browser (localStorage, V1 storage). Default: on. Key and API from Rahaf's PR #11.
// When off, the goal light and the "הגעת ליעד!" message still show; only the moving effects are skipped.

const SETTING_KEY = "pocketwise.celebrations"; // "off" = the user turned celebration animations off
const SOUND_KEY = "pocketwise.sounds"; // "on" or "off"; missing until the user touches either setting

/** True unless the user turned celebrations off. Defaults to on if storage is unavailable. */
export function celebrationsEnabled() {
  try {
    return localStorage.getItem(SETTING_KEY) !== "off";
  } catch {
    return true;
  }
}

/** True unless the user turned sounds off. */
export function soundsEnabled() {
  try {
    const choice = localStorage.getItem(SOUND_KEY);
    // There used to be one setting for both, so someone who turned it off still hears nothing.
    return choice ? choice !== "off" : celebrationsEnabled();
  } catch {
    return true;
  }
}

/** Save the sound choice in this browser. Returns false if it couldn't be saved. */
export function setSoundsEnabled(enabled) {
  try {
    localStorage.setItem(SOUND_KEY, enabled ? "on" : "off");
    return true;
  } catch {
    return false;
  }
}

/** Save the user's choice in this browser. Returns false if it couldn't be saved (e.g. private mode). */
export function setCelebrationsEnabled(enabled) {
  document.documentElement.classList.toggle("pw-no-celebration-motion", !enabled);
  try {
    // Keep the sound as it is now, so that changing the animations never changes it.
    if (!localStorage.getItem(SOUND_KEY)) setSoundsEnabled(soundsEnabled());
    if (enabled) localStorage.removeItem(SETTING_KEY);
    else localStorage.setItem(SETTING_KEY, "off");
    return true;
  } catch {
    return false;
  }
}

/** Moving celebration effects may run only if the setting is on AND the OS doesn't ask for reduced motion. */
export function celebrationMotionAllowed() {
  const osReduced = typeof window.matchMedia === "function"
    && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  return celebrationsEnabled() && !osReduced;
}

// Apply the saved choice to the page as soon as this module loads (used by the CSS for the flashing dot).
document.documentElement.classList.toggle("pw-no-celebration-motion", !celebrationsEnabled());

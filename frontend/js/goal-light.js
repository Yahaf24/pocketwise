// Goal light (D11): shows the light from goal_light(status) in the engine and celebrates
// the moment the savings goal is reached.
//   "on_track"  -> steady green, "בדרך ליעד"
//   "celebrate" -> flashing green, "הגעת ליעד! 🎉", plus party lights, fireworks, confetti, emoji and money rain
//   "off"       -> amber, "נדרשת התאמה" (never red: no financial shaming, CLAUDE.md rule 9)
// Display only: it never computes or changes amounts.

import { celebrationSound } from "./celebration-sound.js";
import { t } from "./i18n.js";
import { moneyRain } from "./money-rain.js";
import { partyLights } from "./party-lights.js";
import { celebrationMotionAllowed } from "./motion-settings.js";

export const GOAL_LIGHT_LABELS = {
  off: t("נדרשת התאמה"),
  on_track: t("בדרך ליעד"),
  celebrate: t("הגעת ליעד! 🎉"),
};
const CELEBRATION_MS = 5500;
const BANNER_MS = 8000;
const lastLight = new WeakMap();

/** The status badge of one goal card. It only shows the state; the celebration is started elsewhere. */
export function lightBadge(light) {
  const badge = document.createElement("div"), dot = document.createElement("span"), label = document.createElement("span");
  badge.className = `pw-goal-light pw-goal-light--${light}`;
  dot.className = "pw-goal-light__dot";
  dot.setAttribute("aria-hidden", "true");
  label.className = "pw-goal-light__label";
  label.textContent = GOAL_LIGHT_LABELS[light];
  badge.append(dot, label);
  return badge;
}

/**
 * Celebrate only on the change to "celebrate", not on every page load while the goal stays reached
 * (same rule as shouldCelebrate() in money-rain.js). An unknown previous light (first render) does not celebrate.
 */
export function shouldCelebrateLight(previousLight, newLight) {
  return newLight === "celebrate" && previousLight !== undefined && previousLight !== "celebrate";
}

/**
 * Draw the goal light into `container`.
 * @param {HTMLElement} container
 * @param {"off"|"on_track"|"celebrate"} light  value of goal_light(status)
 * @param {{previousLight?: string, currency?: "ILS"|"USD"}} options
 *   previousLight: the light before this change (e.g. read from LocalStorage). Defaults to the last light
 *   drawn in this container during this visit.
 */
export function renderGoalLight(container, light, { previousLight, currency = "ILS" } = {}) {
  if (!(light in GOAL_LIGHT_LABELS)) throw new Error(`Unknown goal light: ${light}`);
  const previous = previousLight !== undefined ? previousLight : lastLight.get(container);
  lastLight.set(container, light);

  container.className = `pw-goal-light pw-goal-light--${light}`;
  container.setAttribute("role", "status");
  container.setAttribute("aria-live", "polite");
  container.innerHTML = '<span class="pw-goal-light__dot" aria-hidden="true"></span><span class="pw-goal-light__label"></span>';
  container.querySelector(".pw-goal-light__label").textContent = GOAL_LIGHT_LABELS[light];

  if (shouldCelebrateLight(previous, light)) return celebrate({ currency });
  return Promise.resolve();
}

/** The full celebration. Resolves when every effect has finished and removed itself. */
export function celebrate({ currency = "ILS" } = {}) {
  showBanner();
  celebrationSound();
  return Promise.all([
    partyLights({ durationMs: CELEBRATION_MS }),
    fireworks(CELEBRATION_MS),
    moneyRain({ currency, durationMs: 3500 }),
  ]);
}

function showBanner() {
  document.querySelector(".pw-celebration-banner")?.remove();
  const banner = document.createElement("div");
  banner.className = "pw-celebration-banner";
  banner.setAttribute("role", "alert");
  banner.innerHTML = '<span class="pw-celebration-banner__emoji" aria-hidden="true">🎉🎊</span>'
    + `<strong>${t("כל הכבוד, עשית את זה!")}</strong>`
    + `<span>${t("הגעת ליעד בזכות ההתמדה שלך. זה הישג גדול, ויש לך כל סיבה להיות גאה.")}</span>`
    + `<span>${t("מה היעד הבא שלך?")}</span>`;
  document.body.appendChild(banner);
  setTimeout(() => banner.classList.add("pw-celebration-banner--out"), BANNER_MS - 600);
  setTimeout(() => banner.remove(), BANNER_MS);
}

/* ---------- fireworks, confetti and emoji on one canvas ---------- */

const COLORS = ["#1F6B57", "#7FD1B9", "#F2C14E", "#F07A62", "#7C6CF2", "#3AA0FF", "#FFFFFF"];
const EMOJI = ["🎉", "🎊", "✨", "🥳", "🎆", "❤️"];

function fireworks(durationMs) {
  if (!celebrationMotionAllowed()) return Promise.resolve();
  return new Promise((resolve) => {
    const canvas = document.createElement("canvas");
    canvas.className = "pw-celebration";
    canvas.setAttribute("aria-hidden", "true");
    document.body.appendChild(canvas);
    const ctx = canvas.getContext("2d");
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    let W = 0, H = 0;
    const resize = () => {
      W = window.innerWidth; H = window.innerHeight;
      canvas.width = W * dpr; canvas.height = H * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener("resize", resize);

    const rand = (a, b) => a + Math.random() * (b - a);
    const pick = (list) => list[Math.floor(Math.random() * list.length)];
    let rockets = [], sparks = [];
    const confetti = Array.from({ length: 120 }, () => ({
      x: rand(0, W), y: rand(-H, 0), w: rand(6, 11), h: rand(8, 16),
      vy: rand(2, 4.5), vx: rand(-1, 1), rot: rand(0, Math.PI), vr: rand(-0.15, 0.15), color: pick(COLORS),
    }));
    const emoji = Array.from({ length: 16 }, () => ({
      x: rand(0.05, 0.95) * W, y: H + rand(0, 300), vy: rand(2, 3.6), size: rand(26, 44), ch: pick(EMOJI), sway: rand(0, 6),
    }));
    const start = performance.now();
    let lastLaunch = 0;

    const explode = (r) => {
      for (let k = 0; k < 70; k++) {
        const a = (Math.PI * 2 * k) / 70, s = rand(2, 6.5);
        sparks.push({ x: r.x, y: r.y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 1, color: Math.random() < 0.3 ? "#FFFFFF" : r.color });
      }
    };

    const frame = (now) => {
      const t = now - start;
      ctx.clearRect(0, 0, W, H);
      if (t < durationMs - 1500 && now - lastLaunch > 400) {
        rockets.push({ x: rand(0.15, 0.85) * W, y: H, vy: -rand(9, 12.5), target: rand(0.2, 0.45) * H, color: pick(COLORS) });
        lastLaunch = now;
      }
      rockets = rockets.filter((r) => {
        r.y += r.vy; r.vy += 0.12;
        ctx.fillStyle = r.color; ctx.beginPath(); ctx.arc(r.x, r.y, 3, 0, Math.PI * 2); ctx.fill();
        if (r.y <= r.target || r.vy >= 0) { explode(r); return false; }
        return true;
      });
      sparks = sparks.filter((p) => {
        p.x += p.vx; p.y += p.vy; p.vy += 0.06; p.vx *= 0.985; p.life -= 0.016;
        ctx.globalAlpha = Math.max(p.life, 0); ctx.fillStyle = p.color;
        ctx.beginPath(); ctx.arc(p.x, p.y, 2.4, 0, Math.PI * 2); ctx.fill();
        return p.life > 0;
      });
      ctx.globalAlpha = 1;
      for (const c of confetti) {
        c.y += c.vy; c.x += c.vx + Math.sin((t + c.x) / 300) * 0.6; c.rot += c.vr;
        ctx.save(); ctx.translate(c.x, c.y); ctx.rotate(c.rot);
        ctx.fillStyle = c.color; ctx.fillRect(-c.w / 2, -c.h / 2, c.w, c.h); ctx.restore();
      }
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      for (const e of emoji) {
        e.y -= e.vy;
        ctx.font = `${e.size}px 'Segoe UI Emoji','Apple Color Emoji','Noto Color Emoji',sans-serif`;
        ctx.fillText(e.ch, e.x + Math.sin(t / 400 + e.sway) * 14, e.y);
      }
      canvas.style.opacity = String(t > durationMs - 800 ? Math.max(0, (durationMs - t) / 800) : 1);
      if (t < durationMs) requestAnimationFrame(frame);
      else { window.removeEventListener("resize", resize); canvas.remove(); resolve(); }
    };
    requestAnimationFrame(frame);
  });
}

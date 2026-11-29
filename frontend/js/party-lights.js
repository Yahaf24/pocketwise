// Party string lights: a string of colored bulbs drops in across the top of the screen and twinkles
// to celebrate reaching the savings goal. Decorative only: never shows or changes an amount.

const COLORS = ["#F2C14E", "#F07A62", "#7FD1B9", "#7C6CF2", "#3AA0FF", "#FF7FB5"];
const SWAG_WIDTH = 220; // px between two hanging points
const BULBS_PER_SWAG = 7;
const STYLE_ID = "pw-party-lights-style";

function prefersReducedMotion() {
  return typeof window.matchMedia === "function"
    && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function injectStyle() {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement("style");
  style.id = STYLE_ID;
  style.textContent = `
    .pw-bulb { animation: pw-twinkle 1.2s ease-in-out infinite; transform-box: fill-box; transform-origin: 50% 0; }
    .pw-bulb-glow { animation: pw-glow 1.2s ease-in-out infinite; }
    @keyframes pw-twinkle { 0%, 100% { opacity: 1; } 50% { opacity: .35; } }
    @keyframes pw-glow { 0%, 100% { opacity: .55; } 50% { opacity: 0; } }
  `;
  document.head.appendChild(style);
}

// Point on a quadratic curve from (x0, y0) to (x1, y0) sagging to depth `sag` in the middle.
function sagPoint(x0, x1, y0, sag, t) {
  const cx = (x0 + x1) / 2, cy = y0 + sag * 2;
  const x = (1 - t) ** 2 * x0 + 2 * (1 - t) * t * cx + t ** 2 * x1;
  const y = (1 - t) ** 2 * y0 + 2 * (1 - t) * t * cy + t ** 2 * y0;
  return [x, y];
}

function buildString(width) {
  const NS = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(NS, "svg");
  const height = 110;
  svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
  svg.setAttribute("width", String(width));
  svg.setAttribute("height", String(height));

  const swags = Math.max(2, Math.round(width / SWAG_WIDTH));
  const step = width / swags;
  const top = 6, sag = 26;
  let d = "", index = 0;

  for (let s = 0; s < swags; s++) {
    const x0 = s * step, x1 = (s + 1) * step;
    d += `M${x0} ${top} Q${(x0 + x1) / 2} ${top + sag * 2} ${x1} ${top} `;
    for (let b = 1; b <= BULBS_PER_SWAG; b++) {
      const [x, y] = sagPoint(x0, x1, top, sag, b / (BULBS_PER_SWAG + 1));
      const color = COLORS[index % COLORS.length];
      const delay = `${(index * 0.15) % 1.2}s`; // a "chasing" twinkle along the string
      const g = document.createElementNS(NS, "g");
      g.innerHTML =
        `<circle class="pw-bulb-glow" cx="${x}" cy="${y + 16}" r="15" fill="${color}" style="animation-delay:${delay};filter:blur(6px)"/>` +
        `<rect x="${x - 3.5}" y="${y - 1}" width="7" height="7" rx="1.5" fill="#3B4252"/>` +
        `<ellipse class="pw-bulb" cx="${x}" cy="${y + 15}" rx="6.5" ry="9.5" fill="${color}" style="animation-delay:${delay}"/>` +
        `<ellipse cx="${x - 2}" cy="${y + 11}" rx="1.8" ry="3" fill="#FFFFFF" opacity=".65"/>`;
      svg.appendChild(g);
      index++;
    }
  }
  const wire = document.createElementNS(NS, "path");
  wire.setAttribute("d", d);
  wire.setAttribute("fill", "none");
  wire.setAttribute("stroke", "#3B4252");
  wire.setAttribute("stroke-width", "2");
  svg.insertBefore(wire, svg.firstChild);
  return svg;
}

/**
 * Hang twinkling party lights across the top of the screen.
 * Returns a Promise that resolves when they have been taken down and removed.
 * @param {{durationMs?: number}} options
 */
export function partyLights({ durationMs = 5500 } = {}) {
  if (prefersReducedMotion()) return Promise.resolve();
  injectStyle();

  const layer = document.createElement("div");
  layer.setAttribute("aria-hidden", "true"); // decoration only
  Object.assign(layer.style, {
    position: "fixed", top: "0", left: "0", right: "0", height: "120px",
    pointerEvents: "none", zIndex: "1001", overflow: "hidden",
  });
  layer.appendChild(buildString(window.innerWidth));
  document.body.appendChild(layer);

  const drop = layer.animate(
    [
      { transform: "translateY(-120px)" },
      { transform: "translateY(0)", offset: 0.08 },
      { transform: "translateY(0)", offset: 0.9 },
      { transform: "translateY(-120px)" },
    ],
    { duration: durationMs, easing: "ease-in-out", fill: "forwards" },
  );
  return drop.finished.then(() => layer.remove(), () => layer.remove());
}

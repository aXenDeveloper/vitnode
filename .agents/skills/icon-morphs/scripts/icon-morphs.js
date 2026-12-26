// icon-morphs.js: icons that turn into each other, stroke by stroke.
//   const icon = iconMorph(button.querySelector("svg"), "menu"); icon.to("close");
// Every icon is three strokes on a 24 grid. A stroke moves by center, angle and length, so it turns
// like a rod; interpolating its two ends instead makes it shrink through the middle of the turn.

const L = (x1, y1, x2, y2) => [x1, y1, x2, y2], P = (x, y) => [x, y, x, y];
export const ICONS = {
  menu: [L(4, 7, 20, 7), L(4, 12, 20, 12), L(4, 17, 20, 17)],
  close: [L(6, 6, 18, 18), P(12, 12), L(6, 18, 18, 6)],
  plus: [L(12, 5, 12, 19), P(12, 12), L(5, 12, 19, 12)],
  minus: [L(5, 12, 19, 12), P(12, 12), L(5, 12, 19, 12)],
  check: [L(5, 12.5, 9.8, 17.3), P(9.8, 17.3), L(9.8, 17.3, 19, 7.5)],
  "arrow-right": [L(13, 6, 19, 12), L(5, 12, 19, 12), L(13, 18, 19, 12)],
  "arrow-left": [L(11, 6, 5, 12), L(19, 12, 5, 12), L(11, 18, 5, 12)],
  "arrow-up": [L(6, 11, 12, 5), L(12, 19, 12, 5), L(18, 11, 12, 5)],
  "arrow-down": [L(6, 13, 12, 19), L(12, 5, 12, 19), L(18, 13, 12, 19)],
  "chevron-down": [L(6, 9, 12, 15), P(12, 15), L(18, 9, 12, 15)],
  "chevron-up": [L(6, 15, 12, 9), P(12, 9), L(18, 15, 12, 9)],
  pause: [L(8.5, 6, 8.5, 18), P(12, 12), L(15.5, 6, 15.5, 18)],
  equal: [L(5, 9, 19, 9), P(12, 12), L(5, 15, 19, 15)],
};

const polar = ([x1, y1, x2, y2]) => ({ x: (x1 + x2) / 2, y: (y1 + y2) / 2, a: Math.atan2(y2 - y1, x2 - x1), l: Math.hypot(x2 - x1, y2 - y1) });
const mix = (a, b, p) => a + (b - a) * p;

/** One stroke between a and b. Lines have no front or back, so it never turns more than 90 degrees. */
export function stroke(a, b, p) {
  const A = polar(a), B = polar(b);
  if (A.l < .01) A.a = B.a;                    // a dot grows along the stroke it becomes
  if (B.l < .01) B.a = A.a;
  let d = (B.a - A.a) % Math.PI; if (d > Math.PI / 2) d -= Math.PI; if (d < -Math.PI / 2) d += Math.PI;
  const x = mix(A.x, B.x, p), y = mix(A.y, B.y, p), t = A.a + d * p, h = Math.max(0, mix(A.l, B.l, p)) / 2;
  return [x - Math.cos(t) * h, y - Math.sin(t) * h, x + Math.cos(t) * h, y + Math.sin(t) * h];
}
export const between = (from, to, p) => from.map((s, i) => stroke(s, to[i], p));
/** Path data; a stroke with no length is left out, so round caps never leave a dot behind. */
export const path = strokes => strokes.filter(([a, b, c, d]) => Math.hypot(c - a, d - b) > .35).map(s => { const [a, b, c, d] = s.map(n => +n.toFixed(3)); return `M${a} ${b}L${c} ${d}`; }).join("");

export function iconMorph(svg, name, { duration = 320, bounce = .12 } = {}) {
  const el = svg.querySelector("path") ?? svg.appendChild(document.createElementNS("http://www.w3.org/2000/svg", "path"));
  let from = ICONS[name], target = ICONS[name], p = 1, v = 0, raf = 0, last = 0, current = name;
  const draw = () => el.setAttribute("d", path(between(from, target, p)));
  const w = 2 * Math.PI / (duration / 1000), k = w * w, c = 2 * (1 - bounce) * w;
  const tick = now => {
    let dt = Math.min(.032, (now - last) / 1000); last = now;
    for (; dt > 0; dt -= .004) { const h = Math.min(.004, dt); v += (k * (1 - p) - c * v) * h; p += v * h; }
    if (Math.abs(1 - p) < .001 && Math.abs(v) < .01) { p = 1; v = 0; draw(); raf = 0; return; }
    draw(); raf = requestAnimationFrame(tick);
  };
  draw();
  return {
    get name() { return current; },
    to(next) {
      if (next === current || !ICONS[next]) return;
      from = between(from, target, p);         // start from what is on screen, mid-turn included
      target = ICONS[next]; current = next; p = 0; v = 0;
      if (matchMedia("(prefers-reduced-motion: reduce)").matches) { p = 1; draw(); return; }
      if (!raf) { last = performance.now(); raf = requestAnimationFrame(tick); }
    },
    destroy() { cancelAnimationFrame(raf); },
  };
}

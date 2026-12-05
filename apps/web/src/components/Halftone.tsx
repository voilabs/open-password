import { useAnimate, useInView, useReducedMotion } from "motion/react";
import { useEffect, useLayoutEffect, useMemo } from "react";

// Halftone drawings: each shape is an "ink" field sampled on a dot grid.
// ink 0..1 sets the dot radius (big dots = shadow, small dots = light);
// -1 means empty paper, where a sparse grey grid shows through.

// [x, y, radius, kind]: kind 0 = paper grid, 1 = ink, 2 = ink on a moving part
type Dot = [number, number, number, number];
type Field = (x: number, y: number) => number;

function sample(W: number, H: number, S: number, f: Field, grid = true): Dot[] {
  const out: Dot[] = [];
  for (let y = S / 2; y < H; y += S) {
    for (let x = S / 2; x < W; x += S) {
      let ink = f(x, y);
      let kind = 1;
      if (ink >= 10) {
        ink -= 10;
        kind = 2;
      }
      if (ink >= 0) out.push([x, y, Math.round((0.7 + Math.min(1, ink) * (S * 0.44)) * 100) / 100, kind]);
      else if (grid && Math.round(x / S) % 3 === 0 && Math.round(y / S) % 3 === 0) out.push([x, y, 1, 0]);
    }
  }
  return out;
}

const clamp = (v: number) => Math.max(0, Math.min(1, v));

function inRoundRect(x: number, y: number, x0: number, y0: number, x1: number, y1: number, r: number) {
  if (x < x0 || x > x1 || y < y0 || y > y1) return false;
  const dx = Math.max(x0 + r - x, 0, x - (x1 - r));
  const dy = Math.max(y0 + r - y, 0, y - (y1 - r));
  return dx * dx + dy * dy <= r * r;
}

function nearSegment(x: number, y: number, ax: number, ay: number, bx: number, by: number) {
  const vx = bx - ax;
  const vy = by - ay;
  const t = clamp(((x - ax) * vx + (y - ay) * vy) / (vx * vx + vy * vy));
  return Math.hypot(x - (ax + t * vx), y - (ay + t * vy));
}

// a tube lit from the top-left: t runs 0..1 across its width
const tube = (t: number, ang: number) => 1 - 0.9 * Math.sin(Math.PI * clamp(t)) * (0.55 + 0.45 * Math.cos(ang + 2.3));

/* key: a ring bow, a shaft, two teeth */
export const KEY = sample(620, 340, 10, (x, y) => {
  const d = Math.hypot(x - 150, y - 170);
  if (d <= 125 && d >= 52) return tube((d - 52) / 73, Math.atan2(y - 170, x - 150));
  const inShaft = x > 262 && x < 590 && y > 148 && y < 192;
  const inTooth = (x > 480 && x < 516 && y >= 192 && y < 262) || (x > 536 && x < 572 && y >= 192 && y < 236);
  if (inShaft) return 1 - 0.85 * Math.sin(Math.PI * ((y - 148) / 44)) * (0.7 + 0.3 * (1 - (x - 262) / 328));
  if (inTooth) return 0.55 + 0.4 * ((x % 36) / 36);
  return -1;
});

/* shield with a check mark cut out of it */
export const SHIELD = sample(420, 500, 10, (x, y) => {
  const cx = 210;
  let half = 0;
  if (y >= 50 && y <= 300) half = 165 - 12 * Math.cos(((y - 50) / 250) * Math.PI * 0.5);
  else if (y > 300 && y <= 470) half = 165 * (1 - Math.pow((y - 300) / 170, 1.7));
  const top = 50 + 14 * Math.cos(((x - cx) / 170) * Math.PI);
  if (half <= 0 || Math.abs(x - cx) > half || y < top) return -1;
  const check = Math.min(nearSegment(x, y, 130, 255, 188, 315), nearSegment(x, y, 188, 315, 296, 190));
  if (check < 20) return -1;
  const edge = 1 - Math.abs(x - cx) / half;
  const light = 0.35 + 0.5 * Math.pow(edge, 0.6) + 0.3 * ((cx - x) / half) - 0.35 * ((y - 50) / 420);
  return 1 - 0.9 * clamp(light);
});

/* a rack of three drives */
export const RACK = sample(440, 470, 10, (x, y) => {
  const slabs = [
    [40, 400, 40, 150],
    [40, 400, 180, 290],
    [40, 400, 320, 430],
  ];
  for (const [x0, x1, y0, y1] of slabs) {
    if (inRoundRect(x, y, x0, y0, x1, y1, 22)) {
      if (Math.hypot(x - 350, y - (y0 + y1) / 2) < 16) return -1;
      if (x > 80 && x < 240 && Math.abs(y - (y0 + y1) / 2) < 8) return 1;
      const v = (y - y0) / (y1 - y0);
      const u = (x - x0) / (x1 - x0);
      return 1 - 0.85 * clamp(Math.sin(Math.PI * v) * (0.6 + 0.4 * (1 - u)));
    }
  }
  return -1;
});

/* phone with a lock on its screen */
export const PHONE = sample(320, 560, 10, (x, y) => {
  if (!inRoundRect(x, y, 30, 20, 290, 540, 46)) return -1;
  const screen = inRoundRect(x, y, 52, 60, 268, 470, 20);
  if (!screen) {
    if (Math.abs(x - 160) < 36 && Math.abs(y - 505) < 6) return -1;
    return 1 - 0.7 * clamp(1 - (x - 30) / 260);
  }
  const lockBody = inRoundRect(x, y, 112, 270, 208, 350, 12);
  const shackle = Math.hypot(x - 160, y - 270);
  if (lockBody) return Math.hypot(x - 160, y - 305) < 12 ? 0.1 : 0.95;
  if (y <= 270 && shackle <= 42 && shackle >= 26) return 0.9;
  return 0.08 + 0.12 * ((y - 60) / 410);
});

/* an eye, struck through: no ads, no trackers */
export const EYE = sample(680, 400, 10, (x, y) => {
  const cx = 340;
  const cy = 200;
  const u = (x - cx) / 310;
  if (Math.abs(u) >= 1) return -1;
  const h = 160 * (1 - u * u);
  const dy = Math.abs(y - cy);
  if (dy > h) return -1;
  if (nearSegment(x, y, 130, 390, 560, 10) < 18) return -1;
  const d = Math.hypot(x - cx, y - cy);
  if (Math.hypot(x - (cx - 34), y - (cy - 34)) < 16) return -1;
  if (d < 44) return 1;
  if (d < 112) {
    const light = 0.5 + 0.5 * Math.cos(Math.atan2(y - cy, x - cx) + 2.3) * (d / 112);
    return 0.45 + 0.45 * (1 - light);
  }
  // the lids: a darker band along the edge, the white of the eye pale
  if (dy > h - 14) return 0.9;
  return 0.12;
});

const EASE = [0.23, 1, 0.32, 1] as const;

// [paper grid, ink] fill per surface the drawing sits on
const INK = {
  light: ["fill-dot", "fill-accent"],
  dark: ["fill-muted", "fill-accent-hi"],
  accent: ["fill-accent-muted/40", "fill-accent-ink"],
} as const;

// Dots print in from the top, row by row, the first time the drawing is seen.
// A drawing with a moving part (the padlock shackle) snaps it shut afterwards.
export function Halftone({
  dots,
  w,
  h,
  className = "",
  tone = "light",
}: {
  dots: Dot[];
  w: number;
  h: number;
  className?: string;
  tone?: "light" | "dark" | "accent";
}) {
  const [scope, run] = useAnimate();
  const seen = useInView(scope, { once: true, amount: 0.25 });
  const reduce = useReducedMotion();
  // delays follow DOM order: plain ink first, then the moving part
  const ys = useMemo(
    () => [...dots.filter((d) => d[3] === 1), ...dots.filter((d) => d[3] === 2)].map((d) => d[1]),
    [dots],
  );
  const hasPart = useMemo(() => dots.some((d) => d[3] === 2), [dots]);

  useLayoutEffect(() => {
    if (reduce) return;
    run("[data-ink]", { scale: 0 }, { duration: 0 });
    if (hasPart) run("[data-part]", { y: -46 }, { duration: 0 });
  }, [reduce, run, hasPart]);

  useEffect(() => {
    if (!seen || reduce) return;
    run("[data-ink]", { scale: 1 }, { duration: 0.45, ease: EASE, delay: (i: number) => (ys[i] / h) * 0.9 });
    if (hasPart) run("[data-part]", { y: 0 }, { type: "spring", stiffness: 520, damping: 18, delay: 1.25 });
  }, [seen, reduce, run, ys, h, hasPart]);


  const circle = ([x, y, r, kind]: Dot) => (
    <circle
      key={`${x}-${y}`}
      cx={x}
      cy={y}
      r={r}
      data-ink={kind ? "" : undefined}
      className={INK[tone][kind ? 1 : 0]}
    />
  );
  return (
    <svg ref={scope} className={`block h-auto w-full [&_circle]:origin-center [&_circle]:[transform-box:fill-box] ${className}`} viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
      {dots.filter((d) => d[3] === 0).map(circle)}
      <g>{dots.filter((d) => d[3] === 1).map(circle)}</g>
      {hasPart && <g data-part="">{dots.filter((d) => d[3] === 2).map(circle)}</g>}
    </svg>
  );
}

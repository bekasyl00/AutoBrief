// Camera direction for the scroll story. Pure data and maths, no three.js.
// A shot: azimuth and elevation in degrees around the target, distance,
// target xyz, vertical fov, and lens shift (share of the viewport) so the car
// sits beside or below the text.

export type Shot = {
  az: number;
  el: number;
  r: number;
  tx: number;
  ty: number;
  tz: number;
  fov: number;
  sx: number;
  sy: number;
};

type Key = [number, Shot];
const k = (
  p: number,
  az: number,
  el: number,
  r: number,
  tx: number,
  ty: number,
  tz: number,
  fov: number,
  sx: number,
  sy: number,
): Key => [p, { az, el, r, tx, ty, tz, fov, sx, sy }];

/** Wide screens: text on the left, car on the right. Hero -> 30-Part Motor Explode -> Full 76-Part Explode. */
export const DESKTOP: Key[] = [
  k(0, -38, 8, 7.8, 0.15, 0.6, 0, 30, 0.23, 0.02),
  k(0.12, -33, 11, 7.8, 0.3, 0.68, 0, 30, 0.22, 0.02),
  k(0.32, -22, 22, 7.2, 1.55, 1.15, 0.02, 32, 0.19, 0.03),
  k(0.48, -6, 25, 7.8, 1.45, 1.25, 0.02, 32, 0.19, 0.03),
  k(0.7, 26, 30, 11.4, 0.45, 1.25, 0, 34, 0.2, 0.04),
  k(1, 38, 26, 11.8, 0.4, 1.22, 0, 34, 0.2, 0.04),
];

/** Portrait phones: text above, car in the lower part of the frame. */
export const MOBILE: Key[] = [
  k(0, -32, 9, 15.5, 0.1, 0.62, 0, 34, 0, 0.24),
  k(0.12, -28, 12, 15.6, 0.25, 0.7, 0, 34, 0, 0.24),
  k(0.32, -18, 24, 12.6, 1.4, 1.12, 0.02, 36, 0, 0.2),
  k(0.48, -4, 27, 13.4, 1.3, 1.22, 0.02, 36, 0, 0.2),
  k(0.7, 24, 32, 19.2, 0.35, 1.22, 0, 36, 0, 0.21),
  k(1, 36, 26, 20.0, 0.3, 1.2, 0, 36, 0, 0.21),
];

const FIELDS = ["az", "el", "r", "tx", "ty", "tz", "fov", "sx", "sy"] as const;

/** Cubic Hermite through the keys: C1-smooth, eases out of the first and into the last key. */
export function shotAt(track: Key[], p: number): Shot {
  const t = Math.min(1, Math.max(0, p));
  let i = 0;
  while (i < track.length - 2 && t > track[i + 1][0]) i++;
  const [p0, a] = track[i];
  const [p1, b] = track[i + 1];
  const h = p1 - p0;
  const u = h > 0 ? (t - p0) / h : 0;
  const u2 = u * u;
  const u3 = u2 * u;
  const out = {} as Shot;
  for (const f of FIELDS) {
    const slope = (j: number) => {
      if (j <= 0 || j >= track.length - 1) return 0;
      const [pa, sa] = track[j - 1];
      const [pb, sb] = track[j + 1];
      return ((sb[f] - sa[f]) / (pb - pa)) * h;
    };
    out[f] =
      (2 * u3 - 3 * u2 + 1) * a[f] +
      (u3 - 2 * u2 + u) * slope(i) +
      (-2 * u3 + 3 * u2) * b[f] +
      (u3 - u2) * slope(i + 1);
  }
  return out;
}

/** Story timing shared by the overlays and the lighting: [in from, in to, out from, out to]. */
export const CHAPTERS = {
  intro: [0, 0, 0.1, 0.2],
  estimate: [0.22, 0.3, 0.5, 0.56],
  questions: [0.56, 0.6, 2, 2],
  q1: [0.6, 0.66, 2, 2],
  q2: [0.7, 0.76, 2, 2],
  q3: [0.8, 0.86, 2, 2],
} as const;

export type Span = readonly [number, number, number, number];

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

/** 0..1 visibility of a chapter span at progress p. */
export function spanAt([a, b, c, d]: Span, p: number) {
  const fadeIn = b > a ? clamp01((p - a) / (b - a)) : p >= a ? 1 : 0;
  const fadeOut = d > c ? 1 - clamp01((p - c) / (d - c)) : 1;
  return Math.min(fadeIn, fadeOut);
}

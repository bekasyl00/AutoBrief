// Body profile of the authored studio car. Shared by the WebGL model (car.ts)
// and the flat SVG poster (Poster.tsx), so the fallback matches the 3D shape.
// Units are metres. X points forward, Y up, Z to the car's right side.

export const HALF_LENGTH = 2.35;
export const AXLE_FRONT = 1.42;
export const AXLE_REAR = -1.43;
export const WHEEL_RADIUS = 0.36;
export const ARCH_RADIUS = 0.405;
export const TRACK = 0.8;

type Point = [number, number];

/** Monotone cubic interpolation (Fritsch–Carlson) through points sorted by x. */
export function curve(points: Point[]) {
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  const n = xs.length;
  const d: number[] = [];
  for (let i = 0; i < n - 1; i++)
    d.push((ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]));
  const m = xs.map((_, i) =>
    i === 0
      ? d[0]
      : i === n - 1
        ? d[n - 2]
        : d[i - 1] * d[i] <= 0
          ? 0
          : (d[i - 1] + d[i]) / 2,
  );
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) {
      m[i] = 0;
      m[i + 1] = 0;
      continue;
    }
    const a = m[i] / d[i];
    const b = m[i + 1] / d[i];
    const h = a * a + b * b;
    if (h > 9) {
      const t = 3 / Math.sqrt(h);
      m[i] = t * a * d[i];
      m[i + 1] = t * b * d[i];
    }
  }
  return (x: number) => {
    if (x <= xs[0]) return ys[0];
    if (x >= xs[n - 1]) return ys[n - 1];
    let i = 0;
    while (x > xs[i + 1]) i++;
    const h = xs[i + 1] - xs[i];
    const t = (x - xs[i]) / h;
    const t2 = t * t;
    const t3 = t2 * t;
    return (
      (2 * t3 - 3 * t2 + 1) * ys[i] +
      (t3 - 2 * t2 + t) * h * m[i] +
      (-2 * t3 + 3 * t2) * ys[i + 1] +
      (t3 - t2) * h * m[i + 1]
    );
  };
}

/** Hood, beltline and deck height along the car. */
export const topLine = curve([
  [-2.35, 0.9],
  [-2.2, 0.962],
  [-1.95, 0.99],
  [-1.4, 0.985],
  [-1.1, 0.972],
  [-0.4, 0.952],
  [0.4, 0.934],
  [0.85, 0.91],
  [1.2, 0.882],
  [1.7, 0.84],
  [2.1, 0.785],
  [2.35, 0.72],
]);

const baseBottom = curve([
  [-2.35, 0.34],
  [-2.2, 0.27],
  [-1.95, 0.2],
  [-1.0, 0.16],
  [1.0, 0.16],
  [1.95, 0.18],
  [2.15, 0.21],
  [2.35, 0.27],
]);

const baseWidth = curve([
  [-2.35, 0.83],
  [-2.2, 0.885],
  [-1.9, 0.912],
  [-1.0, 0.918],
  [1.0, 0.918],
  [1.9, 0.91],
  [2.2, 0.875],
  [2.35, 0.8],
]);

/** Cabin height above the body centre line: windshield, roof, rear glass. */
export const cabinHeight = curve([
  [-1.46, 0],
  [-1.35, 0.11],
  [-1.15, 0.27],
  [-0.9, 0.415],
  [-0.6, 0.465],
  [-0.25, 0.465],
  [0.05, 0.41],
  [0.35, 0.25],
  [0.62, 0.11],
  [0.86, 0],
]);
export const CABIN_FRONT = 0.86;
export const CABIN_REAR = -1.46;

export function arch(x: number) {
  let y = 0;
  for (const axle of [AXLE_FRONT, AXLE_REAR]) {
    const dx = Math.abs(x - axle);
    if (dx < ARCH_RADIUS)
      y = Math.max(y, WHEEL_RADIUS + Math.sqrt(ARCH_RADIUS ** 2 - dx * dx));
  }
  return y;
}

export function bottomLine(x: number) {
  return Math.max(baseBottom(x), arch(x));
}

function fender(x: number) {
  return (
    0.012 *
    (Math.exp(-(((x - AXLE_FRONT) / 0.5) ** 2)) +
      Math.exp(-(((x - AXLE_REAR) / 0.5) ** 2)))
  );
}

/** Rounds the nose and tail in plan and elevation. */
function capScale(x: number) {
  const front = 2.2;
  const rear = -2.2;
  if (x > front) {
    const u = (x - front) / (HALF_LENGTH - front);
    return 0.92 + 0.08 * Math.sqrt(Math.max(0, 1 - u * u));
  }
  if (x < rear) {
    const u = (rear - x) / (rear + HALF_LENGTH);
    return 0.93 + 0.07 * Math.sqrt(Math.max(0, 1 - u * u));
  }
  return 1;
}

export type Section = { yc: number; hh: number; w: number };

export function section(x: number): Section {
  const top = topLine(x);
  const bottom = bottomLine(x);
  const s = capScale(x);
  return {
    yc: (top + bottom) / 2,
    hh: ((top - bottom) / 2) * s,
    w: (baseWidth(x) + fender(x)) * s,
  };
}

/**
 * Point on the body cross-section. theta = 0 is the right side,
 * PI / 2 the top, PI the left side, 3 PI / 2 the underside.
 * Returns local y, z and the normalised height ly in -1..1.
 */
export function ring(sec: Section, theta: number) {
  const c = Math.cos(theta);
  const s = Math.sin(theta);
  const e = s >= 0 ? 2 / 4.6 : 2 / 7;
  const ly = Math.sign(s) * Math.abs(s) ** e;
  const lz = Math.sign(c) * Math.abs(c) ** e;
  const tumble = 1 - 0.09 * Math.max(0, ly) ** 2;
  return { y: sec.yc + sec.hh * ly, z: sec.w * lz * tumble, ly };
}

/** Height of the upper body surface at lateral offset z. */
export function surfaceY(x: number, z: number) {
  const sec = section(x);
  const target = Math.min(Math.abs(z), sec.w * 0.999);
  let lo = 0;
  let hi = Math.PI / 2;
  for (let i = 0; i < 26; i++) {
    const mid = (lo + hi) / 2;
    if (ring(sec, mid).z > target) lo = mid;
    else hi = mid;
  }
  return ring(sec, (lo + hi) / 2).y;
}

/** Side silhouette (for the SVG poster): top edge including the cabin. */
export function silhouetteTop(x: number) {
  const inCabin = x < CABIN_FRONT && x > CABIN_REAR;
  return topLine(x) + (inCabin ? cabinHeight(x) : 0);
}

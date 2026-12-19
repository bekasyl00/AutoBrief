// Flat fallback shown before WebGL is ready or when it is unavailable.
// Side elevation drawn from the same profile as the 3D car.
import {
  AXLE_FRONT,
  AXLE_REAR,
  HALF_LENGTH,
  WHEEL_RADIUS,
  bottomLine,
  cabinHeight,
  silhouetteTop,
  topLine,
} from "./profile";

const sx = (x: number) => (x + 2.7).toFixed(3);
const sy = (y: number) => (1.75 - y).toFixed(3);

function outline() {
  const pts: string[] = [];
  for (let x = HALF_LENGTH; x >= -HALF_LENGTH; x -= 0.02)
    pts.push(`${sx(x)} ${sy(silhouetteTop(x))}`);
  for (let x = -HALF_LENGTH; x <= HALF_LENGTH; x += 0.005)
    pts.push(`${sx(x)} ${sy(bottomLine(x))}`);
  return `M${pts.join("L")}Z`;
}

function glassline() {
  const top: string[] = [];
  const bottom: string[] = [];
  for (let x = 0.62; x >= -1.02; x -= 0.02) {
    top.push(`${sx(x)} ${sy(topLine(x) + cabinHeight(x) * 0.84)}`);
    bottom.unshift(`${sx(x)} ${sy(topLine(x) + 0.05)}`);
  }
  return `M${[...top, ...bottom].join("L")}Z`;
}

function highlight() {
  const pts: string[] = [];
  for (let x = 2.2; x >= -1.9; x -= 0.03)
    pts.push(`${sx(x)} ${sy(silhouetteTop(x) - 0.012)}`);
  return `M${pts.join("L")}`;
}

const BODY = outline();
const GLASS = glassline();
const LIGHT = highlight();

export default function Poster() {
  return (
    <svg
      className="poster"
      viewBox="0 0 5.4 2"
      preserveAspectRatio="xMidYMid meet"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="poster-body" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#c9d2dc" />
          <stop offset="0.45" stopColor="#8f9bab" />
          <stop offset="1" stopColor="#3a434f" />
        </linearGradient>
        <linearGradient id="poster-light" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#A1E4FF" stopOpacity="0" />
          <stop offset="0.55" stopColor="#A1E4FF" stopOpacity="0.9" />
          <stop offset="1" stopColor="#A1E4FF" stopOpacity="0" />
        </linearGradient>
        <filter id="poster-blur" x="-20%" y="-200%" width="140%" height="500%">
          <feGaussianBlur stdDeviation="0.06" />
        </filter>
      </defs>
      <ellipse
        cx={sx(0)}
        cy={sy(0)}
        rx="2.5"
        ry="0.09"
        fill="#000"
        opacity="0.7"
        filter="url(#poster-blur)"
      />
      <path d={BODY} fill="url(#poster-body)" />
      <path d={GLASS} fill="#0a0f15" />
      <path
        d={LIGHT}
        fill="none"
        stroke="url(#poster-light)"
        strokeWidth="0.012"
        strokeLinecap="round"
      />
      {[AXLE_FRONT, AXLE_REAR].map((x) => (
        <g key={x} transform={`translate(${sx(x)} ${sy(WHEEL_RADIUS)})`}>
          <circle r={WHEEL_RADIUS} fill="#121417" />
          <circle r="0.236" fill="#2b3139" />
          {Array.from({ length: 10 }, (_, i) => (
            <line
              key={i}
              x1="0"
              y1="0"
              x2={(Math.cos((i * Math.PI) / 5) * 0.21).toFixed(3)}
              y2={(Math.sin((i * Math.PI) / 5) * 0.21).toFixed(3)}
              stroke="#c7d0da"
              strokeWidth="0.024"
            />
          ))}
          <circle r="0.045" fill="#e2e8ef" />
        </g>
      ))}
      <rect
        x={sx(2.18)}
        y={sy(0.62)}
        width="0.15"
        height="0.025"
        rx="0.012"
        fill="#A1E4FF"
      />
    </svg>
  );
}

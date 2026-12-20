// Authored, procedural studio car. Illustrative only: it is not a model of any
// real vehicle and not the car from a user's estimate.
import * as THREE from "three";
import type { PartGroup, PartId, Powertrain } from "./parts";
import {
  AXLE_FRONT,
  AXLE_REAR,
  ARCH_RADIUS,
  CABIN_FRONT,
  CABIN_REAR,
  HALF_LENGTH,
  TRACK,
  WHEEL_RADIUS,
  cabinHeight,
  ring,
  section,
  surfaceY,
} from "./profile";

export const PALETTE = {
  graphite: "#10141B",
  metal: "#9EAAB7",
  white: "#F7F9FC",
  ice: "#A1E4FF",
  amber: "#FFAE54",
} as const;

export type AnchorName =
  | "turbo"
  | "codes"
  | "boost"
  | "intake"
  | "engine"
  | "brakes";

/** Uniforms shared by the body materials: a scanning light band and a heat spot. */
export function createDiagnostics() {
  return {
    uScanX: { value: 9 },
    uScanK: { value: 0 },
    uHeatPos: { value: new THREE.Vector3() },
    uHeatK: { value: 0 },
    uScanColor: { value: new THREE.Color(PALETTE.ice) },
    uHeatColor: { value: new THREE.Color(PALETTE.amber) },
  };
}
export type Diagnostics = ReturnType<typeof createDiagnostics>;

export function diagnose<T extends THREE.Material>(material: T, d: Diagnostics): T {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, d);
    shader.vertexShader =
      "varying vec3 vDiagWorld;\n" +
      shader.vertexShader.replace(
        "#include <project_vertex>",
        "#include <project_vertex>\nvDiagWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;",
      );
    shader.fragmentShader =
      `varying vec3 vDiagWorld;
uniform float uScanX;
uniform float uScanK;
uniform vec3 uHeatPos;
uniform float uHeatK;
uniform vec3 uScanColor;
uniform vec3 uHeatColor;
` +
      shader.fragmentShader.replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
float diagBand = exp(-pow((vDiagWorld.x - uScanX) / 0.07, 2.0)) * uScanK;
float diagHeat = pow(clamp(1.0 - distance(vDiagWorld, uHeatPos) / 0.46, 0.0, 1.0), 2.4) * uHeatK;
totalEmissiveRadiance += uScanColor * diagBand + uHeatColor * diagHeat;`,
      );
  };
  return material;
}

const smooth = (e0: number, e1: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

function bodyPoint(x: number, theta: number, out: THREE.Vector3) {
  const r = ring(section(x), theta);
  return out.set(x, r.y, r.z);
}

function geometry(pos: number[], index: number[], color?: number[]) {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  if (color) g.setAttribute("color", new THREE.Float32BufferAttribute(color, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

const RING = 96;
const FRONT_BULGE = 0.015;
const REAR_BULGE = 0.012;

function bodySamples() {
  const xs: number[] = [];
  for (let x = HALF_LENGTH; x > -HALF_LENGTH; x -= 0.02) xs.push(x);
  xs.push(-HALF_LENGTH);
  for (const axle of [AXLE_FRONT, AXLE_REAR])
    for (const side of [-1, 1])
      for (const e of [-0.013, -0.008, -0.004, -0.0012, 0.0012])
        xs.push(axle + side * (ARCH_RADIUS + e));
  return [...new Set(xs.map((x) => Math.round(x * 1e5) / 1e5))].sort(
    (a, b) => b - a,
  );
}

/** Lofted body shell with domed nose and tail faces; dark underside via vertex colour. */
function bodyGeometry() {
  const pos: number[] = [];
  const col: number[] = [];
  const push = (x: number, y: number, z: number, ly: number) => {
    pos.push(x, y, z);
    const dark = 1 - smooth(-0.64, -0.44, ly);
    const shade = 1 - 0.94 * dark;
    col.push(shade, shade, shade);
  };
  const face = (front: boolean) => {
    const x = front ? HALF_LENGTH : -HALF_LENGTH;
    const sec = section(x);
    const rhos = [0, 0.3, 0.55, 0.75, 0.9];
    for (const rho of front ? rhos : [...rhos].reverse())
      for (let j = 0; j < RING; j++) {
        const r = ring(sec, (j / RING) * Math.PI * 2);
        const bulge = (front ? FRONT_BULGE : -REAR_BULGE) * (1 - rho * rho);
        push(x + bulge, sec.yc + (r.y - sec.yc) * rho, r.z * rho, r.ly * rho);
      }
  };
  face(true);
  const xs = bodySamples();
  for (const x of xs) {
    const sec = section(x);
    for (let j = 0; j < RING; j++) {
      const r = ring(sec, (j / RING) * Math.PI * 2);
      push(x, r.y, r.z, r.ly);
    }
  }
  face(false);
  const rings = pos.length / 3 / RING;
  const index: number[] = [];
  for (let r = 0; r < rings - 1; r++)
    for (let j = 0; j < RING; j++) {
      const a = r * RING + j;
      const b = r * RING + ((j + 1) % RING);
      const c = a + RING;
      const d = b + RING;
      index.push(a, b, c, b, d, c);
    }
  const g = geometry(pos, index, col);
  const n = g.attributes.normal as THREE.BufferAttribute;
  for (let j = 0; j < RING; j++) {
    n.setXYZ(j, 1, 0, 0);
    n.setXYZ((rings - 1) * RING + j, -1, 0, 0);
  }
  return g;
}

const PAINT = 0;
const GLASS = 1;
const TRIM = 2;

function cabinMaterial(cz: number, sy: number, x: number) {
  const a = Math.abs(cz);
  if (sy < 0.1) return PAINT;
  if (a >= 0.9) {
    if (x > 0.62 || x < -1.02) return PAINT;
    if (x < -0.13 && x > -0.22) return TRIM;
    return GLASS;
  }
  if (a >= 0.8) return PAINT;
  return x > 0.05 || x < -0.92 ? GLASS : PAINT;
}

/** Greenhouse loft sitting on the body: windshield, roof, pillars, side glass. */
function cabinGeometry() {
  const ACROSS = 64;
  const W = ACROSS + 1;
  const xs: number[] = [];
  for (let x = CABIN_FRONT; x > CABIN_REAR; x -= 0.018) xs.push(x);
  xs.push(CABIN_REAR);
  const pos: number[] = [];
  const cz: number[] = [];
  const sy: number[] = [];
  for (const x of xs) {
    const h = Math.max(0, cabinHeight(x));
    for (let i = 0; i <= ACROSS; i++) {
      const a = Math.PI * (1 - i / ACROSS);
      const c = Math.cos(a);
      const s = Math.sin(a);
      const lz = Math.sign(c) * Math.abs(c) ** 0.5;
      const ly = Math.abs(s) ** 0.5;
      const z = (0.8 - 0.2 * ly) * lz;
      pos.push(x, surfaceY(x, z) + 0.003 + h * ly, z);
      cz.push(lz);
      sy.push(ly);
    }
  }
  const lists: number[][] = [[], [], []];
  for (let k = 0; k < xs.length - 1; k++)
    for (let i = 0; i < ACROSS; i++) {
      const a = k * W + i;
      const b = a + 1;
      const c = a + W;
      const d = c + 1;
      const m = cabinMaterial(
        (cz[a] + cz[b]) / 2,
        (sy[a] + sy[b]) / 2,
        (xs[k] + xs[k + 1]) / 2,
      );
      lists[m].push(a, c, b, b, c, d);
    }
  const index = lists.flat();
  const g = geometry(
    pos,
    index,
    pos.map(() => 1),
  );
  let start = 0;
  lists.forEach((list, m) => {
    g.addGroup(start, list.length, m);
    start += list.length;
  });
  return g;
}

/** Thin surface patch following the body: lights, shut lines, handles. */
function bodyPatch(
  x0: number,
  x1: number,
  t0: number,
  t1: number,
  lift: number,
  nx = 28,
  nt = 8,
) {
  const pos: number[] = [];
  const p = new THREE.Vector3();
  const px = new THREE.Vector3();
  const pt = new THREE.Vector3();
  const n = new THREE.Vector3();
  for (let i = 0; i <= nx; i++) {
    const x = x0 + ((x1 - x0) * i) / nx;
    for (let j = 0; j <= nt; j++) {
      const t = t0 + ((t1 - t0) * j) / nt;
      bodyPoint(x, t, p);
      bodyPoint(x + 0.002, t, px);
      bodyPoint(x, t + 0.002, pt);
      n.crossVectors(px.sub(p), pt.sub(p)).normalize();
      pos.push(p.x + n.x * lift, p.y + n.y * lift, p.z + n.z * lift);
    }
  }
  const index: number[] = [];
  const W = nt + 1;
  for (let i = 0; i < nx; i++)
    for (let j = 0; j < nt; j++) {
      const a = i * W + j;
      const b = a + 1;
      const c = a + W;
      const d = c + 1;
      index.push(a, c, b, b, c, d);
    }
  return geometry(pos, index);
}

/** Same patch on both sides of the car. */
function mirrored(
  x0: number,
  x1: number,
  t0: number,
  t1: number,
  lift: number,
  nx?: number,
  nt?: number,
) {
  return [
    bodyPatch(x0, x1, t0, t1, lift, nx, nt),
    bodyPatch(x0, x1, Math.PI - t1, Math.PI - t0, lift, nx, nt),
  ];
}

function domeX(z: number, y: number, front: boolean) {
  const x = front ? HALF_LENGTH : -HALF_LENGTH;
  const sec = section(x);
  const n = 3.6;
  const rho = Math.min(
    1,
    (Math.abs(z / sec.w) ** n + Math.abs((y - sec.yc) / sec.hh) ** n) **
      (1 / n),
  );
  return x + (front ? FRONT_BULGE : -REAR_BULGE) * (1 - rho * rho);
}

/** Flat shape (drawn in z, y) projected onto the nose or tail face. */
function faceShape(shape: THREE.Shape, front: boolean, lift: number) {
  const g = new THREE.ShapeGeometry(shape, 10);
  const p = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const z = front ? -p.getX(i) : p.getX(i);
    const y = p.getY(i);
    p.setXYZ(i, domeX(z, y, front) + (front ? lift : -lift), y, z);
  }
  g.computeVertexNormals();
  return g;
}

function roundedRect(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  r: number,
) {
  const s = new THREE.Shape();
  s.moveTo(x0 + r, y0);
  s.lineTo(x1 - r, y0);
  s.quadraticCurveTo(x1, y0, x1, y0 + r);
  s.lineTo(x1, y1 - r);
  s.quadraticCurveTo(x1, y1, x1 - r, y1);
  s.lineTo(x0 + r, y1);
  s.quadraticCurveTo(x0, y1, x0, y1 - r);
  s.lineTo(x0, y0 + r);
  s.quadraticCurveTo(x0, y0, x0 + r, y0);
  return s;
}

function rimShape() {
  const shape = new THREE.Shape();
  shape.absarc(0, 0, 0.226, 0, Math.PI * 2, false);
  const spokes = 10;
  const rIn = 0.085;
  const rOut = 0.198;
  const half = (r: number) =>
    (0.0105 + 0.004 * (1 - (r - rIn) / (rOut - rIn))) / r;
  for (let k = 0; k < spokes; k++) {
    const a0 = (k / spokes) * Math.PI * 2;
    const a1 = ((k + 1) / spokes) * Math.PI * 2;
    const pts: [number, number][] = [];
    const steps = 7;
    for (let i = 0; i <= steps; i++) {
      const from = a0 + half(rOut);
      const a = from + ((a1 - half(rOut) - from) * i) / steps;
      pts.push([Math.cos(a) * rOut, Math.sin(a) * rOut]);
    }
    for (let i = 0; i <= steps; i++) {
      const from = a1 - half(rIn);
      const a = from - ((from - (a0 + half(rIn))) * i) / steps;
      pts.push([Math.cos(a) * rIn, Math.sin(a) * rIn]);
    }
    const hole = new THREE.Path();
    hole.moveTo(pts[0][0], pts[0][1]);
    for (const [x, y] of pts.slice(1)) hole.lineTo(x, y);
    hole.closePath();
    shape.holes.push(hole);
  }
  return shape;
}

function tyreGeometry() {
  const pts: THREE.Vector2[] = [];
  const width = 0.1225;
  const rim = 0.236;
  for (let i = 0; i <= 30; i++) {
    const phi = -Math.PI / 2 + (Math.PI * i) / 30;
    const c = Math.cos(phi);
    const r = rim + (WHEEL_RADIUS - rim) * Math.abs(c) ** 0.3;
    const y = width * Math.sin(phi) * (1 + 0.08 * c);
    pts.push(new THREE.Vector2(r, y));
  }
  const g = new THREE.LatheGeometry(pts, 72);
  g.rotateX(Math.PI / 2);
  return g;
}

export type HighlightState = {
  hover?: PartId | null;
  selected?: PartId | null;
  primary?: PartId | null;
  related?: PartId[];
  historyParts?: PartId[];
  filterGroup?: PartGroup | null;
  demoCriticals?: boolean;
  isolateEngine?: boolean;
};

export type CarRig = {
  group: THREE.Group;
  anchors: Record<AnchorName, THREE.Vector3>;
  facing: Record<AnchorName, THREE.Vector3>;
  /** Daytime running lights and low beam, 0 = off. */
  setLights(drl: number, beam: number): void;
  /** Wheel contact points for the baked floor shadow. */
  footprint: { axles: [number, number]; track: number };
  /** Headlight centres, for the light pools on the floor. */
  headlights: THREE.Vector3[];
  /** Meshes that can hide a hotspot from the camera. */
  occluders: THREE.Object3D[];
  /** Exploded view factor 0 (assembled) .. 1 (fully exploded). */
  setExplode?(amount: number): void;
  /** Applies isolated emissive status highlights per part. */
  setHighlight?(state: HighlightState, pulse: number): void;
  /** Raycasts against visible parts and returns the hit PartId. */
  pickPart?(ray: THREE.Raycaster): PartId | null;
  /** Current world-space center of a part (tracks exploded offset). */
  getPartCenter?(id: PartId): THREE.Vector3 | null;
  /** Switch active powertrain architecture (ICE / Hybrid / EV) live without reloading GLB. */
  setPowertrain?(pt: Powertrain): void;
  getActivePartCount?(): number;
  partCount?: number;
  dispose(): void;
};

export function buildCar(diag: Diagnostics): CarRig {
  const owned: { dispose(): void }[] = [];
  const own = <T extends { dispose(): void }>(item: T) => {
    owned.push(item);
    return item;
  };
  const group = new THREE.Group();
  const add = (
    g: THREE.BufferGeometry,
    m: THREE.Material | THREE.Material[],
    parent: THREE.Object3D = group,
  ) => {
    const mesh = new THREE.Mesh(g, m);
    parent.add(mesh);
    return mesh;
  };

  const paint = own(
    diagnose(
      new THREE.MeshPhysicalMaterial({
        color: "#a7b2c0",
        metalness: 0.6,
        roughness: 0.33,
        clearcoat: 1,
        clearcoatRoughness: 0.04,
        vertexColors: true,
        envMapIntensity: 1.2,
      }),
      diag,
    ),
  );
  const glass = own(
    diagnose(
      new THREE.MeshPhysicalMaterial({
        color: "#070b10",
        metalness: 0,
        roughness: 0.03,
        clearcoat: 1,
        clearcoatRoughness: 0.02,
        envMapIntensity: 1.7,
      }),
      diag,
    ),
  );
  const gloss = own(
    diagnose(
      new THREE.MeshPhysicalMaterial({
        color: "#06080b",
        metalness: 0.15,
        roughness: 0.22,
        clearcoat: 0.7,
        clearcoatRoughness: 0.08,
      }),
      diag,
    ),
  );
  const matte = own(
    new THREE.MeshStandardMaterial({ color: "#040507", roughness: 0.92 }),
  );
  const rubber = own(
    new THREE.MeshStandardMaterial({
      color: "#141619",
      roughness: 0.84,
      metalness: 0,
    }),
  );
  const alloy = own(
    new THREE.MeshStandardMaterial({
      color: "#c7d0da",
      metalness: 1,
      roughness: 0.2,
    }),
  );
  const barrel = own(
    new THREE.MeshStandardMaterial({
      color: "#2b3139",
      metalness: 0.9,
      roughness: 0.42,
      side: THREE.DoubleSide,
    }),
  );
  const disc = own(
    new THREE.MeshStandardMaterial({
      color: "#69717b",
      metalness: 0.95,
      roughness: 0.4,
    }),
  );
  const caliper = own(
    new THREE.MeshStandardMaterial({
      color: "#2c333c",
      metalness: 0.35,
      roughness: 0.42,
    }),
  );
  const chrome = own(
    new THREE.MeshStandardMaterial({
      color: "#e2e8ef",
      metalness: 1,
      roughness: 0.07,
    }),
  );
  const lens = own(
    new THREE.MeshPhysicalMaterial({
      color: "#0b1016",
      metalness: 0.2,
      roughness: 0.06,
      clearcoat: 1,
      clearcoatRoughness: 0.02,
      envMapIntensity: 1.5,
    }),
  );
  const drl = own(
    new THREE.MeshStandardMaterial({
      color: "#000000",
      emissive: PALETTE.ice,
      emissiveIntensity: 0,
    }),
  );
  const beam = own(
    new THREE.MeshStandardMaterial({
      color: "#000000",
      emissive: "#eaf7ff",
      emissiveIntensity: 0,
    }),
  );
  const tail = own(
    new THREE.MeshStandardMaterial({
      color: "#160405",
      emissive: "#c3161d",
      emissiveIntensity: 0.55,
    }),
  );

  add(own(bodyGeometry()), paint);
  add(own(cabinGeometry()), [paint, glass, gloss]);

  // Front and rear lights.
  const lights: [THREE.BufferGeometry[], THREE.Material][] = [
    [mirrored(-2.335, -2.08, 0.3, 0.66, 0.004), tail],
  ];
  for (const s of [-1, 1]) {
    const r = (a: number, b: number, y0: number, y1: number, rad: number) =>
      s > 0 ? roundedRect(a, y0, b, y1, rad) : roundedRect(-b, y0, -a, y1, rad);
    lights.push(
      [[faceShape(r(0.3, 0.7, 0.545, 0.655, 0.035), true, 0.006)], lens],
      [[faceShape(r(0.33, 0.68, 0.626, 0.641, 0.007), true, 0.009)], drl],
      [[faceShape(r(0.5, 0.66, 0.568, 0.608, 0.02), true, 0.009)], beam],
    );
  }
  // Shut lines and door gaps, then handles.
  const gaps: [number, number, number, number][] = [
    [0.9, 2.128, 0.7, 0.707],
    [-2.26, -1.47, 0.7, 0.707],
    [0.858, 0.862, -0.55, 0.78],
    [-0.177, -0.173, -0.55, 0.78],
    [-1.007, -1.003, -0.55, 0.78],
  ];
  for (const [g, m] of lights) for (const piece of g) add(own(piece), m);
  for (const [x0, x1, t0, t1] of gaps)
    for (const piece of mirrored(x0, x1, t0, t1, 0.0012, 40, 2))
      add(own(piece), gloss);
  add(own(bodyPatch(2.126, 2.132, 0.7, Math.PI - 0.7, 0.0012, 2, 40)), gloss);
  for (const x of [0.22, -0.62])
    for (const piece of mirrored(x, x + 0.14, 0.44, 0.475, 0.006, 6, 2))
      add(own(piece), chrome);

  // Nose: grille with slats and the lower intake. Tail: diffuser and light bar.
  const grille = new THREE.Shape();
  grille.moveTo(-0.38, 0.5);
  grille.lineTo(0.38, 0.5);
  grille.lineTo(0.33, 0.64);
  grille.lineTo(-0.33, 0.64);
  grille.closePath();
  add(own(faceShape(grille, true, 0.008)), gloss);
  for (const y of [0.545, 0.575, 0.605])
    add(
      own(faceShape(roundedRect(-0.34, y, 0.34, y + 0.006, 0.003), true, 0.011)),
      chrome,
    );
  add(own(faceShape(roundedRect(-0.52, 0.33, 0.52, 0.45, 0.04), true, 0.008)), matte);
  add(own(faceShape(roundedRect(-0.55, 0.38, 0.55, 0.47, 0.03), false, 0.008)), matte);
  add(own(faceShape(roundedRect(-0.6, 0.765, 0.6, 0.778, 0.006), false, 0.008)), tail);
  const tip = own(new THREE.CylinderGeometry(0.045, 0.045, 0.12, 28, 1, true));
  const tipCore = own(new THREE.CircleGeometry(0.04, 24));
  for (const z of [-0.42, 0.42]) {
    const t = add(tip, chrome);
    t.rotation.z = Math.PI / 2;
    t.position.set(-HALF_LENGTH - 0.01, 0.43, z);
    const core = add(tipCore, matte);
    core.rotation.y = -Math.PI / 2;
    core.position.set(-HALF_LENGTH - 0.03, 0.43, z);
  }

  // Mirrors.
  const shell = own(new THREE.SphereGeometry(1, 28, 18));
  // paint uses vertex colours; without this attribute the caps render black
  shell.setAttribute(
    "color",
    new THREE.Float32BufferAttribute(
      new Array(shell.attributes.position.count * 3).fill(1),
      3,
    ),
  );
  const stalk = own(new THREE.BoxGeometry(0.07, 0.026, 0.09));
  for (const side of [-1, 1]) {
    const y = surfaceY(0.62, 0.8) + 0.09;
    const m = add(shell, paint);
    m.scale.set(0.11, 0.055, 0.075);
    m.position.set(0.6, y, side * 0.93);
    const s = add(stalk, gloss);
    s.position.set(0.62, y - 0.035, side * 0.85);
  }

  // Wheel wells keep the arches from looking hollow.
  const well = own(new THREE.BoxGeometry(0.8, 0.64, 1.3));
  for (const axle of [AXLE_FRONT, AXLE_REAR]) add(well, matte).position.set(axle, 0.47, 0);

  // Wheels share geometry.
  const tyre = own(tyreGeometry());
  const face = own(
    new THREE.ExtrudeGeometry(rimShape(), {
      depth: 0.028,
      bevelEnabled: true,
      bevelThickness: 0.006,
      bevelSize: 0.005,
      bevelSegments: 2,
      curveSegments: 64,
    }),
  );
  const lip = own(new THREE.TorusGeometry(0.229, 0.007, 10, 72));
  const drum = own(new THREE.CylinderGeometry(0.228, 0.228, 0.21, 48, 1, true));
  drum.rotateX(Math.PI / 2);
  const rotor = own(new THREE.CylinderGeometry(0.172, 0.172, 0.026, 48));
  rotor.rotateX(Math.PI / 2);
  const clamp = own(new THREE.BoxGeometry(0.055, 0.15, 0.05));
  const cap = own(new THREE.CylinderGeometry(0.042, 0.046, 0.02, 32));
  cap.rotateX(Math.PI / 2);
  const nut = own(new THREE.CylinderGeometry(0.009, 0.009, 0.014, 10));
  nut.rotateX(Math.PI / 2);
  const back = own(new THREE.CircleGeometry(0.225, 40));
  const wheel = () => {
    const w = new THREE.Group();
    add(tyre, rubber, w);
    add(face, alloy, w).position.z = 0.0765;
    add(lip, chrome, w).position.z = 0.105;
    add(drum, barrel, w);
    add(rotor, disc, w).position.z = 0.02;
    const cl = add(clamp, caliper, w);
    const a = (150 * Math.PI) / 180;
    cl.position.set(Math.cos(a) * 0.152, Math.sin(a) * 0.152, 0.045);
    cl.rotation.z = a - Math.PI / 2;
    add(cap, chrome, w).position.z = 0.11;
    for (let k = 0; k < 5; k++) {
      const b = (k / 5) * Math.PI * 2;
      add(nut, chrome, w).position.set(
        Math.cos(b) * 0.058,
        Math.sin(b) * 0.058,
        0.108,
      );
    }
    add(back, matte, w).position.z = -0.06;
    return w;
  };
  const steer = 0.12;
  for (const [x, front] of [
    [AXLE_FRONT, true],
    [AXLE_REAR, false],
  ] as const)
    for (const side of [-1, 1]) {
      const w = wheel();
      w.position.set(x, WHEEL_RADIUS, side * TRACK);
      w.rotation.y = (side < 0 ? Math.PI : 0) + (front ? steer : 0);
      group.add(w);
    }

  const anchors: Record<AnchorName, THREE.Vector3> = {
    turbo: new THREE.Vector3(1.5, surfaceY(1.5, 0.18) + 0.006, 0.18),
    codes: new THREE.Vector3(0.8, surfaceY(0.8, 0.42) + 0.012, -0.42),
    boost: new THREE.Vector3(1.98, surfaceY(1.98, 0.3) + 0.006, -0.3),
    intake: new THREE.Vector3(domeX(0, 0.39, true) + 0.012, 0.39, 0),
    engine: new THREE.Vector3(1.75, surfaceY(1.75, 0) + 0.006, 0),
    brakes: new THREE.Vector3(AXLE_FRONT, WHEEL_RADIUS, -TRACK - 0.12),
  };
  const facing: Record<AnchorName, THREE.Vector3> = {
    turbo: new THREE.Vector3(0.18, 1, 0).normalize(),
    codes: new THREE.Vector3(0.2, 1, 0).normalize(),
    boost: new THREE.Vector3(0.4, 1, 0).normalize(),
    intake: new THREE.Vector3(1, 0.1, 0).normalize(),
    engine: new THREE.Vector3(0.25, 1, 0).normalize(),
    brakes: new THREE.Vector3(0, 0, -1),
  };

  return {
    group,
    anchors,
    facing,
    setLights(d, b) {
      drl.emissiveIntensity = d;
      beam.emissiveIntensity = b;
    },
    footprint: { axles: [AXLE_FRONT, AXLE_REAR], track: TRACK },
    headlights: [-1, 1].map((s) => new THREE.Vector3(2.3, 0.6, s * 0.55)),
    occluders: [group],
    dispose() {
      for (const item of owned) item.dispose();
    },
  };
}

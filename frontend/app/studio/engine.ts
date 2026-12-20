// WebGL studio: environment, floor, contact shadow, 76-part Exploded View,
// Engine X-Ray ghosting, raycast part picking, AI symptom camera focus, and render loop.
import * as THREE from "three";
import {
  buildCar,
  createDiagnostics,
  PALETTE,
  type AnchorName,
  type CarRig,
  type HighlightState,
} from "./car";
import { loadModelCar } from "./model";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { DESKTOP, MOBILE, shotAt } from "./path";
import { isPartInPowertrain, PART_MAP, type PartGroup, type PartId, type Powertrain } from "./parts";

export type AnchorView = { x: number; y: number; facing: boolean };
export type FrameInfo = {
  p: number;
  explode: number;
  orbit: boolean;
  partCount: number;
  anchors: Record<AnchorName, AnchorView>;
  focusScreen?: { x: number; y: number; visible: boolean } | null;
};
export type Studio = {
  setProgress(p: number): void;
  setActive(active: boolean): void;
  /** 360° view: drag to turn, wheel or pinch to zoom. The scroll story is paused meanwhile. */
  setOrbit(on: boolean): void;
  resetOrbit(): void;
  /** Override explode amount (0..1); pass null to return to scroll-driven explode. */
  setExplodeOverride(v: number | null): void;
  /** Smoothly frame a specific 3D part (in orbit or diagnostic mode). */
  focusPart(id: PartId | null): void;
  /** Update AI symptom locator target (pulses primary in red, related in amber, auto-explodes & focuses). */
  setSymptomTarget(target: { primary: PartId | null; related: PartId[] }): void;
  /** Highlight historical damage/service parts in violet alongside current estimate items. */
  setHistoryParts(parts: PartId[]): void;
  setSelectedPart(id: PartId | null): void;
  setGroupFilter(group: PartGroup | null): void;
  /** X-Ray Engine Bay focus: ghosts exterior panels & zooms straight into the exploded powertrain. */
  setIsolateEngine(on: boolean): void;
  /** Switch active powertrain architecture (ICE / Hybrid / EV) instantaneously. */
  setPowertrain(pt: Powertrain): void;
  /** Raycast at canvas NDC (-1..1) and return hit PartId. */
  pickAt(ndc: { x: number; y: number }): PartId | null;
  /** Pointer in canvas NDC (-1..1); null when it leaves. */
  setPointer(p: { x: number; y: number } | null): void;
  resize(): void;
  dispose(): void;
};

const smooth = (e0: number, e1: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};
const easeInOut = (t: number) =>
  t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;

/** Dark studio with long ice-white softboxes, prefiltered for reflections. */
function environment(renderer: THREE.WebGLRenderer) {
  const scene = new THREE.Scene();
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const room = new THREE.SphereGeometry(40, 32, 16);
  const roomMat = new THREE.MeshBasicMaterial({
    color: "#0c1016",
    side: THREE.BackSide,
  });
  geos.push(room);
  mats.push(roomMat);
  scene.add(new THREE.Mesh(room, roomMat));
  const plane = new THREE.PlaneGeometry(1, 1);
  geos.push(plane);
  const panel = (
    w: number,
    h: number,
    color: string,
    intensity: number,
    pos: [number, number, number],
    rot: [number, number, number],
  ) => {
    const m = new THREE.MeshBasicMaterial({
      color: new THREE.Color(color).multiplyScalar(intensity),
      side: THREE.DoubleSide,
    });
    mats.push(m);
    const mesh = new THREE.Mesh(plane, m);
    mesh.scale.set(w, h, 1);
    mesh.position.set(...pos);
    mesh.rotation.set(...rot);
    scene.add(mesh);
  };
  for (const z of [-2.4, 0, 2.4])
    panel(16, 0.7, "#ffffff", 6, [0, 9, z], [Math.PI / 2, 0, 0]);
  panel(12, 4, "#f4f8ff", 1.6, [0, 3, -12], [0, 0, 0]);
  for (const z of [-11, 11])
    panel(22, 0.45, "#ffffff", 6, [0, 1.5, z], [0, 0, 0]);
  panel(12, 4, "#f4f8ff", 1.1, [0, 3, 12], [0, 0, 0]);
  panel(6, 4, "#ffffff", 2.2, [12, 4, -4], [0, Math.PI / 2, 0]);
  panel(18, 0.35, PALETTE.ice, 3.5, [-12, 1.2, 0], [0, Math.PI / 2, 0]);
  panel(30, 30, "#121820", 1, [0, -0.5, 0], [-Math.PI / 2, 0, 0]);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const target = pmrem.fromScene(scene, 0.03);
  pmrem.dispose();
  for (const g of geos) g.dispose();
  for (const m of mats) m.dispose();
  return target;
}

function canvasTexture(
  w: number,
  h: number,
  draw: (g: CanvasRenderingContext2D) => void,
) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  draw(c.getContext("2d")!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function glowTexture() {
  return canvasTexture(256, 256, (g) => {
    const grad = g.createRadialGradient(128, 128, 0, 128, 128, 128);
    grad.addColorStop(0, "rgba(255,255,255,1)");
    grad.addColorStop(0.18, "rgba(255,255,255,0.55)");
    grad.addColorStop(0.5, "rgba(255,255,255,0.12)");
    grad.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, 256, 256);
  });
}

function floorTexture() {
  return canvasTexture(1024, 1024, (g) => {
    const grad = g.createRadialGradient(512, 512, 0, 512, 512, 512);
    grad.addColorStop(0, "#252e3a");
    grad.addColorStop(0.32, "#19202a");
    grad.addColorStop(1, PALETTE.graphite);
    g.fillStyle = grad;
    g.fillRect(0, 0, 1024, 1024);
  });
}

function shadowTexture({ axles, track }: CarRig["footprint"]) {
  const W = 1024;
  const H = 512;
  const s = W / 6.4;
  return canvasTexture(W, H, (g) => {
    const blob = (
      x: number,
      z: number,
      w: number,
      d: number,
      blur: number,
      alpha: number,
      radius: number,
    ) => {
      g.save();
      g.shadowColor = `rgba(0,0,0,${alpha})`;
      g.shadowBlur = blur * s;
      g.shadowOffsetX = W * 2;
      g.fillStyle = "#000";
      g.beginPath();
      g.roundRect(
        W / 2 + (x - w / 2) * s - W * 2,
        H / 2 + (z - d / 2) * s,
        w * s,
        d * s,
        radius * s,
      );
      g.fill();
      g.restore();
    };
    blob(0, 0, 4.9, 2.05, 0.6, 0.75, 0.9);
    blob(0, 0, 4.5, 1.7, 0.14, 0.9, 0.5);
    for (const x of axles)
      for (const z of [-track, track]) blob(x, z, 0.34, 0.25, 0.06, 0.95, 0.1);
  });
}

export function createStudio(
  canvas: HTMLCanvasElement,
  opts: {
    reduced: boolean;
    mode?: "hero" | "diagnostic";
    vehicle: string;
    powertrain?: Powertrain;
    initialExplode?: number;
    onFrame(info: FrameInfo): void;
    onLost(): void;
    onProgress?(share: number): void;
    onHoverPart?(id: PartId | null): void;
  },
): Studio {
  const { reduced } = opts;
  const mode = opts.mode ?? "hero";
  const diagnostic = mode === "diagnostic";

  const lite =
    diagnostic ||
    window.matchMedia("(pointer: coarse)").matches ||
    Math.min(window.innerWidth, window.innerHeight) < 600;

  const context = canvas.getContext("webgl2", { antialias: true, powerPreference: "high-performance" });
  if (!context) throw new Error("WebGL2 unavailable");
  const renderer = new THREE.WebGLRenderer({ canvas, context, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, lite ? 1.5 : 1.75));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = diagnostic ? 1.08 : 1;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(PALETTE.graphite);
  const env = environment(renderer);
  scene.environment = env.texture;

  const diag = createDiagnostics();
  const authored = buildCar(diag);
  let car: CarRig = authored;
  let ready = false;
  let introStart = 0;
  const bounds = new THREE.Box3();

  const floorMap = floorTexture();
  const floorGeo = new THREE.PlaneGeometry(40, 40);
  const floorMat = new THREE.MeshBasicMaterial({
    map: floorMap,
    toneMapped: false,
    transparent: !lite,
    opacity: lite ? 1 : 0.9,
  });
  const floor = new THREE.Mesh(floorGeo, floorMat);
  floor.rotation.x = -Math.PI / 2;
  scene.add(floor);
  const mirror = new THREE.Group();
  mirror.scale.y = -1;
  scene.add(mirror);
  let shadowMap = shadowTexture(authored.footprint);
  const shadowGeo = new THREE.PlaneGeometry(6.4, 3.2);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowMap,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
  });
  const shadow = new THREE.Mesh(shadowGeo, shadowMat);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.002;
  scene.add(shadow);

  const key = new THREE.DirectionalLight("#ffffff", 1.35);
  key.position.set(4, 9, -3);
  const side = new THREE.DirectionalLight("#f2f6ff", 0.65);
  side.position.set(1, 2.5, -8);
  const rim = new THREE.DirectionalLight("#ffffff", 1.25);
  rim.position.set(-7, 3, 5);
  const under = new THREE.DirectionalLight("#a5deff", 0.45);
  under.position.set(0, -4, 2);
  const torch = new THREE.PointLight("#ffffff", 0, 0, 2);
  scene.add(key, side, rim, under, torch, new THREE.HemisphereLight("#ffffff", "#07090c", 0.4));

  const glowMap = glowTexture();
  const glowMat = new THREE.SpriteMaterial({
    map: glowMap,
    color: "#eaf6ff",
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    opacity: 0,
    depthTest: false,
  });
  const glowMats = [glowMat, glowMat.clone()];
  const glows = glowMats.map((m) => new THREE.Sprite(m));
  let glowLevel = 0;
  const lampDir = new THREE.Vector3();
  const aim = () =>
    glows.forEach((g, i) => {
      lampDir.copy(camera.position).sub(g.position).normalize();
      const facing = lampDir.x * 0.8 + lampDir.z * Math.sign(g.position.z) * 0.6;
      glowMats[i].opacity = glowLevel * (1 - smooth(0.05, 0.3, explodeNow)) * smooth(0.15, 0.6, facing);
    });
  const poolGeo = new THREE.PlaneGeometry(1, 1);
  const poolMat = new THREE.MeshBasicMaterial({
    map: glowMap,
    color: "#dff1ff",
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    opacity: 0,
  });
  const pools = [new THREE.Mesh(poolGeo, poolMat), new THREE.Mesh(poolGeo, poolMat)];
  for (const pool of pools) {
    pool.rotation.x = -Math.PI / 2;
    pool.scale.set(3, 1.4, 1);
  }
  scene.add(...glows, ...pools);

  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 120);
  const target = new THREE.Vector3(0, 0.72, 0);
  let width = 1;
  let height = 1;
  let track = DESKTOP;
  let fit = 1;

  // --- Exploded view & part highlight state ---
  let explodeNow = diagnostic ? (opts.initialExplode ?? 0.58) : 0;
  let explodeOverride: number | null = diagnostic ? (opts.initialExplode ?? 0.58) : null;
  let hoverPart: PartId | null = null;
  let selectedPart: PartId | null = null;
  let symptomPrimary: PartId | null = null;
  let symptomRelated: PartId[] = [];
  let historyParts: PartId[] = [];
  let filterGroup: PartGroup | null = null;
  let isolateEngine = false;
  let powertrain: Powertrain = opts.powertrain ?? "ice";

  function desiredExplode(p: number) {
    if (explodeOverride !== null) return explodeOverride;
    if (diagnostic) return 0.58;
    // Scroll 0..0.08 stays showroom assembled; 0.08..0.92 smoothly disassembles all 76 parts!
    return smooth(0.07, 0.9, p) * 0.96;
  }

  function place(p: number, scale: number, tilt = true) {
    const s = shotAt(track, reduced ? 0 : p);
    const r = s.r * scale;
    const az = THREE.MathUtils.degToRad(s.az + (tilt ? lens.x * 2.2 : 0));
    const el = THREE.MathUtils.degToRad(s.el + (tilt ? lens.y * 1.2 : 0));
    target.set(s.tx, s.ty, s.tz);
    camera.position.set(
      target.x + r * Math.cos(el) * Math.cos(az),
      target.y + r * Math.sin(el),
      target.z + r * Math.cos(el) * Math.sin(az),
    );
    camera.lookAt(target);
    camera.fov = s.fov;
    camera.setViewOffset(width, height, -s.sx * width, -s.sy * height, width, height);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }

  const corner = new THREE.Vector3();
  function refit() {
    if (bounds.isEmpty() || diagnostic) return;
    const [x0, x1, y0, y1] =
      track === DESKTOP ? [-0.1, 0.94, -0.82, 0.5] : [-0.88, 0.88, -0.94, -0.1];
    const fits = (scale: number) => {
      place(0, scale, false);
      for (let i = 0; i < 8; i++) {
        corner
          .set(
            i & 1 ? bounds.max.x : bounds.min.x,
            i & 2 ? bounds.max.y : bounds.min.y,
            i & 4 ? bounds.max.z : bounds.min.z,
          )
          .project(camera);
        if (corner.x < x0 || corner.x > x1 || corner.y < y0 || corner.y > y1) return false;
      }
      return true;
    };
    let lo = 0.4;
    let hi = 4;
    for (let i = 0; i < 18; i++) {
      const mid = (lo + hi) / 2;
      if (fits(mid)) hi = mid;
      else lo = mid;
    }
    fit = hi;
  }

  // Smooth camera focus transition (used in 360° mode & diagnostic mode)
  let orbit = diagnostic;
  let controls: OrbitControls | null = null;
  const home = new THREE.Vector3();
  const homeTarget = new THREE.Vector3(0, 0.72, 0);
  let camAnim: {
    fromPos: THREE.Vector3;
    toPos: THREE.Vector3;
    fromTarget: THREE.Vector3;
    toTarget: THREE.Vector3;
    t: number;
    duration: number;
  } | null = null;

  function homePosition() {
    const az = THREE.MathUtils.degToRad(diagnostic ? -34 : -36);
    const el = THREE.MathUtils.degToRad(diagnostic ? 22 : 20);
    const r = diagnostic ? (width < 640 ? 11.2 : 8.6) : track === DESKTOP ? 11.4 : 16.5;
    homeTarget.set(0.35, 1.22, 0);
    home.set(
      homeTarget.x + r * Math.cos(el) * Math.cos(az),
      homeTarget.y + r * Math.sin(el),
      homeTarget.z + r * Math.cos(el) * Math.sin(az),
    );
  }

  function flyToEngineCluster() {
    if (!controls) return;
    const isEv = powertrain === "ev";
    const center = isEv ? new THREE.Vector3(1.15, 1.32, 0) : new THREE.Vector3(2.34, 1.64, 0);
    const az = THREE.MathUtils.degToRad(isEv ? -36 : -32);
    const el = THREE.MathUtils.degToRad(isEv ? 24 : 20);
    const dist = (isEv ? 6.6 : diagnostic ? 5.7 : 5.6) * (width < 640 ? 1.35 : 1);
    const toPos = new THREE.Vector3(
      center.x + dist * Math.cos(el) * Math.cos(az),
      center.y + dist * Math.sin(el),
      center.z + dist * Math.cos(el) * Math.sin(az),
    );
    camAnim = {
      fromPos: camera.position.clone(),
      toPos,
      fromTarget: controls.target.clone(),
      toTarget: center,
      t: reduced ? 1 : 0,
      duration: 0.78,
    };
    dirty = true;
  }

  function setupOrbitControls() {
    controls?.dispose();
    camera.clearViewOffset();
    camera.fov = diagnostic ? 34 : track === DESKTOP ? 33 : 40;
    camera.updateProjectionMatrix();
    controls = new OrbitControls(camera, canvas);
    controls.target.copy(homeTarget);
    controls.enableDamping = !reduced;
    controls.enablePan = false;
    controls.enableZoom = !diagnostic;
    controls.minDistance = diagnostic ? 2.2 : track === DESKTOP ? 1.9 : 4.0;
    controls.maxDistance = diagnostic ? 14 : track === DESKTOP ? 16 : 21;
    controls.minPolarAngle = THREE.MathUtils.degToRad(22);
    controls.maxPolarAngle = THREE.MathUtils.degToRad(88);
    controls.addEventListener("change", () => (dirty = true));
    controls.addEventListener("start", () => {
      // User manual drag takes over immediately.
      camAnim = null;
    });
  }

  function flyToPart(id: PartId | null) {
    if (!controls) return;
    if (!id) {
      homePosition();
      camAnim = {
        fromPos: camera.position.clone(),
        toPos: home.clone(),
        fromTarget: controls.target.clone(),
        toTarget: homeTarget.clone(),
        t: reduced ? 1 : 0,
        duration: 0.75,
      };
      dirty = true;
      return;
    }
    const spec = PART_MAP[id];
    const center = car.getPartCenter?.(id) ?? new THREE.Vector3(0, 0.7, 0);
    const az = THREE.MathUtils.degToRad(spec.cam.az);
    const el = THREE.MathUtils.degToRad(spec.cam.el);
    const dist = spec.cam.r * (diagnostic ? 1.18 : 1.08) * (width < 640 ? 1.3 : 1);
    const toPos = new THREE.Vector3(
      center.x + dist * Math.cos(el) * Math.cos(az),
      Math.max(0.45, center.y + dist * Math.sin(el)),
      center.z + dist * Math.cos(el) * Math.sin(az),
    );
    camAnim = {
      fromPos: camera.position.clone(),
      toPos,
      fromTarget: controls.target.clone(),
      toTarget: center,
      t: reduced ? 1 : 0,
      duration: 0.8,
    };
    dirty = true;
  }

  if (diagnostic) {
    homePosition();
    camera.position.copy(home);
    setupOrbitControls();
  }

  let introDone = reduced || diagnostic;
  let introScan: { x: number; k: number } | null = null;
  const setLights = (d: number, b: number) => {
    car.setLights(d, b);
    glowLevel = Math.min(1, 0.16 * d + 0.5 * b);
    poolMat.opacity = Math.min(0.3, 0.5 * b) * (1 - smooth(0.05, 0.4, explodeNow));
  };

  function use(rig: CarRig) {
    car = rig;
    diag.uHeatPos.value.copy(rig.anchors.turbo);
    scene.add(rig.group);
    bounds.setFromObject(rig.group);
    if (!lite) mirror.add(rig.group.clone());
    shadowMap.dispose();
    shadowMap = shadowTexture(rig.footprint);
    shadowMat.map = shadowMap;
    rig.headlights.forEach((h, i) => {
      glows[i].position.set(h.x + 0.08, h.y, h.z);
      glows[i].scale.setScalar(0.6);
      pools[i].position.set(h.x + 1.7, 0.004, h.z * 1.2);
    });
    if (reduced || diagnostic) setLights(1.4, 0.42);
    car.setExplode?.(explodeNow);
    refit();
    if (diagnostic) {
      homePosition();
      camera.position.copy(home);
      controls?.target.copy(homeTarget);
      controls?.update();
      if (symptomPrimary) flyToPart(symptomPrimary);
    }
    introStart = performance.now();
    ready = true;
    dirty = true;
  }

  function useFallback() {
    if (opts.vehicle === "car") use(authored);
    else opts.onLost(); // Keep the selected silhouette when its GLB is unavailable.
  }
  let loadTimedOut = false;
  const loadTimer = setTimeout(() => {
    loadTimedOut = true;
    if (!disposed && !ready) useFallback();
  }, 20000);

  loadModelCar(`/models/${opts.vehicle}.glb`, diag, opts.onProgress, powertrain).then(
    (rig) => {
      clearTimeout(loadTimer);
      if (disposed || loadTimedOut) return rig.dispose();
      authored.dispose();
      rig.setPowertrain?.(powertrain);
      use(rig);
    },
    () => {
      clearTimeout(loadTimer);
      if (!disposed && !ready) useFallback();
    },
  );

  function grow(s: number, turn: number) {
    car.group.scale.setScalar(s);
    car.group.rotation.y = turn;
    const m = mirror.children[0];
    if (m) {
      m.scale.setScalar(s);
      m.rotation.y = turn;
    }
  }
  function intro(t: number) {
    if (introDone) return false;
    const g = 1 - (1 - Math.min(1, t / 1.1)) ** 3;
    grow(0.9 + 0.1 * g, (1 - g) * -0.14);
    const on = smooth(0.5, 1.1, t);
    setLights(1.4 * on, 0.42 * smooth(0.8, 1.4, t));
    const q = (t - 1) / 1.6;
    introScan =
      q > 0 && q < 1 ? { x: 2.8 - 5.6 * easeInOut(q), k: 0.9 * Math.sin(Math.PI * q) } : null;
    if (t > 2.7) {
      introDone = true;
      introScan = null;
      grow(1, 0);
      setLights(1.4, 0.42);
    }
    return true;
  }

  function lighting(p: number) {
    const q = (p - 0.14) / 0.2;
    let x = 9;
    let k = 0;
    if (!reduced && !orbit && !diagnostic && q > 0 && q < 1) {
      x = 2.45 - 1.8 * q;
      k = 0.8 * Math.sin(Math.PI * q);
    }
    if (introScan) ({ x, k } = introScan);
    diag.uScanX.value = x;
    diag.uScanK.value = k;
    diag.uHeatK.value = orbit || diagnostic ? 0 : 1.1 * (smooth(0.24, 0.32, p) - smooth(0.5, 0.56, p));
  }

  const v = new THREE.Vector3();
  const toCam = new THREE.Vector3();
  const names: AnchorName[] = ["turbo", "codes", "boost", "intake", "engine", "brakes"];
  const seen = {} as Record<AnchorName, boolean>;
  const probe = new THREE.Raycaster();
  let probedAt = 0;
  function occlusion(now: number) {
    if (!orbit || diagnostic || explodeNow > 0.25 || now - probedAt < 120) return;
    probedAt = now;
    for (const n of names) {
      const a = car.anchors[n];
      const d = camera.position.distanceTo(a);
      probe.set(camera.position, toCam.copy(a).sub(camera.position).normalize());
      probe.far = d - 0.06;
      seen[n] = probe.intersectObjects(car.occluders, true).length === 0;
    }
  }
  function project() {
    const out = {} as Record<AnchorName, AnchorView>;
    for (const n of names) {
      const a = car.anchors[n];
      v.copy(a).project(camera);
      toCam.copy(camera.position).sub(a).normalize();
      out[n] = {
        x: ((v.x + 1) / 2) * width,
        y: ((1 - v.y) / 2) * height,
        facing:
          v.z < 1 &&
          (explodeNow > 0.25 || toCam.dot(car.facing[n]) > 0.12) &&
          (!orbit || explodeNow > 0.25 || seen[n] !== false),
      };
    }
    return out;
  }

  function projectFocus(): { x: number; y: number; visible: boolean } | null {
    const targetId = symptomPrimary ?? selectedPart;
    if (!targetId) return null;
    const pos = car.getPartCenter?.(targetId);
    if (!pos) return null;
    v.copy(pos).project(camera);
    return {
      x: ((v.x + 1) / 2) * width,
      y: ((1 - v.y) / 2) * height,
      visible: v.z < 1 && v.x >= -1.05 && v.x <= 1.05 && v.y >= -1.05 && v.y <= 1.05,
    };
  }

  const lens = new THREE.Vector2();
  let pointer: THREE.Vector2 | null = null;
  const ray = new THREE.Raycaster();
  const hull = new THREE.Sphere(new THREE.Vector3(0, 0.7, 0), 2.8);
  const spot = new THREE.Vector3();
  let lastHoverCheck = 0;

  function checkHover(now: number) {
    if (!ready || !pointer || !opts.onHoverPart) return;
    if (now - lastHoverCheck < 50) return;
    lastHoverCheck = now;
    ray.setFromCamera(pointer, camera);
    const hit = car.pickPart?.(ray) ?? null;
    if (hit !== hoverPart) {
      hoverPart = hit;
      opts.onHoverPart(hit);
      dirty = true;
    }
  }

  function follow(dt: number) {
    if (reduced) return false;
    const k = 1 - Math.exp(-dt / 0.18);
    const goalX = orbit ? 0 : (pointer?.x ?? 0);
    const goalY = orbit ? 0 : (pointer?.y ?? 0);
    lens.x += (goalX - lens.x) * k;
    lens.y += (goalY - lens.y) * k;
    const want = pointer && !orbit ? 6 : 0;
    torch.intensity += (want - torch.intensity) * k;
    let moved = 0;
    if (pointer && !orbit) {
      ray.setFromCamera(pointer, camera);
      if (ray.ray.intersectSphere(hull, spot)) {
        spot.lerp(camera.position, 0.28);
        moved = torch.position.distanceTo(spot);
        torch.position.lerp(spot, k);
      }
    }
    return (
      Math.abs(goalX - lens.x) + Math.abs(goalY - lens.y) > 1e-3 ||
      Math.abs(want - torch.intensity) > 0.02 ||
      moved > 2e-3
    );
  }

  function orbitStep(dt: number) {
    if (!controls) return false;
    if (camAnim) {
      camAnim.t = Math.min(1, camAnim.t + dt / camAnim.duration);
      const u = easeInOut(camAnim.t);
      camera.position.lerpVectors(camAnim.fromPos, camAnim.toPos, u);
      controls.target.lerpVectors(camAnim.fromTarget, camAnim.toTarget, u);
      if (camAnim.t >= 1) camAnim = null;
    } else if (diagnostic && !symptomPrimary && !reduced) {
      // Gentle showcase drift when idle in diagnostic backdrop.
      const angle = dt * 0.14;
      const dx = camera.position.x - controls.target.x;
      const dz = camera.position.z - controls.target.z;
      camera.position.x = controls.target.x + dx * Math.cos(angle) - dz * Math.sin(angle);
      camera.position.z = controls.target.z + dx * Math.sin(angle) + dz * Math.cos(angle);
      controls.update();
      return true;
    }
    const moved = controls.update();
    return moved || !!camAnim;
  }

  const start = performance.now();
  let last = start;
  let progress = 0;
  let goal = 0;
  let raf = 0;
  let dirty = true;
  let disposed = false;

  function frame(now: number) {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    const prev = progress;
    progress = reduced ? goal : progress + (goal - progress) * (1 - Math.exp(-dt / 0.12));
    if (Math.abs(goal - progress) < 2e-4) progress = goal;
    if (!ready) return;

    const targetExplode = desiredExplode(progress);
    const prevExplode = explodeNow;
    explodeNow = reduced
      ? targetExplode
      : explodeNow + (targetExplode - explodeNow) * (1 - Math.exp(-dt / 0.14));
    if (Math.abs(targetExplode - explodeNow) < 4e-4) explodeNow = targetExplode;
    const exploding = Math.abs(explodeNow - prevExplode) > 1e-5;

    const pulseActive =
      !reduced &&
      (Boolean(symptomPrimary) ||
        historyParts.length > 0 ||
        (!diagnostic && !orbit && explodeNow > 0.16));

    const moving = follow(dt);
    const turning = orbitStep(dt);
    const animating = intro((now - introStart) / 1000) || moving || turning || exploding || pulseActive;
    checkHover(now);

    if (progress === prev && !dirty && !animating) return;
    dirty = false;

    car.setExplode?.(explodeNow);
    mirror.visible = !lite && explodeNow < 0.08;
    shadowMat.opacity = 1 - 0.55 * explodeNow;

    const hlState: HighlightState = {
      hover: hoverPart,
      selected: selectedPart,
      primary: symptomPrimary,
      related: symptomRelated,
      historyParts,
      filterGroup,
      demoCriticals: !diagnostic && !symptomPrimary,
      isolateEngine:
        isolateEngine ||
        (diagnostic && Boolean(symptomPrimary && PART_MAP[symptomPrimary].internal)),
    };
    car.setHighlight?.(hlState, (now - start) / 1000);

    if (!orbit) place(progress, fit);
    lighting(progress);
    aim();
    occlusion(now);
    renderer.render(scene, camera);
    opts.onFrame({
      p: progress,
      explode: explodeNow,
      orbit,
      partCount: car.getActivePartCount?.() ?? car.partCount ?? 0,
      anchors: project(),
      focusScreen: projectFocus(),
    });
  }

  function resize() {
    width = Math.max(1, canvas.clientWidth);
    height = Math.max(1, canvas.clientHeight);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    track = width / height < 0.9 ? MOBILE : DESKTOP;
    refit();
    if (orbit) {
      camera.clearViewOffset();
      camera.updateProjectionMatrix();
    }
    dirty = true;
  }

  const lost = (e: Event) => {
    e.preventDefault();
    if (!disposed) opts.onLost();
  };
  canvas.addEventListener("webglcontextlost", lost);
  resize();

  return {
    setProgress(p) {
      goal = Math.min(1, Math.max(0, p));
      if (progress === 0 && goal > 0 && last === start) progress = goal;
    },
    setActive(active) {
      if (active && !raf && !disposed) {
        last = performance.now();
        dirty = true;
        raf = requestAnimationFrame(frame);
      } else if (!active && raf) {
        cancelAnimationFrame(raf);
        raf = 0;
      }
    },
    setOrbit(on) {
      if (diagnostic || on === orbit) return;
      orbit = on;
      probedAt = 0;
      if (on) {
        homePosition();
        setupOrbitControls();
        if (explodeOverride === null) explodeOverride = Math.max(0.75, explodeNow);
        camAnim = {
          fromPos: camera.position.clone(),
          toPos: home.clone(),
          fromTarget: target.clone(),
          toTarget: homeTarget.clone(),
          t: reduced ? 1 : 0,
          duration: 0.75,
        };
      } else {
        controls?.dispose();
        controls = null;
        camAnim = null;
        explodeOverride = null;
        selectedPart = null;
        symptomPrimary = null;
        symptomRelated = [];
        filterGroup = null;
        isolateEngine = false;
      }
      dirty = true;
    },
    resetOrbit() {
      if (!controls) return;
      selectedPart = null;
      isolateEngine = false;
      flyToPart(null);
    },
    setExplodeOverride(v) {
      explodeOverride = v === null ? null : Math.min(1, Math.max(0, v));
      dirty = true;
    },
    focusPart(id) {
      selectedPart = id;
      if (id) {
        const minEx = PART_MAP[id].focusExplode;
        if (explodeOverride === null || explodeOverride < minEx) explodeOverride = minEx;
        car.setExplode?.(Math.max(explodeNow, minEx));
      }
      flyToPart(id);
    },
    setSymptomTarget(next) {
      const changed = next.primary !== symptomPrimary;
      symptomPrimary = next.primary;
      symptomRelated = next.related;
      if (next.primary) {
        const minEx = PART_MAP[next.primary].focusExplode;
        explodeOverride = Math.max(diagnostic ? 0.65 : 0.72, minEx);
        const saved = explodeNow;
        car.setExplode?.(explodeOverride);
        if (changed) flyToPart(next.primary);
        car.setExplode?.(saved);
      } else if (diagnostic) {
        explodeOverride = opts.initialExplode ?? 0.58;
        if (changed) flyToPart(null);
      }
      dirty = true;
    },
    setHistoryParts(parts) {
      historyParts = parts.filter((id) => Boolean(PART_MAP[id]));
      dirty = true;
    },
    setSelectedPart(id) {
      selectedPart = id;
      dirty = true;
    },
    setGroupFilter(group) {
      filterGroup = group;
      dirty = true;
    },
    setIsolateEngine(on) {
      isolateEngine = on;
      if (on) {
        explodeOverride = 0.96;
        selectedPart = null;
        flyToEngineCluster();
      } else {
        flyToPart(null);
      }
      dirty = true;
    },
    setPowertrain(pt) {
      if (pt === powertrain) return;
      powertrain = pt;
      car.setPowertrain?.(pt);
      if (selectedPart && !isPartInPowertrain(PART_MAP[selectedPart], pt)) {
        selectedPart = null;
      }
      if (hoverPart && !isPartInPowertrain(PART_MAP[hoverPart], pt)) {
        hoverPart = null;
        opts.onHoverPart?.(null);
      }
      if (isolateEngine) flyToEngineCluster();
      dirty = true;
    },
    pickAt(ndc) {
      if (!ready) return null;
      ray.setFromCamera(new THREE.Vector2(ndc.x, ndc.y), camera);
      return car.pickPart?.(ray) ?? null;
    },
    setPointer(p) {
      const was = pointer;
      pointer = p ? new THREE.Vector2(p.x, p.y) : null;
      if (!pointer && hoverPart) {
        hoverPart = null;
        opts.onHoverPart?.(null);
      }
      if (pointer || was) dirty = true;
    },
    resize,
    dispose() {
      disposed = true;
      clearTimeout(loadTimer);
      cancelAnimationFrame(raf);
      raf = 0;
      controls?.dispose();
      canvas.removeEventListener("webglcontextlost", lost);
      car.dispose();
      authored.dispose();
      for (const item of [
        floorGeo,
        floorMat,
        floorMap,
        shadowGeo,
        shadowMat,
        shadowMap,
        glowMap,
        ...glowMats,
        poolGeo,
        poolMat,
        env,
      ])
        item.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}

// WebGL studio: environment, floor, contact shadow, camera direction and the
// render loop. Renders on demand and only while the story is on screen.
import * as THREE from "three";
import {
  buildCar,
  createDiagnostics,
  PALETTE,
  type AnchorName,
  type CarRig,
} from "./car";
import { loadModelCar } from "./model";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { DESKTOP, MOBILE, shotAt } from "./path";

export type AnchorView = { x: number; y: number; facing: boolean };
export type FrameInfo = {
  p: number;
  orbit: boolean;
  anchors: Record<AnchorName, AnchorView>;
};
export type Studio = {
  setProgress(p: number): void;
  setActive(active: boolean): void;
  /** 360° view: drag to turn, wheel or pinch to zoom. The scroll story is paused meanwhile. */
  setOrbit(on: boolean): void;
  resetOrbit(): void;
  /** Pointer in canvas NDC (-1..1); null when it leaves. Moves a highlight and the lens a little. */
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

/** Radial falloff used for lamp glows and the headlight pools on the floor. */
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

/** Soft pool of light on the floor that fades into the backdrop colour. */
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

/** Baked contact shadow: ambient pool, core and four tyre contacts. */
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
    onFrame(info: FrameInfo): void;
    onLost(): void;
    onProgress?(share: number): void;
  },
): Studio {
  const { reduced } = opts;
  // Phones and small tablets: lower pixel ratio and no floor reflection.
  const lite =
    window.matchMedia("(pointer: coarse)").matches ||
    Math.min(window.innerWidth, window.innerHeight) < 600;
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: "high-performance",
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, lite ? 1.5 : 1.75));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(PALETTE.graphite);
  const env = environment(renderer);
  scene.environment = env.texture;

  const diag = createDiagnostics();
  // The GLB car replaces the authored one once loaded; the authored car is the fallback.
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
    // a faint mirror image of the car shows through the dark floor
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

  // Photo studio: soft key from above, a side light and a rim that draws the silhouette.
  const key = new THREE.DirectionalLight("#ffffff", 1.25);
  key.position.set(4, 9, -3);
  const side = new THREE.DirectionalLight("#f2f6ff", 0.55);
  side.position.set(1, 2.5, -8);
  const rim = new THREE.DirectionalLight("#ffffff", 1.2);
  rim.position.set(-7, 3, 5);
  // Follows the pointer: a soft highlight that slides over the paint.
  const torch = new THREE.PointLight("#ffffff", 0, 0, 2);
  scene.add(key, side, rim, torch, new THREE.HemisphereLight("#ffffff", "#07090c", 0.3));

  // Headlight glows and the light they throw on the floor.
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
  // drawn over the body; each fades by how squarely its lamp faces the camera
  const glowMats = [glowMat, glowMat.clone()];
  const glows = glowMats.map((m) => new THREE.Sprite(m));
  let glowLevel = 0;
  const lampDir = new THREE.Vector3();
  const aim = () =>
    glows.forEach((g, i) => {
      lampDir.copy(camera.position).sub(g.position).normalize();
      const facing = lampDir.x * 0.8 + lampDir.z * Math.sign(g.position.z) * 0.6;
      glowMats[i].opacity = glowLevel * smooth(0.15, 0.6, facing);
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

  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 120);
  const target = new THREE.Vector3();
  let width = 1;
  let height = 1;
  let track = DESKTOP;
  let fit = 1;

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

  /**
   * Smallest distance at which the whole car fits its area in the hero shot:
   * right of the text on wide screens, below it on portrait screens.
   */
  const corner = new THREE.Vector3();
  function refit() {
    if (bounds.isEmpty()) return;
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

  // Intro: daytime lights fade on, then a light band sweeps the body.
  let introDone = reduced;
  let introScan: { x: number; k: number } | null = null;
  const setLights = (d: number, b: number) => {
    car.setLights(d, b);
    glowLevel = Math.min(1, 0.16 * d + 0.5 * b);
    poolMat.opacity = Math.min(0.3, 0.5 * b);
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
    if (reduced) setLights(1.4, 0.42);
    refit();
    introStart = performance.now();
    ready = true;
    dirty = true;
  }
  Promise.race([
    loadModelCar("/models/car.glb", diag, opts.onProgress),
    new Promise<never>((_, reject) => setTimeout(reject, 20000)),
  ]).then(
    (rig) => {
      if (disposed) return rig.dispose();
      authored.dispose();
      use(rig);
    },
    () => {
      if (!disposed) use(authored);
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

  // Chapter lighting: the band crosses the hood, then the turbo area glows amber.
  function lighting(p: number) {
    const q = (p - 0.14) / 0.2;
    let x = 9;
    let k = 0;
    if (!reduced && !orbit && q > 0 && q < 1) {
      x = 2.45 - 1.8 * q;
      k = 0.8 * Math.sin(Math.PI * q);
    }
    if (introScan) ({ x, k } = introScan);
    diag.uScanX.value = x;
    diag.uScanK.value = k;
    diag.uHeatK.value = orbit ? 0 : 1.5 * (smooth(0.24, 0.32, p) - smooth(0.5, 0.56, p));
  }

  const v = new THREE.Vector3();
  const toCam = new THREE.Vector3();
  const names: AnchorName[] = ["turbo", "codes", "boost", "intake", "engine", "brakes"];
  const seen = {} as Record<AnchorName, boolean>;
  const probe = new THREE.Raycaster();
  let probedAt = 0;
  /** In 360° view hotspots also hide behind the body (ray test, a few times a second). */
  function occlusion(now: number) {
    if (!orbit || now - probedAt < 120) return;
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
          v.z < 1 && toCam.dot(car.facing[n]) > 0.12 && (!orbit || seen[n] !== false),
      };
    }
    return out;
  }

  const lens = new THREE.Vector2();
  let pointer: THREE.Vector2 | null = null;
  const ray = new THREE.Raycaster();
  const hull = new THREE.Sphere(new THREE.Vector3(0, 0.7, 0), 2.6);
  const spot = new THREE.Vector3();
  /** Eases the lens and the pointer highlight; true while still moving. */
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

  // 360° view
  let orbit = false;
  let controls: OrbitControls | null = null;
  const home = new THREE.Vector3();
  let homing: { from: THREE.Vector3; t: number } | null = null;
  function homePosition() {
    const az = THREE.MathUtils.degToRad(-36);
    const el = THREE.MathUtils.degToRad(10);
    const r = track === DESKTOP ? 8.6 : 12.5;
    home.set(r * Math.cos(el) * Math.cos(az), 0.6 + r * Math.sin(el), r * Math.cos(el) * Math.sin(az));
  }
  function orbitStep(dt: number) {
    if (!controls) return false;
    if (homing) {
      homing.t = Math.min(1, homing.t + dt / 0.9);
      camera.position.lerpVectors(homing.from, home, easeInOut(homing.t));
      if (homing.t >= 1) homing = null;
    }
    const moved = controls.update();
    return moved || !!homing;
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
    const moving = follow(dt);
    const turning = orbitStep(dt);
    const animating = intro((now - introStart) / 1000) || moving || turning;
    if (progress === prev && !dirty && !animating) return;
    dirty = false;
    if (!orbit) place(progress, fit);
    lighting(progress);
    aim();
    occlusion(now);
    renderer.render(scene, camera);
    opts.onFrame({ p: progress, orbit, anchors: project() });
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
      if (on === orbit) return;
      orbit = on;
      probedAt = 0;
      if (on) {
        camera.clearViewOffset();
        camera.fov = track === DESKTOP ? 32 : 40;
        camera.updateProjectionMatrix();
        controls = new OrbitControls(camera, canvas);
        controls.target.set(0, 0.6, 0);
        controls.enableDamping = !reduced;
        controls.enablePan = false;
        controls.minDistance = track === DESKTOP ? 5.5 : 8;
        controls.maxDistance = track === DESKTOP ? 11 : 16;
        controls.minPolarAngle = THREE.MathUtils.degToRad(58);
        controls.maxPolarAngle = THREE.MathUtils.degToRad(86);
        controls.addEventListener("change", () => (dirty = true));
        homePosition();
        homing = { from: camera.position.clone(), t: 0 };
      } else {
        controls?.dispose();
        controls = null;
        homing = null;
      }
      dirty = true;
    },
    resetOrbit() {
      if (!controls) return;
      homePosition();
      homing = { from: camera.position.clone(), t: reduced ? 1 : 0 };
      dirty = true;
    },
    setPointer(p) {
      const was = pointer;
      pointer = p ? new THREE.Vector2(p.x, p.y) : null;
      if (pointer || was) dirty = true;
    },
    resize,
    dispose() {
      disposed = true;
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

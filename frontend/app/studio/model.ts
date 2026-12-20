// Studio car from a GLB (public/models/car.glb) + 45 CAD mechanical internals (76 parts total).
// Supports smooth 76-part staggered Exploded View, Engine X-Ray ghosting, per-part raycasting, and isolated emissive highlights.
// Model: "2018 BMW M5 (F90)" by OUTPISTON, CC BY-NC-SA 4.0 (see README).
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import {
  diagnose,
  type AnchorName,
  type CarRig,
  type Diagnostics,
  type HighlightState,
} from "./car";
import { buildInternals } from "./internals";
import {
  getExplodeOffset,
  isPartInPowertrain,
  PART_MAP,
  type PartId,
  type Powertrain,
} from "./parts";

const LENGTH = 4.7;

/** Node names look like LOD_A_HOOD_mm_ext_6; meshes sit under them. */
const partTag = (o: THREE.Object3D) => {
  const m = (o as THREE.Mesh).material;
  const mat = Array.isArray(m) ? m.map((x) => x.name).join(",") : m?.name;
  return (o.parent?.name ?? "") + "/" + o.name + "/" + (mat ?? "");
};

/** Cache the raw GLB bytes once per session so multiple studio canvases never re-download 2.6 MB. */
const glbCache = new Map<string, Promise<ArrayBuffer>>();
async function fetchGlbBuffer(url: string, onProgress?: (share: number) => void): Promise<ArrayBuffer> {
  if (!glbCache.has(url)) {
    const promise = (async () => {
      const res = await fetch(url);
      if (!res.ok) throw Error(`Failed to fetch ${url}: ${res.status}`);
      const total = Number(res.headers.get("content-length") || 0);
      if (!res.body || !total) {
        const buf = await res.arrayBuffer();
        onProgress?.(1);
        return buf;
      }
      const reader = res.body.getReader();
      const chunks: Uint8Array[] = [];
      let loaded = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
        loaded += value.byteLength;
        onProgress?.(Math.min(1, loaded / total));
      }
      const out = new Uint8Array(loaded);
      let off = 0;
      for (const c of chunks) {
        out.set(c, off);
        off += c.byteLength;
      }
      return out.buffer;
    })().catch((err) => {
      glbCache.delete(url);
      throw err;
    });
    glbCache.set(url, promise);
  } else {
    onProgress?.(1);
  }
  return glbCache.get(url)!;
}

/** Copy of a texture drawn on a canvas, so logos can be painted out without touching the GLB. */
function repaint(map: THREE.Texture, paint: (g: CanvasRenderingContext2D, w: number, h: number) => void) {
  const img = map.image as CanvasImageSource & { width: number; height: number };
  const c = document.createElement("canvas");
  c.width = img.width;
  c.height = img.height;
  const g = c.getContext("2d")!;
  g.drawImage(img, 0, 0);
  paint(g, c.width, c.height);
  const t = new THREE.CanvasTexture(c);
  t.flipY = map.flipY;
  t.colorSpace = map.colorSpace;
  t.wrapS = map.wrapS;
  t.wrapT = map.wrapT;
  t.anisotropy = 8;
  return t;
}

/** Body atlas (1024²): the roundel and the two "M5" scripts become plain paint, so no empty ring is left. */
function blankBodyLogos(map: THREE.Texture) {
  return repaint(map, (g, w) => {
    const s = w / 1024;
    const [r, gg, b] = g.getImageData(262 * s, 742 * s, 1, 1).data;
    g.fillStyle = `rgb(${r},${gg},${b})`;
    g.beginPath();
    g.arc(196 * s, 742 * s, 36 * s, 0, Math.PI * 2);
    g.fill();
    g.fillRect(106 * s, 570 * s, 104 * s, 32 * s);
    g.fillStyle = "#1b1d20";
    g.fillRect(116 * s, 44 * s, 116 * s, 36 * s);
  });
}

/** Paints over the logo half of the badge texture; the grille mesh pattern above stays. */
function blankBadges(map: THREE.Texture) {
  return repaint(map, (g, w, h) => {
    g.fillStyle = "#14171c";
    g.fillRect(0, h * 0.55, w, h * 0.45);
  });
}

function classifyMesh(mesh: THREE.Mesh, center: THREE.Vector3): PartId {
  const tag = partTag(mesh);
  const parentName = mesh.parent?.name ?? "";

  if (/BRAKE_CALIPER/i.test(parentName)) {
    const corner = `${center.x >= 0 ? "f" : "r"}${center.z >= 0 ? "r" : "l"}` as "fl" | "fr" | "rl" | "rr";
    if (/mm_tyre/i.test(tag)) return `tyre_${corner}` as PartId;
    if (/mm_wheel/i.test(tag)) return `wheel_${corner}` as PartId;
    if (/mm_rotor/i.test(tag)) return `rotor_${corner}` as PartId;
    return `caliper_${corner}` as PartId;
  }
  if (/HOOD/i.test(parentName)) return "hood";
  if (/BOOT/i.test(parentName)) return "boot";
  if (/FRONTBUMPER/i.test(parentName)) return "front_bumper";
  if (/REARBUMPER/i.test(parentName)) return "rear_bumper";
  if (/MIRROR.*LEFT/i.test(parentName)) return "mirror_left";
  if (/MIRROR.*RIGHT/i.test(parentName)) return "mirror_right";
  if (/DOOR_LEFT/i.test(parentName)) return "door_left";
  if (/DOOR_RIGHT/i.test(parentName)) return "door_right";
  if (/HEADLIGHT/i.test(parentName)) return "headlights";
  if (/TAILLIGHT|BRAKES_mm_lights/i.test(parentName)) return "taillights";
  if (/GLASS/i.test(parentName)) return "glass";
  if (/EXHAUST/i.test(parentName)) return "exhaust";
  if (/STEERING_WHEEL/i.test(parentName)) return "steering_wheel";
  if (/INTERIOR/i.test(parentName)) return "interior";
  if (/CHASSIS/i.test(parentName)) return "chassis";
  return "body_shell";
}

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const easeOutCubic = (t: number) => 1 - (1 - t) ** 3;

type PartMaterialRecord = {
  mat: THREE.MeshStandardMaterial;
  baseEmissive: THREE.Color;
  baseIntensity: number;
  baseTransparent: boolean;
  baseOpacity: number;
  baseDepthWrite: boolean;
};

type PartRuntime = {
  id: PartId;
  internal: boolean;
  active: boolean;
  objects: { obj: THREE.Object3D; basePos: THREE.Vector3; localOffset: THREE.Vector3 }[];
  meshes: THREE.Mesh[];
  mats: PartMaterialRecord[];
  baseWorldCenter: THREE.Vector3;
  worldOffset: THREE.Vector3;
};

const COLOR_CRITICAL = new THREE.Color("#ff453a");
const COLOR_WARN = new THREE.Color("#f59e0b");
const COLOR_HISTORY = new THREE.Color("#a855f7");
const COLOR_SELECTED = new THREE.Color("#7dd3fc");
const COLOR_HOVER = new THREE.Color("#a5deff");
const COLOR_GROUP = new THREE.Color("#38bdf8");

export async function loadModelCar(
  url: string,
  diag: Diagnostics,
  onProgress?: (share: number) => void,
  initialPowertrain: Powertrain = "ice",
): Promise<CarRig> {
  const bytes = await fetchGlbBuffer(url, onProgress);
  const gltf = await new GLTFLoader().parseAsync(bytes.slice(0), "");
  const model = gltf.scene;
  const pivot = new THREE.Group();
  const group = new THREE.Group();
  pivot.add(model);
  group.add(pivot);

  const meshes: THREE.Mesh[] = [];
  const textures = new Set<THREE.Texture>();
  const materials = new Map<THREE.Material, THREE.Material>();
  let lights: THREE.MeshStandardMaterial | undefined;
  const retune = (m: THREE.MeshStandardMaterial): THREE.Material => {
    if (m.map) textures.add(m.map);
    const name = m.name;
    if (name.endsWith("mm_ext") || name.endsWith("mm_chassis")) {
      const map = name.endsWith("mm_ext") && m.map ? blankBodyLogos(m.map) : m.map;
      if (map) textures.add(map);
      const isZeekr = url.includes("minivan-ev");
      return diagnose(
        new THREE.MeshPhysicalMaterial({
          name,
          map,
          color: url === "/models/car.glb" ? "#c9d0d9" : m.color,
          side: m.side,
          metalness: isZeekr ? 0.78 : 0.64,
          roughness: isZeekr ? 0.2 : 0.32,
          clearcoat: 1,
          clearcoatRoughness: isZeekr ? 0.03 : 0.05,
          envMapIntensity: isZeekr ? 1.45 : 1.12,
        }),
        diag,
      );
    }
    if (name.endsWith("mm_windows")) {
      const glass = m as THREE.MeshPhysicalMaterial;
      glass.transmission = 0;
      glass.color.set("#3a4652");
      glass.transparent = true;
      glass.opacity = 0.5;
      glass.metalness = 0.1;
      glass.roughness = 0.04;
      glass.envMapIntensity = 1.4;
      glass.depthWrite = false;
      return glass;
    }
    if (name.endsWith("mm_tyre")) {
      m.metalness = 0;
      m.roughness = 0.92;
      m.envMapIntensity = 0.4;
    }
    if (name.endsWith("mm_badges") && m.map) {
      m.map = blankBadges(m.map);
      textures.add(m.map);
    }
    if (name.endsWith("mm_lights")) {
      m.emissive.set("#ffffff");
      m.emissiveMap = m.map;
      m.emissiveIntensity = 0;
      lights = m;
    }
    if (name.endsWith("mm_wheel")) {
      m.color.set("#d9dee5");
      m.metalness = 0.55;
      m.roughness = 0.32;
      m.envMapIntensity = 1.5;
    }
    if (name.endsWith("mm_rotor")) {
      m.metalness = 0.7;
      m.roughness = 0.4;
    }
    return m;
  };

  const lens = new THREE.MeshPhysicalMaterial({
    color: "#ffffff",
    transparent: true,
    opacity: 0.12,
    roughness: 0,
    metalness: 0,
    clearcoat: 1,
    envMapIntensity: 2,
    depthWrite: false,
  });

  model.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    meshes.push(mesh);
    if (/LIGHT_LENS.*mm_windows/.test(mesh.parent?.name ?? "")) {
      mesh.material = lens;
      return;
    }
    if (/(HOOD|BOOT|BODY)_mm_badges/.test(partTag(mesh))) mesh.visible = false;
    const swap = (m: THREE.Material) => {
      if (!materials.has(m)) materials.set(m, retune(m as THREE.MeshStandardMaterial));
      return materials.get(m)!;
    };
    mesh.material = Array.isArray(mesh.material)
      ? mesh.material.map(swap)
      : swap(mesh.material);
  });

  const box = (re: RegExp) => {
    group.updateMatrixWorld(true);
    const b = new THREE.Box3();
    for (const m of meshes) if (re.test(partTag(m))) b.expandByObject(m);
    return b;
  };

  // Face +X (headlights forward), scale to the studio length, wheels on the floor.
  const hlBox = box(/HEADLIGHT/);
  const tlBox = box(/TAILLIGHT/);
  if (!hlBox.isEmpty() && !tlBox.isEmpty()) {
    const dir = hlBox.getCenter(new THREE.Vector3()).sub(tlBox.getCenter(new THREE.Vector3()));
    if (dir.lengthSq() > 0.01) pivot.rotation.y = Math.atan2(dir.z, dir.x);
  }
  const raw = box(/./);
  pivot.scale.setScalar(LENGTH / Math.max(0.01, raw.getSize(new THREE.Vector3()).x));
  const sized = box(/./);
  const c = sized.getCenter(new THREE.Vector3());
  pivot.position.set(-c.x, -sized.min.y, -c.z);
  const all = box(/./);

  const ray = new THREE.Raycaster();
  const hit = (
    origin: THREE.Vector3,
    direction: THREE.Vector3,
    re: RegExp,
    fallback: THREE.Vector3,
  ) => {
    ray.set(origin, direction);
    const point = ray.intersectObjects(
      meshes.filter((m) => re.test(partTag(m))),
      false,
    )[0]?.point;
    return point ?? fallback;
  };
  const down = new THREE.Vector3(0, -1, 0);
  const top = (x: number, z: number) =>
    hit(
      new THREE.Vector3(x, 5, z),
      down,
      /HOOD|BODY|FRONTBUMPER|_ext/,
      new THREE.Vector3(x, all.max.y * 0.6, z),
    ).add(new THREE.Vector3(0, 0.008, 0));
  const rawHood = box(/HOOD_mm_ext/);
  const hood = rawHood.isEmpty()
    ? new THREE.Box3(
        new THREE.Vector3(all.max.x - 1.5, 0.7, -0.7),
        new THREE.Vector3(all.max.x - 0.15, 1.0, 0.7),
      )
    : rawHood;
  const hoodAt = (t: number) => hood.min.x + (hood.max.x - hood.min.x) * t;
  const rawShield = box(/GLASS_FRONT/);
  const shield = rawShield.isEmpty()
    ? new THREE.Box3(new THREE.Vector3(0.35, 0.9, -0.65), new THREE.Vector3(1.1, 1.4, 0.65))
    : rawShield;
  const tyres = box(/mm_tyre/);
  const r = (tyres.max.y - tyres.min.y) / 2;
  const baseTurboAnchor = top(hoodAt(0.5), 0.18);
  const baseEngineAnchor = top(hoodAt(0.7), 0);
  const anchors: Record<AnchorName, THREE.Vector3> = {
    engine: baseEngineAnchor.clone(),
    brakes: tyres.isEmpty()
      ? new THREE.Vector3(all.max.x - 0.95, 0.35, all.min.z)
      : new THREE.Vector3(tyres.max.x - r, tyres.min.y + r, tyres.min.z - 0.01),
    turbo: baseTurboAnchor.clone(),
    codes: top(shield.max.x + 0.06, -0.42),
    boost: top(hoodAt(0.82), -0.3),
    intake: hit(
      new THREE.Vector3(all.max.x + 1, 0.36, 0),
      new THREE.Vector3(-1, 0, 0),
      /FRONTBUMPER/,
      new THREE.Vector3(all.max.x, 0.36, 0),
    ).add(new THREE.Vector3(0.012, 0, 0)),
  };
  const facing: Record<AnchorName, THREE.Vector3> = {
    turbo: new THREE.Vector3(0.18, 1, 0).normalize(),
    codes: new THREE.Vector3(0.2, 1, 0).normalize(),
    boost: new THREE.Vector3(0.4, 1, 0).normalize(),
    intake: new THREE.Vector3(1, 0.1, 0).normalize(),
    engine: new THREE.Vector3(0.25, 1, 0).normalize(),
    brakes: new THREE.Vector3(0, 0, -1),
  };

  // Split shared light material: front units glow white, rear units red.
  const extra: THREE.Material[] = [];
  const head: THREE.Mesh[] = [];
  let headMat: THREE.MeshStandardMaterial | undefined;
  if (lights) {
    headMat = lights.clone();
    headMat.emissive.set("#eef8ff");
    const tailMat = lights.clone();
    tailMat.emissive.set("#ff2a2a");
    tailMat.emissiveIntensity = 1.6;
    extra.push(headMat, tailMat);
    const centre = new THREE.Vector3();
    for (const mesh of meshes) {
      if (mesh.material !== lights) continue;
      new THREE.Box3().setFromObject(mesh).getCenter(centre);
      if (/HEADLIGHT/.test(mesh.parent?.name ?? "")) {
        mesh.material = headMat;
        head.push(mesh);
      } else if (centre.x < all.min.x + 0.35) mesh.material = tailMat;
    }
  }
  const lamp = (side: number) => {
    const b = new THREE.Box3();
    for (const mesh of head) {
      const mb = new THREE.Box3().setFromObject(mesh);
      if (Math.sign(mb.getCenter(new THREE.Vector3()).z) === side) b.union(mb);
    }
    return b.isEmpty()
      ? new THREE.Vector3(all.max.x - 0.2, 0.65, side * 0.6)
      : b.getCenter(new THREE.Vector3());
  };
  const headlights = [lamp(-1), lamp(1)];

  const footprint = tyres.isEmpty()
    ? { axles: [1.42, -1.43] as [number, number], track: 0.8 }
    : {
        axles: [tyres.max.x - r, tyres.min.x + r] as [number, number],
        track: (tyres.max.z - tyres.min.z) / 2 - 0.12,
      };

  // --- Build 54 CAD Mechanical Internals & Sculpted Spaceframe Chassis ---
  const internals = buildInternals(footprint);
  group.add(internals.root);
  group.updateMatrixWorld(true);

  // --- Build Powertrain-Aware Runtime Map (all GLB meshes + sculpted CAD internals & chassis) ---
  let currentPowertrain: Powertrain = initialPowertrain;
  const parts = new Map<PartId, PartRuntime>();
  const clonedMaterials: THREE.Material[] = [];
  // Keep flat GLB chassis sheet only at explode = 0 to seal showroom silhouette, then swap to sculpted 3D CAD chassis!
  const glbChassisMeshes: THREE.Mesh[] = [];

  const ensurePart = (id: PartId, internal: boolean): PartRuntime => {
    let entry = parts.get(id);
    if (!entry) {
      const spec = PART_MAP[id];
      entry = {
        id,
        internal,
        active: isPartInPowertrain(spec, currentPowertrain),
        objects: [],
        meshes: [],
        mats: [],
        baseWorldCenter: new THREE.Vector3(),
        worldOffset: new THREE.Vector3(...getExplodeOffset(spec, currentPowertrain)),
      };
      parts.set(id, entry);
    }
    return entry;
  };

  // Group GLB meshes by PartId and clone per-part materials so highlights never bleed across parts.
  const perPartMatCache = new Map<string, THREE.Material>();
  const cloneForPart = (pid: PartId, m: THREE.Material, entry: PartRuntime): THREE.Material => {
    if (m === lens) return m;
    if (m === headMat) {
      if (!entry.mats.some((r) => r.mat === headMat)) {
        entry.mats.push({
          mat: headMat,
          baseEmissive: headMat.emissive.clone(),
          baseIntensity: headMat.emissiveIntensity ?? 0.6,
          baseTransparent: headMat.transparent,
          baseOpacity: headMat.opacity,
          baseDepthWrite: headMat.depthWrite,
        });
      }
      return m;
    }
    const key = `${pid}:${m.uuid}`;
    let cloned = perPartMatCache.get(key);
    if (!cloned) {
      cloned = m.clone();
      if ((m as THREE.MeshPhysicalMaterial).clearcoat === 1 && (m.name.endsWith("mm_ext") || m.name.endsWith("mm_chassis"))) {
        diagnose(cloned, diag);
      }
      perPartMatCache.set(key, cloned);
      clonedMaterials.push(cloned);
      const std = cloned as THREE.MeshStandardMaterial;
      if (std.emissive) {
        entry.mats.push({
          mat: std,
          baseEmissive: std.emissive.clone(),
          baseIntensity: std.emissiveIntensity ?? 0,
          baseTransparent: std.transparent,
          baseOpacity: std.opacity,
          baseDepthWrite: std.depthWrite,
        });
      }
    }
    return cloned;
  };

  const tmpCenter = new THREE.Vector3();
  const tmpBox = new THREE.Box3();
  const invParent = new THREE.Matrix4();
  for (const mesh of meshes) {
    if (!mesh.visible) continue;
    tmpBox.setFromObject(mesh).getCenter(tmpCenter);
    const pid = classifyMesh(mesh, tmpCenter);
    // Replace flat paper-like GLB chassis floor with our sculpted 3D CAD spaceframe chassis when exploding.
    if (pid === "chassis") {
      glbChassisMeshes.push(mesh);
      continue;
    }
    mesh.userData.partId = pid;
    const entry = ensurePart(pid, false);

    mesh.material = Array.isArray(mesh.material)
      ? mesh.material.map((m) => cloneForPart(pid, m, entry))
      : cloneForPart(pid, mesh.material, entry);

    // Transform studio-space explode offset through the exact linear inverse of mesh.parent.matrixWorld
    // so intermediate Rx(-90°) rotations and mirrored negative-X wheel scales explode accurately!
    const spec = PART_MAP[pid];
    invParent.copy(mesh.parent!.matrixWorld).invert().setPosition(0, 0, 0);
    const localOffset = new THREE.Vector3(...getExplodeOffset(spec, currentPowertrain)).applyMatrix4(invParent);
    entry.objects.push({ obj: mesh, basePos: mesh.position.clone(), localOffset });
    entry.meshes.push(mesh);
  }

  // Register all 54 CAD assemblies (internals + sculpted spaceframe chassis) into the same part map.
  for (const [pid, grp] of internals.groups) {
    const spec = PART_MAP[pid];
    const entry = ensurePart(pid, Boolean(spec.internal));
    entry.objects.push({
      obj: grp,
      basePos: grp.position.clone(),
      localOffset: new THREE.Vector3(...getExplodeOffset(spec, currentPowertrain)),
    });
    grp.traverse((child) => {
      const m = child as THREE.Mesh;
      if (!m.isMesh) return;
      m.userData.partId = pid;
      entry.meshes.push(m);
      const std = m.material as THREE.MeshStandardMaterial;
      if (std?.emissive) {
        entry.mats.push({
          mat: std,
          baseEmissive: std.emissive.clone(),
          baseIntensity: std.emissiveIntensity ?? 0,
          baseTransparent: std.transparent,
          baseOpacity: std.opacity,
          baseDepthWrite: std.depthWrite,
        });
      }
    });
  }

  // Compute accurate base world center for each part.
  for (const entry of parts.values()) {
    const b = new THREE.Box3();
    for (const m of entry.meshes) b.expandByObject(m);
    if (!b.isEmpty()) b.getCenter(entry.baseWorldCenter);
  }

  const baseAnchors: Record<AnchorName, THREE.Vector3> = {
    turbo: anchors.turbo.clone(),
    codes: anchors.codes.clone(),
    boost: anchors.boost.clone(),
    intake: anchors.intake.clone(),
    engine: anchors.engine.clone(),
    brakes: anchors.brakes.clone(),
  };

  let currentExplode = 0;
  let currentLiftY = 0;
  let forceShowInternals = false;
  let ghostingExterior = false;
  const pickableMeshes = [...parts.values()].flatMap((p) => p.meshes);

  function applyPowertrainVisibility(pt: Powertrain) {
    currentPowertrain = pt;
    for (const entry of parts.values()) {
      const spec = PART_MAP[entry.id];
      const active = isPartInPowertrain(spec, pt);
      entry.active = active;
      const vec = getExplodeOffset(spec, pt);
      entry.worldOffset.set(...vec);
      for (const item of entry.objects) {
        item.obj.visible = active;
        if (internals.groups.has(entry.id)) {
          item.localOffset.set(...vec);
        }
      }
    }
  }
  applyPowertrainVisibility(currentPowertrain);

  function stageEase(t: number, id: PartId) {
    const [s0, s1] = PART_MAP[id].stage;
    return easeOutCubic(clamp01((t - s0) / Math.max(0.01, s1 - s0)));
  }

  function anchorTargetPart(key: AnchorName): PartId {
    if (currentPowertrain === "ev") {
      switch (key) {
        case "codes":
          return "ecu";
        case "boost":
          return "inverter";
        case "intake":
          return "heat_pump";
        case "turbo":
          return "inverter";
        case "engine":
          return "electric_motor_front";
        case "brakes":
          return "rotor_fl";
      }
    }
    if (currentPowertrain === "hybrid") {
      switch (key) {
        case "codes":
          return "ecu";
        case "boost":
          return "inverter";
        case "intake":
          return "air_filter";
        case "turbo":
          return "inverter";
        case "engine":
          return "engine";
        case "brakes":
          return "rotor_fl";
      }
    }
    // ICE (ДВС): (1) ECU fault codes, (2) Turbocharger boost under load, (3) Intercooler / intake leak check
    switch (key) {
      case "codes":
        return "ecu";
      case "boost":
        return "turbo";
      case "intake":
        return "intercooler";
      case "turbo":
        return "turbo";
      case "engine":
        return "engine";
      case "brakes":
        return "rotor_fl";
    }
  }

  function applyExplode(amount: number) {
    currentExplode = clamp01(amount);
    // Levitate the whole exploded showcase above the floor so underside assemblies never clip Y=0.
    currentLiftY = 0.62 * easeOutCubic(currentExplode);
    group.position.y = currentLiftY;
    const showCad = currentExplode > 0.015 || forceShowInternals;
    internals.root.visible = showCad;
    for (const m of glbChassisMeshes) m.visible = !showCad;
    for (const entry of parts.values()) {
      if (!entry.active) continue;
      const k = stageEase(currentExplode, entry.id);
      for (const item of entry.objects) {
        item.obj.position.copy(item.basePos).addScaledVector(item.localOffset, k);
      }
    }
    // Lock every story callout anchor to its exact exploded 3D component center.
    const allAnchors: AnchorName[] = ["codes", "boost", "intake", "turbo", "engine", "brakes"];
    for (const key of allAnchors) {
      const targetId = anchorTargetPart(key);
      const entry = parts.get(targetId);
      if (entry && entry.active && currentExplode > 0.05) {
        const k = stageEase(currentExplode, targetId);
        anchors[key].copy(entry.baseWorldCenter).addScaledVector(entry.worldOffset, k);
        anchors[key].y += currentLiftY;
      } else {
        anchors[key].copy(baseAnchors[key]);
        anchors[key].y += currentLiftY;
      }
    }
  }

  function applyHighlight(state: HighlightState, pulse: number) {
    const relatedSet = new Set(state.related ?? []);
    const historySet = new Set(state.historyParts ?? []);
    const wantsInternal =
      Boolean(state.isolateEngine) ||
      (state.primary && PART_MAP[state.primary].internal) ||
      (state.selected && PART_MAP[state.selected].internal) ||
      (state.related ?? []).some((id) => PART_MAP[id].internal) ||
      (state.historyParts ?? []).some((id) => PART_MAP[id]?.internal);
    forceShowInternals = Boolean(wantsInternal);
    if (forceShowInternals) {
      internals.root.visible = true;
      for (const m of glbChassisMeshes) m.visible = false;
    }
    ghostingExterior = Boolean(state.isolateEngine);

    const breathe = 0.78 + 0.42 * Math.sin(pulse * 4.2);

    for (const entry of parts.values()) {
      if (!entry.active) continue;
      const id = entry.id;
      let color: THREE.Color | null = null;
      let intensity = 0;

      if (state.primary === id) {
        color = COLOR_CRITICAL;
        intensity = 1.15 * breathe;
      } else if (relatedSet.has(id)) {
        color = COLOR_WARN;
        intensity = 0.58 * (0.85 + 0.15 * Math.sin(pulse * 3.1));
      } else if (state.selected === id) {
        color = COLOR_SELECTED;
        intensity = 0.65;
      } else if (historySet.has(id)) {
        color = COLOR_HISTORY;
        intensity = 0.68 * (0.84 + 0.16 * Math.sin(pulse * 2.6));
      } else if (state.hover === id) {
        color = COLOR_HOVER;
        intensity = 0.36;
      } else if (state.filterGroup && PART_MAP[id].group === state.filterGroup) {
        color = COLOR_GROUP;
        intensity = 0.32;
      } else if (state.demoCriticals && currentExplode > 0.16) {
        if (currentPowertrain === "ice") {
          if (id === "turbo") {
            color = COLOR_CRITICAL;
            intensity = 0.95 * breathe;
          } else if (id === "ecu") {
            color = COLOR_SELECTED;
            intensity = 0.58;
          } else if (id === "boost_pipes" || id === "intercooler") {
            color = COLOR_WARN;
            intensity = 0.42;
          }
        } else if (currentPowertrain === "hybrid") {
          if (id === "inverter") {
            color = COLOR_CRITICAL;
            intensity = 0.95 * breathe;
          } else if (id === "ecu") {
            color = COLOR_SELECTED;
            intensity = 0.58;
          } else if (id === "hybrid_battery" || id === "air_filter" || id === "engine") {
            color = COLOR_WARN;
            intensity = 0.34;
          }
        } else {
          if (id === "inverter") {
            color = COLOR_CRITICAL;
            intensity = 0.85 * breathe;
          } else if (id === "ecu") {
            color = COLOR_SELECTED;
            intensity = 0.58;
          } else if (id === "hv_battery" || id === "heat_pump" || id === "electric_motor_front") {
            color = COLOR_WARN;
            intensity = 0.36;
          }
        }
      }

      const shouldGhost =
        ghostingExterior &&
        !entry.internal &&
        state.primary !== id &&
        state.selected !== id &&
        !relatedSet.has(id) &&
        !historySet.has(id);

      for (const rec of entry.mats) {
        if (color) {
          rec.mat.emissive.copy(color);
          rec.mat.emissiveIntensity = intensity;
        } else {
          rec.mat.emissive.copy(rec.baseEmissive);
          rec.mat.emissiveIntensity = rec.baseIntensity;
        }

        const nextTransparent = shouldGhost ? true : rec.baseTransparent;
        const nextOpacity = shouldGhost ? Math.min(rec.baseOpacity, 0.08) : rec.baseOpacity;
        const nextDepthWrite = shouldGhost ? false : rec.baseDepthWrite;
        if (rec.mat.transparent !== nextTransparent) {
          rec.mat.transparent = nextTransparent;
          rec.mat.needsUpdate = true;
        }
        rec.mat.opacity = nextOpacity;
        rec.mat.depthWrite = nextDepthWrite;
      }
    }
  }

  function getPartCenter(id: PartId): THREE.Vector3 | null {
    const entry = parts.get(id);
    if (!entry) return null;
    const k = stageEase(currentExplode, id);
    const out = entry.baseWorldCenter.clone().addScaledVector(entry.worldOffset, k);
    out.y += currentLiftY;
    return out;
  }

  function pickPart(raycaster: THREE.Raycaster): PartId | null {
    const visibleTargets = pickableMeshes.filter((m) => {
      if (!m.visible) return false;
      const pid = m.userData.partId as PartId | undefined;
      if (!pid) return false;
      const entry = parts.get(pid);
      if (!entry || !entry.active) return false;
      const spec = PART_MAP[pid];
      if ((spec.internal || pid === "chassis") && !internals.root.visible) return false;
      if (ghostingExterior && !spec.internal) return false;
      return true;
    });
    const hits = raycaster.intersectObjects(visibleTargets, false);
    for (const h of hits) {
      const pid = h.object.userData.partId as PartId | undefined;
      if (pid) return pid;
    }
    return null;
  }

  function getActivePartCount() {
    let count = 0;
    for (const entry of parts.values()) if (entry.active) count++;
    return count;
  }

  return {
    group,
    anchors,
    facing,
    footprint,
    headlights,
    occluders: meshes.filter((m) => m.visible),
    partCount: getActivePartCount(),
    getActivePartCount,
    setPowertrain(pt: Powertrain) {
      if (pt === currentPowertrain) return;
      applyPowertrainVisibility(pt);
      applyExplode(currentExplode);
    },
    setLights(d, b) {
      if (headMat) {
        const nextIntensity = 0.45 * d + 0.9 * b;
        headMat.emissiveIntensity = nextIntensity;
        const hl = parts.get("headlights");
        if (hl) {
          for (const rec of hl.mats) {
            if (rec.mat === headMat) rec.baseIntensity = nextIntensity;
          }
        }
      }
    },
    setExplode: applyExplode,
    setHighlight: applyHighlight,
    pickPart,
    getPartCenter,
    dispose() {
      internals.dispose();
      for (const m of meshes) m.geometry.dispose();
      for (const [a, b] of materials) {
        a.dispose();
        b.dispose();
      }
      for (const cm of clonedMaterials) cm.dispose();
      for (const t of textures) t.dispose();
      for (const x of extra) x.dispose();
      lens.dispose();
    },
  };
}

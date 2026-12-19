// Studio car from a GLB (public/models/car.glb). Brand badges are blanked and
// materials are re-tuned for the studio look; the rig matches buildCar().
// Model: "2018 BMW M5 (F90)" by OUTPISTON, CC BY-NC-SA 4.0 (see README).
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { diagnose, type AnchorName, type CarRig, type Diagnostics } from "./car";

const LENGTH = 4.7;

/** Node names look like LOD_A_HOOD_mm_ext_6; meshes sit under them. */
const part = (o: THREE.Object3D) => {
  const m = (o as THREE.Mesh).material;
  const mat = Array.isArray(m) ? m.map((x) => x.name).join(",") : m?.name;
  return (o.parent?.name ?? "") + "/" + o.name + "/" + (mat ?? "");
};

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

export async function loadModelCar(
  url: string,
  diag: Diagnostics,
  onProgress?: (share: number) => void,
): Promise<CarRig> {
  const gltf = await new GLTFLoader().loadAsync(url, (e) => {
    if (e.total) onProgress?.(e.loaded / e.total);
  });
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
      // Pearl-silver metallic under clearcoat; the atlas keeps panel gaps and trims.
      const map = name.endsWith("mm_ext") && m.map ? blankBodyLogos(m.map) : m.map;
      if (map) textures.add(map);
      return diagnose(
        new THREE.MeshPhysicalMaterial({
          name,
          map,
          color: "#c9d0d9",
          metalness: 0.62,
          roughness: 0.34,
          clearcoat: 1,
          clearcoatRoughness: 0.05,
          envMapIntensity: 1.05,
        }),
        diag,
      );
    }
    if (name.endsWith("mm_windows")) {
      // Light smoked glass: reflections on top, the cabin still readable behind.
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
      // brighter base so the spokes read against the dark tyre and arch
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
  // Lamp covers share the window material; they need clear glass, not tint.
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
    // hood, boot and fender badges carry only logos; the grille (front bumper) stays
    if (/(HOOD|BOOT|BODY)_mm_badges/.test(part(mesh))) mesh.visible = false;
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
    for (const m of meshes) if (re.test(part(m))) b.expandByObject(m);
    return b;
  };

  // Face +X (headlights forward), scale to the studio length, wheels on the floor.
  const dir = box(/HEADLIGHT/).getCenter(new THREE.Vector3()).sub(
    box(/TAILLIGHT/).getCenter(new THREE.Vector3()),
  );
  pivot.rotation.y = Math.atan2(dir.z, dir.x);
  const raw = box(/./);
  pivot.scale.setScalar(LENGTH / raw.getSize(new THREE.Vector3()).x);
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
      meshes.filter((m) => re.test(part(m))),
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
  const hood = box(/HOOD_mm_ext/);
  const hoodAt = (t: number) => hood.min.x + (hood.max.x - hood.min.x) * t;
  const shield = box(/GLASS_FRONT/);
  const tyres = box(/mm_tyre/);
  const r = (tyres.max.y - tyres.min.y) / 2;
  const anchors: Record<AnchorName, THREE.Vector3> = {
    engine: top(hoodAt(0.7), 0),
    brakes: tyres.isEmpty()
      ? new THREE.Vector3(all.max.x - 0.95, 0.35, all.min.z)
      : new THREE.Vector3(tyres.max.x - r, tyres.min.y + r, tyres.min.z - 0.01),
    turbo: top(hoodAt(0.5), 0.18),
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

  // Split the shared light material: front units glow white, rear units red.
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
      // the grille shares this atlas, so only the lamp units themselves glow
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

  return {
    group,
    anchors,
    facing,
    footprint,
    headlights,
    occluders: meshes.filter((m) => m.visible),
    setLights(d, b) {
      // gentle: the lamp graphics stay readable instead of blowing out
      if (headMat) headMat.emissiveIntensity = 0.45 * d + 0.9 * b;
    },
    dispose() {
      for (const m of meshes) m.geometry.dispose();
      for (const [a, b] of materials) {
        a.dispose();
        b.dispose();
      }
      for (const t of textures) t.dispose();
      for (const x of extra) x.dispose();
      lens.dispose();
    },
  };
}

// Converts the 6 new Sketchfab vehicle GLBs (Sedan Hybrid/EV, Crossover Hybrid/EV,
// Minivan Hybrid/EV) into fast, studio-normalized, exploded-view-ready GLBs under
// frontend/public/models/. Also upgrades Zeekr 009 geometry (smooth normals, 4 complete
// wheels cloned from wheel_lf, luxury metallic paint & mirror-chrome waterfall grille).
import { NodeIO, getBounds } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import {
  compactPrimitive,
  joinPrimitives,
  prune,
  transformPrimitive,
} from "@gltf-transform/functions";
import { fileURLToPath } from "node:url";

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);

const FLEET = [
  {
    out: "sedan-hybrid.glb",
    src: "/Users/bekasyljaksylyk/Downloads/2025_byd_seal_5_dm-i_chazor_king_destroyer_05.glb",
    frontZ: 1,
    paintHex: "9ba8b8",
    rimHex: "aeb6c2",
    caliperHex: "7a828c",
    kind: "byd_seal5",
  },
  {
    out: "sedan-ev.glb",
    src: "/Users/bekasyljaksylyk/Downloads/tesla_model_3.glb",
    frontZ: -1,
    paintHex: "cfd6de",
    rimHex: "464c56",
    caliperHex: "c92a2a",
    kind: "tesla3",
  },
  {
    out: "crossover-hybrid.glb",
    src: "/Users/bekasyljaksylyk/Downloads/2021_toyota_rav4_prime_phev.glb",
    frontZ: 1,
    paintHex: "a32834",
    rimHex: "9fa8b4",
    caliperHex: "c4272d",
    kind: "rav4",
  },
  {
    out: "crossover-ev.glb",
    src: "/Users/bekasyljaksylyk/Downloads/2024_byd_sealion_7.glb",
    frontZ: 1,
    paintHex: "5a768e",
    rimHex: "9aa4b0",
    caliperHex: "c4272d",
    kind: "sealion7",
  },
  {
    out: "minivan-hybrid.glb",
    src: "/Users/bekasyljaksylyk/Downloads/2022_toyota_sienna_xse.glb",
    frontZ: 1,
    paintHex: "d2d8e0",
    rimHex: "434852",
    caliperHex: "797f88",
    kind: "sienna",
  },
  {
    out: "minivan-ev.glb",
    src: "/Users/bekasyljaksylyk/Downloads/zeekr_009.glb",
    frontZ: -1,
    paintHex: "2a3a4e",
    rimHex: "c8d1dc",
    caliperHex: "98a4b2",
    kind: "zeekr009",
    smoothNormals: true,
  },
];

/** Split a primitive into welded connected triangle islands so panels explode independently. */
function components(prim) {
  const pos = prim.getAttribute("POSITION").getArray();
  let ixAttr = prim.getIndices();
  let ix;
  if (ixAttr) {
    ix = ixAttr.getArray();
  } else {
    const n = pos.length / 3;
    ix = new Uint32Array(n);
    for (let i = 0; i < n; i++) ix[i] = i;
  }
  const nVerts = pos.length / 3;
  const parent = new Int32Array(nVerts);
  const weld = new Map();
  function find(i) {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]];
      i = parent[i];
    }
    return i;
  }
  for (let i = 0; i < nVerts; i++) {
    const key = `${Math.round(pos[3 * i] * 4000)},${Math.round(pos[3 * i + 1] * 4000)},${Math.round(pos[3 * i + 2] * 4000)}`;
    if (!weld.has(key)) weld.set(key, i);
    parent[i] = weld.get(key);
  }
  for (let i = 0; i < ix.length; i += 3) {
    const a = find(ix[i]);
    parent[find(ix[i + 1])] = a;
    parent[find(ix[i + 2])] = a;
  }
  const islands = new Map();
  for (let t = 0; t < ix.length; t += 3) {
    const r = find(ix[t]);
    let q = islands.get(r);
    if (!q) {
      q = { lo: [999, 999, 999], hi: [-999, -999, -999], indices: [] };
      islands.set(r, q);
    }
    for (let k = 0; k < 3; k++) {
      const idx = ix[t + k];
      q.indices.push(idx);
      for (let j = 0; j < 3; j++) {
        const v = pos[idx * 3 + j];
        if (v < q.lo[j]) q.lo[j] = v;
        if (v > q.hi[j]) q.hi[j] = v;
      }
    }
  }
  return Array.from(islands.values()).sort((a, b) => b.indices.length - a.indices.length);
}

/** Recompute smooth area-weighted vertex normals (welding coincident positions) to eliminate faceted shading. */
function recomputeSmoothNormals(prim) {
  const posAttr = prim.getAttribute("POSITION");
  const pos = posAttr.getArray();
  const nVerts = pos.length / 3;
  const ix = prim.getIndices()?.getArray();
  const acc = new Map();
  const keys = new Array(nVerts);
  for (let i = 0; i < nVerts; i++) {
    const k = `${Math.round(pos[3 * i] * 5000)},${Math.round(pos[3 * i + 1] * 5000)},${Math.round(pos[3 * i + 2] * 5000)}`;
    keys[i] = k;
    if (!acc.has(k)) acc.set(k, [0, 0, 0]);
  }
  const triCount = ix ? ix.length / 3 : nVerts / 3;
  for (let t = 0; t < triCount; t++) {
    const a = ix ? ix[t * 3] : t * 3;
    const b = ix ? ix[t * 3 + 1] : t * 3 + 1;
    const c = ix ? ix[t * 3 + 2] : t * 3 + 2;
    const ax = pos[a * 3], ay = pos[a * 3 + 1], az = pos[a * 3 + 2];
    const ux = pos[b * 3] - ax, uy = pos[b * 3 + 1] - ay, uz = pos[b * 3 + 2] - az;
    const vx = pos[c * 3] - ax, vy = pos[c * 3 + 1] - ay, vz = pos[c * 3 + 2] - az;
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    for (const v of [a, b, c]) {
      const s = acc.get(keys[v]);
      s[0] += nx;
      s[1] += ny;
      s[2] += nz;
    }
  }
  const normals = new Float32Array(nVerts * 3);
  for (let i = 0; i < nVerts; i++) {
    const s = acc.get(keys[i]);
    const len = Math.hypot(s[0], s[1], s[2]) || 1;
    normals[i * 3] = s[0] / len;
    normals[i * 3 + 1] = s[1] / len;
    normals[i * 3 + 2] = s[2] / len;
  }
  const normAttr = prim.getAttribute("NORMAL");
  if (normAttr) normAttr.setArray(normals);
}

/** Build studio 4x4 column-major transform mapping car front (+Z or -Z) -> +X, minY -> 0, length -> 4.70m. */
function makeStudioMatrix(min, max, frontZ) {
  const zLen = max[2] - min[2];
  const k = 4.7 / zLen;
  const cx = (min[0] + max[0]) / 2;
  const cz = (min[2] + max[2]) / 2;
  // frontZ = +1: x' = +(z - cz)*k, y' = (y - minY)*k, z' = -(x - cx)*k (right-handed!)
  // frontZ = -1: x' = -(z - cz)*k, y' = (y - minY)*k, z' = +(x - cx)*k (right-handed!)
  const s = frontZ;
  return [
    0, 0, -s * k, 0,
    0, k, 0, 0,
    s * k, 0, 0, 0,
    -s * cz * k, -min[1] * k, s * cx * k, 1,
  ];
}

function makeMatrixMul(a, b) {
  const out = new Float64Array(16);
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      out[c * 4 + r] =
        a[0 * 4 + r] * b[c * 4 + 0] +
        a[1 * 4 + r] * b[c * 4 + 1] +
        a[2 * 4 + r] * b[c * 4 + 2] +
        a[3 * 4 + r] * b[c * 4 + 3];
    }
  }
  return Array.from(out);
}

/** Classify material role & exterior part tag cleanly across all 6 Sketchfab source architectures. */
function classifyIsland(cfg, nodeName, matName, lo, hi, coords, yMaxCar, zHalfCar) {
  const [x, y, z] = coords;
  const dx = hi[0] - lo[0];
  const dy = hi[1] - lo[1];
  const dz = hi[2] - lo[2];
  const side = z < 0 ? "LEFT" : "RIGHT";
  const corner = (x >= 0 ? "F" : "R") + side[0];
  const wheelTag = "BRAKE_CALIPER_" + corner;
  const doorTag = "DOOR_" + side;
  const mirrorTag = "MIRROR_" + side;
  const full = `${nodeName} ${matName}`.toLowerCase();

  // Skip license plates, brand logos, emblems, and letter scripts cleanly (no ugly holes!)
  if (
    /licenseplate|platnomor|philippine_license|badge_logo|byd_sealion_badge|hybridbadge|redbadge|icons/i.test(
      full,
    )
  ) {
    return null;
  }

  // Per-model surgical brand emblem removal (leaves smooth bodywork or flush radar cover behind!)
  if (cfg.kind === "byd_seal5") {
    // Front "B Y D" chrome letters & rear "BUILD YOUR DREAMS / BYD" trunk letters
    if (
      /chrome/i.test(matName) &&
      ((x > 2.26 && y > 0.66 && y < 0.78 && Math.abs(z) < 0.16 && dy < 0.08) ||
        (x < -2.22 && y > 0.94 && y < 1.06 && Math.abs(z) < 0.34 && dy < 0.06))
    ) {
      return null;
    }
    if (/bkack_sh/i.test(matName) && x > 2.28 && y > 0.68 && y < 0.76 && Math.abs(z) < 0.14 && dz < 0.08) {
      return null;
    }
  } else if (cfg.kind === "tesla3") {
    // Front hood Tesla T emblem (Object_348) & rear trunk Tesla T emblem (Object_13)
    if (
      nodeName === "Object_348" ||
      nodeName === "Object_13" ||
      (Math.abs(z) < 0.08 && dz < 0.15 && dy < 0.13 && ((x > 2.12 && y > 0.62 && y < 0.74) || (x < -2.22 && y > 0.85 && y < 0.98)))
    ) {
      return null;
    }
  } else if (cfg.kind === "rav4") {
    // Remove protruding chrome Toyota front & rear emblems (Object_15, 16, 25, 54, 62)
    if (
      (nodeName === "Object_15" || nodeName === "Object_16" || nodeName === "Object_62") &&
      x > 2.28 &&
      Math.abs(z) < 0.14
    ) {
      return null;
    }
    if ((nodeName === "Object_25" || nodeName === "Object_54") && x < -2.24 && Math.abs(z) < 0.14) {
      return null;
    }
    // Turn flush front emblem radar oval (Object_81 / Object_19) into sleek gloss-black ACC radar cover (zero hole, zero white glow!)
    if ((nodeName === "Object_81" || nodeName === "Object_19") && x > 2.28 && Math.abs(z) < 0.14 && dz < 0.22) {
      return { tag: "FRONTBUMPER", role: "roofBlack" };
    }
  } else if (cfg.kind === "sienna") {
    // Remove chrome Toyota front/rear emblems & "SIENNA" rear script (Object_12, 22, 96, 248, 258)
    if (
      nodeName === "Object_12" ||
      nodeName === "Object_22" ||
      nodeName === "Object_96" ||
      nodeName === "Object_248" ||
      nodeName === "Object_258"
    ) {
      return null;
    }
    // Turn flush front oval radar glass (Object_264) into sleek gloss-black trim matching nose bridge!
    if (nodeName === "Object_264" && x > 2.28 && Math.abs(z) < 0.14) {
      return { tag: "FRONTBUMPER", role: "roofBlack" };
    }
  } else if (cfg.kind === "zeekr009") {
    // Remove rear chrome "Z E E K R" script & any tiny hood emblem
    if (nodeName === "boot_under_sliver_0" && x < -2.24 && Math.abs(z) < 0.22 && dy < 0.08) {
      return null;
    }
    if (x > 2.2 && y > 0.92 && Math.abs(z) < 0.12 && dz < 0.18 && dy < 0.1) {
      return null;
    }
  }

  // --- Determine studio material role ---
  let role = "trim";
  if (cfg.kind === "tesla3") {
    if (matName === "material_24" || matName === "primary") role = "paint";
    else if (matName === "material_15" || matName === "material_4") role = "tyre";
    else if (matName === "wheels.6") role = "rim";
    else if (matName === "material_9") role = "rotor";
    else if (matName === "material_3" || matName === "material_6" || matName === "material_14") role = "caliper";
    else if (matName === "material_5" || matName === "material_22") role = "glass";
    else if (matName === "indicator_lr" || matName === "material_23") role = "tail";
    else if (matName === "material_10" && x > 1.8) role = "led";
    else if (matName === "material_10" && x < -1.8) role = "tail";
    else if (/seat|carpet|door_lf|mirror_inside|material_11|material_12|material_17|material_18|material_19|material_20|material_21/i.test(matName)) role = "interior";
    else if (matName === "material_1" || matName === "material_16") role = "chrome";
    else if (matName === "chassis.0") role = "chassis";
    else if (matName === "material_0" && Math.abs(x) > 1.75 && y > 0.45 && y < 1.0) role = x > 0 ? "led" : "tail";
    else role = "trim";
  } else if (cfg.kind === "zeekr009") {
    if (/smallspecmap_primary/i.test(matName)) role = "paint";
    else if (/tiresidewall|tiretread/i.test(matName)) role = "tyre";
    else if (/wheel_lf/i.test(nodeName) && /under_sliver|rgbab6b6b6ff/i.test(matName)) role = "rim";
    else if (/wheel_lf/i.test(nodeName)) role = "dark";
    else if (/glasswindows/i.test(matName)) role = "glass";
    else if (/glass_red_tail/i.test(matName) || /brakelight|taillight|indicator_lr|indicator_rr/i.test(nodeName)) role = /light3|glass_red/i.test(matName) ? "tail" : "trim";
    else if (/headlight|indicator_lf|indicator_rf/i.test(nodeName)) role = /light4|material_22/i.test(matName) ? "led" : "trim";
    else if (/light3/i.test(matName)) role = x < 0 ? "tail" : "led";
    else if (/under_sliver|rgbab6b6b6ff_dark/i.test(matName)) role = "chrome";
    else if (/leather|carpet|intdfs|into|intperforation|drsc|misc_seat|steeringwheel/i.test(full)) role = "interior";
    else if (/carbon_mesh/i.test(matName)) role = "dark";
    else if (/rgbab60000ff/i.test(matName)) role = "tail";
    else role = "trim";
  } else {
    // BYD Seal 5, RAV4 Prime, BYD Sealion 7, Toyota Sienna XSE (clean semantic material names!)
    if (/carpaint|super_sonic_red|super_white/i.test(matName)) role = "paint";
    else if (/blackroof/i.test(matName)) role = "roofBlack";
    else if (/tire|tires|rubber/i.test(matName)) role = "tyre";
    else if (/rim|alloy/i.test(matName)) role = "rim";
    else if (/rotor|disk1/i.test(matName)) role = "rotor";
    else if (/calip/i.test(matName)) role = "caliper";
    else if (/headlights?glass|glass_light(?!_rear)|light_glass|light_texture|drl|mk_reflector_white|^light$/i.test(matName)) role = x > 0.8 ? "led" : x < -1.0 ? "tail" : "glass";
    else if (/brakelight|red_emiss|darkred|redmain|red1|rear_l|glass_light_rear|mk_reflector_red|reflector|indicator|orangeside|orangeglass/i.test(matName)) role = "tail";
    else if (/glass|window(?!strim)/i.test(matName)) role = "glass";
    else if (/chrome|chorme|silverskid|metal|exhaust/i.test(matName)) role = "chrome";
    else if (/chassis|undercarrier|^under$/i.test(matName)) role = "chassis";
    else if (/interior|leather|leaather|carpet|headliner|belt|speaker|dots|stitches|fiber_pattern/i.test(matName)) role = "interior";
    else if (/spoiler/i.test(matName)) role = "dark";
    else role = "trim";
  }

  // --- Determine exploded-view part tag ---
  let tag = "BODY";

  // 1. Wheels, tyres, rotors, calipers
  if (role === "tyre" || role === "rim" || role === "rotor" || role === "caliper") {
    // Only treat rubber/rims near wheel wells as wheel assemblies
    if (y < yMaxCar * 0.62 && Math.abs(x) > 0.65 && Math.abs(z) > zHalfCar * 0.35) {
      return { tag: wheelTag, role };
    }
    if (role === "tyre") role = "trim";
  }

  // 2. Explicit named nodes (Zeekr 009 & BYD Sealion 7)
  if (/^bonnet/i.test(nodeName)) return { tag: "HOOD", role };
  if (/^boot/i.test(nodeName)) return { tag: "BOOT", role };
  if (/door_dside/i.test(nodeName)) return { tag: "DOOR_LEFT", role };
  if (/door_pside/i.test(nodeName)) return { tag: "DOOR_RIGHT", role };
  if (/steeringwheel/i.test(nodeName)) return { tag: "STEERING_WHEEL", role: "interior" };
  if (/windscreen(?!_r)/i.test(nodeName)) return { tag: "GLASS_FRONT", role: "glass" };
  if (/window_|windscreen_r/i.test(nodeName)) return { tag: "GLASS_SIDE", role: "glass" };
  if (/headlight/i.test(nodeName)) return { tag: "HEADLIGHT_" + side, role };
  if (/taillight|brakelight|reversinglight/i.test(nodeName)) return { tag: "TAILLIGHT", role };
  if (/exhaust/i.test(full)) return { tag: "EXHAUST", role: "chrome" };
  if (role === "chassis" || (/^chassis/i.test(nodeName) && y < 0.34 && dy < 0.25)) {
    return { tag: "CHASSIS", role: "trim" };
  }

  // 3. Lights
  if (role === "led" || (/light|drl/i.test(full) && x > 1.45)) {
    return { tag: "HEADLIGHT_" + side, role: role === "trim" ? "trim" : "led" };
  }
  if (role === "tail" || (/tail|brake|rear_l/i.test(full) && x < -1.45)) {
    return { tag: "TAILLIGHT", role };
  }

  // 4. Glass (front windshield vs side/rear/roof glazing)
  if (role === "glass") {
    if (x > 0.2 && x < 1.55 && Math.abs(z) < zHalfCar * 0.85) return { tag: "GLASS_FRONT", role: "glass" };
    return { tag: "GLASS_SIDE", role: "glass" };
  }

  // 5. Interior & steering wheel
  if (role === "interior" || /misc_seat/i.test(nodeName)) {
    if (x > 0.15 && x < 0.95 && Math.abs(z) > 0.15 && Math.abs(z) < 0.58 && y > yMaxCar * 0.45 && y < yMaxCar * 0.85 && dx < 0.38) {
      return { tag: "STEERING_WHEEL", role: "interior" };
    }
    return { tag: "INTERIOR", role: "interior" };
  }

  // 6. Mirrors (outer extremities around front door beltline)
  if (
    /mirror(?!_inside)/i.test(full) ||
    (Math.abs(z) > zHalfCar * 0.84 && y > yMaxCar * 0.48 && y < yMaxCar * 0.78 && x > 0.18 && x < 1.25 && dx < 0.48)
  ) {
    return { tag: mirrorTag, role };
  }

  // 7. Geometric exterior panel decomposition (Bumpers, Hood, Boot, Doors, Body)
  if (x > 1.78 && lo[0] > 1.15) {
    tag = "FRONTBUMPER";
  } else if (x < -1.78 && hi[0] < -1.15) {
    tag = "REARBUMPER";
  } else if (x > 0.95 && lo[0] > 0.45 && y > yMaxCar * 0.42 && dy < yMaxCar * 0.36 && Math.abs(z) < zHalfCar * 0.65 && dx > 0.35) {
    tag = "HOOD";
  } else if (x < -1.35 && hi[0] < -0.65 && y > yMaxCar * 0.42 && Math.abs(z) < zHalfCar * 0.68) {
    tag = "BOOT";
  } else if (Math.abs(z) > zHalfCar * 0.68 && x > -1.2 && x < 1.0 && dx < 1.55 && dz < 0.38) {
    tag = doorTag;
  } else if (y < 0.26 && dy < 0.2 && dx > 1.4) {
    tag = "CHASSIS";
  }

  return { tag, role };
}

for (const cfg of FLEET) {
  console.log(`\nConverting ${cfg.out} from ${cfg.src.split("/").pop()}...`);
  const doc = await io.read(cfg.src);
  const root = doc.getRoot();
  const scene = root.listScenes()[0];
  const { min, max } = getBounds(scene);
  const studioMat = makeStudioMatrix(min, max, cfg.frontZ);
  const yMaxCar = (max[1] - min[1]) * (4.7 / (max[2] - min[2]));
  const zHalfCar = ((max[0] - min[0]) / 2) * (4.7 / (max[2] - min[2]));
  const original = scene.listChildren();

  // Studio PBR palette matching car.glb / crossover.glb / minivan.glb!
  const palette = new Map();
  function finish(name, hex, metal = 0.25, rough = 0.38, alpha = 1, emissive = null) {
    if (!palette.has(name)) {
      const rgb = hex.match(/../g).map((h) => (parseInt(h, 16) / 255) ** 2.2);
      const m = doc
        .createMaterial(name)
        .setBaseColorFactor([...rgb, alpha])
        .setMetallicFactor(metal)
        .setRoughnessFactor(rough)
        .setDoubleSided(true);
      if (alpha < 1) m.setAlphaMode("BLEND");
      if (emissive) m.setEmissiveFactor(emissive);
      palette.set(name, m);
    }
    return palette.get(name);
  }

  const mats = {
    paint: finish("mm_ext", cfg.paintHex, 0.58, 0.28),
    roofBlack: finish("trim_gloss", "12151c", 0.35, 0.16),
    trim: finish("trim", "181c22", 0.14, 0.44),
    chrome: finish("satin", cfg.kind === "zeekr009" ? "e2e8f0" : "c4ced8", 0.92, cfg.kind === "zeekr009" ? 0.12 : 0.18),
    dark: finish("alloy", "353b44", 0.65, 0.26),
    glass: finish("mm_windows", cfg.kind === "zeekr009" ? "1a2430" : "263340", 0.16, 0.06, 0.58),
    led: finish("mm_lights", "f4fbff", 0.1, 0.12, 1, [0.85, 0.94, 1]),
    tail: finish("ruby", "b51420", 0.28, 0.18, 1, [0.75, 0.05, 0.08]),
    rotor: finish("mm_rotor", "747c86", 0.84, 0.32),
    rim: finish("mm_wheel_silver", cfg.rimHex, 0.78, 0.22),
    caliper: finish("caliper", cfg.caliperHex, 0.45, 0.3),
    tyre: finish("mm_tyre", "17191d", 0.04, 0.86),
    interior: finish("upholstery_0", cfg.kind === "zeekr009" ? "2d2b30" : "242830", 0.06, 0.68),
    chassis: finish("trim", "181c22", 0.14, 0.44),
  };

  const groups = new Map();
  const addToGroup = (tag, role, basePrim, indices) => {
    const m = mats[role] || mats.trim;
    const key = `${tag}_${m.getName()}`;
    if (!groups.has(key)) groups.set(key, { m, batches: new Map() });
    const batches = groups.get(key).batches;
    if (!batches.has(basePrim)) batches.set(basePrim, []);
    const out = batches.get(basePrim);
    for (let i = 0; i < indices.length; i++) out.push(indices[i]);
  };

  // Special handling for Zeekr 009: clone its single GTA wheel_lf to all 4 corners!
  const zeekrWheelPrims = [];

  for (const node of root.listNodes()) {
    const mesh = node.getMesh();
    if (!mesh) continue;
    const nodeName = node.getName() || "";
    const wm = node.getWorldMatrix();

    for (const prim of mesh.listPrimitives()) {
      const origMat = prim.getMaterial();
      const matName = origMat?.getName() || "";
      const posAttr = prim.getAttribute("POSITION");
      if (!posAttr || posAttr.getCount() < 3) continue;

      if (cfg.kind === "zeekr009" && /wheel_lf/i.test(nodeName)) {
        zeekrWheelPrims.push({ prim, wm, nodeName, matName });
        continue;
      }

      const work = prim.clone();
      // Ensure indexed primitive for island splitting
      if (!work.getIndices()) {
        const n = work.getAttribute("POSITION").getCount();
        const arr = new Uint32Array(n);
        for (let i = 0; i < n; i++) arr[i] = i;
        work.setIndices(doc.createAccessor().setType("SCALAR").setArray(arr));
      }
      compactPrimitive(work);
      transformPrimitive(work, makeMatrixMul(studioMat, wm));
      if (cfg.smoothNormals && /smallspecmap_primary|glasswindows|under_sliver/i.test(matName)) {
        recomputeSmoothNormals(work);
      }

      const islands = components(work);
      for (const isl of islands) {
        if (isl.indices.length < 6) continue;
        const coords = isl.lo.map((v, j) => (v + isl.hi[j]) / 2);
        const res = classifyIsland(cfg, nodeName, matName, isl.lo, isl.hi, coords, yMaxCar, zHalfCar);
        if (!res) continue;
        addToGroup(res.tag, res.role, work, isl.indices);
      }
    }
  }

  // Clone Zeekr 009's wheel_lf onto all 4 corners (FL, FR, RL, RR) with exact wheelbase!
  if (cfg.kind === "zeekr009" && zeekrWheelPrims.length > 0) {
    // Raw Zeekr wheel_lf sits at [-0.863, -0.54, -1.66]; front is -Z, wheelbase = 3.205m -> rear Z = +1.545
    const placements = [
      { corner: "FL", tx: 0, tz: 0, rotY: 0 },
      { corner: "FR", tx: 0.863 * 2, tz: 0, rotY: Math.PI },
      { corner: "RL", tx: 0, tz: 3.205, rotY: 0 },
      { corner: "RR", tx: 0.863 * 2, tz: 3.205, rotY: Math.PI },
    ];
    for (const pl of placements) {
      for (const { prim, wm, nodeName, matName } of zeekrWheelPrims) {
        const work = prim.clone();
        if (!work.getIndices()) {
          const n = work.getAttribute("POSITION").getCount();
          const arr = new Uint32Array(n);
          for (let i = 0; i < n; i++) arr[i] = i;
          work.setIndices(doc.createAccessor().setType("SCALAR").setArray(arr));
        }
        compactPrimitive(work);
        // Move to local wheel center, rotate 180 deg for right side, place at target corner
        const cx = -0.863, cy = -0.54, cz = -1.66;
        const toOrigin = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -cx, -cy, -cz, 1];
        const c = Math.cos(pl.rotY), s = Math.sin(pl.rotY);
        const rotMat = [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1];
        const toDest = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, cx + pl.tx, cy, cz + pl.tz, 1];
        const rawWorld = makeMatrixMul(toDest, makeMatrixMul(rotMat, makeMatrixMul(toOrigin, wm)));
        transformPrimitive(work, makeMatrixMul(studioMat, rawWorld));
        const role = /tiresidewall|tiretread/i.test(matName)
          ? "tyre"
          : /under_sliver|rgbab6b6b6ff/i.test(matName)
            ? "rim"
            : "rotor";
        addToGroup(`BRAKE_CALIPER_${pl.corner}`, role, work, Array.from(work.getIndices().getArray()));
      }
    }
  }

  for (const n of original) scene.removeChild(n);
  for (const [key, { m, batches }] of groups) {
    const group = doc.createNode(key);
    scene.addChild(group);
    const bundle = [];
    for (const [p, indices] of batches) {
      const q = p.clone().setMaterial(m);
      q.setIndices(doc.createAccessor().setType("SCALAR").setArray(new Uint32Array(indices)));
      for (const attr of q.listSemantics()) {
        if (attr !== "POSITION" && attr !== "NORMAL") q.setAttribute(attr, null);
      }
      compactPrimitive(q);
      bundle.push(q);
    }
    const q = bundle.length === 1 ? bundle[0] : joinPrimitives(bundle);
    if (q.getAttribute("POSITION").getCount() < 65536) {
      q.getIndices().setArray(Uint16Array.from(q.getIndices().getArray()));
    }
    group.addChild(doc.createNode("surface").setMesh(doc.createMesh().addPrimitive(q)));
  }

  await doc.transform(prune());
  const outPath = fileURLToPath(new URL("../../public/models/" + cfg.out, import.meta.url));
  await io.write(outPath, doc);
  const finalBounds = getBounds(scene);
  const fsz = [0, 1, 2].map((i) => +(finalBounds.max[i] - finalBounds.min[i]).toFixed(2));
  console.log(`  -> Wrote ${cfg.out}: ${groups.size} studio groups, size [x,y,z]=${JSON.stringify(fsz)}`);
}

import { NodeIO, getBounds } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import {
  compactPrimitive,
  transformPrimitive,
  prune,
  joinPrimitives,
} from "@gltf-transform/functions";
import { fileURLToPath } from "node:url";
// These material and island IDs are specific to the two original Sketchfab exports.
if (process.argv.length !== 4)
  throw Error("Expected the crossover and minivan GLBs in that order");
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
function components(prim) {
  const pos = prim.getAttribute("POSITION").getArray(),
    ix = prim.getIndices().getArray();
  const parent = [],
    weld = new Map();
  function find(i) {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]];
      i = parent[i];
    }
    return i;
  }
  for (let i = 0; i < pos.length / 3; i++) {
    const key = [0, 1, 2]
      .map((j) => Math.round(pos[3 * i + j] * 50000))
      .join(",");
    if (!weld.has(key)) weld.set(key, i);
    parent[i] = weld.get(key);
  }
  for (let i = 0; i < ix.length; i += 3) {
    const a = find(ix[i]);
    parent[find(ix[i + 1])] = a;
    parent[find(ix[i + 2])] = a;
  }
  const islands = new Map();
  for (const i of ix) {
    const r = find(i);
    if (!islands.has(r))
      islands.set(r, { lo: [99, 99, 99], hi: [-99, -99, -99], indices: [] });
    const q = islands.get(r);
    q.indices.push(i);
    for (let j = 0; j < 3; j++) {
      const x = pos[i * 3 + j];
      q.lo[j] = Math.min(q.lo[j], x);
      q.hi[j] = Math.max(q.hi[j], x);
    }
  }
  return Array.from(islands.values()).sort(
    (a, b) => b.indices.length - a.indices.length,
  );
}
for (const [van, file] of process.argv.slice(2).entries()) {
  const doc = await io.read(file),
    root = doc.getRoot(),
    scene = root.listScenes()[0],
    { min, max } = getBounds(scene);
  const k = 4.7 / (max[2] - min[2]),
    meshes = root.listMeshes(),
    original = scene.listChildren();
  const uid = van
    ? "ec1c96946a4041b2810566760ed5d8e3"
    : "850fb32f984c4630969840fc61f44902";
  if (
    !root.getAsset().extras?.source?.endsWith(uid) ||
    meshes.length !== (van ? 191 : 47)
  )
    throw Error("Unexpected asset: " + file);
  const parts = [];
  for (const node of root.listNodes()) {
    const mesh = node.getMesh();
    if (!mesh) continue;
    const id = meshes.indexOf(mesh),
      p = mesh.listPrimitives()[0],
      mat = p.getMaterial();
    compactPrimitive(p);
    transformPrimitive(p, node.getWorldMatrix());
    transformPrimitive(p, [
      0,
      0,
      -k,
      0,
      0,
      k,
      0,
      0,
      k,
      0,
      0,
      0,
      (-(max[2] + min[2]) * k) / 2,
      -min[1] * k,
      ((max[0] + min[0]) * k) / 2,
      1,
    ]);
    for (const [i, { lo, hi, indices }] of components(p).entries()) {
      const coords = lo.map((v, j) => (v + hi[j]) / 2);
      parts.push({ p, mat, id, i, lo, hi, coords, indices });
    }
  }
  const palette = new Map(),
    groups = new Map();
  function finish(style, color, metal = 0.25, rough = 0.38, alpha = 1) {
    if (!palette.has(style)) {
      const rgb = color.match(/../g).map((x) => (parseInt(x, 16) / 255) ** 2.2);
      const m = doc
        .createMaterial(style)
        .setBaseColorFactor([...rgb, alpha])
        .setMetallicFactor(metal)
        .setRoughnessFactor(rough)
        .setDoubleSided(true);
      if (alpha < 1) m.setAlphaMode("BLEND");
      palette.set(style, m);
    }
    return palette.get(style);
  }
  const paint = finish("mm_ext", van ? "446483" : "444650"),
    black = finish("trim", "191c22", 0.12, 0.46),
    chrome = finish("satin", "bcc6cf", 0.82, 0.21),
    dark = finish("alloy", "3b4047", 0.63, 0.28),
    glass = finish("mm_windows", "293540", 0.18, 0.08, 0.61),
    lens = finish("lens", "a4c5da", 0.16, 0.05, 0.16),
    led = finish("mm_lights", "f3faff"),
    tail = finish("ruby", "ae1823", 0.28, 0.21),
    rotor = finish("mm_rotor", "696d74"),
    rim = finish("mm_wheel_silver", van ? "abb2bb" : "767e88", 0.67, 0.26),
    caliper = finish("caliper", van ? "797d82" : "c32923"),
    tire = finish("mm_tyre", "17191b", 0.03, 0.83),
    grille = finish("fins", "cc1b25", 0.48, 0.3);
  const originals = root
    .listMaterials()
    .filter((m) => !palette.has(m.getName()));
  for (const m of originals) {
    for (const e of m.listExtensions()) m.setExtension(e.extensionName, null);
    m.setName("upholstery_" + originals.indexOf(m));
  }
  for (const obj of parts) {
    const {
      id,
      i,
      lo,
      hi,
      coords: [x, y, z],
      indices,
      mat,
      p,
    } = obj;
    const side = z < 0 ? "LEFT" : "RIGHT",
      corner = (x > 0 ? "F" : "R") + side[0];
    const mirror = "MIRROR_" + side,
      door = "DOOR_" + side,
      wheel = "BRAKE_CALIPER_" + corner;
    let tag = "BODY",
      m = black;
    const has = (...ids) => ids.includes(id);
    if (!van) {
      if (
        (id === 2 && i < 2) ||
        has(0, 10, 11, 13, 18, 19) ||
        (id === 44 && i >= 3 && i <= 6)
      )
        continue;
      if (has(2, 5, 7, 8, 14, 21, 25)) {
        tag = wheel;
        m =
          id === 2
            ? finish("mm_wheel_cap", "212329")
            : id === 25
              ? mat.setName("mm_tyre")
              : id === 5
                ? rim
                : id === 14
                  ? finish("mm_wheel_dark", "32343b")
                  : id === 8
                    ? caliper
                    : rotor;
      } else if (id === 40) {
        m = paint;
        tag =
          {
            0: "FRONTBUMPER",
            1: "REARBUMPER",
            3: "HOOD",
            9: door,
            10: door,
            11: door,
            12: door,
            15: "BOOT",
            16: "BOOT",
            17: "BOOT",
            21: "BOOT",
          }[i] ?? "BODY";
      } else if (has(34, 37)) {
        tag = id === 34 && i === 0 ? "GLASS_FRONT" : "GLASS_SIDE";
        m = glass;
      } else if (has(1, 4, 6, 16, 17, 28, 29, 38)) {
        tag = "INTERIOR";
        m = mat;
      } else if (has(9, 12, 15, 24)) {
        tag = "TAILLIGHT";
        m = id === 15 ? led : id === 24 ? lens : tail;
      } else if (has(3, 20, 22, 23, 26, 27, 32) || (id === 31 && x > 1.6)) {
        tag = "HEADLIGHT_" + side;
        m =
          id === 20
            ? led
            : has(31, 32)
              ? lens
              : has(22, 27)
                ? chrome
                : has(3, 26)
                  ? dark
                  : black;
      } else if (id === 46) {
        tag = "CHASSIS";
      } else if (has(33, 41, 42)) {
        tag = id === 41 ? "EXHAUST" : "REARBUMPER";
        m = id === 41 ? chrome : dark;
      } else {
        if (has(39, 44, 36)) m = chrome;
        if (id === 43 && x > 2.15)
          m = grille.setEmissiveFactor([0.12, 0.002, 0.003]);
        if (x > 1.8) tag = "FRONTBUMPER";
        if (x < -1.8) tag = "REARBUMPER";
      }
    } else {
      if (
        has(33, 34, 35, 46, 90) ||
        (id === 28 && i === 0) ||
        (id >= 159 && (id - 159) % 8 === 5)
      )
        continue;
      if (id >= 159 || id === 89) {
        tag = wheel;
        m =
          id === 89
            ? i < 4
              ? caliper
              : rotor
            : [
                tire,
                rotor,
                black,
                black,
                rim,
                black,
                finish("mm_wheel_dark", "282b30"),
                chrome,
              ][(id - 159) % 8];
      } else if (id <= 13) {
        m = paint;
        if (id === 0)
          tag =
            { 0: "FRONTBUMPER", 2: "HOOD", 8: "REARBUMPER", 9: "REARBUMPER" }[
              i
            ] ?? "BODY";
        else if (id === 5) tag = "BOOT";
        else if (id !== 6) tag = door;
      } else if (has(47, 48, 49, 50, 51, 52, 53, 155, 156)) {
        tag = id === 47 ? "GLASS_FRONT" : "GLASS_SIDE";
        m = glass;
      } else if (has(18, 96, 99)) {
        tag = "HEADLIGHT_" + side;
        m = id === 18 ? lens : id === 99 ? led : chrome;
      } else if (has(19, 20, 21, 22, 23, 86, 87, 97, 100, 150, 151)) {
        tag = "TAILLIGHT";
        m = has(86, 87) ? led : tail;
      } else if (has(14, 15, 17, 25, 27, 28, 36, 157)) {
        tag = "FRONTBUMPER";
        m = has(27, 28, 36) ? chrome : id === 17 ? dark : black;
      } else if (id === 16) {
        tag = "CHASSIS";
      } else if (has(68, 75, 158)) {
        tag = "BOOT";
      } else if (has(88, 92, 93, 94, 95) || (id >= 102 && id <= 132)) {
        tag = id === 111 ? "STEERING_WHEEL" : "INTERIOR";
        m = mat;
      } else {
        if ((id >= 29 && id <= 45) || has(91, 98, 101, 153, 154)) m = chrome;
        if (x > 1.85) tag = "FRONTBUMPER";
        if (x < -1.85) tag = "REARBUMPER";
      }
    }
    if (
      tag !== wheel &&
      Math.abs(z) > 0.865 &&
      y > 1.04 &&
      x > 0.35 &&
      x < 1.04
    )
      tag = mirror;
    else if (
      tag === "BODY" &&
      Math.abs(z) > 0.71 &&
      x > -1.07 &&
      x < 0.87 &&
      hi[0] - lo[0] < 1.25
    )
      tag = door;
    if (
      tag === "INTERIOR" &&
      x > 0.43 &&
      x < 0.85 &&
      Math.abs(z) > 0.22 &&
      Math.abs(z) < 0.54 &&
      y > 0.81 &&
      y < 1.23 &&
      hi[0] - lo[0] < 0.34
    )
      tag = "STEERING_WHEEL";
    const key = tag + "_" + m.getName();
    if (!groups.has(key)) groups.set(key, { m, batches: new Map() });
    const batches = groups.get(key).batches;
    if (!batches.has(p)) batches.set(p, []);
    const out = batches.get(p);
    for (const n of indices) out.push(n);
  }
  for (const n of original) scene.removeChild(n);
  for (const [key, { m, batches }] of groups) {
    const group = doc.createNode(key);
    scene.addChild(group);
    const bundle = [];
    for (const [p, indices] of batches) {
      const q = p.clone().setMaterial(m);
      q.setIndices(p.getIndices().clone().setArray(new Uint32Array(indices)));
      if (palette.has(m.getName()))
        for (const attr of q.listSemantics())
          if (!["POSITION", "NORMAL"].includes(attr))
            q.setAttribute(attr, null);
      compactPrimitive(q);
      bundle.push(q);
    }
    const q = bundle.length === 1 ? bundle[0] : joinPrimitives(bundle);
    if (q.getAttribute("POSITION").getCount() < 65536)
      q.getIndices().setArray(Uint16Array.from(q.getIndices().getArray()));
    group.addChild(
      doc.createNode("surface").setMesh(doc.createMesh().addPrimitive(q)),
    );
  }
  await doc.transform(prune());
  root.getAsset().extras.modifications =
    "Badge removal, material changes, normalized scale, separated assemblies. CC BY-NC-SA 4.0.";
  const path = van ? "minivan.glb" : "crossover.glb";
  await io.write(
    fileURLToPath(new URL("../../public/models/" + path, import.meta.url)),
    doc,
  );
}

// Sculpted CAD-style procedural mechanical assemblies for all 54 internal & structural parts
// (30 ICE/Hybrid motor modules + 8 EV/Hybrid HV modules + 8 drivetrain/steering/hydraulics
//  + 4 helical coilovers + 3 exhaust/fuel + 1 structural spaceframe chassis).
// Studio coordinates: +X forward (nose), +Y up, +Z right / -Z left.
// Every group owns cloned materials so per-part highlights never bleed across assemblies.
import * as THREE from "three";
import type { PartId } from "./parts";

export type InternalsRig = {
  root: THREE.Group;
  groups: Map<PartId, THREE.Group>;
  dispose(): void;
};

type Footprint = { axles: [number, number]; track: number };

/** Pure base positions of all 45 internal parts inside the assembled car (used by layout tests too). */
export function getInternalBasePositions(fp: Footprint): Record<string, [number, number, number]> {
  const [fx, rx] = fp.axles;
  const tr = fp.track;
  return {
    // --- 30 Engine Bay & Motor Modules ---
    valve_cover: [fx, 0.78, 0],
    ignition_coils: [fx, 0.74, 0],
    cylinder_head: [fx, 0.66, 0],
    head_gasket: [fx, 0.58, 0],
    engine: [fx, 0.48, 0],
    crankshaft: [fx, 0.36, 0],
    oil_pan: [fx, 0.28, 0],
    timing_chain: [fx + 0.32, 0.54, 0],
    serpentine_belt: [fx + 0.38, 0.48, 0],
    water_pump: [fx + 0.30, 0.44, -0.22],
    thermostat: [fx + 0.28, 0.60, 0.20],
    oil_filter: [fx + 0.22, 0.44, 0.24],
    exhaust_manifold: [fx, 0.56, -0.24],
    turbo: [fx + 0.06, 0.58, -0.34],
    boost_pipes: [fx + 0.34, 0.50, -0.34],
    intercooler: [fx + 0.72, 0.28, 0],
    egr_valve: [fx - 0.20, 0.60, -0.26],
    o2_sensor: [fx - 0.22, 0.42, -0.32],
    intake_manifold: [fx, 0.64, 0.24],
    throttle_body: [fx + 0.24, 0.64, 0.32],
    air_filter: [fx + 0.44, 0.62, 0.40],
    fuel_rail: [fx, 0.70, 0.16],
    radiator: [fx + 0.66, 0.50, 0],
    cooling_fan: [fx + 0.56, 0.48, 0],
    ac_compressor: [fx + 0.30, 0.34, 0.30],
    alternator: [fx + 0.26, 0.52, 0.34],
    starter: [fx - 0.22, 0.38, 0.28],
    battery: [fx - 0.38, 0.60, 0.42],
    ecu: [fx - 0.36, 0.72, -0.38],
    engine_mounts: [fx, 0.34, -0.22],
    // --- 8 Electrified / Hybrid & Full-EV Modules ---
    hv_battery: [0.02, 0.28, 0],
    hybrid_battery: [rx + 0.52, 0.48, -0.24],
    electric_motor_front: [fx + 0.04, 0.46, -0.34],
    electric_motor_rear: [rx, 0.38, 0],
    inverter: [fx + 0.20, 0.66, 0.30],
    onboard_charger: [fx - 0.10, 0.68, 0.36],
    heat_pump: [fx + 0.34, 0.44, -0.26],
    hv_cables: [0.32, 0.36, -0.18],
    // --- 6 Additional Critical Mechanical, Cooling & Safety / ADAS Modules ---
    ac_condenser: [fx + 0.72, 0.50, 0],
    adas_radar: [fx + 0.84, 0.44, 0],
    wheel_bearings: [fx, 0.36, -0.58],
    transfer_case: [0.52, 0.36, 0.24],
    airbag_srs: [0.24, 0.74, 0],
    brake_lines: [0.04, 0.26, 0.32],
    // --- 8 Electrical, Electronics & HVAC (Heater / A/C / Climate) Modules ---
    heater_core: [0.66, 0.72, -0.14],
    blower_motor: [0.56, 0.60, 0.44],
    ac_evaporator: [0.64, 0.66, 0.16],
    cabin_filter: [0.52, 0.74, 0.46],
    fuse_box: [fx - 0.32, 0.72, 0.34],
    bcm_module: [0.42, 0.62, -0.46],
    wiring_harness: [fx - 0.40, 0.76, -0.10],
    obd_gateway: [0.38, 0.56, -0.32],
    // --- 8 Drivetrain, Hydraulics & Steering ---
    clutch_flywheel: [fx - 0.44, 0.44, 0],
    transmission: [0.36, 0.38, 0],
    driveshaft: [-0.56, 0.34, 0],
    rear_diff: [rx, 0.36, 0],
    steering_rack: [fx - 0.14, 0.28, 0],
    sway_bar: [fx + 0.14, 0.26, 0],
    abs_module: [fx - 0.42, 0.58, -0.46],
    brake_booster: [fx - 0.46, 0.68, -0.28],
    // --- 4 Suspension Struts ---
    suspension_fl: [fx, 0.52, -(tr - 0.14)],
    suspension_fr: [fx, 0.52, tr - 0.14],
    suspension_rl: [rx, 0.52, -(tr - 0.14)],
    suspension_rr: [rx, 0.52, tr - 0.14],
    // --- 3 Exhaust & Fuel ---
    catalyst: [-0.18, 0.26, -0.26],
    fuel_tank: [rx + 0.32, 0.36, 0.22],
    fuel_pump: [rx + 0.34, 0.50, 0.30],
    // --- Sculpted Structural Spaceframe Chassis & Subframes ---
    chassis: [0, 0.24, 0],
  };
}

class HelicalSpringCurve extends THREE.Curve<THREE.Vector3> {
  radius: number;
  height: number;
  turns: number;
  constructor(radius: number, height: number, turns: number) {
    super();
    this.radius = radius;
    this.height = height;
    this.turns = turns;
  }
  getPoint(t: number, target = new THREE.Vector3()) {
    const a = t * Math.PI * 2 * this.turns;
    return target.set(
      Math.cos(a) * this.radius,
      (t - 0.5) * this.height,
      Math.sin(a) * this.radius,
    );
  }
}

export function buildInternals(footprint: Footprint): InternalsRig {
  const root = new THREE.Group();
  root.name = "AUTOBRIEF_INTERNALS";
  root.visible = false;

  const groups = new Map<PartId, THREE.Group>();
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];

  const ownGeo = <T extends THREE.BufferGeometry>(g: T) => {
    geos.push(g);
    return g;
  };
  const ownMat = (p: THREE.MeshStandardMaterialParameters) => {
    const m = new THREE.MeshStandardMaterial(p);
    mats.push(m);
    return m;
  };

  // Curated automotive metallic & polymer material presets (cloned per assembly for clean highlighting)
  const presets = {
    castAlu: { color: "#b6c2cf", metalness: 0.78, roughness: 0.32 },
    machinedAlu: { color: "#dce4ee", metalness: 0.92, roughness: 0.16 },
    darkCast: { color: "#2b323d", metalness: 0.62, roughness: 0.44 },
    forgedSteel: { color: "#98a4b2", metalness: 0.9, roughness: 0.22 },
    steel: { color: "#7c8897", metalness: 0.86, roughness: 0.26 },
    stainless: { color: "#c9d0d8", metalness: 0.9, roughness: 0.2 },
    bronze: { color: "#b87a4e", metalness: 0.82, roughness: 0.32 },
    copper: { color: "#c9854a", metalness: 0.88, roughness: 0.26 },
    brass: { color: "#cfb05a", metalness: 0.86, roughness: 0.24 },
    carbon: { color: "#1d2229", metalness: 0.26, roughness: 0.34 },
    polymer: { color: "#1a1f27", metalness: 0.14, roughness: 0.58 },
    rubber: { color: "#14181e", metalness: 0.05, roughness: 0.84 },
    redAnodized: { color: "#d63b3b", metalness: 0.56, roughness: 0.26 },
    blueSilicone: { color: "#2380c9", metalness: 0.18, roughness: 0.38 },
    amberGold: { color: "#d89a2b", metalness: 0.72, roughness: 0.28 },
    hvOrange: { color: "#ff6a13", metalness: 0.22, roughness: 0.36 },
    evCobalt: { color: "#25588a", metalness: 0.52, roughness: 0.28 },
    ceramic: { color: "#eef2f7", metalness: 0.05, roughness: 0.22 },
    fluid: { color: "#e6d899", metalness: 0.08, roughness: 0.18, transparent: true, opacity: 0.78 },
  } as const;
  type MatKey = keyof typeof presets;

  const basePos = getInternalBasePositions(footprint);

  const register = (
    id: PartId,
    build: (
      g: THREE.Group,
      mat: (k: MatKey) => THREE.MeshStandardMaterial,
      put: (
        geo: THREE.BufferGeometry,
        m: THREE.Material,
        pos?: [number, number, number],
        rot?: [number, number, number],
      ) => THREE.Mesh,
    ) => void,
  ) => {
    const g = new THREE.Group();
    g.name = `INTERNAL_${id}`;
    const [bx, by, bz] = basePos[id];
    g.position.set(bx, by, bz);

    const localMats = new Map<MatKey, THREE.MeshStandardMaterial>();
    const mat = (k: MatKey) => {
      let m = localMats.get(k);
      if (!m) {
        m = ownMat(presets[k]);
        localMats.set(k, m);
      }
      return m;
    };
    const put = (
      geo: THREE.BufferGeometry,
      m: THREE.Material,
      pos: [number, number, number] = [0, 0, 0],
      rot: [number, number, number] = [0, 0, 0],
    ) => {
      const mesh = new THREE.Mesh(geo, m);
      mesh.position.set(...pos);
      mesh.rotation.set(...rot);
      g.add(mesh);
      return mesh;
    };

    build(g, mat, put);
    root.add(g);
    groups.set(id, g);
  };

  // Shared micro-primitives for clean geometry reuse
  const boltGeo = ownGeo(new THREE.CylinderGeometry(0.009, 0.009, 0.016, 6));
  const finTube = (pts: [number, number, number][], r: number, seg = 22, radSeg = 10, closed = false) =>
    ownGeo(
      new THREE.TubeGeometry(
        new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)), closed),
        seg,
        r,
        radSeg,
        closed,
      ),
    );

  // =========================================================================
  // 1. VALVE COVER & GASKET (sculpted ribbed aluminum/carbon cover + oil cap)
  // =========================================================================
  register("valve_cover", (_g, mat, put) => {
    put(ownGeo(new THREE.BoxGeometry(0.56, 0.055, 0.26)), mat("carbon"));
    put(ownGeo(new THREE.BoxGeometry(0.58, 0.014, 0.28)), mat("rubber"), [0, -0.032, 0]);
    for (let i = -2; i <= 2; i++) {
      put(ownGeo(new THREE.BoxGeometry(0.5, 0.016, 0.014)), mat("machinedAlu"), [0, 0.034, i * 0.044]);
    }
    // Red performance accent stripe + oil filler neck & cap + PCV valve
    put(ownGeo(new THREE.BoxGeometry(0.46, 0.008, 0.022)), mat("redAnodized"), [0, 0.038, 0.088]);
    put(ownGeo(new THREE.CylinderGeometry(0.036, 0.038, 0.036, 18)), mat("machinedAlu"), [0.2, 0.042, 0.05]);
    put(ownGeo(new THREE.CylinderGeometry(0.04, 0.04, 0.014, 6)), mat("darkCast"), [0.2, 0.064, 0.05]);
    put(ownGeo(new THREE.CylinderGeometry(0.024, 0.024, 0.03, 14)), mat("polymer"), [-0.22, 0.038, -0.07]);
    for (const x of [-0.24, -0.08, 0.08, 0.24]) {
      for (const z of [-0.115, 0.115]) put(boltGeo, mat("stainless"), [x, 0.03, z]);
    }
  });

  // =========================================================================
  // 2. IGNITION COILS & SPARK PLUGS (×6 red-top coil-on-plug + ceramic plugs)
  // =========================================================================
  register("ignition_coils", (_g, mat, put) => {
    const rail = ownGeo(new THREE.BoxGeometry(0.48, 0.018, 0.022));
    put(rail, mat("polymer"), [0, 0.055, 0.048]);
    const headG = ownGeo(new THREE.BoxGeometry(0.048, 0.028, 0.048));
    const bootG = ownGeo(new THREE.CylinderGeometry(0.015, 0.013, 0.075, 12));
    const plugCerG = ownGeo(new THREE.CylinderGeometry(0.009, 0.01, 0.04, 12));
    const plugHexG = ownGeo(new THREE.CylinderGeometry(0.013, 0.013, 0.018, 6));
    const plugTipG = ownGeo(new THREE.CylinderGeometry(0.007, 0.006, 0.024, 10));
    for (let i = 0; i < 6; i++) {
      const x = -0.21 + i * 0.084;
      put(headG, mat("redAnodized"), [x, 0.056, 0]);
      put(bootG, mat("rubber"), [x, 0.005, 0]);
      put(plugCerG, mat("ceramic"), [x, -0.044, 0]);
      put(plugHexG, mat("stainless"), [x, -0.062, 0]);
      put(plugTipG, mat("forgedSteel"), [x, -0.08, 0]);
    }
  });

  // =========================================================================
  // 3. CYLINDER HEAD & TWIN DOHC CAMSHAFTS (lobes, gears, ports)
  // =========================================================================
  register("cylinder_head", (_g, mat, put) => {
    put(ownGeo(new THREE.BoxGeometry(0.56, 0.11, 0.28)), mat("castAlu"));
    // Twin DOHC camshafts + cam lobes + VANOS/VVT sprockets
    const shaftG = ownGeo(new THREE.CylinderGeometry(0.016, 0.016, 0.56, 16));
    const lobeG = ownGeo(new THREE.CylinderGeometry(0.026, 0.026, 0.018, 14));
    const gearG = ownGeo(new THREE.CylinderGeometry(0.048, 0.048, 0.022, 22));
    for (const z of [-0.072, 0.072]) {
      put(shaftG, mat("forgedSteel"), [0, 0.074, z], [0, 0, Math.PI / 2]);
      put(gearG, mat("bronze"), [0.29, 0.074, z], [0, 0, Math.PI / 2]);
      for (let i = 0; i < 6; i++) {
        const x = -0.21 + i * 0.084;
        put(lobeG, mat("machinedAlu"), [x, 0.08, z], [0, 0, Math.PI / 2]);
      }
    }
    // 6 Intake & Exhaust side ports
    const portG = ownGeo(new THREE.CylinderGeometry(0.026, 0.026, 0.05, 14));
    for (let i = 0; i < 6; i++) {
      const x = -0.21 + i * 0.084;
      put(portG, mat("darkCast"), [x, 0, 0.145], [Math.PI / 2, 0, 0]);
      put(portG, mat("bronze"), [x, 0, -0.145], [Math.PI / 2, 0, 0]);
    }
  });

  // =========================================================================
  // 4. MULTI-LAYER STEEL HEAD GASKET (copper/steel plate + 6 fire rings)
  // =========================================================================
  register("head_gasket", (_g, mat, put) => {
    put(ownGeo(new THREE.BoxGeometry(0.56, 0.008, 0.27)), mat("steel"));
    const ringG = ownGeo(new THREE.TorusGeometry(0.036, 0.006, 10, 22));
    for (let i = 0; i < 6; i++) {
      const x = -0.21 + i * 0.084;
      put(ringG, mat("copper"), [x, 0.005, 0], [Math.PI / 2, 0, 0]);
    }
    for (const x of [-0.25, -0.125, 0, 0.125, 0.25]) {
      for (const z of [-0.115, 0.115]) {
        put(ownGeo(new THREE.CylinderGeometry(0.01, 0.01, 0.012, 10)), mat("brass"), [x, 0.003, z]);
      }
    }
  });

  // =========================================================================
  // 5. ENGINE BLOCK & 6 VISIBLE PISTONS (cast block + bores + machined pistons)
  // =========================================================================
  register("engine", (_g, mat, put) => {
    // Lower skirt & upper deck
    put(ownGeo(new THREE.BoxGeometry(0.58, 0.20, 0.30)), mat("castAlu"), [0, -0.02, 0]);
    put(ownGeo(new THREE.BoxGeometry(0.60, 0.026, 0.32)), mat("machinedAlu"), [0, 0.085, 0]);
    // Structural side ribs & brass freeze plugs
    for (let i = 0; i < 6; i++) {
      const x = -0.21 + i * 0.084;
      put(ownGeo(new THREE.BoxGeometry(0.016, 0.18, 0.32)), mat("darkCast"), [x, -0.02, 0]);
      // Visible machined cylinder sleeves & pistons at staggered stroke heights!
      const stroke = Math.sin(i * 1.1) * 0.024;
      put(ownGeo(new THREE.CylinderGeometry(0.038, 0.038, 0.03, 18)), mat("darkCast"), [x, 0.095, 0]);
      put(ownGeo(new THREE.CylinderGeometry(0.034, 0.034, 0.048, 18)), mat("machinedAlu"), [x, 0.112 + stroke, 0]);
      put(ownGeo(new THREE.TorusGeometry(0.035, 0.0035, 8, 18)), mat("amberGold"), [x, 0.124 + stroke, 0], [Math.PI / 2, 0, 0]);
    }
    const plugG = ownGeo(new THREE.CylinderGeometry(0.022, 0.022, 0.012, 16));
    for (const x of [-0.18, 0, 0.18]) {
      for (const z of [-0.155, 0.155]) {
        put(plugG, mat("brass"), [x, -0.01, z], [Math.PI / 2, 0, 0]);
      }
    }
  });

  // =========================================================================
  // 6. FORGED CRANKSHAFT & COUNTERWEIGHTS
  // =========================================================================
  register("crankshaft", (_g, mat, put) => {
    put(ownGeo(new THREE.CylinderGeometry(0.024, 0.024, 0.62, 18)), mat("forgedSteel"), [0, 0, 0], [0, 0, Math.PI / 2]);
    // Front harmonic balancer pulley
    put(ownGeo(new THREE.CylinderGeometry(0.068, 0.068, 0.034, 24)), mat("darkCast"), [0.32, 0, 0], [0, 0, Math.PI / 2]);
    put(ownGeo(new THREE.CylinderGeometry(0.032, 0.032, 0.04, 16)), mat("machinedAlu"), [0.325, 0, 0], [0, 0, Math.PI / 2]);
    // 6 offset crankpins + forged counterweight webs + connecting rod stubs
    const webG = ownGeo(new THREE.BoxGeometry(0.018, 0.095, 0.065));
    const pinG = ownGeo(new THREE.CylinderGeometry(0.02, 0.02, 0.048, 14));
    for (let i = 0; i < 6; i++) {
      const x = -0.21 + i * 0.084;
      const ang = (i * Math.PI * 2) / 3;
      const dy = Math.sin(ang) * 0.036;
      const dz = Math.cos(ang) * 0.036;
      put(webG, mat("steel"), [x - 0.026, -dy * 0.35, -dz * 0.35], [ang, 0, 0]);
      put(webG, mat("steel"), [x + 0.026, -dy * 0.35, -dz * 0.35], [ang, 0, 0]);
      put(pinG, mat("machinedAlu"), [x, dy, dz], [0, 0, Math.PI / 2]);
    }
  });

  // =========================================================================
  // 7. FINNED OIL PAN SUMP & OIL PUMP PICKUP
  // =========================================================================
  register("oil_pan", (_g, mat, put) => {
    put(ownGeo(new THREE.BoxGeometry(0.58, 0.035, 0.30)), mat("castAlu"), [0, 0.03, 0]);
    put(ownGeo(new THREE.BoxGeometry(0.32, 0.095, 0.27)), mat("darkCast"), [-0.08, -0.025, 0]);
    // Bottom cooling fins
    for (let i = -4; i <= 4; i++) {
      put(ownGeo(new THREE.BoxGeometry(0.3, 0.012, 0.01)), mat("machinedAlu"), [-0.08, -0.078, i * 0.028]);
    }
    // Oil pump housing & pickup strainer tube
    put(ownGeo(new THREE.CylinderGeometry(0.042, 0.042, 0.05, 16)), mat("machinedAlu"), [0.16, 0.06, 0]);
    put(finTube([[0.16, 0.05, 0], [0.06, 0.01, 0], [-0.08, -0.02, 0]], 0.014, 14, 8), mat("stainless"));
    put(ownGeo(new THREE.CylinderGeometry(0.014, 0.014, 0.018, 6)), mat("brass"), [-0.24, -0.04, 0], [0, 0, Math.PI / 2]);
  });

  // =========================================================================
  // 8. TIMING CHAIN, SPROCKETS & HYDRAULIC TENSIONER
  // =========================================================================
  register("timing_chain", (_g, mat, put) => {
    const camSpG = ownGeo(new THREE.CylinderGeometry(0.064, 0.064, 0.022, 24));
    const crankSpG = ownGeo(new THREE.CylinderGeometry(0.042, 0.042, 0.022, 18));
    put(camSpG, mat("forgedSteel"), [0, 0.14, -0.08], [0, 0, Math.PI / 2]);
    put(camSpG, mat("forgedSteel"), [0, 0.14, 0.08], [0, 0, Math.PI / 2]);
    put(crankSpG, mat("forgedSteel"), [0, -0.14, 0], [0, 0, Math.PI / 2]);
    // Closed metallic timing chain loop
    put(
      finTube(
        [
          [0, 0.205, -0.08],
          [0, 0.205, 0.08],
          [0, 0.14, 0.145],
          [0, -0.14, 0.042],
          [0, -0.185, 0],
          [0, -0.14, -0.042],
          [0, 0.14, -0.145],
        ],
        0.011,
        36,
        8,
        true,
      ),
      mat("amberGold"),
    );
    // Curved polymer guide rails + hydraulic tensioner piston
    put(ownGeo(new THREE.BoxGeometry(0.022, 0.24, 0.02)), mat("polymer"), [0, 0, -0.115], [0.22, 0, 0]);
    put(ownGeo(new THREE.BoxGeometry(0.022, 0.24, 0.02)), mat("polymer"), [0, 0, 0.115], [-0.22, 0, 0]);
    put(ownGeo(new THREE.CylinderGeometry(0.018, 0.018, 0.06, 12)), mat("machinedAlu"), [0, -0.04, 0.16], [Math.PI / 2, 0, 0]);
  });

  // =========================================================================
  // 9. SERPENTINE BELT & PULLEYS
  // =========================================================================
  register("serpentine_belt", (_g, mat, put) => {
    const pulleys: [number, number, number][] = [
      [0, -0.12, 0], // crank
      [0, 0.08, -0.14], // water pump
      [0, 0.12, 0.16], // alternator
      [0, -0.10, 0.18], // A/C
      [0, 0.02, 0.02], // tensioner
    ];
    for (const [x, y, z] of pulleys) {
      const r = z === 0 && y < 0 ? 0.056 : 0.04;
      put(ownGeo(new THREE.CylinderGeometry(r, r, 0.028, 22)), mat("machinedAlu"), [x, y, z], [0, 0, Math.PI / 2]);
      put(ownGeo(new THREE.CylinderGeometry(r * 0.4, r * 0.4, 0.032, 12)), mat("darkCast"), [x, y, z], [0, 0, Math.PI / 2]);
    }
    put(
      finTube(
        [
          [0, -0.175, 0],
          [0, -0.14, 0.19],
          [0, 0.155, 0.18],
          [0, 0.12, -0.15],
          [0, 0.04, -0.16],
          [0, -0.15, -0.04],
        ],
        0.011,
        40,
        8,
        true,
      ),
      mat("rubber"),
    );
  });

  // =========================================================================
  // 10. WATER PUMP
  // =========================================================================
  register("water_pump", (_g, mat, put) => {
    put(ownGeo(new THREE.CylinderGeometry(0.068, 0.078, 0.06, 20)), mat("castAlu"), [0, 0, 0], [0, 0, Math.PI / 2]);
    put(ownGeo(new THREE.CylinderGeometry(0.048, 0.048, 0.024, 20)), mat("darkCast"), [0.055, 0, 0], [0, 0, Math.PI / 2]);
    put(ownGeo(new THREE.CylinderGeometry(0.022, 0.022, 0.08, 14)), mat("machinedAlu"), [0, -0.06, -0.04], [0.4, 0, 0]);
    put(ownGeo(new THREE.CylinderGeometry(0.02, 0.02, 0.07, 14)), mat("blueSilicone"), [0.02, 0.06, -0.02], [0.2, 0, 0.3]);
  });

  // =========================================================================
  // 11. THERMOSTAT & COOLANT HOUSING
  // =========================================================================
  register("thermostat", (_g, mat, put) => {
    put(ownGeo(new THREE.CylinderGeometry(0.045, 0.052, 0.08, 18)), mat("polymer"), [0, 0, 0], [0, 0, Math.PI / 2]);
    put(ownGeo(new THREE.CylinderGeometry(0.032, 0.032, 0.04, 16)), mat("copper"), [-0.04, 0, 0], [0, 0, Math.PI / 2]);
    put(ownGeo(new THREE.CylinderGeometry(0.022, 0.022, 0.1, 14)), mat("polymer"), [0.05, 0.03, 0.04], [0.5, 0, -0.6]);
    put(ownGeo(new THREE.CylinderGeometry(0.016, 0.016, 0.045, 12)), mat("brass"), [0, 0.055, 0]);
  });

  // =========================================================================
  // 12. OIL FILTER HOUSING & FINNED OIL COOLER
  // =========================================================================
  register("oil_filter", (_g, mat, put) => {
    put(ownGeo(new THREE.CylinderGeometry(0.048, 0.048, 0.14, 18)), mat("polymer"), [0, 0.04, 0]);
    put(ownGeo(new THREE.CylinderGeometry(0.052, 0.052, 0.024, 6)), mat("darkCast"), [0, 0.115, 0]);
    // Finned plate oil cooler heat exchanger attached to side
    put(ownGeo(new THREE.BoxGeometry(0.11, 0.09, 0.07)), mat("machinedAlu"), [0.02, -0.02, 0.065]);
    for (let i = -3; i <= 3; i++) {
      put(ownGeo(new THREE.BoxGeometry(0.116, 0.005, 0.076)), mat("steel"), [0.02, -0.02 + i * 0.013, 0.065]);
    }
  });

  // =========================================================================
  // 13. EXHAUST MANIFOLD (6 curved tubular stainless headers -> collector)
  // =========================================================================
  register("exhaust_manifold", (_g, mat, put) => {
    put(ownGeo(new THREE.BoxGeometry(0.54, 0.055, 0.018)), mat("forgedSteel"), [0, 0.02, 0.08]);
    for (let i = 0; i < 6; i++) {
      const x = -0.21 + i * 0.084;
      put(
        finTube(
          [
            [x, 0.02, 0.075],
            [x * 0.85, 0.01, -0.04],
            [x * 0.25, -0.03, -0.095],
            [0.04, -0.05, -0.11],
          ],
          0.017,
          16,
          10,
        ),
        mat("bronze"),
      );
    }
    put(ownGeo(new THREE.CylinderGeometry(0.042, 0.036, 0.08, 16)), mat("stainless"), [0.04, -0.05, -0.125], [Math.PI / 2, 0, 0]);
  });

  // =========================================================================
  // 14. TWIN-SCROLL TURBOCHARGER (bronze hot volute + polished cold volute + wastegate)
  // =========================================================================
  register("turbo", (_g, mat, put) => {
    // Hot turbine snail (bronze/heat-cycled)
    put(ownGeo(new THREE.TorusGeometry(0.072, 0.036, 16, 28)), mat("bronze"), [-0.07, 0, 0], [0, Math.PI / 2, 0]);
    put(ownGeo(new THREE.CylinderGeometry(0.048, 0.048, 0.055, 18)), mat("bronze"), [-0.11, 0, 0], [0, 0, Math.PI / 2]);
    // CHRA center bearing cartridge + braided oil feed
    put(ownGeo(new THREE.CylinderGeometry(0.042, 0.042, 0.11, 18)), mat("darkCast"), [0, 0, 0], [0, 0, Math.PI / 2]);
    put(finTube([[0, 0.042, 0], [0, 0.095, 0.02], [0.03, 0.11, 0.05]], 0.008, 12, 8), mat("stainless"));
    // Cold aluminum compressor snail + impeller hub
    put(ownGeo(new THREE.TorusGeometry(0.078, 0.038, 16, 28)), mat("machinedAlu"), [0.075, 0, 0], [0, Math.PI / 2, 0]);
    put(ownGeo(new THREE.CylinderGeometry(0.046, 0.052, 0.05, 20)), mat("machinedAlu"), [0.115, 0, 0], [0, 0, Math.PI / 2]);
    put(ownGeo(new THREE.ConeGeometry(0.024, 0.042, 12)), mat("blueSilicone"), [0.135, 0, 0], [0, 0, -Math.PI / 2]);
    // Brass wastegate actuator canister + linkage rod
    put(ownGeo(new THREE.CylinderGeometry(0.03, 0.03, 0.068, 16)), mat("amberGold"), [0.04, 0.098, -0.055], [0, 0, Math.PI / 2]);
    put(ownGeo(new THREE.CylinderGeometry(0.005, 0.005, 0.13, 8)), mat("stainless"), [-0.035, 0.09, -0.055], [0, 0, Math.PI / 2 + 0.12]);
  });

  // =========================================================================
  // 15. BOOST CHARGE PIPES & BLOW-OFF / DIVERTER VALVE
  // =========================================================================
  register("boost_pipes", (_g, mat, put) => {
    put(
      finTube(
        [
          [-0.18, 0.08, -0.04],
          [-0.02, 0.06, -0.08],
          [0.14, -0.02, -0.02],
          [0.24, -0.12, 0.08],
        ],
        0.028,
        24,
        12,
      ),
      mat("machinedAlu"),
    );
    // Blue silicone couplers + stainless T-bolt clamps
    put(ownGeo(new THREE.CylinderGeometry(0.034, 0.034, 0.065, 16)), mat("blueSilicone"), [-0.15, 0.076, -0.048], [0, 0, Math.PI / 2]);
    put(ownGeo(new THREE.CylinderGeometry(0.034, 0.034, 0.065, 16)), mat("blueSilicone"), [0.22, -0.1, 0.06], [0.5, 0, 0.6]);
    // Anodized blow-off / diverter valve
    put(ownGeo(new THREE.CylinderGeometry(0.028, 0.024, 0.065, 16)), mat("redAnodized"), [0.02, 0.105, -0.075]);
    put(ownGeo(new THREE.CylinderGeometry(0.032, 0.032, 0.014, 16)), mat("machinedAlu"), [0.02, 0.14, -0.075]);
  });

  // =========================================================================
  // 16. FRONT-MOUNT INTERCOOLER (finned bar-and-plate core + cast end tanks)
  // =========================================================================
  register("intercooler", (_g, mat, put) => {
    put(ownGeo(new THREE.BoxGeometry(0.075, 0.16, 0.72)), mat("machinedAlu"));
    for (let i = -3; i <= 3; i++) {
      put(ownGeo(new THREE.BoxGeometry(0.082, 0.008, 0.71)), mat("steel"), [0, i * 0.022, 0]);
    }
    // Cast end tanks & spigots
    for (const s of [-1, 1]) {
      put(ownGeo(new THREE.BoxGeometry(0.095, 0.17, 0.085)), mat("castAlu"), [0, 0, s * 0.4]);
      put(ownGeo(new THREE.CylinderGeometry(0.032, 0.032, 0.08, 16)), mat("blueSilicone"), [-0.04, 0.02, s * 0.45], [0, 0, Math.PI / 2]);
    }
  });

  // =========================================================================
  // 17. EGR VALVE & COOLER
  // =========================================================================
  register("egr_valve", (_g, mat, put) => {
    put(ownGeo(new THREE.BoxGeometry(0.14, 0.065, 0.075)), mat("stainless"));
    put(ownGeo(new THREE.CylinderGeometry(0.034, 0.034, 0.075, 16)), mat("polymer"), [0.04, 0.062, 0]);
    put(finTube([[-0.07, 0, 0], [-0.12, -0.02, 0.04], [-0.14, -0.04, 0.09]], 0.016, 12, 10), mat("bronze"));
  });

  // =========================================================================
  // 18. OXYGEN (O2 / LAMBDA) SENSOR
  // =========================================================================
  register("o2_sensor", (_g, mat, put) => {
    put(ownGeo(new THREE.CylinderGeometry(0.016, 0.016, 0.09, 14)), mat("stainless"), [0, 0, 0], [0, 0, Math.PI / 2]);
    put(ownGeo(new THREE.CylinderGeometry(0.024, 0.024, 0.022, 6)), mat("forgedSteel"), [0.02, 0, 0], [0, 0, Math.PI / 2]);
    put(ownGeo(new THREE.CylinderGeometry(0.011, 0.009, 0.048, 12)), mat("bronze"), [0.065, 0, 0], [0, 0, Math.PI / 2]);
    put(finTube([[-0.045, 0, 0], [-0.10, 0.04, 0.02], [-0.14, 0.09, 0.04]], 0.006, 12, 8), mat("polymer"));
    put(ownGeo(new THREE.BoxGeometry(0.035, 0.024, 0.024)), mat("blueSilicone"), [-0.15, 0.1, 0.045]);
  });

  // =========================================================================
  // 19. INTAKE MANIFOLD & 6 CURVED PLENUM RUNNERS
  // =========================================================================
  register("intake_manifold", (_g, mat, put) => {
    // Surge plenum chamber
    put(ownGeo(new THREE.CylinderGeometry(0.065, 0.058, 0.56, 20)), mat("carbon"), [0, 0.02, 0.08], [0, 0, Math.PI / 2]);
    for (let i = 0; i < 6; i++) {
      const x = -0.21 + i * 0.084;
      put(
        finTube(
          [
            [x, 0.04, 0.07],
            [x, 0.08, -0.01],
            [x, 0.02, -0.08],
            [x, -0.03, -0.11],
          ],
          0.02,
          14,
          10,
        ),
        mat("polymer"),
      );
    }
    put(ownGeo(new THREE.BoxGeometry(0.54, 0.048, 0.018)), mat("machinedAlu"), [0, -0.03, -0.115]);
  });

  // =========================================================================
  // 20. THROTTLE BODY & MAF SENSOR
  // =========================================================================
  register("throttle_body", (_g, mat, put) => {
    // Machined bore + brass butterfly throttle plate
    put(ownGeo(new THREE.CylinderGeometry(0.054, 0.054, 0.085, 22)), mat("machinedAlu"), [0, 0, 0], [0, 0, Math.PI / 2]);
    put(ownGeo(new THREE.CylinderGeometry(0.044, 0.044, 0.006, 20)), mat("brass"), [0.025, 0, 0], [0.35, 0, Math.PI / 2]);
    // Electronic throttle servo motor box + MAF tube
    put(ownGeo(new THREE.BoxGeometry(0.065, 0.06, 0.055)), mat("polymer"), [-0.01, -0.05, 0.05]);
    put(ownGeo(new THREE.CylinderGeometry(0.044, 0.044, 0.09, 18)), mat("polymer"), [0.095, 0, 0], [0, 0, Math.PI / 2]);
    put(ownGeo(new THREE.BoxGeometry(0.032, 0.038, 0.028)), mat("redAnodized"), [0.095, 0.052, 0]);
  });

  // =========================================================================
  // 21. AIR FILTER BOX & CONE ELEMENT
  // =========================================================================
  register("air_filter", (_g, mat, put) => {
    put(ownGeo(new THREE.BoxGeometry(0.24, 0.14, 0.22)), mat("polymer"), [0, -0.02, 0]);
    // Pleated performance cone filter visible on top/front
    put(ownGeo(new THREE.CylinderGeometry(0.052, 0.072, 0.16, 18)), mat("redAnodized"), [0.02, 0.05, 0], [0, 0, Math.PI / 2]);
    put(ownGeo(new THREE.CylinderGeometry(0.055, 0.055, 0.016, 18)), mat("machinedAlu"), [0.1, 0.05, 0], [0, 0, Math.PI / 2]);
    put(ownGeo(new THREE.CylinderGeometry(0.044, 0.044, 0.07, 16)), mat("rubber"), [-0.14, 0.02, -0.02], [0, 0, Math.PI / 2]);
  });

  // =========================================================================
  // 22. FUEL RAIL, 6 INJECTORS & HIGH-PRESSURE FUEL PUMP (HPFP)
  // =========================================================================
  register("fuel_rail", (_g, mat, put) => {
    put(ownGeo(new THREE.CylinderGeometry(0.016, 0.016, 0.54, 14)), mat("redAnodized"), [0, 0.04, 0], [0, 0, Math.PI / 2]);
    const injG = ownGeo(new THREE.CylinderGeometry(0.01, 0.008, 0.068, 12));
    for (let i = 0; i < 6; i++) {
      const x = -0.21 + i * 0.084;
      put(injG, mat("machinedAlu"), [x, 0, -0.015], [0.22, 0, 0]);
      put(ownGeo(new THREE.BoxGeometry(0.02, 0.016, 0.024)), mat("polymer"), [x, 0.024, 0.01]);
    }
    // High-pressure direct-injection pump (HPFP) + pressure sensor
    put(ownGeo(new THREE.CylinderGeometry(0.036, 0.038, 0.085, 16)), mat("castAlu"), [-0.26, 0.06, 0.02]);
    put(ownGeo(new THREE.CylinderGeometry(0.014, 0.014, 0.035, 12)), mat("brass"), [0.27, 0.04, 0], [0, 0, Math.PI / 2]);
  });

  // =========================================================================
  // 23. MAIN COOLING RADIATOR (finned core + end tanks + pressure cap)
  // =========================================================================
  register("radiator", (_g, mat, put) => {
    put(ownGeo(new THREE.BoxGeometry(0.052, 0.42, 0.86)), mat("machinedAlu"));
    for (let i = -7; i <= 7; i++) {
      put(ownGeo(new THREE.BoxGeometry(0.058, 0.007, 0.84)), mat("steel"), [0, i * 0.026, 0]);
    }
    for (const s of [-1, 1]) {
      put(ownGeo(new THREE.BoxGeometry(0.075, 0.44, 0.06)), mat("polymer"), [0, 0, s * 0.46]);
    }
    put(ownGeo(new THREE.CylinderGeometry(0.028, 0.028, 0.022, 16)), mat("brass"), [0, 0.23, 0.36]);
    put(ownGeo(new THREE.CylinderGeometry(0.024, 0.024, 0.08, 14)), mat("rubber"), [-0.05, 0.14, 0.42], [0, 0, Math.PI / 2]);
    put(ownGeo(new THREE.CylinderGeometry(0.024, 0.024, 0.08, 14)), mat("rubber"), [-0.05, -0.14, -0.42], [0, 0, Math.PI / 2]);
  });

  // =========================================================================
  // 24. ELECTRIC COOLING FAN SHROUD (open frame + twin multi-blade rotors)
  // =========================================================================
  register("cooling_fan", (_g, mat, put) => {
    // Hollow perimeter shroud frame so both 7-blade rotors are visible from front & back
    put(ownGeo(new THREE.BoxGeometry(0.036, 0.032, 0.80)), mat("polymer"), [0, 0.175, 0]);
    put(ownGeo(new THREE.BoxGeometry(0.036, 0.032, 0.80)), mat("polymer"), [0, -0.175, 0]);
    put(ownGeo(new THREE.BoxGeometry(0.036, 0.38, 0.034)), mat("polymer"), [0, 0, -0.385]);
    put(ownGeo(new THREE.BoxGeometry(0.036, 0.38, 0.034)), mat("polymer"), [0, 0, 0.385]);
    put(ownGeo(new THREE.BoxGeometry(0.032, 0.35, 0.026)), mat("polymer"), [0, 0, 0]);
    const ringG = ownGeo(new THREE.TorusGeometry(0.155, 0.016, 10, 26));
    const hubG = ownGeo(new THREE.CylinderGeometry(0.044, 0.044, 0.055, 16));
    const bladeG = ownGeo(new THREE.BoxGeometry(0.012, 0.13, 0.036));
    for (const z of [-0.19, 0.19]) {
      put(ringG, mat("darkCast"), [0, 0, z], [0, Math.PI / 2, 0]);
      put(hubG, mat("machinedAlu"), [0, 0, z], [0, 0, Math.PI / 2]);
      for (let b = 0; b < 7; b++) {
        const a = (b / 7) * Math.PI * 2;
        put(
          bladeG,
          mat("steel"),
          [0, Math.cos(a) * 0.085, z + Math.sin(a) * 0.085],
          [a, 0.34, 0],
        );
      }
    }
  });

  // =========================================================================
  // 25. A/C COMPRESSOR (ribbed housing + magnetic clutch pulley + ports)
  // =========================================================================
  register("ac_compressor", (_g, mat, put) => {
    put(ownGeo(new THREE.CylinderGeometry(0.072, 0.072, 0.17, 20)), mat("castAlu"), [0, 0, 0], [0, 0, Math.PI / 2]);
    put(ownGeo(new THREE.CylinderGeometry(0.062, 0.062, 0.032, 22)), mat("darkCast"), [0.1, 0, 0], [0, 0, Math.PI / 2]);
    put(ownGeo(new THREE.CylinderGeometry(0.032, 0.032, 0.04, 16)), mat("machinedAlu"), [0.11, 0, 0], [0, 0, Math.PI / 2]);
    put(ownGeo(new THREE.CylinderGeometry(0.014, 0.014, 0.07, 12)), mat("stainless"), [-0.04, 0.08, 0.02]);
    put(ownGeo(new THREE.CylinderGeometry(0.012, 0.012, 0.07, 12)), mat("stainless"), [-0.04, 0.08, -0.02]);
  });

  // =========================================================================
  // 26. ALTERNATOR (vented casing + copper stator + clutch pulley)
  // =========================================================================
  register("alternator", (_g, mat, put) => {
    put(ownGeo(new THREE.CylinderGeometry(0.076, 0.076, 0.13, 20)), mat("castAlu"), [0, 0, 0], [0, 0, Math.PI / 2]);
    put(ownGeo(new THREE.CylinderGeometry(0.068, 0.068, 0.052, 20)), mat("copper"), [0, 0, 0], [0, 0, Math.PI / 2]);
    put(ownGeo(new THREE.CylinderGeometry(0.038, 0.038, 0.044, 18)), mat("darkCast"), [0.088, 0, 0], [0, 0, Math.PI / 2]);
    put(ownGeo(new THREE.CylinderGeometry(0.074, 0.066, 0.042, 18)), mat("polymer"), [-0.08, 0, 0], [0, 0, Math.PI / 2]);
  });

  // =========================================================================
  // 27. STARTER MOTOR & SOLENOID
  // =========================================================================
  register("starter", (_g, mat, put) => {
    put(ownGeo(new THREE.CylinderGeometry(0.048, 0.048, 0.19, 18)), mat("darkCast"), [0, 0, 0], [0, 0, Math.PI / 2]);
    put(ownGeo(new THREE.CylinderGeometry(0.032, 0.032, 0.11, 16)), mat("castAlu"), [0.02, 0.062, 0.02], [0, 0, Math.PI / 2]);
    put(ownGeo(new THREE.CylinderGeometry(0.022, 0.022, 0.045, 14)), mat("forgedSteel"), [-0.115, 0, 0], [0, 0, Math.PI / 2]);
    put(ownGeo(new THREE.CylinderGeometry(0.008, 0.008, 0.025, 10)), mat("copper"), [0.085, 0.062, 0.02], [0, 0, Math.PI / 2]);
  });

  // =========================================================================
  // 28. 12V AGM BATTERY
  // =========================================================================
  register("battery", (_g, mat, put) => {
    put(ownGeo(new THREE.BoxGeometry(0.28, 0.18, 0.18)), mat("polymer"));
    put(ownGeo(new THREE.BoxGeometry(0.29, 0.026, 0.19)), mat("carbon"), [0, 0.095, 0]);
    put(ownGeo(new THREE.CylinderGeometry(0.016, 0.018, 0.03, 14)), mat("redAnodized"), [0.09, 0.118, -0.05]);
    put(ownGeo(new THREE.CylinderGeometry(0.016, 0.018, 0.03, 14)), mat("blueSilicone"), [0.09, 0.118, 0.05]);
    put(ownGeo(new THREE.BoxGeometry(0.22, 0.012, 0.028)), mat("machinedAlu"), [0, 0.112, 0]);
  });

  // =========================================================================
  // 29. ENGINE CONTROL UNIT (ECU / DME — finned aluminum heatsink + 3 plugs)
  // =========================================================================
  register("ecu", (_g, mat, put) => {
    put(ownGeo(new THREE.BoxGeometry(0.20, 0.042, 0.15)), mat("machinedAlu"));
    for (let i = -4; i <= 4; i++) {
      put(ownGeo(new THREE.BoxGeometry(0.18, 0.012, 0.007)), mat("steel"), [0, 0.026, i * 0.016]);
    }
    for (const z of [-0.045, 0, 0.045]) {
      put(ownGeo(new THREE.BoxGeometry(0.045, 0.032, 0.034)), mat("polymer"), [0.115, 0, z]);
    }
  });

  // =========================================================================
  // 30. HYDRAULIC ENGINE MOUNTS (pair of cast aluminum + rubber domes)
  // =========================================================================
  register("engine_mounts", (_g, mat, put) => {
    for (const x of [-0.09, 0.09]) {
      put(ownGeo(new THREE.CylinderGeometry(0.048, 0.058, 0.04, 16)), mat("castAlu"), [x, -0.03, 0]);
      put(ownGeo(new THREE.CylinderGeometry(0.042, 0.046, 0.055, 16)), mat("rubber"), [x, 0.015, 0]);
      put(ownGeo(new THREE.CylinderGeometry(0.012, 0.012, 0.032, 10)), mat("forgedSteel"), [x, 0.055, 0]);
    }
    put(ownGeo(new THREE.BoxGeometry(0.22, 0.018, 0.04)), mat("steel"), [0, -0.05, 0]);
  });

  // =========================================================================
  // 31. FLYWHEEL & TORQUE CONVERTER / CLUTCH
  // =========================================================================
  register("clutch_flywheel", (_g, mat, put) => {
    put(ownGeo(new THREE.CylinderGeometry(0.155, 0.155, 0.028, 32)), mat("forgedSteel"), [0.04, 0, 0], [0, 0, Math.PI / 2]);
    put(ownGeo(new THREE.TorusGeometry(0.158, 0.01, 8, 32)), mat("amberGold"), [0.04, 0, 0], [0, Math.PI / 2, 0]);
    put(ownGeo(new THREE.CylinderGeometry(0.132, 0.14, 0.075, 28)), mat("darkCast"), [-0.03, 0, 0], [0, 0, Math.PI / 2]);
    put(ownGeo(new THREE.CylinderGeometry(0.045, 0.045, 0.12, 18)), mat("machinedAlu"), [-0.04, 0, 0], [0, 0, Math.PI / 2]);
  });

  // =========================================================================
  // 32. 8-SPEED AUTOMATIC TRANSMISSION (ribbed bellhousing + sump pan + flange)
  // =========================================================================
  register("transmission", (_g, mat, put) => {
    put(ownGeo(new THREE.CylinderGeometry(0.16, 0.19, 0.30, 22)), mat("castAlu"), [0.28, 0, 0], [0, 0, Math.PI / 2]);
    put(ownGeo(new THREE.CylinderGeometry(0.12, 0.155, 0.56, 20)), mat("castAlu"), [-0.14, 0, 0], [0, 0, Math.PI / 2]);
    put(ownGeo(new THREE.BoxGeometry(0.46, 0.065, 0.24)), mat("polymer"), [-0.1, -0.14, 0]);
    for (let i = -3; i <= 3; i++) {
      put(ownGeo(new THREE.TorusGeometry(0.138, 0.008, 8, 20)), mat("steel"), [-0.12 + i * 0.07, 0, 0], [0, Math.PI / 2, 0]);
    }
    put(ownGeo(new THREE.CylinderGeometry(0.055, 0.055, 0.08, 16)), mat("forgedSteel"), [-0.45, 0, 0], [0, 0, Math.PI / 2]);
  });

  // =========================================================================
  // 33. DRIVESHAFT & CENTER SUPPORT BEARING
  // =========================================================================
  register("driveshaft", (_g, mat, put) => {
    put(ownGeo(new THREE.CylinderGeometry(0.034, 0.034, 1.12, 18)), mat("carbon"), [0, 0, 0], [0, 0, Math.PI / 2]);
    // Front rubber guibo flex disc + rear flange + center support bearing
    put(ownGeo(new THREE.CylinderGeometry(0.065, 0.065, 0.032, 18)), mat("rubber"), [0.56, 0, 0], [0, 0, Math.PI / 2]);
    put(ownGeo(new THREE.CylinderGeometry(0.06, 0.06, 0.032, 18)), mat("forgedSteel"), [-0.56, 0, 0], [0, 0, Math.PI / 2]);
    put(ownGeo(new THREE.TorusGeometry(0.06, 0.018, 10, 20)), mat("steel"), [0.02, 0, 0], [0, Math.PI / 2, 0]);
    put(ownGeo(new THREE.BoxGeometry(0.04, 0.022, 0.22)), mat("darkCast"), [0.02, 0.055, 0]);
  });

  // =========================================================================
  // 34. REAR DIFFERENTIAL & CV HALF-SHAFTS
  // =========================================================================
  register("rear_diff", (_g, mat, put) => {
    put(ownGeo(new THREE.SphereGeometry(0.14, 20, 16)), mat("castAlu"));
    put(ownGeo(new THREE.CylinderGeometry(0.068, 0.085, 0.18, 18)), mat("darkCast"), [0.14, 0, 0], [0, 0, Math.PI / 2]);
    // Twin half-shaft axles + rubber CV boots
    put(ownGeo(new THREE.CylinderGeometry(0.022, 0.022, 1.18, 14)), mat("forgedSteel"), [0, 0, 0], [Math.PI / 2, 0, 0]);
    for (const s of [-1, 1]) {
      put(ownGeo(new THREE.CylinderGeometry(0.048, 0.03, 0.1, 14)), mat("rubber"), [0, 0, s * 0.24], [Math.PI / 2, 0, 0]);
      put(ownGeo(new THREE.CylinderGeometry(0.03, 0.048, 0.1, 14)), mat("rubber"), [0, 0, s * 0.52], [Math.PI / 2, 0, 0]);
    }
  });

  // =========================================================================
  // 35. STEERING RACK & EPS MOTOR
  // =========================================================================
  register("steering_rack", (_g, mat, put) => {
    put(ownGeo(new THREE.CylinderGeometry(0.028, 0.028, 0.86, 18)), mat("machinedAlu"), [0, 0, 0], [Math.PI / 2, 0, 0]);
    // Tie rods & rubber accordion boots
    put(ownGeo(new THREE.CylinderGeometry(0.012, 0.012, 1.38, 12)), mat("forgedSteel"), [0, 0, 0], [Math.PI / 2, 0, 0]);
    for (const s of [-1, 1]) {
      put(ownGeo(new THREE.CylinderGeometry(0.036, 0.022, 0.16, 14)), mat("rubber"), [0, 0, s * 0.48], [Math.PI / 2, 0, 0]);
      put(ownGeo(new THREE.SphereGeometry(0.022, 12, 10)), mat("steel"), [0, 0, s * 0.7]);
    }
    // Electric Power Steering (EPS) motor & pinion shaft
    put(ownGeo(new THREE.CylinderGeometry(0.052, 0.052, 0.17, 18)), mat("darkCast"), [0.055, 0.02, 0.16], [Math.PI / 2, 0, 0]);
    put(ownGeo(new THREE.CylinderGeometry(0.024, 0.024, 0.14, 14)), mat("castAlu"), [-0.04, 0.075, -0.26], [0, 0, 0.45]);
  });

  // =========================================================================
  // 36. FRONT SWAY BAR & END LINKS
  // =========================================================================
  register("sway_bar", (_g, mat, put) => {
    put(
      finTube(
        [
          [-0.14, 0, -0.62],
          [0.04, 0, -0.54],
          [0.08, 0, -0.22],
          [0.08, 0, 0.22],
          [0.04, 0, 0.54],
          [-0.14, 0, 0.62],
        ],
        0.015,
        28,
        10,
      ),
      mat("blueSilicone"),
    );
    for (const s of [-1, 1]) {
      put(ownGeo(new THREE.BoxGeometry(0.04, 0.044, 0.05)), mat("rubber"), [0.08, 0, s * 0.28]);
      put(ownGeo(new THREE.CylinderGeometry(0.008, 0.008, 0.14, 10)), mat("machinedAlu"), [-0.14, 0.07, s * 0.62]);
    }
  });

  // =========================================================================
  // 37. ABS / ESP HYDRAULIC MODULE
  // =========================================================================
  register("abs_module", (_g, mat, put) => {
    put(ownGeo(new THREE.BoxGeometry(0.11, 0.095, 0.095)), mat("machinedAlu"));
    put(ownGeo(new THREE.CylinderGeometry(0.044, 0.044, 0.075, 16)), mat("darkCast"), [-0.085, 0, 0], [0, 0, Math.PI / 2]);
    put(ownGeo(new THREE.BoxGeometry(0.04, 0.095, 0.095)), mat("polymer"), [0.072, 0, 0]);
    for (let i = 0; i < 4; i++) {
      put(ownGeo(new THREE.CylinderGeometry(0.006, 0.006, 0.07, 8)), mat("brass"), [-0.03 + i * 0.02, 0.075, 0]);
    }
  });

  // =========================================================================
  // 38. VACUUM BRAKE BOOSTER & MASTER CYLINDER
  // =========================================================================
  register("brake_booster", (_g, mat, put) => {
    put(ownGeo(new THREE.CylinderGeometry(0.11, 0.11, 0.08, 24)), mat("darkCast"), [0, 0, 0], [0, 0, Math.PI / 2]);
    put(ownGeo(new THREE.CylinderGeometry(0.028, 0.032, 0.15, 16)), mat("castAlu"), [0.11, 0, 0], [0, 0, Math.PI / 2]);
    put(ownGeo(new THREE.BoxGeometry(0.11, 0.065, 0.065)), mat("fluid"), [0.11, 0.068, 0]);
    put(ownGeo(new THREE.CylinderGeometry(0.022, 0.022, 0.018, 14)), mat("amberGold"), [0.11, 0.106, 0]);
  });

  // =========================================================================
  // 39–42. 4× HELICAL COILOVER SUSPENSION STRUTS & CONTROL ARMS
  // =========================================================================
  const springGeo = ownGeo(new THREE.TubeGeometry(new HelicalSpringCurve(0.056, 0.25, 6.5), 84, 0.0095, 8, false));
  const corners: [PartId, number][] = [
    ["suspension_fl", -1],
    ["suspension_fr", 1],
    ["suspension_rl", -1],
    ["suspension_rr", 1],
  ];
  for (const [id, zSign] of corners) {
    register(id, (_g, mat, put) => {
      put(ownGeo(new THREE.CylinderGeometry(0.024, 0.024, 0.42, 16)), mat("amberGold"), [0, -0.02, 0]);
      put(ownGeo(new THREE.CylinderGeometry(0.014, 0.014, 0.18, 12)), mat("stainless"), [0, 0.15, 0]);
      put(springGeo, mat("redAnodized"), [0, 0.04, 0]);
      // Top camber mount plate & lower forged wishbone control arm
      put(ownGeo(new THREE.CylinderGeometry(0.072, 0.072, 0.022, 18)), mat("darkCast"), [0, 0.22, 0]);
      put(ownGeo(new THREE.BoxGeometry(0.24, 0.026, 0.14)), mat("castAlu"), [0, -0.22, -zSign * 0.06]);
    });
  }

  // =========================================================================
  // 43. CATALYTIC CONVERTER, DOWNPIPE & RESONATOR
  // =========================================================================
  register("catalyst", (_g, mat, put) => {
    put(ownGeo(new THREE.CylinderGeometry(0.074, 0.074, 0.44, 22)), mat("stainless"), [0.22, 0, 0], [0, 0, Math.PI / 2]);
    put(ownGeo(new THREE.CylinderGeometry(0.058, 0.058, 0.36, 18)), mat("stainless"), [-0.42, 0, 0], [0, 0, Math.PI / 2]);
    put(finTube([[0.76, 0.18, -0.04], [0.56, 0.04, 0], [0.44, 0, 0]], 0.028, 16, 10), mat("bronze"));
    put(ownGeo(new THREE.CylinderGeometry(0.03, 0.03, 0.34, 14)), mat("stainless"), [-0.1, 0, 0], [0, 0, Math.PI / 2]);
    put(ownGeo(new THREE.CylinderGeometry(0.03, 0.03, 0.42, 14)), mat("stainless"), [-0.8, 0, 0], [0, 0, Math.PI / 2]);
  });

  // =========================================================================
  // 44. SADDLE FUEL TANK & MOUNTING STRAPS
  // =========================================================================
  register("fuel_tank", (_g, mat, put) => {
    put(ownGeo(new THREE.BoxGeometry(0.56, 0.20, 0.88)), mat("polymer"));
    put(ownGeo(new THREE.BoxGeometry(0.58, 0.022, 0.90)), mat("darkCast"), [0, 0, 0]);
    for (const z of [-0.24, 0.24]) {
      put(ownGeo(new THREE.BoxGeometry(0.59, 0.215, 0.035)), mat("steel"), [0, 0, z]);
    }
    put(ownGeo(new THREE.CylinderGeometry(0.024, 0.024, 0.22, 12)), mat("rubber"), [-0.16, 0.14, 0.42], [0.5, 0, 0]);
  });

  // =========================================================================
  // 45. IN-TANK FUEL PUMP MODULE & FLOAT SENDER
  // =========================================================================
  register("fuel_pump", (_g, mat, put) => {
    put(ownGeo(new THREE.CylinderGeometry(0.072, 0.072, 0.02, 20)), mat("machinedAlu"), [0, 0.09, 0]);
    put(ownGeo(new THREE.CylinderGeometry(0.054, 0.058, 0.16, 18)), mat("ceramic"), [0, 0, 0]);
    put(ownGeo(new THREE.CylinderGeometry(0.026, 0.026, 0.11, 14)), mat("steel"), [0, 0.01, 0]);
    // Fuel level sender arm & float
    put(finTube([[0.05, 0.02, 0], [0.11, -0.02, 0.04], [0.15, -0.05, 0.06]], 0.005, 10, 6), mat("stainless"));
    put(ownGeo(new THREE.BoxGeometry(0.044, 0.034, 0.03)), mat("amberGold"), [0.16, -0.055, 0.065]);
  });

  // =========================================================================
  // 46. FULL-EV 800V SKATEBOARD TRACTION BATTERY PACK (10 prismatic modules + BMS)
  // =========================================================================
  register("hv_battery", (_g, mat, put) => {
    // Structural cast-aluminum lower armor tray & extruded side impact rails
    put(ownGeo(new THREE.BoxGeometry(2.14, 0.045, 1.24)), mat("castAlu"), [0, -0.042, 0]);
    for (const s of [-1, 1]) {
      put(ownGeo(new THREE.BoxGeometry(2.18, 0.11, 0.065)), mat("machinedAlu"), [0, 0, s * 0.63]);
      for (let i = -4; i <= 4; i++) {
        put(boltGeo, mat("stainless"), [i * 0.24, 0.06, s * 0.63]);
      }
    }
    // 10 prismatic cell modules (2 banks × 5) + brushed copper/alu busbar bridges
    const modGeo = ownGeo(new THREE.BoxGeometry(0.35, 0.088, 0.50));
    const busGeo = ownGeo(new THREE.BoxGeometry(0.32, 0.012, 0.028));
    for (let col = 0; col < 5; col++) {
      const x = -0.78 + col * 0.39;
      for (const z of [-0.28, 0.28]) {
        put(modGeo, mat("evCobalt"), [x, 0.018, z]);
        put(busGeo, mat("copper"), [x, 0.066, z - 0.16]);
        put(busGeo, mat("machinedAlu"), [x, 0.066, z + 0.16]);
      }
    }
    // Central spine busbar + front BMS controller + orange HV junction & coolant manifold
    put(ownGeo(new THREE.BoxGeometry(1.96, 0.036, 0.052)), mat("darkCast"), [0, 0.03, 0]);
    put(ownGeo(new THREE.BoxGeometry(0.24, 0.055, 0.34)), mat("polymer"), [1.04, 0.04, 0]);
    put(ownGeo(new THREE.BoxGeometry(0.11, 0.036, 0.16)), mat("hvOrange"), [1.06, 0.075, -0.06]);
    put(ownGeo(new THREE.CylinderGeometry(0.016, 0.016, 0.09, 12)), mat("blueSilicone"), [1.16, 0.02, 0.12], [0, 0, Math.PI / 2]);
    put(ownGeo(new THREE.CylinderGeometry(0.016, 0.016, 0.09, 12)), mat("blueSilicone"), [1.16, 0.02, 0.19], [0, 0, Math.PI / 2]);
  });

  // =========================================================================
  // 47. HYBRID HIGH-VOLTAGE BATTERY PACK (HEV rear pack + cooling blower + orange disconnect)
  // =========================================================================
  register("hybrid_battery", (_g, mat, put) => {
    put(ownGeo(new THREE.BoxGeometry(0.42, 0.16, 0.68)), mat("darkCast"));
    put(ownGeo(new THREE.BoxGeometry(0.44, 0.024, 0.70)), mat("machinedAlu"), [0, 0.088, 0]);
    // 6 cell module ribs
    for (let i = 0; i < 6; i++) {
      put(ownGeo(new THREE.BoxGeometry(0.36, 0.022, 0.075)), mat("evCobalt"), [0, 0.105, -0.25 + i * 0.10]);
    }
    // Bright orange safety service disconnect plug + HV output cable stub + cooling blower
    put(ownGeo(new THREE.BoxGeometry(0.085, 0.06, 0.095)), mat("hvOrange"), [0.22, 0.03, -0.18]);
    put(ownGeo(new THREE.CylinderGeometry(0.068, 0.068, 0.07, 18)), mat("polymer"), [-0.04, 0.02, 0.38], [Math.PI / 2, 0, 0]);
    put(ownGeo(new THREE.CylinderGeometry(0.018, 0.018, 0.12, 12)), mat("hvOrange"), [0.26, -0.02, 0.12], [0, 0, Math.PI / 2]);
  });

  // =========================================================================
  // 48. FRONT ELECTRIC TRACTION MOTOR (finned PMSM stator + copper windings + gearbox)
  // =========================================================================
  register("electric_motor_front", (_g, mat, put) => {
    // Cylindrical finned cast-aluminum stator barrel
    put(ownGeo(new THREE.CylinderGeometry(0.135, 0.135, 0.34, 24)), mat("castAlu"), [0, 0, 0], [Math.PI / 2, 0, 0]);
    for (let i = -4; i <= 4; i++) {
      put(ownGeo(new THREE.TorusGeometry(0.14, 0.008, 8, 24)), mat("machinedAlu"), [0, 0, i * 0.036]);
    }
    // Visible copper stator end-winding ring + bolted single-speed helical gearbox
    put(ownGeo(new THREE.TorusGeometry(0.108, 0.022, 10, 24)), mat("copper"), [0, 0, -0.175]);
    put(ownGeo(new THREE.CylinderGeometry(0.115, 0.13, 0.16, 22)), mat("darkCast"), [0.06, -0.02, 0.22], [Math.PI / 2, 0, 0]);
    // Safety-orange 3-phase HV terminal block on top
    put(ownGeo(new THREE.BoxGeometry(0.12, 0.045, 0.14)), mat("hvOrange"), [0, 0.15, -0.02]);
    // Twin axle output stubs
    put(ownGeo(new THREE.CylinderGeometry(0.026, 0.026, 0.62, 14)), mat("forgedSteel"), [0.06, -0.02, 0.06], [Math.PI / 2, 0, 0]);
  });

  // =========================================================================
  // 49. REAR ELECTRIC DRIVE UNIT (e-Axle traction motor + orange HV junction + CV axles)
  // =========================================================================
  register("electric_motor_rear", (_g, mat, put) => {
    put(ownGeo(new THREE.CylinderGeometry(0.13, 0.13, 0.32, 24)), mat("castAlu"), [0.04, 0.02, 0], [Math.PI / 2, 0, 0]);
    for (let i = -3; i <= 3; i++) {
      put(ownGeo(new THREE.TorusGeometry(0.135, 0.008, 8, 24)), mat("machinedAlu"), [0.04, 0.02, i * 0.042]);
    }
    put(ownGeo(new THREE.SphereGeometry(0.125, 18, 14)), mat("darkCast"), [-0.04, -0.01, 0]);
    put(ownGeo(new THREE.BoxGeometry(0.14, 0.055, 0.16)), mat("hvOrange"), [0.04, 0.155, 0]);
    // Twin steel half-shafts + 4 CV rubber boots
    put(ownGeo(new THREE.CylinderGeometry(0.022, 0.022, 1.20, 14)), mat("forgedSteel"), [-0.04, -0.01, 0], [Math.PI / 2, 0, 0]);
    for (const s of [-1, 1]) {
      put(ownGeo(new THREE.CylinderGeometry(0.048, 0.03, 0.1, 14)), mat("rubber"), [-0.04, -0.01, s * 0.25], [Math.PI / 2, 0, 0]);
      put(ownGeo(new THREE.CylinderGeometry(0.03, 0.048, 0.1, 14)), mat("rubber"), [-0.04, -0.01, s * 0.53], [Math.PI / 2, 0, 0]);
    }
  });

  // =========================================================================
  // 50. POWER INVERTER & DC-DC CONVERTER (finned heatsink + orange 3-phase HV pigtails)
  // =========================================================================
  register("inverter", (_g, mat, put) => {
    put(ownGeo(new THREE.BoxGeometry(0.34, 0.085, 0.26)), mat("machinedAlu"));
    for (let i = -5; i <= 5; i++) {
      put(ownGeo(new THREE.BoxGeometry(0.32, 0.016, 0.01)), mat("steel"), [0, 0.05, i * 0.022]);
    }
    // HV warning plate & 3-phase safety-orange curved HV cables
    put(ownGeo(new THREE.BoxGeometry(0.12, 0.012, 0.09)), mat("hvOrange"), [0.06, 0.058, 0]);
    for (const z of [-0.065, 0, 0.065]) {
      put(
        finTube(
          [
            [-0.17, 0, z],
            [-0.24, -0.02, z],
            [-0.26, -0.09, z * 0.9],
          ],
          0.013,
          14,
          8,
        ),
        mat("hvOrange"),
      );
    }
    put(ownGeo(new THREE.CylinderGeometry(0.014, 0.014, 0.07, 12)), mat("blueSilicone"), [0.19, -0.01, 0.07], [0, 0, Math.PI / 2]);
    put(ownGeo(new THREE.CylinderGeometry(0.014, 0.014, 0.07, 12)), mat("blueSilicone"), [0.19, -0.01, -0.07], [0, 0, Math.PI / 2]);
  });

  // =========================================================================
  // 51. ON-BOARD CHARGER (OBC) & CCS2 CHARGING PORT
  // =========================================================================
  register("onboard_charger", (_g, mat, put) => {
    put(ownGeo(new THREE.BoxGeometry(0.28, 0.08, 0.22)), mat("castAlu"));
    for (let i = -4; i <= 4; i++) {
      put(ownGeo(new THREE.BoxGeometry(0.26, 0.012, 0.009)), mat("machinedAlu"), [0, 0.046, i * 0.022]);
    }
    // Curved orange HV charge umbilical -> CCS2 inlet housing
    put(finTube([[0.12, 0, 0.06], [0.18, 0.02, 0.16], [0.16, 0.02, 0.26]], 0.014, 14, 8), mat("hvOrange"));
    put(ownGeo(new THREE.BoxGeometry(0.09, 0.13, 0.06)), mat("polymer"), [0.16, 0.02, 0.30]);
    put(ownGeo(new THREE.TorusGeometry(0.028, 0.006, 8, 18)), mat("hvOrange"), [0.16, 0.046, 0.332]);
    put(ownGeo(new THREE.BoxGeometry(0.052, 0.032, 0.012)), mat("copper"), [0.16, -0.015, 0.332]);
  });

  // =========================================================================
  // 52. EV HEAT PUMP & BATTERY THERMAL CHILLER (Octovalve + electric scroll)
  // =========================================================================
  register("heat_pump", (_g, mat, put) => {
    // Electric scroll compressor + stacked plate chiller
    put(ownGeo(new THREE.CylinderGeometry(0.068, 0.068, 0.16, 20)), mat("castAlu"), [0, 0, 0], [0, 0, Math.PI / 2]);
    put(ownGeo(new THREE.BoxGeometry(0.14, 0.10, 0.08)), mat("stainless"), [0.02, 0.09, 0.04]);
    // Octovalve 8-port thermal distribution drum + actuator motor
    put(ownGeo(new THREE.CylinderGeometry(0.046, 0.046, 0.09, 18)), mat("polymer"), [-0.12, 0.04, -0.03]);
    put(ownGeo(new THREE.CylinderGeometry(0.028, 0.028, 0.032, 16)), mat("amberGold"), [-0.12, 0.10, -0.03]);
    put(finTube([[-0.12, 0.04, 0.01], [-0.04, 0.08, 0.04], [0.04, 0.09, 0.04]], 0.013, 12, 8), mat("blueSilicone"));
    put(finTube([[0.08, 0, 0], [0.14, 0.02, -0.05], [0.14, 0.08, -0.08]], 0.013, 12, 8), mat("blueSilicone"));
  });

  // =========================================================================
  // 53. HIGH-VOLTAGE SAFETY-ORANGE BUS CABLES (400V/800V) & BDU CONTACTOR BOX
  // =========================================================================
  register("hv_cables", (_g, mat, put) => {
    // Battery Disconnect Unit (BDU) contactor junction box
    put(ownGeo(new THREE.BoxGeometry(0.24, 0.085, 0.16)), mat("darkCast"));
    put(ownGeo(new THREE.BoxGeometry(0.20, 0.014, 0.12)), mat("hvOrange"), [0, 0.048, 0]);
    // Twin thick safety-orange HV feeder cables extending front & rear
    for (const z of [-0.034, 0.034]) {
      put(
        finTube(
          [
            [0.95, 0.08, z * 1.4],
            [0.48, 0.02, z],
            [0.12, 0, z],
            [-0.12, 0, z],
            [-0.58, -0.02, z],
            [-1.18, 0.02, z * 1.3],
          ],
          0.015,
          32,
          10,
        ),
        mat("hvOrange"),
      );
    }
  });

  // =========================================================================
  // 54. STRUCTURAL 3D CAD SPACEFRAME CHASSIS, FRONT/REAR SUBFRAMES & DIFFUSER
  // Replaces the flat textured paper floor sheet with real volumetric engineering!
  // =========================================================================
  register("chassis", (_g, mat, put) => {
    const [fx, rx] = footprint.axles;
    const halfW = Math.min(0.76, footprint.track - 0.04);
    const railZ = halfW * 0.66;

    // 1. Twin full-length longitudinal high-strength frame rails (longerons)
    for (const s of [-1, 1]) {
      put(ownGeo(new THREE.BoxGeometry(3.86, 0.075, 0.085)), mat("forgedSteel"), [0, 0.01, s * railZ]);
      put(ownGeo(new THREE.BoxGeometry(3.72, 0.016, 0.052)), mat("machinedAlu"), [0, 0.054, s * railZ]);
      // Outer structural rocker sill box beams + machined jacking pads
      put(ownGeo(new THREE.BoxGeometry(2.16, 0.082, 0.095)), mat("darkCast"), [0, 0.02, s * halfW]);
      put(ownGeo(new THREE.BoxGeometry(2.08, 0.014, 0.06)), mat("steel"), [0, 0.066, s * halfW]);
      for (const jx of [-0.88, 0.88]) {
        put(ownGeo(new THREE.BoxGeometry(0.11, 0.022, 0.08)), mat("machinedAlu"), [jx, -0.032, s * halfW]);
      }
    }

    // 2. 4 transverse structural floor crossmembers + central spine tunnel + clean undertray panels
    for (const cx of [-0.82, -0.28, 0.28, 0.82]) {
      put(ownGeo(new THREE.BoxGeometry(0.085, 0.062, halfW * 2 - 0.06)), mat("steel"), [cx, 0.012, 0]);
      put(ownGeo(new THREE.BoxGeometry(0.048, 0.014, halfW * 2 - 0.12)), mat("machinedAlu"), [cx, 0.048, 0]);
    }
    put(ownGeo(new THREE.BoxGeometry(2.24, 0.07, 0.22)), mat("darkCast"), [0, 0.03, 0]);
    put(ownGeo(new THREE.BoxGeometry(2.16, 0.018, halfW * 1.92)), mat("carbon"), [0, -0.022, 0]);

    // 3. Front hydroformed cast-aluminum engine/motor subframe cradle + front crash beam & crush cans
    put(ownGeo(new THREE.BoxGeometry(0.76, 0.065, 0.11)), mat("castAlu"), [fx - 0.04, 0.02, -railZ * 0.92]);
    put(ownGeo(new THREE.BoxGeometry(0.76, 0.065, 0.11)), mat("castAlu"), [fx - 0.04, 0.02, railZ * 0.92]);
    put(ownGeo(new THREE.BoxGeometry(0.11, 0.065, railZ * 2.02)), mat("castAlu"), [fx + 0.30, 0.02, 0]);
    put(ownGeo(new THREE.BoxGeometry(0.11, 0.065, railZ * 2.02)), mat("castAlu"), [fx - 0.38, 0.02, 0]);
    // Ventilated front aluminum skid plate
    put(ownGeo(new THREE.BoxGeometry(0.62, 0.016, railZ * 1.65)), mat("machinedAlu"), [fx - 0.02, -0.025, 0]);
    // Front extruded aluminum crash bumper reinforcement beam & twin crush cans
    put(ownGeo(new THREE.BoxGeometry(0.085, 0.095, halfW * 1.82)), mat("machinedAlu"), [fx + 0.64, 0.06, 0]);
    for (const s of [-1, 1]) {
      put(ownGeo(new THREE.BoxGeometry(0.24, 0.072, 0.082)), mat("amberGold"), [fx + 0.48, 0.04, s * railZ]);
    }

    // 4. Rear multi-link cast-aluminum subframe cradle + rear crash beam
    put(ownGeo(new THREE.BoxGeometry(0.72, 0.065, 0.11)), mat("castAlu"), [rx + 0.04, 0.02, -railZ * 0.92]);
    put(ownGeo(new THREE.BoxGeometry(0.72, 0.065, 0.11)), mat("castAlu"), [rx + 0.04, 0.02, railZ * 0.92]);
    put(ownGeo(new THREE.BoxGeometry(0.11, 0.065, railZ * 2.02)), mat("castAlu"), [rx - 0.30, 0.02, 0]);
    put(ownGeo(new THREE.BoxGeometry(0.11, 0.065, railZ * 2.02)), mat("castAlu"), [rx + 0.36, 0.02, 0]);
    put(ownGeo(new THREE.BoxGeometry(0.075, 0.085, halfW * 1.76)), mat("machinedAlu"), [rx - 0.60, 0.06, 0]);

    // 5. Rear carbon aerodynamic underbody diffuser tray with 5 vertical strakes
    put(ownGeo(new THREE.BoxGeometry(0.46, 0.018, halfW * 1.66)), mat("carbon"), [rx - 0.44, -0.025, 0], [0, 0, -0.08]);
    for (let i = -2; i <= 2; i++) {
      put(ownGeo(new THREE.BoxGeometry(0.44, 0.055, 0.014)), mat("darkCast"), [rx - 0.44, -0.048, i * 0.24], [0, 0, -0.08]);
    }
  });

  // =========================================================================
  // 55. A/C CONDENSER & RECEIVER-DRIER (micro-channel core in front of radiator)
  // =========================================================================
  register("ac_condenser", (_g, mat, put) => {
    put(ownGeo(new THREE.BoxGeometry(0.026, 0.36, 0.78)), mat("machinedAlu"));
    for (let i = -6; i <= 6; i++) {
      put(ownGeo(new THREE.BoxGeometry(0.03, 0.005, 0.76)), mat("stainless"), [0, i * 0.026, 0]);
    }
    // Receiver-drier aluminum cylinder on right tank + twin refrigerant fittings
    put(ownGeo(new THREE.CylinderGeometry(0.024, 0.024, 0.34, 16)), mat("castAlu"), [0, 0, 0.42]);
    put(ownGeo(new THREE.CylinderGeometry(0.012, 0.012, 0.06, 12)), mat("blueSilicone"), [-0.03, 0.12, 0.42], [0, 0, Math.PI / 2]);
    put(ownGeo(new THREE.CylinderGeometry(0.012, 0.012, 0.06, 12)), mat("blueSilicone"), [-0.03, -0.12, 0.42], [0, 0, Math.PI / 2]);
  });

  // =========================================================================
  // 56. ADAS FRONT MILLIMETER-WAVE RADAR & STEREO LANE CAMERA
  // =========================================================================
  register("adas_radar", (_g, mat, put) => {
    put(ownGeo(new THREE.BoxGeometry(0.055, 0.11, 0.14)), mat("polymer"));
    put(ownGeo(new THREE.BoxGeometry(0.012, 0.095, 0.125)), mat("carbon"), [0.032, 0, 0]);
    put(ownGeo(new THREE.TorusGeometry(0.036, 0.006, 8, 22)), mat("blueSilicone"), [0.04, 0, 0], [0, Math.PI / 2, 0]);
    // Mounting leveling bracket + wiring plug
    put(ownGeo(new THREE.BoxGeometry(0.04, 0.13, 0.17)), mat("forgedSteel"), [-0.035, 0, 0]);
    put(ownGeo(new THREE.BoxGeometry(0.035, 0.028, 0.035)), mat("amberGold"), [-0.055, -0.02, 0.05]);
  });

  // =========================================================================
  // 57. WHEEL HUB BEARING & FORGED STEERING KNUCKLE
  // =========================================================================
  register("wheel_bearings", (_g, mat, put) => {
    put(ownGeo(new THREE.CylinderGeometry(0.072, 0.072, 0.048, 24)), mat("machinedAlu"), [0, 0, 0], [Math.PI / 2, 0, 0]);
    put(ownGeo(new THREE.TorusGeometry(0.052, 0.012, 10, 22)), mat("forgedSteel"), [0, 0, -0.024]);
    // 5 wheel lug studs
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2;
      put(ownGeo(new THREE.CylinderGeometry(0.007, 0.007, 0.034, 8)), mat("stainless"), [Math.cos(a) * 0.046, Math.sin(a) * 0.046, -0.036], [Math.PI / 2, 0, 0]);
    }
    // Forged knuckle upright & ball-joint bosses
    put(ownGeo(new THREE.BoxGeometry(0.09, 0.24, 0.045)), mat("castAlu"), [0, 0.02, 0.045]);
    put(ownGeo(new THREE.CylinderGeometry(0.018, 0.018, 0.05, 12)), mat("amberGold"), [0, -0.12, 0.045]);
  });

  // =========================================================================
  // 58. AWD TRANSFER CASE / HALDEX COUPLING UNIT
  // =========================================================================
  register("transfer_case", (_g, mat, put) => {
    put(ownGeo(new THREE.CylinderGeometry(0.11, 0.13, 0.26, 20)), mat("castAlu"), [0, 0, 0], [0, 0, Math.PI / 2]);
    for (let i = -3; i <= 3; i++) {
      put(ownGeo(new THREE.TorusGeometry(0.122, 0.007, 8, 20)), mat("machinedAlu"), [i * 0.036, 0, 0], [0, Math.PI / 2, 0]);
    }
    // Haldex hydraulic pump motor + ECU cover
    put(ownGeo(new THREE.CylinderGeometry(0.042, 0.042, 0.11, 16)), mat("darkCast"), [0.02, -0.11, 0.06], [0, 0, Math.PI / 2]);
    put(ownGeo(new THREE.BoxGeometry(0.12, 0.08, 0.045)), mat("polymer"), [-0.02, 0.02, 0.12]);
  });

  // =========================================================================
  // 59. SRS AIRBAG CONTROL MODULE & INFLATOR CANISTERS
  // =========================================================================
  register("airbag_srs", (_g, mat, put) => {
    put(ownGeo(new THREE.BoxGeometry(0.16, 0.048, 0.14)), mat("machinedAlu"));
    put(ownGeo(new THREE.BoxGeometry(0.14, 0.014, 0.12)), mat("amberGold"), [0, 0.03, 0]);
    // Dual yellow-connector SRS inflator canisters
    put(ownGeo(new THREE.CylinderGeometry(0.024, 0.024, 0.22, 16)), mat("stainless"), [0.06, 0.08, -0.04], [0, 0, Math.PI / 2]);
    put(ownGeo(new THREE.CylinderGeometry(0.026, 0.026, 0.035, 14)), mat("amberGold"), [0.18, 0.08, -0.04], [0, 0, Math.PI / 2]);
    put(ownGeo(new THREE.BoxGeometry(0.045, 0.03, 0.055)), mat("amberGold"), [-0.095, 0, 0]);
  });

  // =========================================================================
  // 60. BRAKE HARDLINES & BRAIDED HYDRAULIC HOSES
  // =========================================================================
  register("brake_lines", (_g, mat, put) => {
    for (const z of [-0.024, 0.024]) {
      put(
        finTube(
          [
            [1.02, 0.12, z],
            [0.45, 0.01, z],
            [-0.25, 0, z],
            [-0.95, 0.04, z * 1.4],
          ],
          0.0085,
          26,
          8,
        ),
        mat("copper"),
      );
    }
    // Brass proportioning junction manifold + flexible rubber hose drops
    put(ownGeo(new THREE.BoxGeometry(0.08, 0.045, 0.08)), mat("brass"), [0.12, 0.01, 0]);
    put(finTube([[0.95, 0.1, 0.02], [1.08, 0.04, 0.16]], 0.01, 10, 8), mat("rubber"));
    put(finTube([[-0.9, 0.04, 0.03], [-1.05, 0.02, 0.18]], 0.01, 10, 8), mat("rubber"));
  });

  // =========================================================================
  // 61. CABIN HEATER CORE (copper/aluminum finned radiator + twin firewall pipes)
  // =========================================================================
  register("heater_core", (_g, mat, put) => {
    put(ownGeo(new THREE.BoxGeometry(0.065, 0.17, 0.22)), mat("copper"));
    for (let i = -3; i <= 3; i++) {
      put(ownGeo(new THREE.BoxGeometry(0.07, 0.008, 0.21)), mat("bronze"), [0, i * 0.023, 0]);
    }
    put(ownGeo(new THREE.BoxGeometry(0.075, 0.18, 0.03)), mat("castAlu"), [0, 0, -0.12]);
    put(ownGeo(new THREE.BoxGeometry(0.075, 0.18, 0.03)), mat("castAlu"), [0, 0, 0.12]);
    // Twin brass/aluminum firewall coolant pipes
    put(finTube([[0.03, 0.04, -0.12], [0.11, 0.04, -0.14], [0.16, 0.02, -0.14]], 0.012, 12, 8), mat("machinedAlu"));
    put(finTube([[0.03, -0.04, -0.12], [0.11, -0.04, -0.14], [0.16, -0.06, -0.14]], 0.012, 12, 8), mat("machinedAlu"));
  });

  // =========================================================================
  // 62. HVAC BLOWER MOTOR (squirrel-cage impeller + motor + finned resistor)
  // =========================================================================
  register("blower_motor", (_g, mat, put) => {
    // Squirrel-cage impeller drum with vertical blades
    put(ownGeo(new THREE.CylinderGeometry(0.088, 0.088, 0.02, 22)), mat("ceramic"), [0, 0.06, 0]);
    put(ownGeo(new THREE.CylinderGeometry(0.088, 0.088, 0.016, 22)), mat("ceramic"), [0, -0.02, 0]);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      put(ownGeo(new THREE.BoxGeometry(0.008, 0.08, 0.022)), mat("machinedAlu"), [Math.cos(a) * 0.078, 0.02, Math.sin(a) * 0.078], [0, -a, 0]);
    }
    // Lower electric drive motor & finned blower resistor ("hedgehog")
    put(ownGeo(new THREE.CylinderGeometry(0.058, 0.052, 0.095, 20)), mat("darkCast"), [0, -0.075, 0]);
    put(ownGeo(new THREE.BoxGeometry(0.055, 0.04, 0.055)), mat("machinedAlu"), [0.09, -0.06, 0.03]);
    put(ownGeo(new THREE.BoxGeometry(0.03, 0.024, 0.03)), mat("blueSilicone"), [0.125, -0.06, 0.03]);
  });

  // =========================================================================
  // 63. A/C EVAPORATOR CORE, TXV EXPANSION VALVE & CLIMATE BLEND ACTUATOR
  // =========================================================================
  register("ac_evaporator", (_g, mat, put) => {
    put(ownGeo(new THREE.BoxGeometry(0.08, 0.19, 0.24)), mat("machinedAlu"));
    for (let i = -4; i <= 4; i++) {
      put(ownGeo(new THREE.BoxGeometry(0.086, 0.007, 0.23)), mat("steel"), [0, i * 0.02, 0]);
    }
    // Brass TXV expansion valve block + twin cold A/C lines + climate blend-door servo
    put(ownGeo(new THREE.BoxGeometry(0.045, 0.055, 0.055)), mat("brass"), [0.07, 0.04, 0.09]);
    put(ownGeo(new THREE.CylinderGeometry(0.011, 0.011, 0.11, 10)), mat("blueSilicone"), [0.12, 0.055, 0.09], [0, 0, Math.PI / 2]);
    put(ownGeo(new THREE.CylinderGeometry(0.009, 0.009, 0.11, 10)), mat("stainless"), [0.12, 0.025, 0.09], [0, 0, Math.PI / 2]);
    put(ownGeo(new THREE.BoxGeometry(0.06, 0.065, 0.035)), mat("polymer"), [-0.01, -0.04, -0.145]);
  });

  // =========================================================================
  // 64. CABIN AIR FILTER (pleated charcoal / HEPA cartridge)
  // =========================================================================
  register("cabin_filter", (_g, mat, put) => {
    put(ownGeo(new THREE.BoxGeometry(0.22, 0.036, 0.20)), mat("polymer"));
    for (let i = -6; i <= 6; i++) {
      put(ownGeo(new THREE.BoxGeometry(0.012, 0.032, 0.185)), mat("ceramic"), [i * 0.015, 0.004, 0]);
    }
  });

  // =========================================================================
  // 65. ENGINE BAY FUSE & RELAY BOX (color-coded mini fuses + square relays)
  // =========================================================================
  register("fuse_box", (_g, mat, put) => {
    put(ownGeo(new THREE.BoxGeometry(0.24, 0.065, 0.17)), mat("polymer"));
    put(ownGeo(new THREE.BoxGeometry(0.22, 0.01, 0.15)), mat("darkCast"), [0, 0.034, 0]);
    // 4 square automotive relays
    for (let i = 0; i < 4; i++) {
      put(ownGeo(new THREE.BoxGeometry(0.036, 0.034, 0.036)), mat("carbon"), [-0.075 + i * 0.05, 0.052, -0.038]);
    }
    // Color-coded blade fuses (red 10A, blue 15A, amber 20A, orange 40A)
    const fuseColors: MatKey[] = ["redAnodized", "blueSilicone", "amberGold", "hvOrange", "redAnodized", "blueSilicone"];
    for (let i = 0; i < fuseColors.length; i++) {
      put(ownGeo(new THREE.BoxGeometry(0.018, 0.022, 0.012)), mat(fuseColors[i]), [-0.08 + i * 0.032, 0.048, 0.034]);
    }
    put(ownGeo(new THREE.CylinderGeometry(0.012, 0.012, 0.03, 12)), mat("copper"), [0.10, 0.048, 0.048]);
  });

  // =========================================================================
  // 66. BODY CONTROL MODULE (BCM / FRM — multi-pin comfort electronics)
  // =========================================================================
  register("bcm_module", (_g, mat, put) => {
    put(ownGeo(new THREE.BoxGeometry(0.18, 0.042, 0.14)), mat("darkCast"));
    put(ownGeo(new THREE.BoxGeometry(0.14, 0.008, 0.10)), mat("machinedAlu"), [0, 0.024, 0]);
    put(ownGeo(new THREE.BoxGeometry(0.038, 0.028, 0.038)), mat("blueSilicone"), [0.10, 0, -0.042]);
    put(ownGeo(new THREE.BoxGeometry(0.038, 0.028, 0.038)), mat("polymer"), [0.10, 0, 0]);
    put(ownGeo(new THREE.BoxGeometry(0.038, 0.028, 0.038)), mat("redAnodized"), [0.10, 0, 0.042]);
  });

  // =========================================================================
  // 67. MAIN WIRING HARNESS & CAN-BUS LOOM (branching conduit + 4 connectors)
  // =========================================================================
  register("wiring_harness", (_g, mat, put) => {
    // Primary braided corrugated trunk
    put(
      finTube(
        [
          [-0.22, -0.02, -0.26],
          [-0.08, 0.02, -0.08],
          [0.08, 0.03, 0.08],
          [0.24, -0.01, 0.24],
        ],
        0.018,
        24,
        10,
      ),
      mat("rubber"),
    );
    // Secondary branch looms with color-coded connectors
    put(finTube([[-0.08, 0.02, -0.08], [-0.18, 0.06, 0.06]], 0.011, 12, 8), mat("polymer"));
    put(finTube([[0.08, 0.03, 0.08], [0.20, 0.07, -0.06]], 0.011, 12, 8), mat("polymer"));
    put(ownGeo(new THREE.BoxGeometry(0.04, 0.028, 0.032)), mat("blueSilicone"), [-0.23, -0.02, -0.27]);
    put(ownGeo(new THREE.BoxGeometry(0.04, 0.028, 0.032)), mat("redAnodized"), [0.25, -0.01, 0.25]);
    put(ownGeo(new THREE.BoxGeometry(0.036, 0.026, 0.028)), mat("amberGold"), [-0.19, 0.06, 0.07]);
    put(ownGeo(new THREE.BoxGeometry(0.036, 0.026, 0.028)), mat("hvOrange"), [0.21, 0.07, -0.07]);
  });

  // =========================================================================
  // 68. OBD-II DIAGNOSTIC PORT & SECURITY GATEWAY (16-pin brass connector)
  // =========================================================================
  register("obd_gateway", (_g, mat, put) => {
    put(ownGeo(new THREE.BoxGeometry(0.11, 0.042, 0.085)), mat("polymer"));
    put(ownGeo(new THREE.BoxGeometry(0.026, 0.032, 0.068)), mat("darkCast"), [0.062, 0, 0]);
    // Visible twin rows of brass OBD-II diagnostic pins
    for (let i = 0; i < 6; i++) {
      put(ownGeo(new THREE.BoxGeometry(0.014, 0.005, 0.005)), mat("brass"), [0.078, 0.008, -0.022 + i * 0.0088]);
      put(ownGeo(new THREE.BoxGeometry(0.014, 0.005, 0.005)), mat("brass"), [0.078, -0.008, -0.022 + i * 0.0088]);
    }
    put(ownGeo(new THREE.BoxGeometry(0.05, 0.01, 0.05)), mat("blueSilicone"), [-0.01, 0.024, 0]);
  });

  return {
    root,
    groups,
    dispose() {
      for (const g of geos) g.dispose();
      for (const m of mats) m.dispose();
    },
  };
}

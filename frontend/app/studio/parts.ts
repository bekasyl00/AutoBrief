// Collision-free 85-part 3D catalog across 3 powertrains: ICE (ДВС), Hybrid (HEV), Electric (EV).
// Studio coordinates: +X forward (nose), +Y up, +Z right / -Z left.
// All explode offsets are spatially tiered so no parts clip or remain buried inside the body.

export type Powertrain = "ice" | "hybrid" | "ev";

export type PartGroup =
  | "engine_bay"
  | "drivetrain"
  | "suspension"
  | "brakes_wheels"
  | "exhaust_fuel"
  | "body_exterior"
  | "glass_lights"
  | "interior";

export type PartStatus = "ok" | "warn" | "critical";

export type PartId =
  // --- 30 ICE / Hybrid Engine Bay & Motor Modules (emerge fully outside the car!) ---
  | "valve_cover"
  | "ignition_coils"
  | "cylinder_head"
  | "head_gasket"
  | "engine"
  | "crankshaft"
  | "oil_pan"
  | "timing_chain"
  | "water_pump"
  | "thermostat"
  | "serpentine_belt"
  | "oil_filter"
  | "exhaust_manifold"
  | "turbo"
  | "boost_pipes"
  | "intercooler"
  | "egr_valve"
  | "o2_sensor"
  | "intake_manifold"
  | "throttle_body"
  | "air_filter"
  | "fuel_rail"
  | "radiator"
  | "cooling_fan"
  | "ac_compressor"
  | "alternator"
  | "starter"
  | "battery"
  | "ecu"
  | "engine_mounts"
  // --- 8 Electrified / Hybrid & Full-EV Powertrain Modules ---
  | "hv_battery"
  | "hybrid_battery"
  | "electric_motor_front"
  | "electric_motor_rear"
  | "inverter"
  | "onboard_charger"
  | "heat_pump"
  | "hv_cables"
  // --- 6 Additional Critical Mechanical, Cooling & Safety / ADAS Modules ---
  | "ac_condenser"
  | "adas_radar"
  | "wheel_bearings"
  | "transfer_case"
  | "airbag_srs"
  | "brake_lines"
  // --- 8 Electrical, Electronics & HVAC (Heater / A/C / Climate) Modules ---
  | "heater_core"
  | "blower_motor"
  | "ac_evaporator"
  | "cabin_filter"
  | "fuse_box"
  | "bcm_module"
  | "wiring_harness"
  | "obd_gateway"
  // --- 8 Drivetrain, Hydraulics & Steering Internals ---
  | "clutch_flywheel"
  | "transmission"
  | "driveshaft"
  | "rear_diff"
  | "steering_rack"
  | "abs_module"
  | "brake_booster"
  | "sway_bar"
  // --- 4 Helical Coilover Suspension Struts ---
  | "suspension_fl"
  | "suspension_fr"
  | "suspension_rl"
  | "suspension_rr"
  // --- 3 Exhaust & Fuel Internals ---
  | "catalyst"
  | "fuel_tank"
  | "fuel_pump"
  // --- 16 Wheels & Brakes 4x4 (from car.glb) ---
  | "caliper_fl"
  | "rotor_fl"
  | "wheel_fl"
  | "tyre_fl"
  | "caliper_fr"
  | "rotor_fr"
  | "wheel_fr"
  | "tyre_fr"
  | "caliper_rl"
  | "rotor_rl"
  | "wheel_rl"
  | "tyre_rl"
  | "caliper_rr"
  | "rotor_rr"
  | "wheel_rr"
  | "tyre_rr"
  // --- 15 Exterior, Glass, Lights, Cabin, Chassis, Exhaust (from car.glb) ---
  | "hood"
  | "boot"
  | "front_bumper"
  | "rear_bumper"
  | "door_left"
  | "door_right"
  | "mirror_left"
  | "mirror_right"
  | "glass"
  | "headlights"
  | "taillights"
  | "body_shell"
  | "chassis"
  | "exhaust"
  | "interior"
  | "steering_wheel";

export type LText = { ru: string; kk: string; en: string };

export type PartSpec = {
  id: PartId;
  group: PartGroup;
  internal?: boolean;
  /** Powertrains where this part exists; omitted means present on all 3 (ICE, Hybrid, EV). */
  powertrains?: Powertrain[];
  name: LText;
  /** Offset in studio coordinates (+X forward, +Y up, ±Z right/left) at full explode = 1. */
  explode: [number, number, number];
  /** Optional alternate explode offset when in full-EV skateboard layout. */
  evExplode?: [number, number, number];
  /** Stagger window [start, end] within explode progress 0..1. */
  stage: [number, number];
  /** Minimum explode factor so this part is unobstructed when camera focuses on it. */
  focusExplode: number;
  /** Camera spherical framing relative to part world center when focused. */
  cam: { az: number; el: number; r: number };
  defaultStatus: PartStatus;
  typicalIssues: LText;
  estimateHint: LText;
  symptomDraft: { ru: string; kk: string };
};

export const ICE_ONLY: Powertrain[] = ["ice"];
export const ICE_HYBRID: Powertrain[] = ["ice", "hybrid"];
export const HYBRID_ONLY: Powertrain[] = ["hybrid"];
export const EV_ONLY: Powertrain[] = ["ev"];
export const HYBRID_EV: Powertrain[] = ["hybrid", "ev"];

export function isPartInPowertrain(spec: PartSpec, pt: Powertrain): boolean {
  return !spec.powertrains || spec.powertrains.includes(pt);
}

export function getExplodeOffset(spec: PartSpec, pt: Powertrain): [number, number, number] {
  return pt === "ev" && spec.evExplode ? spec.evExplode : spec.explode;
}

const wheelParts = (
  corner: "fl" | "fr" | "rl" | "rr",
  front: boolean,
  zSign: 1 | -1,
  labelRu: string,
  labelKk: string,
  labelEn: string,
): PartSpec[] => {
  const az = zSign < 0 ? (front ? -56 : -124) : front ? 56 : 124;
  const xShift = front ? 0.24 : -0.26;
  return [
    {
      id: `caliper_${corner}` as PartId,
      group: "brakes_wheels",
      name: {
        ru: `Тормозной суппорт (${labelRu})`,
        kk: `Тежегіш суппорты (${labelKk})`,
        en: `Brake caliper (${labelEn})`,
      },
      explode: [xShift * 0.45, -0.06, zSign * 0.78],
      stage: [0.22, 0.72],
      focusExplode: 0.82,
      cam: { az, el: 14, r: 2.2 },
      defaultStatus: "ok",
      typicalIssues: {
        ru: "Заклинивание направляющих, неравномерный износ колодок, подтекание тормозной жидкости.",
        kk: "Бағыттағыштардың қысылуы, қалыптардың біркелкі тозбауы, тежегіш сұйықтығының ағуы.",
        en: "Seized guide pins, uneven pad wear, brake fluid seepage.",
      },
      estimateHint: {
        ru: "Пример: ремкомплект / замена 35 000–95 000 ₸",
        kk: "Мысал: жөндеу жинағы / ауыстыру 35 000–95 000 ₸",
        en: "Illustrative: rebuild / replace 35 000–95 000 ₸",
      },
      symptomDraft: {
        ru: `Тормозной суппорт (${labelRu}): подклинивание, перегрев или увод при торможении.`,
        kk: `Тежегіш суппорты (${labelKk}): тежеу кезінде қызу немесе қысылу.`,
      },
    },
    {
      id: `rotor_${corner}` as PartId,
      group: "brakes_wheels",
      name: {
        ru: `Тормозной диск (${labelRu})`,
        kk: `Тежегіш дискісі (${labelKk})`,
        en: `Brake rotor (${labelEn})`,
      },
      explode: [xShift * 0.6, -0.06, zSign * 1.18],
      stage: [0.18, 0.76],
      focusExplode: 0.78,
      cam: { az, el: 14, r: 2.3 },
      defaultStatus: front ? "warn" : "ok",
      typicalIssues: {
        ru: "Биение руля при торможении, критический износ толщины, перегрев и борозды.",
        kk: "Тежеу кезінде рульдің дірілдеуі, диск қалыңдығының тозуы, қызып кету.",
        en: "Steering vibration under braking, minimum thickness wear, heat scoring.",
      },
      estimateHint: {
        ru: "Пример: диски + колодки 65 000–180 000 ₸",
        kk: "Мысал: дискілер + қалыптар 65 000–180 000 ₸",
        en: "Illustrative: rotors + pads 65 000–180 000 ₸",
      },
      symptomDraft: {
        ru: `Тормозной диск (${labelRu}): биение или скрип при торможении. Прошу замерить толщину.`,
        kk: `Тежегіш дискісі (${labelKk}): тежеу кезінде діріл немесе сықырлау.`,
      },
    },
    {
      id: `wheel_${corner}` as PartId,
      group: "brakes_wheels",
      name: {
        ru: `Колёсный диск (${labelRu})`,
        kk: `Дөңгелек дискісі (${labelKk})`,
        en: `Alloy wheel (${labelEn})`,
      },
      explode: [xShift * 0.75, -0.06, zSign * 1.66],
      stage: [0.14, 0.8],
      focusExplode: 0.7,
      cam: { az, el: 12, r: 2.5 },
      defaultStatus: "ok",
      typicalIssues: {
        ru: "Дисбаланс, деформация обода после ямы, вибрация на 80–110 км/ч.",
        kk: "Дисбаланс, шұңқырдан кейінгі майысу, 80–110 км/сағ жылдамдықтағы діріл.",
        en: "Imbalance, bent rim after pothole impact, highway vibration.",
      },
      estimateHint: {
        ru: "Пример: балансировка / правка 10 000–45 000 ₸",
        kk: "Мысал: баланстау / түзету 10 000–45 000 ₸",
        en: "Illustrative: balancing / straightening 10 000–45 000 ₸",
      },
      symptomDraft: {
        ru: `Колёсный диск (${labelRu}): вибрация на скорости после удара.`,
        kk: `Дөңгелек дискісі (${labelKk}): жылдамдықта діріл байқалады.`,
      },
    },
    {
      id: `tyre_${corner}` as PartId,
      group: "brakes_wheels",
      name: {
        ru: `Шина (${labelRu})`,
        kk: `Шина (${labelKk})`,
        en: `Tyre (${labelEn})`,
      },
      explode: [xShift * 0.9, -0.06, zSign * 2.18],
      stage: [0.1, 0.82],
      focusExplode: 0.62,
      cam: { az, el: 12, r: 2.7 },
      defaultStatus: "ok",
      typicalIssues: {
        ru: "Неравномерный износ протектора (развал-схождение), грыжа боковины, прокол, гул.",
        kk: "Протектордың біркелкі тозбауы, бүйірлік ісік, тесілу, гуіл.",
        en: "Uneven tread wear (alignment), sidewall bulge, puncture, road hum.",
      },
      estimateHint: {
        ru: "Пример: развал / замена шины 15 000–110 000 ₸",
        kk: "Мысал: развал / шина ауыстыру 15 000–110 000 ₸",
        en: "Illustrative: alignment / tyre 15 000–110 000 ₸",
      },
      symptomDraft: {
        ru: `Шина (${labelRu}): неравномерный износ, прокол или гул при движении.`,
        kk: `Шина (${labelKk}): біркелкі тозбау немесе жүріс кезінде гуіл.`,
      },
    },
  ];
};

const suspensionPart = (
  corner: "fl" | "fr" | "rl" | "rr",
  front: boolean,
  zSign: 1 | -1,
  labelRu: string,
  labelKk: string,
  labelEn: string,
): PartSpec => ({
  id: `suspension_${corner}` as PartId,
  group: "suspension",
  internal: true,
  name: {
    ru: `Стойка и амортизатор (${labelRu})`,
    kk: `Тірек және амортизатор (${labelKk})`,
    en: `Coilover strut & shock (${labelEn})`,
  },
  explode: [front ? 0.14 : -0.24, 0.02, zSign * 0.42],
  stage: [0.24, 0.82],
  focusExplode: 0.85,
  cam: { az: zSign < 0 ? (front ? -52 : -128) : front ? 52 : 128, el: 18, r: 2.3 },
  defaultStatus: "ok",
  typicalIssues: {
    ru: "Стук на кочках, течь масла из амортизатора, просадка пружины, износ опорного подшипника и сайлентблоков.",
    kk: "Шұңқырларда тарсылдау, амортизатордан май ағуы, серіппенің отыруы, тірек подшипнигінің тозуы.",
    en: "Clunking over bumps, leaking damper oil, sagging spring, worn strut mount or bushings.",
  },
  estimateHint: {
    ru: "Пример: стойка + работа 75 000–190 000 ₸",
    kk: "Мысал: тірек + жұмыс 75 000–190 000 ₸",
    en: "Illustrative: strut + labor 75 000–190 000 ₸",
  },
  symptomDraft: {
    ru: `Подвеска (${labelRu}): стук на неровностях, раскачка кузова.`,
    kk: `Аспа (${labelKk}): кедір-бұдырда тарсылдау, шанақтың шайқалуы.`,
  },
});

export const PARTS: PartSpec[] = [
  // =========================================================================
  // 30 ENGINE BAY & MOTOR PARTS — emerge FULLY forward & upward into open air!
  // Core engine stack explodes vertically along X ≈ +0.72, Y from -0.40 to +1.28
  // =========================================================================
  {
    id: "valve_cover",
    group: "engine_bay",
    internal: true,
    powertrains: ICE_HYBRID,
    name: { ru: "Клапанная крышка и прокладка", kk: "Клапан қақпағы және төсемі", en: "Valve cover & gasket" },
    explode: [0.78, 1.12, 0],
    stage: [0.18, 0.72],
    focusExplode: 0.85,
    cam: { az: -32, el: 28, r: 2.3 },
    defaultStatus: "ok",
    typicalIssues: {
      ru: "Течь масла по периметру крышки, попадание масла в свечные колодцы, неисправность мембраны КВКГ (PCV).",
      kk: "Қақпақ жиегінен май ағуы, шам ұяларына май кіруі, PCV клапанының ақауы.",
      en: "Oil seepage around perimeter, oil in spark plug wells, failed PCV diaphragm.",
    },
    estimateHint: {
      ru: "Пример: прокладка / крышка 45 000–190 000 ₸",
      kk: "Мысал: төсем / қақпақ 45 000–190 000 ₸",
      en: "Illustrative: gasket / cover 45 000–190 000 ₸",
    },
    symptomDraft: {
      ru: "Клапанная крышка: течь масла сверху двигателя, запах горелого масла.",
      kk: "Клапан қақпағы: қозғалтқыштың үстінен май ағады, күйген май иісі бар.",
    },
  },
  {
    id: "ignition_coils",
    group: "engine_bay",
    internal: true,
    powertrains: ICE_HYBRID,
    name: { ru: "Катушки зажигания и свечи (×6)", kk: "Оталдыру катушкалары мен шамдар (×6)", en: "Ignition coils & spark plugs (×6)" },
    explode: [0.78, 0.86, 0],
    stage: [0.2, 0.74],
    focusExplode: 0.88,
    cam: { az: -28, el: 24, r: 2.1 },
    defaultStatus: "ok",
    typicalIssues: {
      ru: "Троение двигателя, пропуски зажигания (P0300–P0306), подёргивания под нагрузкой, мигающий Check Engine.",
      kk: "Қозғалтқыштың дірілдеуі, оталдыру үзілістері (P0300–P0306), жүктемеде жұлқыну.",
      en: "Engine misfire (P0300–P0306), hesitation under load, flashing Check Engine light.",
    },
    estimateHint: {
      ru: "Пример: свечи + катушка 35 000–120 000 ₸",
      kk: "Мысал: шамдар + катушка 35 000–120 000 ₸",
      en: "Illustrative: plugs + coil 35 000–120 000 ₸",
    },
    symptomDraft: {
      ru: "Зажигание: двигатель троит, фиксируются пропуски зажигания по цилиндрам.",
      kk: "Оталдыру: қозғалтқыш дірілдейді, цилиндрлерде оталдыру үзілісі бар.",
    },
  },
  {
    id: "cylinder_head",
    group: "engine_bay",
    internal: true,
    powertrains: ICE_HYBRID,
    name: { ru: "ГБЦ (головка блока цилиндров и распредвалы)", kk: "ГБЦ (цилиндрлер блогының басы)", en: "Cylinder head & camshafts (DOHC)" },
    explode: [0.78, 0.56, 0],
    stage: [0.22, 0.78],
    focusExplode: 0.9,
    cam: { az: -34, el: 22, r: 2.4 },
    defaultStatus: "ok",
    typicalIssues: {
      ru: "Стук гидрокомпенсаторов, износ маслосъёмных колпачков (сизый дым), сбой фазорегуляторов VANOS/VVT, перегрев плоскости.",
      kk: "Гидрокомпенсатор тарсылы, май қырғыш қалпақшалардың тозуы, VVT/VANOS қатесі.",
      en: "Lifter tick, worn valve stem seals (blue smoke), VANOS/VVT cam phaser faults, warped head.",
    },
    estimateHint: {
      ru: "Пример: ремонт ГБЦ / колпачки 180 000–550 000 ₸",
      kk: "Мысал: ГБЦ жөндеу 180 000–550 000 ₸",
      en: "Illustrative: head service 180 000–550 000 ₸",
    },
    symptomDraft: {
      ru: "ГБЦ / газораспределение: цокот сверху мотора, дымность или ошибки по фазам распредвала.",
      kk: "ГБЦ: қозғалтқыш үстінен тықыл немесе фаза қателері байқалады.",
    },
  },
  {
    id: "head_gasket",
    group: "engine_bay",
    internal: true,
    powertrains: ICE_HYBRID,
    name: { ru: "Прокладка ГБЦ (MLS)", kk: "ГБЦ төсемі (MLS)", en: "Multi-layer steel head gasket" },
    explode: [0.78, 0.36, 0],
    stage: [0.24, 0.8],
    focusExplode: 0.92,
    cam: { az: -30, el: 20, r: 2.2 },
    defaultStatus: "ok",
    typicalIssues: {
      ru: "Белый густой дым из выхлопа, эмульсия на крышке масла, пузыри газа в расширительном бачке, уход антифриза без видимых течей.",
      kk: "Ақ қою түтін, майда эмульсия, антифриз багында көпіршіктер, антифриздің жоғалуы.",
      en: "White exhaust smoke, milky oil emulsion, exhaust gas in coolant tank, unexplained coolant loss.",
    },
    estimateHint: {
      ru: "Пример: замена прокладки + шлифовка 220 000–480 000 ₸",
      kk: "Мысал: төсем ауыстыру 220 000–480 000 ₸",
      en: "Illustrative: head gasket + resurfacing 220 000–480 000 ₸",
    },
    symptomDraft: {
      ru: "Прокладка ГБЦ: белый дым, эмульсия в масле или газы в системе охлаждения.",
      kk: "ГБЦ төсемі: ақ түтін, майда эмульсия немесе салқындату жүйесінде газ бар.",
    },
  },
  {
    id: "engine",
    group: "engine_bay",
    internal: true,
    powertrains: ICE_HYBRID,
    name: { ru: "Блок цилиндров и поршневая (ДВС)", kk: "Цилиндрлер блогы және поршеньдер (ІЖҚ)", en: "Engine block & pistons" },
    explode: [0.78, 0.14, 0],
    stage: [0.24, 0.8],
    focusExplode: 0.88,
    cam: { az: -36, el: 18, r: 2.6 },
    defaultStatus: "warn",
    typicalIssues: {
      ru: "Низкая компрессия, задиры стенок цилиндров, повышенный расход масла (масложор), стук поршневых пальцев.",
      kk: "Төмен компрессия, цилиндр қабырғасындағы сызаттар, май шығынының артуы.",
      en: "Low compression, cylinder bore scoring, high oil consumption, piston slap.",
    },
    estimateHint: {
      ru: "Пример: эндоскопия / капремонт 30 000–1 500 000 ₸",
      kk: "Мысал: эндоскопия / күрделі жөндеу 30 000–1 500 000 ₸",
      en: "Illustrative: borescope / rebuild 30 000–1 500 000 ₸",
    },
    symptomDraft: {
      ru: "Двигатель (блок / поршневая): повышенный расход масла, стук или потеря компрессии.",
      kk: "Қозғалтқыш блогы: май шығыны артты, тарсыл немесе компрессия төмен.",
    },
  },
  {
    id: "crankshaft",
    group: "engine_bay",
    internal: true,
    powertrains: ICE_HYBRID,
    name: { ru: "Коленвал и шатунные вкладыши", kk: "Иінді білік және төсемдер", en: "Crankshaft & main bearings" },
    explode: [0.78, -0.14, 0],
    stage: [0.26, 0.84],
    focusExplode: 0.94,
    cam: { az: -34, el: 10, r: 2.3 },
    defaultStatus: "ok",
    typicalIssues: {
      ru: "Глухой металлический стук снизу мотора под нагрузкой, падение давления масла, течь сальника коленвала.",
      kk: "Жүктемеде қозғалтқыш астынан металл тарсылы, май қысымының түсуі, сальник ағуы.",
      en: "Deep bottom-end rod knock under load, low oil pressure warning, rear/front main seal leak.",
    },
    estimateHint: {
      ru: "Пример: вкладыши / сальник 120 000–650 000 ₸",
      kk: "Мысал: төсемдер / сальник 120 000–650 000 ₸",
      en: "Illustrative: bearings / seal 120 000–650 000 ₸",
    },
    symptomDraft: {
      ru: "Коленвал / вкладыши: глухой стук в нижней части двигателя или падение давления масла.",
      kk: "Иінді білік: қозғалтқыш астынан тарсыл немесе май қысымы төмен.",
    },
  },
  {
    id: "oil_pan",
    group: "engine_bay",
    internal: true,
    powertrains: ICE_HYBRID,
    name: { ru: "Поддон картера и маслонасос", kk: "Картер табаны және май сорғысы", en: "Oil pan sump & oil pump" },
    explode: [0.78, -0.44, 0],
    stage: [0.26, 0.86],
    focusExplode: 0.92,
    cam: { az: -32, el: 6, r: 2.4 },
    defaultStatus: "ok",
    typicalIssues: {
      ru: "Течь прокладки поддона, трещина после удара снизу, падение давления маслонасоса, стружка в масле.",
      kk: "Табан төсемінен май ағуы, соққыдан жарылу, май сорғысы қысымының түсуы.",
      en: "Oil pan gasket leak, impact crack, weak oil pump pressure, metal shavings in sump.",
    },
    estimateHint: {
      ru: "Пример: прокладка поддона / насос 65 000–240 000 ₸",
      kk: "Мысал: табан төсемі / сорғы 65 000–240 000 ₸",
      en: "Illustrative: sump gasket / oil pump 65 000–240 000 ₸",
    },
    symptomDraft: {
      ru: "Поддон / маслонасос: подтёки масла под мотором или низкое давление масла.",
      kk: "Картер табаны: мотор астынан май ағады немесе май қысымы төмен.",
    },
  },
  {
    id: "timing_chain",
    group: "engine_bay",
    internal: true,
    powertrains: ICE_HYBRID,
    name: { ru: "Привод ГРМ (цепь, натяжитель, звёзды)", kk: "ГРМ жетегі (тізбек, кергіш)", en: "Timing chain, sprockets & tensioner" },
    explode: [1.24, 0.34, 0],
    stage: [0.22, 0.8],
    focusExplode: 0.9,
    cam: { az: -12, el: 20, r: 2.3 },
    defaultStatus: "ok",
    typicalIssues: {
      ru: "Лязг цепи на холодном пуске, растяжение цепи ГРМ, износ успокоителей, ошибки синхронизации P0016/P0017.",
      kk: "Суық іске қосқанда тізбек сылдыры, ГРМ тізбегінің созылуы, P0016/P0017 қателері.",
      en: "Cold-start chain rattle, stretched timing chain, worn guides, P0016/P0017 correlation codes.",
    },
    estimateHint: {
      ru: "Пример: комплект ГРМ + работа 180 000–420 000 ₸",
      kk: "Мысал: ГРМ жинағы + жұмыс 180 000–420 000 ₸",
      en: "Illustrative: timing kit + labor 180 000–420 000 ₸",
    },
    symptomDraft: {
      ru: "Цепь ГРМ: металлический лязг при холодном запуске или ошибки синхронизации валов.",
      kk: "ГРМ тізбегі: суықта оталғанда сылдыр немесе синхронизация қатесі бар.",
    },
  },
  {
    id: "serpentine_belt",
    group: "engine_bay",
    internal: true,
    powertrains: ICE_ONLY,
    name: { ru: "Приводной ремень и ролики", kk: "Жетек белдігі және роликтер", en: "Serpentine drive belt & pulleys" },
    explode: [1.54, 0.24, 0],
    stage: [0.18, 0.76],
    focusExplode: 0.84,
    cam: { az: -14, el: 18, r: 2.3 },
    defaultStatus: "ok",
    typicalIssues: {
      ru: "Свист на холодную или в сырую погоду, трещины ручейков ремня, гул подшипника натяжного ролика.",
      kk: "Суықта ысқырық, белдіктің жарылуы, кергіш ролик подшипнигінің гуілі.",
      en: "Cold or wet belt squeal, cracked ribs, noisy tensioner or idler pulley bearing.",
    },
    estimateHint: {
      ru: "Пример: ремень + ролики 35 000–95 000 ₸",
      kk: "Мысал: белдік + роликтер 35 000–95 000 ₸",
      en: "Illustrative: belt + tensioner kit 35 000–95 000 ₸",
    },
    symptomDraft: {
      ru: "Приводной ремень / ролики: свист или писк спереди двигателя.",
      kk: "Жетек белдігі / роликтер: қозғалтқыш алдынан ысқырық естіледі.",
    },
  },
  {
    id: "water_pump",
    group: "engine_bay",
    internal: true,
    powertrains: ICE_HYBRID,
    name: { ru: "Помпа (водяной насос охлаждения)", kk: "Помпа (су сорғысы)", en: "Coolant water pump" },
    explode: [1.28, 0.02, -0.44],
    stage: [0.22, 0.8],
    focusExplode: 0.88,
    cam: { az: -26, el: 16, r: 2.2 },
    defaultStatus: "ok",
    typicalIssues: {
      ru: "Люфт шкива, течь антифриза через дренаж помпы, перегрев на холостом ходу, ошибка электропомпы.",
      kk: "Шкивтің бос жүрісі, помпа арқылы антифриз ағуы, бос жүрісте қызу.",
      en: "Pulley play, weep-hole coolant leak, overheating at idle, electric water pump fault.",
    },
    estimateHint: {
      ru: "Пример: помпа + антифриз 75 000–210 000 ₸",
      kk: "Мысал: помпа + антифриз 75 000–210 000 ₸",
      en: "Illustrative: water pump + coolant 75 000–210 000 ₸",
    },
    symptomDraft: {
      ru: "Водяная помпа: течь антифриза спереди мотора или перегрев двигателя.",
      kk: "Су сорғысы (помпа): антифриз ағады немесе қозғалтқыш қызады.",
    },
  },
  {
    id: "thermostat",
    group: "engine_bay",
    internal: true,
    powertrains: ICE_HYBRID,
    name: { ru: "Термостат и корпус охлаждения", kk: "Термостат және корпусы", en: "Thermostat & housing" },
    explode: [1.3, 0.56, 0.44],
    stage: [0.22, 0.8],
    focusExplode: 0.88,
    cam: { az: 26, el: 22, r: 2.2 },
    defaultStatus: "ok",
    typicalIssues: {
      ru: "Мотор долго не прогревается (заклинил открытым) или резко греется (заклинил закрытым), слабая печка, ошибка P0128.",
      kk: "Мотор баяу қызады немесе қатты қызып кетеді, пеш нашар жылытады, P0128 қатесі.",
      en: "Slow warm-up (stuck open) or overheating (stuck closed), cold cabin heater, P0128.",
    },
    estimateHint: {
      ru: "Пример: термостат + работа 45 000–130 000 ₸",
      kk: "Мысал: термостат + жұмыс 45 000–130 000 ₸",
      en: "Illustrative: thermostat + labor 45 000–130 000 ₸",
    },
    symptomDraft: {
      ru: "Термостат: двигатель не держит рабочую температуру или плохо греет печка.",
      kk: "Термостат: қозғалтқыш температурасы тұрақсыз немесе пеш жылытпайды.",
    },
  },
  {
    id: "oil_filter",
    group: "engine_bay",
    internal: true,
    powertrains: ICE_HYBRID,
    name: { ru: "Масляный фильтр и теплообменник", kk: "Май сүзгісі және жылу алмастырғыш", en: "Oil filter housing & oil cooler" },
    explode: [1.24, -0.06, 0.54],
    stage: [0.24, 0.82],
    focusExplode: 0.88,
    cam: { az: 34, el: 16, r: 2.2 },
    defaultStatus: "ok",
    typicalIssues: {
      ru: "Классическая течь прокладки стакана масляного фильтра, смешивание масла с антифризом в теплообменнике.",
      kk: "Май сүзгісі стаканының төсемінен ағу, жылу алмастырғышта май мен антифриз араласуы.",
      en: "Common oil filter housing gasket leak, oil-coolant mixing inside heat exchanger.",
    },
    estimateHint: {
      ru: "Пример: прокладки стакана + масло 45 000–115 000 ₸",
      kk: "Мысал: төсемдер + май 45 000–115 000 ₸",
      en: "Illustrative: OFHG + oil service 45 000–115 000 ₸",
    },
    symptomDraft: {
      ru: "Корпус масляного фильтра / теплообменник: подтёки масла на стыке корпуса.",
      kk: "Май сүзгісі корпусы: түйіскен жерден май ағады.",
    },
  },
  {
    id: "exhaust_manifold",
    group: "engine_bay",
    internal: true,
    powertrains: ICE_HYBRID,
    name: { ru: "Выпускной коллектор", kk: "Шығару коллекторы", en: "Exhaust headers / manifold" },
    explode: [0.72, 0.42, -0.56],
    stage: [0.22, 0.78],
    focusExplode: 0.88,
    cam: { az: -48, el: 22, r: 2.3 },
    defaultStatus: "ok",
    typicalIssues: {
      ru: "Трещина коллектора, сечёт прокладка на холодную, запах выхлопных газов под капотом.",
      kk: "Коллектордың жарылуы, төсемнен газ шығуы, капот астынан газ иісі.",
      en: "Cracked manifold, exhaust tick on cold start, exhaust fumes in engine bay.",
    },
    estimateHint: {
      ru: "Пример: прокладка / коллектор 65 000–230 000 ₸",
      kk: "Мысал: төсем / коллектор 65 000–230 000 ₸",
      en: "Illustrative: gasket / manifold 65 000–230 000 ₸",
    },
    symptomDraft: {
      ru: "Выпускной коллектор: слышен сечёный звук на холодную и запах выхлопа под капотом.",
      kk: "Шығару коллекторы: суықта газ шыққан дыбыс және иіс бар.",
    },
  },
  {
    id: "turbo",
    group: "engine_bay",
    internal: true,
    powertrains: ICE_ONLY,
    name: { ru: "Турбокомпрессор (Twin-Scroll)", kk: "Турбокомпрессор (Twin-Scroll)", en: "Twin-scroll turbocharger" },
    explode: [0.84, 0.64, -0.98],
    stage: [0.18, 0.74],
    focusExplode: 0.84,
    cam: { az: -42, el: 22, r: 2.2 },
    defaultStatus: "critical",
    typicalIssues: {
      ru: "Потеря тяги при ускорении, свист под нагрузкой, ошибка недодува P0299, люфт крыльчатки, заклинивание актуатора вестгейта.",
      kk: "Үдеу кезінде тарту күшінің жоғалуы, ысқырық, P0299 қатесі, актуатор ақауы.",
      en: "Power loss under acceleration, whine under load, P0299 underboost, shaft play or wastegate fault.",
    },
    estimateHint: {
      ru: "Пример из сметы: 470 000–650 000 ₸ (проверить логи наддува до замены!)",
      kk: "Смета мысалы: 470 000–650 000 ₸ (ауыстырмас бұрын үрлеу қысымын тексеріңіз!)",
      en: "Sample quote: 470 000–650 000 ₸ (verify boost logs before replacing!)",
    },
    symptomDraft: {
      ru: "Турбокомпрессор: периодически пропадает тяга при ускорении, слышен свист. СТО предложило замену турбины.",
      kk: "Турбокомпрессор: үдеу кезінде тарту күші жоғалады, ысқырық естіледі. СТО турбинаны ауыстыруды ұсынды.",
    },
  },
  {
    id: "boost_pipes",
    group: "engine_bay",
    internal: true,
    powertrains: ICE_ONLY,
    name: { ru: "Патрубки наддува и байпас (BOV)", kk: "Үрлеу түтіктері және байпас", en: "Boost charge pipes & diverter valve" },
    explode: [1.34, 0.42, -0.84],
    stage: [0.18, 0.76],
    focusExplode: 0.82,
    cam: { az: -32, el: 18, r: 2.3 },
    defaultStatus: "warn",
    typicalIssues: {
      ru: "Трещина пластикового пайпа или слетевший хомут дают ровно те же симптомы, что поломка турбины, при цене в 8–10 раз ниже.",
      kk: "Түтіктің жарылуы немесе хомуттың босауы турбина ақауына ұқсайды, бірақ жөндеуі әлдеқайда арзан.",
      en: "Cracked charge pipe or torn coupler mimics a dead turbo at a fraction of the replacement cost.",
    },
    estimateHint: {
      ru: "Пример: опрессовка дымом + патрубок 25 000–95 000 ₸",
      kk: "Мысал: түтінмен тексеру + түтік 25 000–95 000 ₸",
      en: "Illustrative: smoke test + charge pipe 25 000–95 000 ₸",
    },
    symptomDraft: {
      ru: "Патрубки наддува: шипение при разгоне, подозрение на утечку воздуха во впуске.",
      kk: "Үрлеу түтіктері: үдеу кезінде ысылдау, ауа ағуы мүмкін.",
    },
  },
  {
    id: "intercooler",
    group: "engine_bay",
    internal: true,
    powertrains: ICE_ONLY,
    name: { ru: "Интеркулер (охладитель наддува)", kk: "Интеркулер (ауа салқындатқыш)", en: "Front-mount intercooler" },
    explode: [1.94, -0.18, 0],
    stage: [0.14, 0.7],
    focusExplode: 0.8,
    cam: { az: -16, el: 12, r: 2.6 },
    defaultStatus: "warn",
    typicalIssues: {
      ru: "Разгерметизация сот от камней, масляный налёт на стыках, падение тяги в жару из-за перегрева впуска.",
      kk: "Тастан тесілу, түйіскен жерде май ізі, ыстықта тарту күшінің төмендеуі.",
      en: "Stone-punctured core leak, oily end-tank seams, heat-soak power loss.",
    },
    estimateHint: {
      ru: "Пример: опрессовка / замена 60 000–190 000 ₸",
      kk: "Мысал: тексеру / ауыстыру 60 000–190 000 ₸",
      en: "Illustrative: pressure test / intercooler 60 000–190 000 ₸",
    },
    symptomDraft: {
      ru: "Интеркулер: падает тяга в жару или под нагрузкой, возможна негерметичность.",
      kk: "Интеркулер: жүктемеде тарту күші түседі, герметикалығын тексеру керек.",
    },
  },
  {
    id: "egr_valve",
    group: "engine_bay",
    internal: true,
    powertrains: ICE_HYBRID,
    name: { ru: "Клапан и охладитель EGR", kk: "EGR клапаны және салқындатқышы", en: "EGR valve & cooler" },
    explode: [0.36, 0.72, -0.78],
    stage: [0.22, 0.8],
    focusExplode: 0.88,
    cam: { az: -56, el: 24, r: 2.2 },
    defaultStatus: "ok",
    typicalIssues: {
      ru: "Закоксовка сажей, заклинивание клапана, неровный холостой ход, ошибки P0401–P0404.",
      kk: "Күйе басу, клапанның қысылуы, бос жүрісте тұрақсыздық, P0401–P0404 қателері.",
      en: "Carbon buildup, stuck valve, rough idle, P0401–P0404 flow codes.",
    },
    estimateHint: {
      ru: "Пример: чистка / замена EGR 45 000–170 000 ₸",
      kk: "Мысал: тазалау / EGR ауыстыру 45 000–170 000 ₸",
      en: "Illustrative: EGR clean / replace 45 000–170 000 ₸",
    },
    symptomDraft: {
      ru: "Клапан EGR: ошибки по рециркуляции отработавших газов, нестабильный холостой ход.",
      kk: "EGR клапаны: пайдаланылған газ рециркуляциясы қатесі.",
    },
  },
  {
    id: "o2_sensor",
    group: "engine_bay",
    internal: true,
    powertrains: ICE_HYBRID,
    name: { ru: "Лямбда-зонд (датчик кислорода O₂)", kk: "Лямбда-зонд (оттегі датчигі O₂)", en: "Oxygen (O₂ / Lambda) sensor" },
    explode: [0.24, 0.52, -0.78],
    stage: [0.24, 0.82],
    focusExplode: 0.9,
    cam: { az: -62, el: 16, r: 2.1 },
    defaultStatus: "ok",
    typicalIssues: {
      ru: "Обрыв цепи подогрева (P0135), завышенный расход топлива, неверная коррекция смеси, Check Engine.",
      kk: "Қыздыру тізбегінің үзілуі (P0135), отын шығынының артуы, қоспа қатесі.",
      en: "Heater circuit fault (P0135), high fuel consumption, skewed fuel trims.",
    },
    estimateHint: {
      ru: "Пример: датчик O₂ + работа 35 000–95 000 ₸",
      kk: "Мысал: O₂ датчигі + жұмыс 35 000–95 000 ₸",
      en: "Illustrative: O₂ sensor + labor 35 000–95 000 ₸",
    },
    symptomDraft: {
      ru: "Лямбда-зонд: повышенный расход топлива и ошибка датчика кислорода.",
      kk: "Лямбда-зонд: отын шығыны артты, оттегі датчигі қатесі.",
    },
  },
  {
    id: "intake_manifold",
    group: "engine_bay",
    internal: true,
    powertrains: ICE_HYBRID,
    name: { ru: "Впускной коллектор", kk: "Сору коллекторы", en: "Intake manifold & runners" },
    explode: [0.76, 0.76, 0.62],
    stage: [0.2, 0.76],
    focusExplode: 0.86,
    cam: { az: 44, el: 24, r: 2.3 },
    defaultStatus: "ok",
    typicalIssues: {
      ru: "Подсос неучтённого воздуха через прокладки (P0171), заклинивание вихревых заслонок, нагар во впуске.",
      kk: "Төсемдерден ауа соруы (P0171), құйынды жапқыштардың қысылуы.",
      en: "Vacuum leak at gaskets (P0171), stuck swirl flaps, carbon deposits.",
    },
    estimateHint: {
      ru: "Пример: прокладки / чистка впуска 55 000–160 000 ₸",
      kk: "Мысал: төсемдер / тазалау 55 000–160 000 ₸",
      en: "Illustrative: gaskets / walnut blast 55 000–160 000 ₸",
    },
    symptomDraft: {
      ru: "Впускной коллектор: ошибка бедной смеси, подсос воздуха или нестабильный холостой.",
      kk: "Сору коллекторы: ауа ағуы немесе бос жүрісте діріл.",
    },
  },
  {
    id: "throttle_body",
    group: "engine_bay",
    internal: true,
    powertrains: ICE_HYBRID,
    name: { ru: "Дроссельная заслонка и ДМРВ (MAF)", kk: "Дроссель жапқышы және ДМРВ", en: "Throttle body & MAF sensor" },
    explode: [1.14, 0.72, 0.92],
    stage: [0.18, 0.76],
    focusExplode: 0.84,
    cam: { az: 38, el: 22, r: 2.2 },
    defaultStatus: "ok",
    typicalIssues: {
      ru: "Плавают обороты на холостом ходу, задержка отклика на газ, загрязнение заслонки или сбой ДМРВ.",
      kk: "Бос жүріс айналымының құбылуы, газға баяу жауап, ДМРВ ақауы.",
      en: "Surging idle RPM, sluggish throttle response, carbon buildup or faulty MAF sensor.",
    },
    estimateHint: {
      ru: "Пример: чистка + адаптация / ДМРВ 20 000–110 000 ₸",
      kk: "Мысал: тазалау + бейімдеу 20 000–110 000 ₸",
      en: "Illustrative: clean + relearn / MAF 20 000–110 000 ₸",
    },
    symptomDraft: {
      ru: "Дроссельная заслонка / ДМРВ: плавают обороты на холостом ходу, задержки при нажатии на газ.",
      kk: "Дроссель / ДМРВ: бос жүрісте айналым тұрақсыз.",
    },
  },
  {
    id: "air_filter",
    group: "engine_bay",
    internal: true,
    powertrains: ICE_HYBRID,
    name: { ru: "Корпус воздушного фильтра", kk: "Ауа сүзгісінің корпусы", en: "Air filter box & element" },
    explode: [1.46, 0.66, 1.04],
    stage: [0.14, 0.7],
    focusExplode: 0.78,
    cam: { az: 34, el: 22, r: 2.3 },
    defaultStatus: "ok",
    typicalIssues: {
      ru: "Забитый фильтрующий элемент, подсос пыли мимо негерметичной крышки, падение мощности и рост расхода.",
      kk: "Сүзгінің бітелуі, қақпақтан шаң кіруі, қуаттың төмендеуі.",
      en: "Clogged filter element, unsealed airbox lid, reduced airflow and higher fuel use.",
    },
    estimateHint: {
      ru: "Пример: замена фильтра 10 000–28 000 ₸",
      kk: "Мысал: сүзгі ауыстыру 10 000–28 000 ₸",
      en: "Illustrative: filter replacement 10 000–28 000 ₸",
    },
    symptomDraft: {
      ru: "Воздушный фильтр / впуск: повышенный расход, требуется проверка корпуса и фильтра.",
      kk: "Ауа сүзгісі: сүзгіні және ауа арнасын тексеру қажет.",
    },
  },
  {
    id: "fuel_rail",
    group: "engine_bay",
    internal: true,
    powertrains: ICE_HYBRID,
    name: { ru: "Топливная рампа, форсунки и ТНВД", kk: "Отын рампасы, форсункалар және ТНВД", en: "Fuel rail, injectors & HPFP" },
    explode: [0.76, 1.08, 0.62],
    stage: [0.18, 0.74],
    focusExplode: 0.86,
    cam: { az: 42, el: 28, r: 2.2 },
    defaultStatus: "ok",
    typicalIssues: {
      ru: "Льющие или забитые форсунки, падение высокого давления ТНВД (P0087), трудный запуск, провалы под нагрузкой.",
      kk: "Форсункалардың бітелуі, ТНВД қысымының түсуі (P0087), қиын оталу.",
      en: "Leaking or clogged injectors, low rail pressure from HPFP (P0087), hard starts.",
    },
    estimateHint: {
      ru: "Пример: стенд форсунок / ТНВД 50 000–320 000 ₸",
      kk: "Мысал: форсунка тексеру / ТНВД 50 000–320 000 ₸",
      en: "Illustrative: injector bench / HPFP 50 000–320 000 ₸",
    },
    symptomDraft: {
      ru: "Форсунки / ТНВД: провалы при разгоне, троение или ошибка давления в топливной рампе.",
      kk: "Форсункалар / ТНВД: үдеуде үзіліс немесе отын қысымы қатесі.",
    },
  },
  {
    id: "radiator",
    group: "engine_bay",
    internal: true,
    name: { ru: "Радиатор охлаждения", kk: "Салқындату радиаторы", en: "Main cooling radiator" },
    explode: [1.92, 0.24, 0],
    stage: [0.12, 0.68],
    focusExplode: 0.78,
    cam: { az: -14, el: 18, r: 2.7 },
    defaultStatus: "ok",
    typicalIssues: {
      ru: "Забитые соты пухом/грязью, течь пластиковых бачков, перегрев в пробках и с кондиционером.",
      kk: "Радиатордың бітелуі, пластик бактарынан антифриз ағуы, кептелісте қызу.",
      en: "Clogged fins, cracked end tanks, overheating in traffic or with A/C on.",
    },
    estimateHint: {
      ru: "Пример: мойка / замена радиатора 30 000–210 000 ₸",
      kk: "Мысал: жуу / радиатор ауыстыру 30 000–210 000 ₸",
      en: "Illustrative: flush / radiator 30 000–210 000 ₸",
    },
    symptomDraft: {
      ru: "Радиатор: перегревается двигатель в пробках, уходит антифриз.",
      kk: "Радиатор: кептелісте қозғалтқыш қызады, антифриз азаяды.",
    },
  },
  {
    id: "cooling_fan",
    group: "engine_bay",
    internal: true,
    name: { ru: "Электровентилятор охлаждения", kk: "Салқындату желдеткіші", en: "Electric cooling fan shroud" },
    explode: [1.68, 0.24, 0],
    stage: [0.16, 0.72],
    focusExplode: 0.82,
    cam: { az: -18, el: 18, r: 2.6 },
    defaultStatus: "ok",
    typicalIssues: {
      ru: "Не включается вентилятор или постоянно работает на максимальных оборотах, отказ блока управления ШИМ.",
      kk: "Желдеткіш қосылмайды немесе тоқтамай қатты айналады, басқару блогының ақауы.",
      en: "Fan won't turn on or stays stuck at max speed, failed PWM fan controller.",
    },
    estimateHint: {
      ru: "Пример: модуль / вентилятор 55 000–185 000 ₸",
      kk: "Мысал: модуль / желдеткіш 55 000–185 000 ₸",
      en: "Illustrative: fan assembly 55 000–185 000 ₸",
    },
    symptomDraft: {
      ru: "Вентилятор охлаждения: не включается при нагреве или постоянно шумит на максимуме.",
      kk: "Желдеткіш: қызғанда қосылмайды немесе үнемі қатты айналады.",
    },
  },
  {
    id: "ac_compressor",
    group: "engine_bay",
    internal: true,
    powertrains: ICE_ONLY,
    name: { ru: "Компрессор кондиционера", kk: "Кондиционер компрессоры", en: "A/C compressor" },
    explode: [1.46, -0.24, 0.72],
    stage: [0.2, 0.78],
    focusExplode: 0.86,
    cam: { az: 32, el: 14, r: 2.3 },
    defaultStatus: "ok",
    typicalIssues: {
      ru: "Дует тёплый воздух, гул подшипника муфты, утечка фреона по сальнику вала, клин компрессора.",
      kk: "Жылы ауа үрлейді, муфта подшипнигі гуілдейді, фреон ағады.",
      en: "Warm cabin air, noisy clutch bearing, refrigerant shaft seal leak, seized compressor.",
    },
    estimateHint: {
      ru: "Пример: муфта / компрессор + заправка 55 000–260 000 ₸",
      kk: "Мысал: муфта / компрессор + толтыру 55 000–260 000 ₸",
      en: "Illustrative: clutch / compressor + recharge 55 000–260 000 ₸",
    },
    symptomDraft: {
      ru: "Кондиционер / компрессор: не охлаждает воздух или появился шум при включении A/C.",
      kk: "Кондиционер: ауа салқындатпайды немесе A/C қосқанда шу шығады.",
    },
  },
  {
    id: "alternator",
    group: "engine_bay",
    internal: true,
    powertrains: ICE_ONLY,
    name: { ru: "Генератор", kk: "Генератор", en: "Alternator" },
    explode: [1.14, 0.34, 0.94],
    stage: [0.22, 0.78],
    focusExplode: 0.86,
    cam: { az: 38, el: 20, r: 2.2 },
    defaultStatus: "ok",
    typicalIssues: {
      ru: "Горит лампа аккумулятора, недозаряд (<13.5V) или перезаряд, износ щёток, реле-регулятора или обгонной муфты.",
      kk: "АКБ шамы жанады, заряд жеткіліксіз, щетка немесе реле-реттегіш тозған.",
      en: "Battery warning light, low voltage (<13.5V), worn brushes, voltage regulator, or clutch pulley.",
    },
    estimateHint: {
      ru: "Пример: ремонт генератора 45 000–150 000 ₸",
      kk: "Мысал: генератор жөндеу 45 000–150 000 ₸",
      en: "Illustrative: alternator rebuild 45 000–150 000 ₸",
    },
    symptomDraft: {
      ru: "Генератор: горит значок аккумулятора, падает напряжение бортовой сети.",
      kk: "Генератор: заряд шамы жанып тұр, кернеу төмен.",
    },
  },
  {
    id: "starter",
    group: "engine_bay",
    internal: true,
    powertrains: ICE_ONLY,
    name: { ru: "Стартер и втягивающее реле", kk: "Стартер және тарту релесі", en: "Starter motor & solenoid" },
    explode: [0.58, -0.18, 0.52],
    stage: [0.24, 0.82],
    focusExplode: 0.88,
    cam: { az: 58, el: 14, r: 2.2 },
    defaultStatus: "ok",
    typicalIssues: {
      ru: "Щелчок реле без прокрутки, вялое вращение на горячую, проскальзывание бендикса.",
      kk: "Реле тықылдайды бірақ айналмайды, бендикс сырғиды.",
      en: "Single solenoid click without cranking, slow hot crank, slipping Bendix drive.",
    },
    estimateHint: {
      ru: "Пример: переборка / замена стартера 40 000–130 000 ₸",
      kk: "Мысал: стартер жөндеу / ауыстыру 40 000–130 000 ₸",
      en: "Illustrative: starter rebuild / replace 40 000–130 000 ₸",
    },
    symptomDraft: {
      ru: "Стартер: при запуске слышен щелчок, но двигатель не прокручивается.",
      kk: "Стартер: оталдырғанда тықыл естіледі, бірақ қозғалтқыш айналмайды.",
    },
  },
  {
    id: "battery",
    group: "engine_bay",
    internal: true,
    name: { ru: "Аккумулятор (АКБ 12V AGM)", kk: "Аккумулятор (АКБ 12V AGM)", en: "12V AGM Battery" },
    explode: [0.28, 0.64, 1.14],
    stage: [0.18, 0.76],
    focusExplode: 0.82,
    cam: { az: 52, el: 24, r: 2.3 },
    defaultStatus: "ok",
    typicalIssues: {
      ru: "Трудный запуск в мороз, просадка напряжения, утечка тока на стоянке, ошибки датчика IBS.",
      kk: "Суықта қиын оталу, кернеудің түсуі, тұрақта ток ағуы.",
      en: "Slow cold crank, low resting voltage, parasitic drain, IBS sensor faults.",
    },
    estimateHint: {
      ru: "Пример: тест + замена АКБ 45 000–125 000 ₸",
      kk: "Мысал: тексеру + АКБ ауыстыру 45 000–125 000 ₸",
      en: "Illustrative: load test + AGM battery 45 000–125 000 ₸",
    },
    symptomDraft: {
      ru: "Аккумулятор: автомобиль плохо заводится после стоянки, быстро разряжается АКБ.",
      kk: "Аккумулятор: көлік тұрғаннан кейін нашар оталады, заряд тез бітеді.",
    },
  },
  {
    id: "ecu",
    group: "engine_bay",
    internal: true,
    name: { ru: "ЭБУ двигателя (DME / ECU)", kk: "Қозғалтқыш ЭБУ (DME / ECU)", en: "Engine Control Unit (ECU / DME)" },
    explode: [0.18, 1.06, -0.94],
    stage: [0.18, 0.76],
    focusExplode: 0.84,
    cam: { az: -52, el: 28, r: 2.2 },
    defaultStatus: "ok",
    typicalIssues: {
      ru: "Потеря связи по CAN-шине, окисление разъёмов, сбой драйверов катушек/форсунок, необходимость диагностики прошивки.",
      kk: "CAN-шина байланысының үзілуі, қосқыштардың тотығуы, блок қателері.",
      en: "CAN bus communication drops, corroded harness pins, coil/injector driver faults.",
    },
    estimateHint: {
      ru: "Пример: диагностика / ремонт ЭБУ 45 000–280 000 ₸",
      kk: "Мысал: диагностика / ЭБУ жөндеу 45 000–280 000 ₸",
      en: "Illustrative: ECU diagnosis / repair 45 000–280 000 ₸",
    },
    symptomDraft: {
      ru: "ЭБУ / электроника двигателя: множественные ошибки датчиков или потеря связи с блоком.",
      kk: "ЭБУ: бірнеше датчик қатесі немесе блокпен байланыс үзіледі.",
    },
  },
  {
    id: "engine_mounts",
    group: "engine_bay",
    internal: true,
    powertrains: ICE_HYBRID,
    name: { ru: "Опоры (подушки) двигателя", kk: "Қозғалтқыш тіректері (жастықтары)", en: "Hydraulic engine mounts" },
    explode: [0.76, -0.26, -0.52],
    stage: [0.26, 0.84],
    focusExplode: 0.9,
    cam: { az: -48, el: 12, r: 2.2 },
    defaultStatus: "ok",
    typicalIssues: {
      ru: "Сильная вибрация по кузову на холостом ходу и в положении D на тормозе, глухой удар при резком старте.",
      kk: "Бос жүрісте және D режимінде шанаққа қатты діріл берілуі.",
      en: "Heavy cabin vibration at idle or stopped in Drive, thump on hard throttle.",
    },
    estimateHint: {
      ru: "Пример: пара опор + работа 65 000–175 000 ₸",
      kk: "Мысал: тіректер + жұмыс 65 000–175 000 ₸",
      en: "Illustrative: mount pair + labor 65 000–175 000 ₸",
    },
    symptomDraft: {
      ru: "Подушки двигателя: ощутимая вибрация в салоне на холостом ходу и на светофоре.",
      kk: "Қозғалтқыш тіректері: бос жүрісте салонда қатты діріл бар.",
    },
  },

  // =========================================================================
  // 8 ELECTRIFIED / HYBRID (HEV) & FULL-ELECTRIC (EV) POWERTRAIN MODULES
  // =========================================================================
  {
    id: "hv_battery",
    group: "engine_bay",
    internal: true,
    powertrains: EV_ONLY,
    name: { ru: "Тяговая батарея ВВ (800V Li-Ion / LFP)", kk: "Жоғары вольтты тарту батареясы (EV)", en: "High-voltage traction battery pack (EV)" },
    explode: [0, -0.34, 0],
    stage: [0.16, 0.76],
    focusExplode: 0.85,
    cam: { az: -42, el: 24, r: 5.2 },
    defaultStatus: "warn",
    typicalIssues: {
      ru: "Деградация ячеек (падение SOH и запаса хода), разбалансировка модулей, ошибка изоляции HVIL, сбой контакторов BMS.",
      kk: "Ұяшықтардың тозуы (жүріс қорының азаюы), модуль теңгерімсіздігі, оқшаулау немесе BMS қатесі.",
      en: "Cell degradation (reduced range/SOH), module imbalance, HV isolation fault, BMS contactor error.",
    },
    estimateHint: {
      ru: "Пример: диагностика SOH / замена модуля 45 000–1 800 000 ₸",
      kk: "Мысал: SOH диагностикасы / модуль ауыстыру 45 000–1 800 000 ₸",
      en: "Illustrative: SOH scan / module swap 45 000–1 800 000 ₸",
    },
    symptomDraft: {
      ru: "Тяговая батарея EV: снизился запас хода, ошибка высоковольтной батареи или медленная зарядка.",
      kk: "EV тарту батареясы: жүріс қоры азайды немесе жоғары вольтты батарея қатесі шықты.",
    },
  },
  {
    id: "hybrid_battery",
    group: "engine_bay",
    internal: true,
    powertrains: HYBRID_ONLY,
    name: { ru: "ВВ батарея гибрида (HEV Pack)", kk: "Гибридтің ЖВ батареясы (HEV)", en: "Hybrid HV battery pack (HEV)" },
    explode: [-0.36, 0.24, -0.44],
    stage: [0.22, 0.82],
    focusExplode: 0.88,
    cam: { az: -128, el: 22, r: 3.1 },
    defaultStatus: "warn",
    typicalIssues: {
      ru: "Просадка отдельных ячеек под нагрузкой (P0A80), перегрев из-за забитого вентилятора охлаждения батареи, рост расхода топлива.",
      kk: "Жүктемеде ұяшықтардың отыруы (P0A80), салқындату желдеткішінің бітелуі, отын шығынының артуы.",
      en: "Weak hybrid cells under load (P0A80), clogged cooling blower overheating, rising fuel consumption.",
    },
    estimateHint: {
      ru: "Пример: балансировка / замена секций 120 000–550 000 ₸",
      kk: "Мысал: теңгерімдеу / секция ауыстыру 120 000–550 000 ₸",
      en: "Illustrative: reconditioning / cell swap 120 000–550 000 ₸",
    },
    symptomDraft: {
      ru: "Гибридная ВВ батарея: быстро падает заряд, ошибка Check Hybrid System (P0A80) или вырос расход.",
      kk: "Гибрид батареясы: заряд тез түседі, Check Hybrid System қатесі шықты.",
    },
  },
  {
    id: "electric_motor_front",
    group: "engine_bay",
    internal: true,
    powertrains: HYBRID_EV,
    name: { ru: "Передний тяговый электромотор (MGU / PMSM)", kk: "Алдыңғы электр қозғалтқыш (MGU)", en: "Front electric traction motor (MGU)" },
    explode: [0.84, 0.24, -0.64],
    evExplode: [0.84, 0.16, 0.34],
    stage: [0.2, 0.78],
    focusExplode: 0.86,
    cam: { az: -32, el: 20, r: 2.6 },
    defaultStatus: "ok",
    typicalIssues: {
      ru: "Гул подшипников ротора или редуктора на скорости, пробой изоляции обмотки статора, ошибка датчика положения ротора (резольвера).",
      kk: "Ротор немесе редуктор подшипнигінің гуілі, орама оқшаулауының ақауы, резольвер қатесі.",
      en: "Rotor or reduction gear bearing whine, stator insulation fault, resolver position sensor error.",
    },
    estimateHint: {
      ru: "Пример: масло редуктора / подшипники / привод 45 000–650 000 ₸",
      kk: "Мысал: редуктор майы / подшипник / жетек 45 000–650 000 ₸",
      en: "Illustrative: gear oil / bearings / drive unit 45 000–650 000 ₸",
    },
    symptomDraft: {
      ru: "Передний электромотор / редуктор: слышен высокочастотный гул при разгоне или ошибка тягового привода.",
      kk: "Алдыңғы электромотор: үдеу кезінде гуіл немесе жетек қатесі бар.",
    },
  },
  {
    id: "electric_motor_rear",
    group: "drivetrain",
    internal: true,
    powertrains: HYBRID_EV,
    name: { ru: "Задний электропривод (e-Axle / AWD Motor)", kk: "Артқы электр жетегі (e-Axle)", en: "Rear electric drive unit (e-Axle)" },
    explode: [-0.62, -0.22, 0],
    stage: [0.26, 0.86],
    focusExplode: 0.9,
    cam: { az: 138, el: 18, r: 2.9 },
    defaultStatus: "ok",
    typicalIssues: {
      ru: "Шум редуктора e-Axle, течь сальников полуосей, отключение полного привода e-AWD из-за перегрева инвертора.",
      kk: "e-Axle редукторының шуы, жартылай ось сальниктерінен ағу, e-AWD өшуі.",
      en: "e-Axle gearbox whine, axle seal seepage, rear e-AWD torque derating or disable.",
    },
    estimateHint: {
      ru: "Пример: сальники + масло / ремонт e-Axle 50 000–580 000 ₸",
      kk: "Мысал: сальник + май / e-Axle жөндеу 50 000–580 000 ₸",
      en: "Illustrative: seals + oil / e-Axle service 50 000–580 000 ₸",
    },
    symptomDraft: {
      ru: "Задний электропривод (e-Axle): гул сзади при разгоне или рекуперации, ошибка полного привода.",
      kk: "Артқы электр жетегі: үдеуде арттан гуіл немесе AWD қатесі бар.",
    },
  },
  {
    id: "inverter",
    group: "engine_bay",
    internal: true,
    powertrains: HYBRID_EV,
    name: { ru: "Инвертор и DC-DC преобразователь", kk: "Инвертор және DC-DC түрлендіргіш", en: "Power inverter & DC-DC converter" },
    explode: [1.12, 0.36, 0.72],
    evExplode: [0.64, 0.48, -0.3],
    stage: [0.18, 0.74],
    focusExplode: 0.84,
    cam: { az: -26, el: 24, r: 2.4 },
    defaultStatus: "critical",
    typicalIssues: {
      ru: "Перегрев силовых IGBT/SiC-транзисторов из-за отказа помпы контура инвертора, ошибка зарядки 12V АКБ, отказ рекуперации (P0A94).",
      kk: "Инвертор қызуы (салқындату сорғысы ақауы), 12V заряд бермеу, P0A94 қатесі.",
      en: "IGBT/SiC thermal derating from coolant pump failure, 12V DC-DC charging loss, P0A94.",
    },
    estimateHint: {
      ru: "Пример: помпа контура / ремонт инвертора 65 000–480 000 ₸",
      kk: "Мысал: салқындату сорғысы / инвертор 65 000–480 000 ₸",
      en: "Illustrative: inverter pump / module repair 65 000–480 000 ₸",
    },
    symptomDraft: {
      ru: "Инвертор / DC-DC: ограничение мощности, ошибка высоковольтной системы или пропадает рекуперация.",
      kk: "Инвертор: қуат шектеуі немесе жоғары вольтты жүйе қатесі шықты.",
    },
  },
  {
    id: "onboard_charger",
    group: "engine_bay",
    internal: true,
    powertrains: EV_ONLY,
    name: { ru: "Бортовое ЗУ (OBC) и порт зарядки CCS", kk: "Борттық зарядтағыш (OBC) және порт", en: "On-board charger (OBC) & CCS port" },
    explode: [0.8, 0.78, 0.66],
    stage: [0.18, 0.74],
    focusExplode: 0.84,
    cam: { az: 38, el: 24, r: 2.5 },
    defaultStatus: "ok",
    typicalIssues: {
      ru: "Не заряжается от AC (Type 2) при работающей быстрой DC-зарядке, клин актуатора блокировки пистолета, перегрев контактов порта.",
      kk: "AC зарядтау істемейді, зарядтау пистолеті бекіткішінің ақауы, порт контактілерінің қызуы.",
      en: "AC charging fails while DC fast charge works, stuck charge-port lock actuator, overheated pins.",
    },
    estimateHint: {
      ru: "Пример: порт / ремонт OBC 85 000–420 000 ₸",
      kk: "Мысал: порт / OBC жөндеу 85 000–420 000 ₸",
      en: "Illustrative: port / OBC repair 85 000–420 000 ₸",
    },
    symptomDraft: {
      ru: "Бортовая зарядка (OBC) / порт: прерывается зарядка от сети AC или не фиксируется кабель.",
      kk: "Борттық зарядтағыш (OBC): зарядтау үзіледі немесе кабель бекітілмейді.",
    },
  },
  {
    id: "heat_pump",
    group: "engine_bay",
    internal: true,
    powertrains: EV_ONLY,
    name: { ru: "Тепловой насос и термоменеджмент батареи", kk: "Жылу сорғысы және батарея терможүйесі", en: "Heat pump & battery thermal chiller" },
    explode: [1.3, 0.34, -0.66],
    stage: [0.2, 0.76],
    focusExplode: 0.85,
    cam: { az: -32, el: 20, r: 2.5 },
    defaultStatus: "ok",
    typicalIssues: {
      ru: "Слабый обогрев салона зимой, перегрев батареи при быстрой зарядке, утечка хладагента или заклинивание клапана Octovalve.",
      kk: "Қыста салон нашар жылынады, жылдам зарядта батарея қызады, клапан ақауы.",
      en: "Weak winter cabin heat, slow DC preconditioning, refrigerant leak, stuck thermal valve.",
    },
    estimateHint: {
      ru: "Пример: диагностика / клапан / заправка 55 000–280 000 ₸",
      kk: "Мысал: диагностика / клапан / толтыру 55 000–280 000 ₸",
      en: "Illustrative: valve / recharge service 55 000–280 000 ₸",
    },
    symptomDraft: {
      ru: "Тепловой насос / термоменеджмент: плохо греет салон зимой или ограничивается скорость быстрой зарядки.",
      kk: "Жылу сорғысы: қыста салон нашар жылынады немесе батарея терможүйесі қате береді.",
    },
  },
  {
    id: "hv_cables",
    group: "drivetrain",
    internal: true,
    powertrains: HYBRID_EV,
    name: { ru: "Высоковольтная шина (400V/800V) и блок BDU", kk: "Жоғары вольтты шина (HV) және BDU", en: "HV orange bus cables & BDU contactor" },
    explode: [-0.08, -0.02, -0.44],
    evExplode: [0.1, -0.04, -0.58],
    stage: [0.24, 0.84],
    focusExplode: 0.88,
    cam: { az: -62, el: 20, r: 3.1 },
    defaultStatus: "ok",
    typicalIssues: {
      ru: "Повреждение изоляции оранжевого кабеля после удара снизу, окисление разъёма BDU, обрыв контура безопасности HVIL.",
      kk: "Астынан соққыдан ЖВ кабель оқшаулауының зақымдануы, BDU тотығуы, HVIL қатесі.",
      en: "Damaged orange HV cable shielding from road debris, corroded BDU plug, open HVIL interlock.",
    },
    estimateHint: {
      ru: "Пример: мегаомметр-тест / разъём / кабель 40 000–240 000 ₸",
      kk: "Мысал: оқшаулау тесті / кабель 40 000–240 000 ₸",
      en: "Illustrative: insulation test / harness 40 000–240 000 ₸",
    },
    symptomDraft: {
      ru: "Высоковольтная проводка / BDU: ошибка изоляции высоковольтной сети (Isolation Fault / HVIL).",
      kk: "Жоғары вольтты шина: оқшаулау қатесі (Isolation Fault / HVIL).",
    },
  },

  // =========================================================================
  // 6 ADDITIONAL CRITICAL MECHANICAL, COOLING & SAFETY / ADAS MODULES
  // =========================================================================
  {
    id: "ac_condenser",
    group: "engine_bay",
    internal: true,
    name: { ru: "Конденсор кондиционера (радиатор A/C)", kk: "Кондиционер конденсоры (A/C радиаторы)", en: "A/C condenser & receiver-drier" },
    explode: [2.16, 0.24, 0],
    stage: [0.1, 0.64],
    focusExplode: 0.76,
    cam: { az: -16, el: 18, r: 2.7 },
    defaultStatus: "ok",
    typicalIssues: {
      ru: "Пробой сот камнями с трассы, утечка фреона (УФ-краситель), засор сот пухом и грязью, перегрев контура A/C.",
      kk: "Тастан тесілу, фреон ағуы, соталардың ластануы, кондиционер қысымының көтерілуі.",
      en: "Stone-punctured fins, refrigerant leak, clogged micro-channels, high A/C head pressure.",
    },
    estimateHint: {
      ru: "Пример: опрессовка / конденсор + заправка 45 000–165 000 ₸",
      kk: "Мысал: тексеру / конденсор + толтыру 45 000–165 000 ₸",
      en: "Illustrative: leak test / condenser + recharge 45 000–165 000 ₸",
    },
    symptomDraft: {
      ru: "Конденсор A/C: уходит фреон, кондиционер перестал охлаждать после попадания камня.",
      kk: "Конденсор A/C: фреон азаяды, кондиционер салқындатпайды.",
    },
  },
  {
    id: "adas_radar",
    group: "glass_lights",
    internal: true,
    name: { ru: "Радар ADAS и камера удержания полосы", kk: "ADAS радары және жолақ камерасы", en: "ADAS front radar & lane camera" },
    explode: [2.28, 0.48, 0],
    stage: [0.08, 0.58],
    focusExplode: 0.7,
    cam: { az: -14, el: 16, r: 2.5 },
    defaultStatus: "ok",
    typicalIssues: {
      ru: "Ошибка адаптивного круиза (ACC/AEB) после снятия бампера или замены лобового, сбит угол кронштейна, нужна калибровка на стенде.",
      kk: "Бампер немесе әйнек ауыстырғаннан кейін ACC/AEB қатесі, стендтік калибрлеу қажет.",
      en: "ACC/AEB disabled after bumper or windshield work, bent radar bracket, calibration needed.",
    },
    estimateHint: {
      ru: "Пример: калибровка ADAS / радар 35 000–380 000 ₸",
      kk: "Мысал: ADAS калибрлеу / радар 35 000–380 000 ₸",
      en: "Illustrative: ADAS calibration / radar 35 000–380 000 ₸",
    },
    symptomDraft: {
      ru: "Радар ADAS / ассистенты: не работает адаптивный круиз-контроль или экстренное торможение.",
      kk: "ADAS радары: бейімделгіш круиз немесе қауіпсіздік ассистенті істемейді.",
    },
  },
  {
    id: "wheel_bearings",
    group: "suspension",
    internal: true,
    name: { ru: "Ступичные подшипники и поворотный кулак", kk: "Күпшек подшипниктері және бұрылыс түйіні", en: "Wheel hub bearings & steering knuckle" },
    explode: [0.42, -0.18, -0.68],
    stage: [0.24, 0.84],
    focusExplode: 0.88,
    cam: { az: -54, el: 14, r: 2.3 },
    defaultStatus: "ok",
    typicalIssues: {
      ru: "Нарастающий «самолётный» гул на скорости 50–100 км/ч, меняется при перестроении влево/вправо, люфт колеса на вывешенной оси.",
      kk: "50–100 км/сағ жылдамдықта күшейетін гуіл, бұрылыста дыбыс өзгереді, дөңгелекте люфт бар.",
      en: "Speed-dependent humming noise 50–100 km/h changing with steering load, wheel play on lift.",
    },
    estimateHint: {
      ru: "Пример: ступица + замена 35 000–115 000 ₸",
      kk: "Мысал: күпшек + ауыстыру 35 000–115 000 ₸",
      en: "Illustrative: hub bearing + labor 35 000–115 000 ₸",
    },
    symptomDraft: {
      ru: "Ступичный подшипник: нарастающий гул при наборе скорости, усиливается в поворотах.",
      kk: "Күпшек подшипнигі: жылдамдық артқан сайын гуіл күшейеді.",
    },
  },
  {
    id: "transfer_case",
    group: "drivetrain",
    internal: true,
    powertrains: ICE_ONLY,
    name: { ru: "Раздаточная коробка / муфта AWD (Haldex)", kk: "Бөлгіш қорап / AWD муфтасы", en: "AWD transfer case / Haldex coupling" },
    explode: [0.04, -0.24, 0.52],
    stage: [0.28, 0.88],
    focusExplode: 0.92,
    cam: { az: 64, el: 16, r: 2.6 },
    defaultStatus: "ok",
    typicalIssues: {
      ru: "Рывки при повороте руля на малой скорости, отказ насоса муфты Haldex, течь сальников раздатки, износ фрикционов.",
      kk: "Бұрылғанда жұлқыну, Haldex сорғысының ақауы, сальниктен май ағуы.",
      en: "Binding/shudder in tight turns, failed Haldex pump, leaking output seals, worn clutch pack.",
    },
    estimateHint: {
      ru: "Пример: масло + фильтр / ремонт раздатки 45 000–360 000 ₸",
      kk: "Мысал: май ауыстыру / жөндеу 45 000–360 000 ₸",
      en: "Illustrative: fluid service / transfer case 45 000–360 000 ₸",
    },
    symptomDraft: {
      ru: "Раздатка / муфта полного привода AWD: толчки при старте с вывернутым рулём или ошибка полного привода.",
      kk: "Толық жетек муфтасы (AWD): бұрылғанда жұлқыну немесе AWD қатесі.",
    },
  },
  {
    id: "airbag_srs",
    group: "interior",
    internal: true,
    name: { ru: "Блок SRS и подушки безопасности (Airbag)", kk: "SRS блогы және қауіпсіздік жастықтары", en: "SRS Airbag control module & inflators" },
    explode: [-0.12, 0.46, 0.48],
    stage: [0.22, 0.78],
    focusExplode: 0.82,
    cam: { az: 52, el: 28, r: 2.5 },
    defaultStatus: "ok",
    typicalIssues: {
      ru: "Горит красная лампа Airbag/SRS, обрыв контакта под сиденьем или в подрулевом шлейфе, ошибка датчика удара/присутствия пассажира.",
      kk: "Airbag/SRS шамы жанады, орындық асты контактісі немесе соққы датчигі қатесі.",
      en: "Airbag/SRS warning light, under-seat connector fault, clock-spring or impact sensor error.",
    },
    estimateHint: {
      ru: "Пример: диагностика SRS / шлейф / датчик 15 000–120 000 ₸",
      kk: "Мысал: SRS диагностикасы / датчик 15 000–120 000 ₸",
      en: "Illustrative: SRS scan / sensor 15 000–120 000 ₸",
    },
    symptomDraft: {
      ru: "Система SRS / Airbag: горит ошибка подушек безопасности на приборной панели.",
      kk: "SRS / Airbag жүйесі: қауіпсіздік жастығының қатесі жанып тұр.",
    },
  },
  {
    id: "brake_lines",
    group: "brakes_wheels",
    internal: true,
    name: { ru: "Тормозные магистрали и шланги", kk: "Тежегіш магистральдары мен шлангілер", en: "Brake hardlines & braided hoses" },
    explode: [-0.08, -0.32, 0.72],
    stage: [0.28, 0.88],
    focusExplode: 0.9,
    cam: { az: 84, el: 16, r: 2.8 },
    defaultStatus: "ok",
    typicalIssues: {
      ru: "Коррозия стальных трубок под днищем, трещины и вздутие резиновых тормозных шлангов, падение давления и утечка DOT-4.",
      kk: "Түтіктердің тоттануы, резеңке шлангілердің жарылуы, DOT-4 сұйықтығының ағуы.",
      en: "Corroded underbody steel brake pipes, cracked or bulging flex hoses, DOT-4 pressure drop.",
    },
    estimateHint: {
      ru: "Пример: замена шлангов / магистрали + прокачка 25 000–95 000 ₸",
      kk: "Мысал: шланг ауыстыру + ауа шығару 25 000–95 000 ₸",
      en: "Illustrative: hoses / hardline + bleed 25 000–95 000 ₸",
    },
    symptomDraft: {
      ru: "Тормозные трубки / шланги: подозрение на течь тормозной жидкости или коррозию магистрали.",
      kk: "Тежегіш магистральдары: сұйықтық ағуы немесе шланг жарылуы мүмкін.",
    },
  },

  // =========================================================================
  // 8 ELECTRICAL, ELECTRONICS & HVAC (HEATER / A/C / CLIMATE) MODULES
  // =========================================================================
  {
    id: "heater_core",
    group: "interior",
    internal: true,
    name: { ru: "Радиатор печки салона (отопитель)", kk: "Салон пешінің радиаторы (жылытқыш)", en: "Cabin heater core" },
    explode: [-0.08, 0.74, -0.44],
    stage: [0.2, 0.76],
    focusExplode: 0.86,
    cam: { az: -48, el: 24, r: 2.3 },
    defaultStatus: "ok",
    typicalIssues: {
      ru: "Печка дует холодным или еле тёплым воздухом, жирный налёт на лобовом стекле, сладковатый запах антифриза и сырость под ковриком.",
      kk: "Пеш суық ауа үрлейді, әйнек буланады, салонда антифриз иісі немесе ылғал бар.",
      en: "Cold cabin heat, greasy fog on windshield, sweet coolant odor or damp passenger carpet.",
    },
    estimateHint: {
      ru: "Пример: промывка / замена радиатора печки 35 000–240 000 ₸",
      kk: "Мысал: жуу / пеш радиаторын ауыстыру 35 000–240 000 ₸",
      en: "Illustrative: flush / heater core replacement 35 000–240 000 ₸",
    },
    symptomDraft: {
      ru: "Печка (радиатор отопителя): плохо греет салон зимой, запотевают стёкла или пахнет антифризом.",
      kk: "Пеш радиаторы: салон нашар жылынады, әйнек буланады.",
    },
  },
  {
    id: "blower_motor",
    group: "interior",
    internal: true,
    name: { ru: "Моторчик печки и резистор (ёжик)", kk: "Пеш моторчигі және резистор", en: "HVAC blower motor & resistor" },
    explode: [-0.06, 0.46, 0.94],
    stage: [0.2, 0.78],
    focusExplode: 0.84,
    cam: { az: 62, el: 22, r: 2.3 },
    defaultStatus: "ok",
    typicalIssues: {
      ru: "Свист или гул под бардачком при включении печки, вентилятор работает только на максимальной скорости (сгорел резистор) или совсем не крутит.",
      kk: "Пеш қосқанда ысқырық немесе гуіл, желдеткіш тек максималды жылдамдықта істейді.",
      en: "Chirping/squealing behind glovebox, fan works only on max speed (blown resistor), or dead blower.",
    },
    estimateHint: {
      ru: "Пример: резистор / моторчик печки 25 000–115 000 ₸",
      kk: "Мысал: резистор / пеш моторчигі 25 000–115 000 ₸",
      en: "Illustrative: resistor / blower motor 25 000–115 000 ₸",
    },
    symptomDraft: {
      ru: "Моторчик печки / резистор: не регулируются обороты обдува или появился свист под торпедо.",
      kk: "Пеш моторчигі: үрлеу жылдамдығы реттелмейді немесе гуіл шығады.",
    },
  },
  {
    id: "ac_evaporator",
    group: "interior",
    internal: true,
    name: { ru: "Испаритель кондиционера, ТРВ и заслонки климата", kk: "Кондиционер буландырғышы, ТРВ және жапқыштар", en: "A/C evaporator, TXV valve & blend door" },
    explode: [-0.08, 0.72, 0.42],
    stage: [0.22, 0.78],
    focusExplode: 0.86,
    cam: { az: 48, el: 24, r: 2.4 },
    defaultStatus: "ok",
    typicalIssues: {
      ru: "Разная температура из левых и правых дефлекторов (заклинил сервопривод заслонки), запах сырости, обмерзание трубок или утечка фреона в салоне.",
      kk: "Сол және оң жақтан түрлі температура соғады, дымқыл иіс, климат жапқышының ақауы.",
      en: "Uneven left/right cabin temperature (stuck blend-door actuator), musty odor, evaporator leak.",
    },
    estimateHint: {
      ru: "Пример: сервопривод / чистка / испаритель 30 000–260 000 ₸",
      kk: "Мысал: сервожетек / тазалау / буландырғыш 30 000–260 000 ₸",
      en: "Illustrative: actuator / clean / evaporator 30 000–260 000 ₸",
    },
    symptomDraft: {
      ru: "Климат-контроль / испаритель A/C: с одной стороны дует холодным, с другой тёплым, или есть запах сырости.",
      kk: "Климат-бақылау / буландырғыш: бір жақтан суық, екінші жақтан жылы ауа соғады.",
    },
  },
  {
    id: "cabin_filter",
    group: "interior",
    internal: true,
    name: { ru: "Салонный фильтр (угольный / HEPA)", kk: "Салон сүзгісі (көмірлі / HEPA)", en: "Cabin air filter (charcoal / HEPA)" },
    explode: [-0.14, 0.88, 0.96],
    stage: [0.16, 0.72],
    focusExplode: 0.8,
    cam: { az: 56, el: 28, r: 2.2 },
    defaultStatus: "ok",
    typicalIssues: {
      ru: "Сильно ослаб поток воздуха из печки и кондиционера, быстро потеют стёкла в дождь и мороз, пыль и выхлопные запахи в салоне.",
      kk: "Пеш пен кондиционерден ауа әлсіз соғады, әйнек тез буланады, шаң кіреді.",
      en: "Weak HVAC airflow, persistent window fogging, dust and exhaust smells inside cabin.",
    },
    estimateHint: {
      ru: "Пример: замена салонного фильтра 8 000–22 000 ₸",
      kk: "Мысал: салон сүзгісін ауыстыру 8 000–22 000 ₸",
      en: "Illustrative: cabin filter replacement 8 000–22 000 ₸",
    },
    symptomDraft: {
      ru: "Салонный фильтр: слабый обдув печки/кондиционера, запотевают стёкла.",
      kk: "Салон сүзгісі: ауа үрлеуі әлсіз, әйнек буланады.",
    },
  },
  {
    id: "fuse_box",
    group: "engine_bay",
    internal: true,
    name: { ru: "Блок предохранителей и реле (PDC / TIPM)", kk: "Сақтандырғыштар мен реле блогы", en: "Engine bay fuse & relay box (PDC)" },
    explode: [0.22, 1.06, 0.78],
    stage: [0.18, 0.74],
    focusExplode: 0.84,
    cam: { az: 48, el: 28, r: 2.2 },
    defaultStatus: "ok",
    typicalIssues: {
      ru: "Отказ цепи фар, вентилятора, бензонасоса или прикуривателя из-за перегоревшего предохранителя, залипания реле или окисления контактов платы.",
      kk: "Сақтандырғыш күйіп кетуі, реле жабысуы немесе контактілердің тотығуы.",
      en: "Dead circuit (lights, fan, fuel pump) from blown fuse, stuck relay, or corroded PDC busbar.",
    },
    estimateHint: {
      ru: "Пример: диагностика цепей / реле / блок 15 000–160 000 ₸",
      kk: "Мысал: тізбек диагностикасы / реле 15 000–160 000 ₸",
      en: "Illustrative: circuit trace / relay / PDC 15 000–160 000 ₸",
    },
    symptomDraft: {
      ru: "Электрика / блок предохранителей: перестали работать отдельные приборы, реле или цепи питания.",
      kk: "Электрика / сақтандырғыштар блогы: электр тізбектері немесе реле істемейді.",
    },
  },
  {
    id: "bcm_module",
    group: "interior",
    internal: true,
    name: { ru: "Блок комфорта и кузовной электроники (BCM / FRM)", kk: "Жайлылық және кузов электроникасы блогы (BCM)", en: "Body Control Module (BCM / FRM)" },
    explode: [-0.22, 0.44, -0.96],
    stage: [0.22, 0.8],
    focusExplode: 0.86,
    cam: { az: -66, el: 22, r: 2.2 },
    defaultStatus: "ok",
    typicalIssues: {
      ru: "Сбой центрального замка, стеклоподъёмников, поворотников, бесключевого доступа, паразитная утечка тока АКБ ночью.",
      kk: "Орталық құлып, әйнек көтергіш, бұрылыс шамдары ақауы, түнде ток ағуы.",
      en: "Central locking, power window, turn signal, or keyless glitches; overnight parasitic battery drain.",
    },
    estimateHint: {
      ru: "Пример: диагностика электрика / ремонт BCM 30 000–190 000 ₸",
      kk: "Мысал: электрик диагностикасы / BCM жөндеу 30 000–190 000 ₸",
      en: "Illustrative: electrical diagnosis / BCM repair 30 000–190 000 ₸",
    },
    symptomDraft: {
      ru: "Блок комфорта (BCM) / электрика: глючит свет, замки, стеклоподъёмники или идёт утечка тока.",
      kk: "BCM блогы / электрика: жарық, құлып немесе әйнек көтергіш дұрыс істемейді.",
    },
  },
  {
    id: "wiring_harness",
    group: "engine_bay",
    internal: true,
    name: { ru: "Главный жгут проводки и CAN-шина", kk: "Негізгі сым бумасы және CAN-шина", en: "Main wiring harness & CAN bus loom" },
    explode: [0.18, 1.14, -0.26],
    stage: [0.18, 0.74],
    focusExplode: 0.86,
    cam: { az: -36, el: 28, r: 2.3 },
    defaultStatus: "ok",
    typicalIssues: {
      ru: "Перетёртая изоляция жгута, зелень/окисление в разъёмах после мойки, плавающие ошибки по CAN-шине, короткое замыкание или обрыв массы.",
      kk: "Сым оқшаулауының қажалуы, қосқыштардың тотығуы, CAN-шина қателері, қысқа тұйықталу.",
      en: "Chafed wire loom, corroded connector pins, intermittent CAN bus dropouts, short or bad ground.",
    },
    estimateHint: {
      ru: "Пример: прозвонка жгута / ремонт проводки 25 000–145 000 ₸",
      kk: "Мысал: сымды тексеру / жөндеу 25 000–145 000 ₸",
      en: "Illustrative: harness trace / repair 25 000–145 000 ₸",
    },
    symptomDraft: {
      ru: "Электропроводка / CAN-шина: плавающие ошибки датчиков, замыкание или пропадает контакт.",
      kk: "Электр сымдары / CAN-шина: датчиктерде тұрақсыз қателер немесе контакт үзіледі.",
    },
  },
  {
    id: "obd_gateway",
    group: "interior",
    internal: true,
    name: { ru: "Шлюз OBD-II и диагностический разъём", kk: "OBD-II шлюзі және диагностика порты", en: "OBD-II diagnostic port & gateway" },
    explode: [-0.22, 0.16, -0.98],
    stage: [0.24, 0.82],
    focusExplode: 0.88,
    cam: { az: -64, el: 16, r: 2.1 },
    defaultStatus: "ok",
    typicalIssues: {
      ru: "Сканер не видит блоки автомобиля, сбой межсетевого шлюза Gateway (SGW), окисление контактов OBD-II, гирлянда ошибок на панели.",
      kk: "Сканер блоктарды көрмейді, Gateway шлюзі ақауы, аспап панелінде қателер көп.",
      en: "OBD-II scanner fails to connect, Security Gateway (SGW) fault, multiple dash warning codes.",
    },
    estimateHint: {
      ru: "Пример: полная компьютерная диагностика / шлюз 10 000–95 000 ₸",
      kk: "Мысал: компьютерлік диагностика / шлюз 10 000–95 000 ₸",
      en: "Illustrative: full OBD-II scan / gateway 10 000–95 000 ₸",
    },
    symptomDraft: {
      ru: "Диагностика OBD-II / шлюз: на приборке загорелись ошибки, нужна распечатка кодов неисправностей.",
      kk: "OBD-II диагностикасы: аспап панелінде қателер жанды, кодтарды оқу қажет.",
    },
  },

  // =========================================================================
  // 8 DRIVETRAIN, BRAKE HYDRAULICS & STEERING INTERNALS
  // =========================================================================
  {
    id: "clutch_flywheel",
    group: "drivetrain",
    internal: true,
    powertrains: ICE_ONLY,
    name: { ru: "Маховик и гидротрансформатор / сцепление", kk: "Маховик және ілінісу / гидротрансформатор", en: "Flywheel & torque converter / clutch" },
    explode: [0.24, 0.08, 0],
    stage: [0.28, 0.86],
    focusExplode: 0.92,
    cam: { az: -54, el: 18, r: 2.4 },
    defaultStatus: "ok",
    typicalIssues: {
      ru: "Пробуксовка при разгоне, стук двухмассового маховика на холостом ходу, вибрация при блокировке бублика.",
      kk: "Үдеуде сырғу, маховик тарсылы, гидротрансформатор дірілі.",
      en: "Slipping under throttle, dual-mass flywheel rattle at idle, torque converter shudder.",
    },
    estimateHint: {
      ru: "Пример: ремонт бублика / сцепление 150 000–450 000 ₸",
      kk: "Мысал: жөндеу / ілінісу 150 000–450 000 ₸",
      en: "Illustrative: converter / clutch 150 000–450 000 ₸",
    },
    symptomDraft: {
      ru: "Сцепление / гидротрансформатор: пробуксовка оборотов или стук на стыке мотора и КПП.",
      kk: "Ілінісу / маховик: айналым сырғиды немесе КПП түйісінде тарсыл бар.",
    },
  },
  {
    id: "transmission",
    group: "drivetrain",
    internal: true,
    powertrains: ICE_HYBRID,
    name: { ru: "Коробка передач (АКПП / e-CVT)", kk: "Беріліс қорабы (АКПП / e-CVT)", en: "Transmission (Automatic / e-CVT)" },
    explode: [-0.14, -0.18, 0],
    stage: [0.28, 0.88],
    focusExplode: 0.92,
    cam: { az: -58, el: 18, r: 2.9 },
    defaultStatus: "ok",
    typicalIssues: {
      ru: "Пинки и задержки при переключении, аварийный режим, течь поддона ATF, износ соленоидов мехатроника.",
      kk: "Ауыстыру кезіндегі соққылар, апаттық режим, ATF ағуы, соленоид тозуы.",
      en: "Harsh or delayed shifts, limp mode, ATF pan leaks, mechatronics solenoid wear.",
    },
    estimateHint: {
      ru: "Пример: замена масла / ремонт АКПП 90 000–650 000 ₸",
      kk: "Мысал: май ауыстыру / АКПП жөндеу 90 000–650 000 ₸",
      en: "Illustrative: fluid service / rebuild 90 000–650 000 ₸",
    },
    symptomDraft: {
      ru: "Коробка передач (АКПП): толчки или задержки при переключении передач.",
      kk: "Беріліс қорабы (АКПП): беріліс ауысқанда соққы немесе кідіріс бар.",
    },
  },
  {
    id: "driveshaft",
    group: "drivetrain",
    internal: true,
    powertrains: ICE_ONLY,
    name: { ru: "Карданный вал и подвесной подшипник", kk: "Кардан білігі және аспалы подшипник", en: "Driveshaft & center bearing" },
    explode: [-0.32, -0.44, 0],
    stage: [0.3, 0.9],
    focusExplode: 0.94,
    cam: { az: -78, el: 14, r: 3.1 },
    defaultStatus: "ok",
    typicalIssues: {
      ru: "Вибрация по полу при разгоне, надрыв эластичной муфты, гул подвесного подшипника, люфт крестовины.",
      kk: "Үдеуде еден арқылы діріл, муфта жыртылуы, аспалы подшипник гуілі.",
      en: "Floor vibration under acceleration, cracked flex disc (guibo), howling center bearing.",
    },
    estimateHint: {
      ru: "Пример: муфта / подвесной / балансировка 45 000–160 000 ₸",
      kk: "Мысал: муфта / подшипник 45 000–160 000 ₸",
      en: "Illustrative: flex disc / bearing 45 000–160 000 ₸",
    },
    symptomDraft: {
      ru: "Карданный вал: вибрация снизу при разгоне или удар при переключении R/D.",
      kk: "Кардан білігі: үдеуде астынан діріл немесе соққы бар.",
    },
  },
  {
    id: "rear_diff",
    group: "drivetrain",
    internal: true,
    powertrains: ICE_ONLY,
    name: { ru: "Задний редуктор и приводы (ШРУСы)", kk: "Артқы редуктор және жетектер", en: "Rear differential & axles" },
    explode: [-0.62, -0.34, 0],
    stage: [0.3, 0.9],
    focusExplode: 0.92,
    cam: { az: 138, el: 16, r: 2.8 },
    defaultStatus: "ok",
    typicalIssues: {
      ru: "Гул сзади под газом, течь сальников приводов, люфт ШРУСов, потемнение трансмиссионного масла.",
      kk: "Арттан гуіл, жетек сальниктерінен май ағуы, ШРУС бос жүрісі.",
      en: "Rear whine under throttle, leaking axle seals, CV joint play, dark gear oil.",
    },
    estimateHint: {
      ru: "Пример: сальники + масло / ремонт редуктора 40 000–280 000 ₸",
      kk: "Мысал: сальниктер + май / жөндеу 40 000–280 000 ₸",
      en: "Illustrative: seals + fluid / rebuild 40 000–280 000 ₸",
    },
    symptomDraft: {
      ru: "Задний редуктор / приводы: нарастающий гул сзади при движении.",
      kk: "Артқы редуктор: жүріс кезінде арттан гуіл естіледі.",
    },
  },
  {
    id: "steering_rack",
    group: "suspension",
    internal: true,
    name: { ru: "Рулевая рейка и рулевые тяги", kk: "Рульдік рейка және тартқыштар", en: "Steering rack & tie rods" },
    explode: [0.64, -0.52, 0],
    stage: [0.28, 0.88],
    focusExplode: 0.92,
    cam: { az: -36, el: 12, r: 2.6 },
    defaultStatus: "ok",
    typicalIssues: {
      ru: "Люфт и стук при повороте руля, тяжёлый руль (ЭУР/ГУР), порванные пыльники, увод автомобиля.",
      kk: "Рульді бұрғанда бос жүріс пен тарсыл, ауыр руль, шаңқап жыртылуы.",
      en: "Steering play or knock, heavy steering, torn rack boots, alignment pull.",
    },
    estimateHint: {
      ru: "Пример: ремонт рейки / тяги 80 000–280 000 ₸",
      kk: "Мысал: рейка жөндеу / тартқыштар 80 000–280 000 ₸",
      en: "Illustrative: rack repair / tie rods 80 000–280 000 ₸",
    },
    symptomDraft: {
      ru: "Рулевая рейка: люфт, стук при повороте руля или тугое управление.",
      kk: "Рульдік рейка: рульде бос жүріс немесе бұрылғанда тарсылдау бар.",
    },
  },
  {
    id: "sway_bar",
    group: "suspension",
    internal: true,
    name: { ru: "Стабилизатор и стойки стабилизатора", kk: "Тұрақтандырғыш және тіректері", en: "Front sway bar & end links" },
    explode: [0.98, -0.5, 0],
    stage: [0.26, 0.86],
    focusExplode: 0.9,
    cam: { az: -26, el: 12, r: 2.6 },
    defaultStatus: "ok",
    typicalIssues: {
      ru: "Мелкий дробный стук на «гребёнке» и лежачих полицейских, скрип втулок стабилизатора.",
      kk: "Ұсақ кедір-бұдырда тықыл, втулкалардың сықырлауы.",
      en: "Light rattling over small bumps, creaking sway bar bushings, worn end links.",
    },
    estimateHint: {
      ru: "Пример: стойки + втулки 20 000–55 000 ₸",
      kk: "Мысал: тіректер + втулкалар 20 000–55 000 ₸",
      en: "Illustrative: end links + bushings 20 000–55 000 ₸",
    },
    symptomDraft: {
      ru: "Стабилизатор поперечной устойчивости: мелкий стук спереди на неровностях.",
      kk: "Тұрақтандырғыш: ұсақ шұңқырларда алдынан тықыл естіледі.",
    },
  },
  {
    id: "abs_module",
    group: "brakes_wheels",
    internal: true,
    name: { ru: "Блок ABS / ESP (гидроблок)", kk: "ABS / ESP блогы", en: "ABS / ESP hydraulic module" },
    explode: [0.16, 0.82, -1.24],
    stage: [0.2, 0.78],
    focusExplode: 0.85,
    cam: { az: -58, el: 22, r: 2.2 },
    defaultStatus: "ok",
    typicalIssues: {
      ru: "Горят лампы ABS/DSC/ESP, ложное срабатывание ABS на сухом асфальте, ошибка датчика скорости колеса.",
      kk: "ABS/ESP шамдары жанады, құрғақ жолда ABS қосылады, дөңгелек датчигі қатесі.",
      en: "ABS/ESP warning lamps, false ABS pulsing, wheel speed sensor or pump motor fault.",
    },
    estimateHint: {
      ru: "Пример: датчик / ремонт гидроблока 25 000–210 000 ₸",
      kk: "Мысал: датчик / блок жөндеу 25 000–210 000 ₸",
      en: "Illustrative: sensor / module repair 25 000–210 000 ₸",
    },
    symptomDraft: {
      ru: "Система ABS / ESP: загорелись индикаторы стабилизации и ABS на приборной панели.",
      kk: "ABS / ESP жүйесі: аспап панелінде ABS/ESP шамдары жанды.",
    },
  },
  {
    id: "brake_booster",
    group: "brakes_wheels",
    internal: true,
    name: { ru: "Вакуумный усилитель и ГТЦ", kk: "Вакуумды күшейткіш және ГТЦ", en: "Brake booster & master cylinder" },
    explode: [0.12, 1.06, -0.58],
    stage: [0.2, 0.78],
    focusExplode: 0.86,
    cam: { az: -48, el: 26, r: 2.2 },
    defaultStatus: "ok",
    typicalIssues: {
      ru: "Тугой или «ватный» ход педали тормоза, шипение при нажатии, падение уровня тормозной жидкости.",
      kk: "Тежегіш педалі қатты немесе жұмсақ, басқанда ысылдау, сұйықтық деңгейінің түсуі.",
      en: "Hard or spongy brake pedal, hissing on press, dropping brake fluid level.",
    },
    estimateHint: {
      ru: "Пример: жидкость / ГТЦ / усилитель 30 000–170 000 ₸",
      kk: "Мысал: сұйықтық / ГТЦ 30 000–170 000 ₸",
      en: "Illustrative: flush / master cylinder 30 000–170 000 ₸",
    },
    symptomDraft: {
      ru: "Усилитель тормозов / ГТЦ: педаль тормоза стала тугой или проваливается.",
      kk: "Тежегіш күшейткіші: педаль қатты немесе басылып кетеді.",
    },
  },

  // --- 4 Suspension Coilover Struts ---
  suspensionPart("fl", true, -1, "перед. лев.", "алд. сол", "front left"),
  suspensionPart("fr", true, 1, "перед. прав.", "алд. оң", "front right"),
  suspensionPart("rl", false, -1, "задн. лев.", "арт. сол", "rear left"),
  suspensionPart("rr", false, 1, "задн. прав.", "арт. оң", "rear right"),

  // --- 3 Exhaust & Fuel Internals ---
  {
    id: "catalyst",
    group: "exhaust_fuel",
    internal: true,
    powertrains: ICE_HYBRID,
    name: { ru: "Катализатор и резонатор", kk: "Катализатор және резонатор", en: "Catalytic converter & resonator" },
    explode: [-0.14, -0.68, -0.56],
    stage: [0.28, 0.88],
    focusExplode: 0.92,
    cam: { az: -124, el: 14, r: 2.9 },
    defaultStatus: "ok",
    typicalIssues: {
      ru: "Ошибка P0420/P0430, снижение тяги на высоких оборотах, звон сот катализатора, запах выхлопа.",
      kk: "P0420/P0430 қатесі, жоғары айналымда тарту күшінің түсуі, катализатор сылдыры.",
      en: "P0420/P0430 codes, high-RPM restriction, rattling substrate, exhaust odor.",
    },
    estimateHint: {
      ru: "Пример: эндоскопия / замена 40 000–350 000 ₸",
      kk: "Мысал: эндоскопия / ауыстыру 40 000–350 000 ₸",
      en: "Illustrative: borescope / replace 40 000–350 000 ₸",
    },
    symptomDraft: {
      ru: "Катализатор / выхлоп: ошибка по эффективности катализатора (P0420), запах выхлопа.",
      kk: "Катализатор / пайдаланылған газ: катализатор қатесі, бөгде иіс немесе шу.",
    },
  },
  {
    id: "fuel_tank",
    group: "exhaust_fuel",
    internal: true,
    powertrains: ICE_HYBRID,
    name: { ru: "Топливный бак", kk: "Отын багы", en: "Saddle fuel tank" },
    explode: [-0.84, -0.58, 0.46],
    stage: [0.3, 0.9],
    focusExplode: 0.92,
    cam: { az: 132, el: 16, r: 3.0 },
    defaultStatus: "ok",
    typicalIssues: {
      ru: "Ошибки вентиляции паров (EVAP), запах бензина возле задней арки, отстрел пистолета на заправке.",
      kk: "EVAP желдету қателері, артқы бөліктен бензин иісі.",
      en: "EVAP vent leaks, fuel odor near rear arch, premature pump shutoff when refueling.",
    },
    estimateHint: {
      ru: "Пример: клапан EVAP / осмотр бака 30 000–140 000 ₸",
      kk: "Мысал: EVAP клапаны / бакті тексеру 30 000–140 000 ₸",
      en: "Illustrative: EVAP valve / inspection 30 000–140 000 ₸",
    },
    symptomDraft: {
      ru: "Топливный бак: запах бензина или ошибка вентиляции топливного бака (EVAP).",
      kk: "Отын багы: бензин иісі немесе EVAP қатесі.",
    },
  },
  {
    id: "fuel_pump",
    group: "exhaust_fuel",
    internal: true,
    powertrains: ICE_HYBRID,
    name: { ru: "Бензонасос и топливный фильтр", kk: "Бензонасос және отын сүзгісі", en: "In-tank fuel pump & filter" },
    explode: [-0.84, -0.1, 0.78],
    stage: [0.28, 0.88],
    focusExplode: 0.9,
    cam: { az: 122, el: 22, r: 2.5 },
    defaultStatus: "ok",
    typicalIssues: {
      ru: "Падение давления подачи, глохнет в жару или на четверти бака, громкий гул насоса, завышенный расход.",
      kk: "Отын қысымының түсуі, қозғалтқыш сөнеді, сорғы қатты гуілдейді.",
      en: "Low feed pressure, stalling when warm or low fuel, loud pump hum, high consumption.",
    },
    estimateHint: {
      ru: "Пример: фильтр / модуль насоса 45 000–160 000 ₸",
      kk: "Мысал: сүзгі / сорғы модулі 45 000–160 000 ₸",
      en: "Illustrative: filter / pump module 45 000–160 000 ₸",
    },
    symptomDraft: {
      ru: "Бензонасос / топливный фильтр: провалы при разгоне, глохнет или слышен гул сзади.",
      kk: "Бензонасос: үдеуде үзіліс бар немесе арттан сорғы гуілдейді.",
    },
  },

  // --- 4x4 Wheels & Brakes (16 parts from car.glb) ---
  ...wheelParts("fl", true, -1, "перед. лев.", "алд. сол", "front left"),
  ...wheelParts("fr", true, 1, "перед. прав.", "алд. оң", "front right"),
  ...wheelParts("rl", false, -1, "задн. лев.", "арт. сол", "rear left"),
  ...wheelParts("rr", false, 1, "задн. прав.", "арт. оң", "rear right"),

  // --- Exterior Panels, Glass, Lights, Cabin, Chassis, Exhaust (from car.glb) ---
  // Raised high & wide so ALL 30 engine parts and drivetrain float 100% unobstructed!
  {
    id: "hood",
    group: "body_exterior",
    name: { ru: "Капот", kk: "Капот", en: "Hood / Bonnet" },
    explode: [1.15, 2.05, 0],
    stage: [0.02, 0.44],
    focusExplode: 0.3,
    cam: { az: -28, el: 24, r: 4.5 },
    defaultStatus: "ok",
    typicalIssues: {
      ru: "Перекос зазоров, неисправность газовых упоров или замка капота, кузовной ремонт.",
      kk: "Саңылаулардың қисаюы, газ тіректерінің немесе құлыптың ақауы.",
      en: "Panel gap misalignment, weak hood struts, latch wear, paint/dent repair.",
    },
    estimateHint: {
      ru: "Пример: покраска / регулировка 60 000–180 000 ₸",
      kk: "Мысал: бояу / реттеу 60 000–180 000 ₸",
      en: "Illustrative: paint / alignment 60 000–180 000 ₸",
    },
    symptomDraft: {
      ru: "Капот / передняя часть: требуется осмотр подкапотного пространства или кузовной ремонт.",
      kk: "Капот / алдыңғы бөлік: капот астын тексеру немесе шанақ жөндеу қажет.",
    },
  },
  {
    id: "boot",
    group: "body_exterior",
    name: { ru: "Крышка багажника", kk: "Жүксалғыш қақпағы", en: "Trunk / Boot lid" },
    explode: [-1.25, 1.65, 0],
    stage: [0.06, 0.54],
    focusExplode: 0.35,
    cam: { az: 150, el: 24, r: 4.4 },
    defaultStatus: "ok",
    typicalIssues: {
      ru: "Привод крышки багажника, замок, уплотнитель (попадание влаги).",
      kk: "Жүксалғыш жетегі, құлып, тығыздағыш (ылғал кіруі).",
      en: "Power liftgate actuator, latch, weather seal moisture intrusion.",
    },
    estimateHint: {
      ru: "Пример: замок / привод 35 000–140 000 ₸",
      kk: "Мысал: құлып / жетек 35 000–140 000 ₸",
      en: "Illustrative: latch / actuator 35 000–140 000 ₸",
    },
    symptomDraft: {
      ru: "Багажник: проблемы с замком, приводом или уплотнителем.",
      kk: "Жүксалғыш: құлып, жетек немесе тығыздағыш ақауы.",
    },
  },
  {
    id: "front_bumper",
    group: "body_exterior",
    name: { ru: "Передний бампер и решётка", kk: "Алдыңғы бампер және тор", en: "Front bumper & grille" },
    explode: [2.48, -0.08, 0],
    stage: [0.04, 0.5],
    focusExplode: 0.35,
    cam: { az: -16, el: 12, r: 4.2 },
    defaultStatus: "ok",
    typicalIssues: {
      ru: "Повреждение креплений, парктроников, радара или воздуховодов охлаждения.",
      kk: "Бекіткіштердің, парктрониктердің немесе ауа арналарының зақымдануы.",
      en: "Broken mounts, parking sensors, radar bracket, or cooling ducts.",
    },
    estimateHint: {
      ru: "Пример: ремонт / покраска 70 000–240 000 ₸",
      kk: "Мысал: жөндеу / бояу 70 000–240 000 ₸",
      en: "Illustrative: repair / paint 70 000–240 000 ₸",
    },
    symptomDraft: {
      ru: "Передний бампер / парктроники: повреждения или сбой датчиков спереди.",
      kk: "Алдыңғы бампер / парктрониктер: зақым немесе датчик ақауы.",
    },
  },
  {
    id: "rear_bumper",
    group: "body_exterior",
    name: { ru: "Задний бампер и диффузор", kk: "Артқы бампер және диффузор", en: "Rear bumper & diffuser" },
    explode: [-1.95, -0.06, 0],
    stage: [0.08, 0.58],
    focusExplode: 0.4,
    cam: { az: 162, el: 14, r: 4.2 },
    defaultStatus: "ok",
    typicalIssues: {
      ru: "Датчики парковки, усилитель бампера, скрытые повреждения после наезда сзади.",
      kk: "Тұрақ датчиктері, бампер күшейткіші, жасырын зақымдар.",
      en: "Parking sensors, impact beam, hidden rear-end impact damage.",
    },
    estimateHint: {
      ru: "Пример: ремонт / датчики 60 000–220 000 ₸",
      kk: "Мысал: жөндеу / датчиктер 60 000–220 000 ₸",
      en: "Illustrative: repair / sensors 60 000–220 000 ₸",
    },
    symptomDraft: {
      ru: "Задний бампер: повреждение или ошибки задних парктроников.",
      kk: "Артқы бампер: зақым немесе артқы парктроник қателері.",
    },
  },
  {
    id: "door_left",
    group: "body_exterior",
    name: { ru: "Левая дверь", kk: "Сол жақ есік", en: "Left door" },
    explode: [-0.04, 0.36, -1.52],
    stage: [0.08, 0.62],
    focusExplode: 0.5,
    cam: { az: -82, el: 14, r: 4.4 },
    defaultStatus: "ok",
    typicalIssues: {
      ru: "Стеклоподъёмник, актуатор замка, петли, проводка в гофре двери.",
      kk: "Әйнек көтергіш, құлып актуаторы, топсалар, есік сымдары.",
      en: "Window regulator, door lock actuator, hinges, wiring loom.",
    },
    estimateHint: {
      ru: "Пример: замок / стеклоподъёмник 35 000–120 000 ₸",
      kk: "Мысал: құлып / әйнек көтергіш 35 000–120 000 ₸",
      en: "Illustrative: latch / regulator 35 000–120 000 ₸",
    },
    symptomDraft: {
      ru: "Левая дверь: неисправность замка, стеклоподъёмника или шум уплотнителя.",
      kk: "Сол жақ есік: құлып немесе әйнек көтергіш ақауы.",
    },
  },
  {
    id: "door_right",
    group: "body_exterior",
    name: { ru: "Правая дверь", kk: "Оң жақ есік", en: "Right door" },
    explode: [-0.04, 0.36, 1.52],
    stage: [0.08, 0.62],
    focusExplode: 0.5,
    cam: { az: 82, el: 14, r: 4.4 },
    defaultStatus: "ok",
    typicalIssues: {
      ru: "Стеклоподъёмник, актуатор замка, петли, кузовные работы.",
      kk: "Әйнек көтергіш, құлып актуаторы, топсалар, шанақ жұмыстары.",
      en: "Window regulator, lock actuator, hinges, bodywork.",
    },
    estimateHint: {
      ru: "Пример: замок / стеклоподъёмник 35 000–120 000 ₸",
      kk: "Мысал: құлып / әйнек көтергіш 35 000–120 000 ₸",
      en: "Illustrative: latch / regulator 35 000–120 000 ₸",
    },
    symptomDraft: {
      ru: "Правая дверь: неисправность замка, стеклоподъёмника или шум.",
      kk: "Оң жақ есік: құлып немесе әйнек көтергіш ақауы.",
    },
  },
  {
    id: "mirror_left",
    group: "body_exterior",
    name: { ru: "Левое зеркало", kk: "Сол жақ айна", en: "Left mirror" },
    explode: [0.16, 0.58, -2.06],
    stage: [0.06, 0.58],
    focusExplode: 0.45,
    cam: { az: -64, el: 16, r: 3.0 },
    defaultStatus: "ok",
    typicalIssues: {
      ru: "Складывание, обогрев, датчик слепых зон, повторитель поворота.",
      kk: "Бүктелу, қыздыру, соқыр аймақ датчигі, бұрылыс қайталағышы.",
      en: "Folding motor, heater, blind-spot sensor, turn signal.",
    },
    estimateHint: {
      ru: "Пример: элемент / корпус 25 000–130 000 ₸",
      kk: "Мысал: айна элементі / корпус 25 000–130 000 ₸",
      en: "Illustrative: glass / assembly 25 000–130 000 ₸",
    },
    symptomDraft: {
      ru: "Левое зеркало: не работает обогрев, складывание или регулировка.",
      kk: "Сол жақ айна: қыздыру немесе бүктелу жұмыс істемейді.",
    },
  },
  {
    id: "mirror_right",
    group: "body_exterior",
    name: { ru: "Правое зеркало", kk: "Оң жақ айна", en: "Right mirror" },
    explode: [0.16, 0.58, 2.06],
    stage: [0.06, 0.58],
    focusExplode: 0.45,
    cam: { az: 64, el: 16, r: 3.0 },
    defaultStatus: "ok",
    typicalIssues: {
      ru: "Складывание, обогрев, камера кругового обзора, регулировка.",
      kk: "Бүктелу, қыздыру, шолу камерасы, реттеу.",
      en: "Folding motor, heater, surround camera, adjustment.",
    },
    estimateHint: {
      ru: "Пример: элемент / корпус 25 000–130 000 ₸",
      kk: "Мысал: айна элементі / корпус 25 000–130 000 ₸",
      en: "Illustrative: glass / assembly 25 000–130 000 ₸",
    },
    symptomDraft: {
      ru: "Правое зеркало: не работает обогрев, складывание или регулировка.",
      kk: "Оң жақ айна: қыздыру немесе бүктелу жұмыс істемейді.",
    },
  },
  {
    id: "glass",
    group: "glass_lights",
    name: { ru: "Остекление (лобовое и стёкла)", kk: "Әйнектер (алдыңғы және бүйірлік)", en: "Windshield & glazing" },
    explode: [-0.08, 2.38, 0],
    stage: [0.04, 0.52],
    focusExplode: 0.45,
    cam: { az: -36, el: 28, r: 5.0 },
    defaultStatus: "ok",
    typicalIssues: {
      ru: "Трещины, протечка вклейки, калибровка камер ADAS после замены лобового стекла.",
      kk: "Жарықшақтар, су өткізу, ауыстырған соң ADAS камерасын калибрлеу.",
      en: "Cracks, seal leaks, ADAS camera recalibration after replacement.",
    },
    estimateHint: {
      ru: "Пример: стекло + калибровка 80 000–290 000 ₸",
      kk: "Мысал: әйнек + калибрлеу 80 000–290 000 ₸",
      en: "Illustrative: glass + calibration 80 000–290 000 ₸",
    },
    symptomDraft: {
      ru: "Лобовое / стёкла: трещина, протечка или требуется калибровка датчиков.",
      kk: "Алдыңғы әйнек: жарықшақ немесе датчиктерді калибрлеу қажет.",
    },
  },
  {
    id: "headlights",
    group: "glass_lights",
    name: { ru: "Передняя оптика (фары LED)", kk: "Алдыңғы оптика (LED фаралар)", en: "LED Headlights" },
    explode: [2.04, 0.42, 0],
    stage: [0.06, 0.54],
    focusExplode: 0.4,
    cam: { az: -18, el: 16, r: 3.6 },
    defaultStatus: "ok",
    typicalIssues: {
      ru: "Запотевание блока фары, сбой блока розжига/LED-драйвера, корректор угла наклона.",
      kk: "Фараның булануы, LED-драйвер ақауы, жарық бұрышын реттегіш.",
      en: "Condensation, LED driver module fault, auto-leveling actuator.",
    },
    estimateHint: {
      ru: "Пример: блок / герметизация 45 000–320 000 ₸",
      kk: "Мысал: блок / герметизация 45 000–320 000 ₸",
      en: "Illustrative: module / reseal 45 000–320 000 ₸",
    },
    symptomDraft: {
      ru: "Фары: запотевание, не горит ближний/ДХО или ошибка корректора.",
      kk: "Фаралар: булану, жарық жанбайды немесе корректор қатесі.",
    },
  },
  {
    id: "taillights",
    group: "glass_lights",
    name: { ru: "Задние фонари и стоп-сигнал", kk: "Артқы шамдар және стоп-сигнал", en: "Taillights & brake lamp" },
    explode: [-1.58, 0.42, 0],
    stage: [0.1, 0.6],
    focusExplode: 0.45,
    cam: { az: 158, el: 16, r: 3.8 },
    defaultStatus: "ok",
    typicalIssues: {
      ru: "Отказ диодных секций, попадание влаги, окисление разъёмов.",
      kk: "Диод секцияларының сөнуі, ылғал кіруі, қосқыштардың тотығуы.",
      en: "Failed LED segments, moisture ingress, corroded connectors.",
    },
    estimateHint: {
      ru: "Пример: ремонт / фонарь 35 000–190 000 ₸",
      kk: "Мысал: жөндеу / шам 35 000–190 000 ₸",
      en: "Illustrative: repair / unit 35 000–190 000 ₸",
    },
    symptomDraft: {
      ru: "Задние фонари: не горит стоп-сигнал или габарит.",
      kk: "Артқы шамдар: стоп-сигнал немесе габарит жанбайды.",
    },
  },
  {
    id: "body_shell",
    group: "body_exterior",
    name: { ru: "Кузовной каркас", kk: "Шанақ қаңқасы", en: "Unibody shell" },
    explode: [-0.22, 1.58, 0],
    stage: [0.1, 0.68],
    focusExplode: 0.6,
    cam: { az: -38, el: 22, r: 6.4 },
    defaultStatus: "ok",
    typicalIssues: {
      ru: "Геометрия кузова, коррозия порогов/арок, шумоизоляция и дренажи.",
      kk: "Шанақ геометриясы, табалдырық/арка тоттануы, дренаждар.",
      en: "Body geometry, sill/arch corrosion, cabin drainage and seals.",
    },
    estimateHint: {
      ru: "Пример: проверка геометрии / кузовные работы по осмотру",
      kk: "Мысал: геометрияны тексеру / шанақ жұмыстары қарау бойынша",
      en: "Illustrative: inspection-based bodywork estimate",
    },
    symptomDraft: {
      ru: "Кузов: требуется проверка геометрии, зазоров или следов коррозии.",
      kk: "Шанақ: геометрияны немесе саңылауларды тексеру қажет.",
    },
  },
  {
    id: "chassis",
    group: "drivetrain",
    name: { ru: "Шасси, лонжероны и подрамники", kk: "Шасси, лонжерондар және кіші рамалар", en: "Structural chassis & subframes" },
    explode: [-0.08, -0.68, 0],
    stage: [0.16, 0.74],
    focusExplode: 0.8,
    cam: { az: -42, el: 10, r: 5.8 },
    defaultStatus: "ok",
    typicalIssues: {
      ru: "Повреждение защиты картера, подрамника, сайлентблоков и креплений днища.",
      kk: "Картер қорғанысының, кіші раманың және сайлентблоктардың зақымдануы.",
      en: "Skid plate, subframe bushings, underbody shield or mount damage.",
    },
    estimateHint: {
      ru: "Пример: осмотр на подъёмнике / сайлентблоки 25 000–140 000 ₸",
      kk: "Мысал: көтергіште қарау / сайлентблоктар 25 000–140 000 ₸",
      en: "Illustrative: lift inspection / bushings 25 000–140 000 ₸",
    },
    symptomDraft: {
      ru: "Днище / подрамник: удар снизу или посторонний стук под автомобилем.",
      kk: "Астыңғы бөлік / шасси: астынан соққы немесе бөгде тарсылдау.",
    },
  },
  {
    id: "exhaust",
    group: "exhaust_fuel",
    powertrains: ICE_HYBRID,
    name: { ru: "Выхлопная система (глушитель)", kk: "Шығару жүйесі (бәсеңдеткіш)", en: "Exhaust muffler & tips" },
    explode: [-1.52, -0.62, 0],
    stage: [0.22, 0.82],
    focusExplode: 0.78,
    cam: { az: 146, el: 14, r: 3.8 },
    defaultStatus: "ok",
    typicalIssues: {
      ru: "Прогар гофры или фланцев, громкий рёв выхлопа, дребезжание заслонки или подвесов.",
      kk: "Гофраның күйіп тесілуі, қатты гүріл, бекіткіштердің дірілдеуі.",
      en: "Flex-pipe leak, loud exhaust roar, rattling valve or hangers.",
    },
    estimateHint: {
      ru: "Пример: гофра / сварка / глушитель 25 000–150 000 ₸",
      kk: "Мысал: гофра / дәнекерлеу 25 000–150 000 ₸",
      en: "Illustrative: flex pipe / muffler 25 000–150 000 ₸",
    },
    symptomDraft: {
      ru: "Выхлопная система: усилился шум/рёв глушителя или чувствуется запах выхлопа.",
      kk: "Шығару жүйесі: шу күшейді немесе газ иісі сезіледі.",
    },
  },
  {
    id: "interior",
    group: "interior",
    name: { ru: "Салон и электроника (OBD / климат)", kk: "Салон және электроника (OBD / климат)", en: "Cabin & electronics (OBD / HVAC)" },
    explode: [-0.24, 0.44, 0],
    stage: [0.22, 0.76],
    focusExplode: 0.65,
    cam: { az: -50, el: 30, r: 4.5 },
    defaultStatus: "ok",
    typicalIssues: {
      ru: "Ошибки блоков комфорта, печка/кондиционер, датчики подушек безопасности, чтение кодов OBD-II.",
      kk: "Электроника қателері, пеш/кондиционер, қауіпсіздік жастықтары, OBD-II оқу.",
      en: "Body module faults, HVAC/AC issues, airbag sensors, OBD-II scan.",
    },
    estimateHint: {
      ru: "Пример: компьютерная диагностика 10 000–25 000 ₸",
      kk: "Мысал: компьютерлік диагностика 10 000–25 000 ₸",
      en: "Illustrative: OBD-II scan 10 000–25 000 ₸",
    },
    symptomDraft: {
      ru: "Салон / климат / электроника: ошибки на приборной панели или проблемы с кондиционером/печкой.",
      kk: "Салон / климат / электроника: аспап панелінде қателер немесе пеш/кондиционер ақауы.",
    },
  },
  {
    id: "steering_wheel",
    group: "interior",
    name: { ru: "Рулевое колесо и колонка", kk: "Руль дөңгелегі және баған", en: "Steering wheel & column" },
    explode: [-0.04, 0.78, -0.34],
    stage: [0.2, 0.74],
    focusExplode: 0.72,
    cam: { az: -48, el: 28, r: 3.2 },
    defaultStatus: "ok",
    typicalIssues: {
      ru: "Шлейф руля (подрулевой), вибрация на руле, ошибки кнопок или ЭУР.",
      kk: "Руль шлейфі, рульдегі діріл, батырма немесе ЭУР қателері.",
      en: "Clock spring, steering wheel vibration, EPS or switch faults.",
    },
    estimateHint: {
      ru: "Пример: шлейф / диагностика ЭУР 25 000–90 000 ₸",
      kk: "Мысал: шлейф / ЭУР диагностикасы 25 000–90 000 ₸",
      en: "Illustrative: clock spring / EPS check 25 000–90 000 ₸",
    },
    symptomDraft: {
      ru: "Руль / рулевая колонка: вибрация на руле или ошибка усилителя руля.",
      kk: "Руль: діріл немесе руль күшейткішінің қатесі.",
    },
  },
];

export const PART_MAP: Record<PartId, PartSpec> = Object.fromEntries(
  PARTS.map((p) => [p.id, p]),
) as Record<PartId, PartSpec>;

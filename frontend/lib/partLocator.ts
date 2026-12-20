// Pure AI Symptom-to-3D-Part Locator (RU / KK / EN) across all 85 car parts (ICE, Hybrid, EV).
// Maps free-text driver descriptions to the exact or nearest 3D automotive component(s)
// with directional awareness (front/rear, left/right), powertrain awareness, and honest proximity fallback.

import type { PartId, Powertrain } from "../app/studio/parts";

const EV_ONLY_IDS = new Set<PartId>(["hv_battery", "onboard_charger", "heat_pump"]);
const HYBRID_ONLY_IDS = new Set<PartId>(["hybrid_battery"]);
const HYBRID_EV_IDS = new Set<PartId>(["electric_motor_front", "electric_motor_rear", "inverter", "hv_cables"]);
const ICE_ONLY_IDS = new Set<PartId>([
  "serpentine_belt",
  "turbo",
  "boost_pipes",
  "intercooler",
  "ac_compressor",
  "alternator",
  "starter",
  "clutch_flywheel",
  "driveshaft",
  "rear_diff",
  "transfer_case",
]);
const ICE_HYBRID_IDS = new Set<PartId>([
  "valve_cover",
  "ignition_coils",
  "cylinder_head",
  "head_gasket",
  "engine",
  "crankshaft",
  "oil_pan",
  "timing_chain",
  "water_pump",
  "thermostat",
  "oil_filter",
  "exhaust_manifold",
  "egr_valve",
  "o2_sensor",
  "intake_manifold",
  "throttle_body",
  "air_filter",
  "fuel_rail",
  "engine_mounts",
  "transmission",
  "catalyst",
  "fuel_tank",
  "fuel_pump",
  "exhaust",
]);

function partExistsIn(id: PartId, pt: Powertrain): boolean {
  if (pt === "ice") return !EV_ONLY_IDS.has(id) && !HYBRID_ONLY_IDS.has(id) && !HYBRID_EV_IDS.has(id);
  if (pt === "hybrid") return !EV_ONLY_IDS.has(id) && !ICE_ONLY_IDS.has(id);
  return !HYBRID_ONLY_IDS.has(id) && !ICE_ONLY_IDS.has(id) && !ICE_HYBRID_IDS.has(id);
}

export type PartMatchResult = {
  primary: PartId | null;
  related: PartId[];
  confidence: "exact" | "nearby" | "none";
  matchedTerms: string[];
  reason: { ru: string; kk: string; en: string };
};

type Rule = {
  id: string;
  re: RegExp;
  weight: number;
  parts: (dir: Dir, text: string, pt: Powertrain) => { primary: PartId; related: PartId[] };
  label: { ru: string; kk: string; en: string };
};

type Dir = {
  front: boolean;
  rear: boolean;
  left: boolean;
  right: boolean;
};

function detectDirection(text: string): Dir {
  return {
    front: /(?:^|[^\p{L}])(?:перед|спереди|нос|капот|алд|front)/iu.test(text),
    rear: /(?:^|[^\p{L}])(?:задн|сзади|багаж|артқ|rear|back)/iu.test(text),
    left: /(?:^|[^\p{L}])(?:лев|слева|водительск|сол(?:$|[^\p{L}])|left)/iu.test(text),
    right: /(?:^|[^\p{L}])(?:прав[аоыуеяь]|справа|пассажир|оң(?:$|[^\p{L}])|right)/iu.test(text),
  };
}

function pickCorner(
  d: Dir,
  prefix: "suspension" | "rotor" | "caliper" | "wheel" | "tyre",
): { primary: PartId; related: PartId[] } {
  const f = d.rear && !d.front ? "r" : "f";
  const s = d.right && !d.left ? "r" : "l";
  const primary = `${prefix}_${f}${s}` as PartId;
  const opposite = `${prefix}_${f}${s === "l" ? "r" : "l"}` as PartId;
  if (prefix === "rotor") {
    return { primary, related: [`caliper_${f}${s}` as PartId, opposite, "abs_module"] };
  }
  if (prefix === "caliper") {
    return { primary, related: [`rotor_${f}${s}` as PartId, opposite, "brake_booster"] };
  }
  if (prefix === "suspension") {
    return {
      primary,
      related: f === "f" ? [opposite, "steering_rack", "sway_bar"] : [opposite, "chassis"],
    };
  }
  if (prefix === "wheel" || prefix === "tyre") {
    return {
      primary,
      related: [
        `${prefix === "wheel" ? "tyre" : "wheel"}_${f}${s}` as PartId,
        `suspension_${f}${s}` as PartId,
      ],
    };
  }
  return { primary, related: [opposite] };
}

const EXACT_RULES: Rule[] = [
  // =========================================================================
  // ELECTRIFIED / HYBRID (HEV) & FULL-EV POWERTRAIN RULES
  // =========================================================================
  {
    id: "hv_battery",
    re: /тягов[а-я]*\s+батаре|высоковольтн[а-я]*\s+батаре|деградац.*батаре|запас\s+хода|p0a80|check\s+hybrid|ввб|ячейк.*батаре|bms|soh|traction\s+battery|hv\s+battery|hybrid\s+battery/iu,
    weight: 13,
    parts: (_d, text, pt) => {
      const isHybrid = pt === "hybrid" || /гибрид|hybrid|p0a80/i.test(text);
      return isHybrid
        ? { primary: "hybrid_battery", related: ["inverter", "hv_cables", "electric_motor_front"] }
        : { primary: "hv_battery", related: ["inverter", "hv_cables", "heat_pump"] };
    },
    label: {
      ru: "Высоковольтная тяговая батарея (ВВБ)",
      kk: "Жоғары вольтты тарту батареясы (ВВБ)",
      en: "High-voltage traction battery pack",
    },
  },
  {
    id: "inverter",
    re: /инвертор|dc.?dc|рекуперац|p0a94|igbt|inverter/i,
    weight: 12,
    parts: (_d, _t, pt) => ({
      primary: "inverter",
      related: [pt === "hybrid" ? "hybrid_battery" : "hv_battery", "electric_motor_front", "hv_cables"],
    }),
    label: {
      ru: "Инвертор и DC-DC преобразователь",
      kk: "Инвертор және DC-DC түрлендіргіш",
      en: "Power inverter & DC-DC converter",
    },
  },
  {
    id: "onboard_charger",
    re: /порт\s+заряд|зарядн[а-я]*\s+порт|не\s+заряжа|медленн[а-я]*\s+заряд|ccs|type\s*2|\bobc\b|onboard\s+charger/iu,
    weight: 12,
    parts: () => ({ primary: "onboard_charger", related: ["hv_battery", "inverter", "hv_cables"] }),
    label: {
      ru: "Бортовое ЗУ (OBC) и порт зарядки",
      kk: "Борттық зарядтағыш (OBC) және порт",
      en: "On-board charger (OBC) & charge port",
    },
  },
  {
    id: "heat_pump",
    re: /теплов[а-я]*\s+насос|чиллер|термоменеджмент|octovalve|heat\s+pump/i,
    weight: 12,
    parts: () => ({ primary: "heat_pump", related: ["hv_battery", "radiator", "cooling_fan"] }),
    label: {
      ru: "Тепловой насос и термоменеджмент батареи",
      kk: "Жылу сорғысы және батарея терможүйесі",
      en: "Heat pump & battery thermal chiller",
    },
  },
  {
    id: "hv_cables",
    re: /изоляц[а-я]*\s+высок|оранжев[а-я]*\s+кабел|высоковольтн[а-я]*\s+провод|hvil|\bbdu\b|isolation\s+fault/iu,
    weight: 12,
    parts: (_d, _t, pt) => ({
      primary: "hv_cables",
      related: [pt === "hybrid" ? "hybrid_battery" : "hv_battery", "inverter"],
    }),
    label: {
      ru: "Высоковольтная шина и контактор BDU",
      kk: "Жоғары вольтты шина және BDU",
      en: "High-voltage bus cables & BDU",
    },
  },
  {
    id: "electric_motor",
    re: /электромотор|электропривод|электродвиг|тягов[а-я]*\s+мотор|e.?axle|резольвер|electric\s+motor|drive\s+unit/i,
    weight: 12,
    parts: (d) =>
      d.rear && !d.front
        ? { primary: "electric_motor_rear", related: ["inverter", "hv_cables"] }
        : { primary: "electric_motor_front", related: ["inverter", "electric_motor_rear", "hv_cables"] },
    label: {
      ru: "Тяговый электромотор (MGU / e-Axle)",
      kk: "Тарту электр қозғалтқышы (MGU / e-Axle)",
      en: "Electric traction motor (MGU / e-Axle)",
    },
  },
  {
    id: "ac_condenser",
    re: /конденсор|радиатор\s+кондиц|пробит\s+кондиц|ac\s+condenser/i,
    weight: 12,
    parts: () => ({ primary: "ac_condenser", related: ["ac_compressor", "radiator", "heat_pump"] }),
    label: {
      ru: "Конденсор кондиционера (радиатор A/C)",
      kk: "Кондиционер конденсоры (A/C радиаторы)",
      en: "A/C condenser & receiver-drier",
    },
  },
  {
    id: "adas_radar",
    re: /\badas\b|радар|адаптивн[а-я]*\s+круиз|\bacc\b|\baeb\b|удержани[ея]\s+полос|калибровк.*камер/iu,
    weight: 12,
    parts: () => ({ primary: "adas_radar", related: ["front_bumper", "glass", "ecu"] }),
    label: {
      ru: "Радар ADAS и камера удержания полосы",
      kk: "ADAS радары және жолақ камерасы",
      en: "ADAS radar & lane camera",
    },
  },
  {
    id: "wheel_bearings",
    re: /ступичн|ступиц|поворотн[а-я]*\s+кулак|гул\s+на\s+скорост|wheel\s+bearing|hub\s+bearing/i,
    weight: 12,
    parts: () => ({ primary: "wheel_bearings", related: ["suspension_fl", "rotor_fl", "wheel_fl"] }),
    label: {
      ru: "Ступичные подшипники и поворотный кулак",
      kk: "Күпшек подшипниктері және бұрылыс түйіні",
      en: "Wheel hub bearings & knuckle",
    },
  },
  {
    id: "transfer_case",
    re: /раздатк|раздаточн|халдекс|haldex|муфт[аы]\s+полн|полн[а-я]*\s+привод|transfer\s+case/i,
    weight: 12,
    parts: (_d, _t, pt) =>
      pt === "ice"
        ? { primary: "transfer_case", related: ["transmission", "driveshaft", "rear_diff"] }
        : { primary: "electric_motor_rear", related: ["inverter", "hv_cables"] },
    label: {
      ru: "Раздаточная коробка / полный привод AWD",
      kk: "Бөлгіш қорап / толық жетек AWD",
      en: "AWD transfer case / e-AWD",
    },
  },
  {
    id: "airbag_srs",
    re: /\bsrs\b|airbag|подушк[аи]\s+безопасн|шлейф\s+подуш|датчик\s+удар/iu,
    weight: 12,
    parts: () => ({ primary: "airbag_srs", related: ["steering_wheel", "interior", "ecu"] }),
    label: {
      ru: "Блок SRS и подушки безопасности (Airbag)",
      kk: "SRS блогы және қауіпсіздік жастықтары",
      en: "SRS Airbag module & inflators",
    },
  },
  {
    id: "brake_lines",
    re: /тормозн[а-я]*\s+шланг|тормозн[а-я]*\s+трубк|тормозн[а-я]*\s+магистрал|теч[её]т\s+тормоз|brake\s+line|brake\s+hose/i,
    weight: 12,
    parts: () => ({ primary: "brake_lines", related: ["brake_booster", "abs_module", "caliper_fl"] }),
    label: {
      ru: "Тормозные магистрали и шланги",
      kk: "Тежегіш магистральдары мен шлангілер",
      en: "Brake hardlines & hoses",
    },
  },
  // =========================================================================
  // ELECTRICAL, ELECTRONICS & HVAC (HEATER / A/C / CLIMATE) RULES
  // =========================================================================
  {
    id: "heater_core",
    re: /радиатор\s+печ|печк[аиуе]|отопител|дует\s+холодн|не\s+греет\s+печ|пеш.*жылыт|heater\s+core/i,
    weight: 12,
    parts: () => ({ primary: "heater_core", related: ["blower_motor", "thermostat", "cabin_filter"] }),
    label: {
      ru: "Радиатор печки салона (отопитель)",
      kk: "Салон пешінің радиаторы",
      en: "Cabin heater core",
    },
  },
  {
    id: "blower_motor",
    re: /моторчик\s+печ|вентилятор\s+печ|резистор\s+печ|ёжик|ежик|обдув.*не\s+работа|свист.*печ|blower\s+motor/i,
    weight: 13,
    parts: () => ({ primary: "blower_motor", related: ["heater_core", "cabin_filter", "fuse_box"] }),
    label: {
      ru: "Моторчик печки и резистор (ёжик)",
      kk: "Пеш моторчигі және резистор",
      en: "HVAC blower motor & resistor",
    },
  },
  {
    id: "ac_evaporator",
    re: /испарител|\bтрв\b|заслонк[аи]\s+климат|сервопривод\s+печ|разн[а-я]*\s+температур|запах\s+сырост|evaporator|blend\s+door/iu,
    weight: 12,
    parts: () => ({ primary: "ac_evaporator", related: ["ac_condenser", "ac_compressor", "cabin_filter"] }),
    label: {
      ru: "Испаритель кондиционера, ТРВ и заслонки климата",
      kk: "Кондиционер буландырғышы және климат жапқыштары",
      en: "A/C evaporator & climate blend doors",
    },
  },
  {
    id: "cabin_filter",
    re: /салонн[а-я]*\s+фильтр|фильтр\s+салон|слаб[а-я]*\s+обдув|поте[юе]т\s+ст[её]кл|cabin\s+filter/i,
    weight: 12,
    parts: () => ({ primary: "cabin_filter", related: ["blower_motor", "ac_evaporator", "heater_core"] }),
    label: {
      ru: "Салонный фильтр (угольный / HEPA)",
      kk: "Салон сүзгісі (көмірлі / HEPA)",
      en: "Cabin air filter",
    },
  },
  {
    id: "fuse_box",
    re: /предохранител|реле\b|блок\s+предохр|fuse\s+box|relay/iu,
    weight: 12,
    parts: () => ({ primary: "fuse_box", related: ["wiring_harness", "bcm_module", "battery"] }),
    label: {
      ru: "Блок предохранителей и реле",
      kk: "Сақтандырғыштар мен реле блогы",
      en: "Fuse & relay box",
    },
  },
  {
    id: "bcm_module",
    re: /\bbcm\b|\bfrm\b|блок\s+комфорт|центральн[а-я]*\s+замок|бесключев|утечк[аи]\s+ток|body\s+control/iu,
    weight: 12,
    parts: () => ({ primary: "bcm_module", related: ["fuse_box", "wiring_harness", "battery"] }),
    label: {
      ru: "Блок комфорта и кузовной электроники (BCM)",
      kk: "Жайлылық электроникасы блогы (BCM)",
      en: "Body Control Module (BCM)",
    },
  },
  {
    id: "wiring_harness",
    re: /проводк|жгут|коса\s+провод|коротк[а-я]*\s+замыкан|обрыв\s+цеп|электрик[аиу]?|wiring|harness|short\s+circuit/i,
    weight: 11,
    parts: () => ({ primary: "wiring_harness", related: ["fuse_box", "bcm_module", "ecu"] }),
    label: {
      ru: "Главный жгут электропроводки и CAN-шина",
      kk: "Негізгі сым бумасы және CAN-шина",
      en: "Main wiring harness & CAN bus",
    },
  },
  {
    id: "obd_gateway",
    re: /\bobd\b|обд|разъ[её]м\s+диагн|шлюз|gateway|сканер\s+не\s+видит/iu,
    weight: 12,
    parts: () => ({ primary: "obd_gateway", related: ["ecu", "bcm_module", "wiring_harness"] }),
    label: {
      ru: "Шлюз OBD-II и диагностический разъём",
      kk: "OBD-II шлюзі және диагностика порты",
      en: "OBD-II port & gateway",
    },
  },
  // =========================================================================
  // GRANULAR 30 ENGINE BAY & MOTOR RULES (specific faults beat generic "engine")
  // =========================================================================
  {
    id: "head_gasket",
    re: /прокладк[аиуе]\s+гбц|пробил[ао]\s+гбц|эмульси|белый\s+дым|газы\s+в\s+антифриз|пузыр.*бачк|head\s+gasket/i,
    weight: 12,
    parts: () => ({ primary: "head_gasket", related: ["cylinder_head", "engine", "radiator"] }),
    label: {
      ru: "Прокладка ГБЦ (MLS)",
      kk: "ГБЦ төсемі (MLS)",
      en: "Multi-layer steel head gasket",
    },
  },
  {
    id: "valve_cover",
    re: /клапанн[а-я]*\s+крышк|свечн[а-я]*\s+колодц|квкг|pcv|valve\s+cover/i,
    weight: 11,
    parts: () => ({ primary: "valve_cover", related: ["ignition_coils", "cylinder_head"] }),
    label: {
      ru: "Клапанная крышка и прокладка",
      kk: "Клапан қақпағы және төсемі",
      en: "Valve cover & gasket",
    },
  },
  {
    id: "ignition_coils",
    re: /катушк|свеч[аией]|троит|пропуск[аи]?\s+зажиган|p030[0-6]|зажиган|misfire|spark\s+plug|ignition\s+coil/i,
    weight: 11,
    parts: () => ({ primary: "ignition_coils", related: ["valve_cover", "fuel_rail", "engine"] }),
    label: {
      ru: "Катушки зажигания и свечи (×6)",
      kk: "Оталдыру катушкалары мен шамдар",
      en: "Ignition coils & spark plugs",
    },
  },
  {
    id: "cylinder_head",
    re: /гбц|распредвал|гидрокомпенсатор|маслосъ[её]мн|колпачк|vanos|vvt|фазорегулятор|сизый\s+дым|cylinder\s+head|camshaft/i,
    weight: 11,
    parts: () => ({ primary: "cylinder_head", related: ["head_gasket", "valve_cover", "timing_chain"] }),
    label: {
      ru: "ГБЦ и распредвалы (DOHC)",
      kk: "ГБЦ және таратқыш біліктер",
      en: "Cylinder head & camshafts",
    },
  },
  {
    id: "timing_chain",
    re: /грм|цеп[ьи]\s+грм|растяжен.*цеп|лязг.*цеп|натяжител.*цеп|p0016|p0017|timing\s+chain|timing\s+belt/i,
    weight: 12,
    parts: () => ({ primary: "timing_chain", related: ["cylinder_head", "engine", "crankshaft"] }),
    label: {
      ru: "Привод ГРМ (цепь, натяжитель, звёзды)",
      kk: "ГРМ жетегі (тізбек, кергіш)",
      en: "Timing chain & sprockets",
    },
  },
  {
    id: "serpentine_belt",
    re: /приводн[а-я]*\s+ремен|ремень\s+ген|натяжн[а-я]*\s+ролик|обводн[а-я]*\s+ролик|свист.*ремн|ремень\s+свист|serpentine|drive\s+belt/i,
    weight: 11,
    parts: () => ({ primary: "serpentine_belt", related: ["alternator", "water_pump", "ac_compressor"] }),
    label: {
      ru: "Приводной ремень и ролики",
      kk: "Жетек белдігі және роликтер",
      en: "Serpentine drive belt & pulleys",
    },
  },
  {
    id: "crankshaft",
    re: /коленвал|вкладыш|шатун|сальник\s+коленвал|стук\s+снизу\s+мотор|rod\s+knock|crankshaft/i,
    weight: 11,
    parts: () => ({ primary: "crankshaft", related: ["oil_pan", "engine", "clutch_flywheel"] }),
    label: {
      ru: "Коленвал и шатунные вкладыши",
      kk: "Иінді білік және төсемдер",
      en: "Crankshaft & main bearings",
    },
  },
  {
    id: "oil_pan",
    re: /поддон|картер|маслонасос|давлени[ея]\s+масл|стружк.*масл|oil\s+pan|oil\s+pump/i,
    weight: 11,
    parts: () => ({ primary: "oil_pan", related: ["crankshaft", "oil_filter", "engine"] }),
    label: {
      ru: "Поддон картера и маслонасос",
      kk: "Картер табаны және май сорғысы",
      en: "Oil pan sump & oil pump",
    },
  },
  {
    id: "oil_filter",
    re: /маслян[а-я]*\s+фильтр|стакан[а]?\s+масл|теплообменник|oil\s+filter|oil\s+cooler/i,
    weight: 11,
    parts: () => ({ primary: "oil_filter", related: ["oil_pan", "engine"] }),
    label: {
      ru: "Масляный фильтр и теплообменник",
      kk: "Май сүзгісі және жылу алмастырғыш",
      en: "Oil filter housing & oil cooler",
    },
  },
  {
    id: "water_pump",
    re: /помп[аыуе]|водян[а-я]*\s+насос|water\s+pump/i,
    weight: 11,
    parts: () => ({ primary: "water_pump", related: ["thermostat", "radiator", "serpentine_belt"] }),
    label: {
      ru: "Водяная помпа охлаждения",
      kk: "Су сорғысы (помпа)",
      en: "Coolant water pump",
    },
  },
  {
    id: "thermostat",
    re: /термостат|не\s+прогревает|долго\s+греет|p0128|thermostat/i,
    weight: 11,
    parts: () => ({ primary: "thermostat", related: ["water_pump", "radiator", "cooling_fan"] }),
    label: {
      ru: "Термостат и корпус охлаждения",
      kk: "Термостат және корпусы",
      en: "Thermostat & housing",
    },
  },
  {
    id: "cooling_fan",
    re: /вентилятор|карлсон|cooling\s+fan/i,
    weight: 11,
    parts: () => ({ primary: "cooling_fan", related: ["radiator", "thermostat"] }),
    label: {
      ru: "Электровентилятор охлаждения",
      kk: "Салқындату желдеткіші",
      en: "Electric cooling fan",
    },
  },
  {
    id: "radiator",
    re: /радиатор|перегрев|греет|кипит|антифриз|тосол|охлажд|салқындат|қыз|coolant|overheat|radiator/i,
    weight: 9,
    parts: () => ({ primary: "radiator", related: ["cooling_fan", "water_pump", "thermostat"] }),
    label: {
      ru: "Радиатор и система охлаждения",
      kk: "Радиатор және салқындату жүйесі",
      en: "Cooling radiator & circuit",
    },
  },
  {
    id: "turbo",
    re: /турбин|турбокомпрессор|наддув|недодув|передув|p0299|актуатор|вестгейт|свист.*разгон|turbo|boost/i,
    weight: 11,
    parts: () => ({ primary: "turbo", related: ["boost_pipes", "intercooler", "exhaust_manifold"] }),
    label: {
      ru: "Турбокомпрессор и тракт наддува",
      kk: "Турбокомпрессор және үрлеу жүйесі",
      en: "Twin-scroll turbocharger",
    },
  },
  {
    id: "boost_pipes",
    re: /патруб[а-я]*\s+наддув|пайп|байпас|блоуофф|bov|хомут.*наддув|шипен.*разгон|charge\s+pipe|boost\s+leak/i,
    weight: 12,
    parts: () => ({ primary: "boost_pipes", related: ["turbo", "intercooler", "throttle_body"] }),
    label: {
      ru: "Патрубки наддува и байпас",
      kk: "Үрлеу түтіктері және байпас",
      en: "Boost charge pipes & diverter valve",
    },
  },
  {
    id: "intercooler",
    re: /интеркулер|охладител.*наддув|intercooler/i,
    weight: 11,
    parts: () => ({ primary: "intercooler", related: ["boost_pipes", "turbo", "radiator"] }),
    label: {
      ru: "Интеркулер (охладитель наддува)",
      kk: "Интеркулер (ауа салқындатқыш)",
      en: "Front-mount intercooler",
    },
  },
  {
    id: "exhaust_manifold",
    re: /выпускн[а-я]*\s+коллектор|сеч[её]т.*коллектор|exhaust\s+manifold|headers/i,
    weight: 11,
    parts: () => ({ primary: "exhaust_manifold", related: ["turbo", "o2_sensor", "catalyst"] }),
    label: {
      ru: "Выпускной коллектор",
      kk: "Шығару коллекторы",
      en: "Exhaust headers / manifold",
    },
  },
  {
    id: "egr_valve",
    re: /(?:^|[^\p{L}])(?:egr|егр)(?:$|[^\p{L}])|рециркуляц|p040[1-4]/iu,
    weight: 11,
    parts: () => ({ primary: "egr_valve", related: ["intake_manifold", "exhaust_manifold"] }),
    label: {
      ru: "Клапан и охладитель EGR",
      kk: "EGR клапаны және салқындатқышы",
      en: "EGR valve & cooler",
    },
  },
  {
    id: "o2_sensor",
    re: /лямбд|датчик\s+кислород|p013[0-9]|p014[0-1]|o2\s+sensor|lambda/i,
    weight: 11,
    parts: () => ({ primary: "o2_sensor", related: ["catalyst", "exhaust_manifold"] }),
    label: {
      ru: "Лямбда-зонд (датчик кислорода O₂)",
      kk: "Лямбда-зонд (O₂ датчигі)",
      en: "Oxygen (O₂ / Lambda) sensor",
    },
  },
  {
    id: "throttle_body",
    re: /дроссел|дмрв|расходомер|плава[юе]т\s+оборот|maf\b|throttle/i,
    weight: 11,
    parts: () => ({ primary: "throttle_body", related: ["intake_manifold", "air_filter", "boost_pipes"] }),
    label: {
      ru: "Дроссельная заслонка и ДМРВ (MAF)",
      kk: "Дроссель жапқышы және ДМРВ",
      en: "Throttle body & MAF sensor",
    },
  },
  {
    id: "air_filter",
    re: /воздушн[а-я]*\s+фильтр|air\s+filter|airbox/i,
    weight: 11,
    parts: () => ({ primary: "air_filter", related: ["throttle_body", "intake_manifold"] }),
    label: {
      ru: "Корпус воздушного фильтра",
      kk: "Ауа сүзгісінің корпусы",
      en: "Air filter box & element",
    },
  },
  {
    id: "intake_manifold",
    re: /впуск|подсос|герметичн|вихрев[а-я]*\s+заслонк|p0171|сору\s*жүйе|intake\s+manifold|intake/i,
    weight: 9,
    parts: () => ({ primary: "intake_manifold", related: ["throttle_body", "boost_pipes", "turbo"] }),
    label: {
      ru: "Впускной коллектор и тракт",
      kk: "Сору коллекторы және жүйесі",
      en: "Intake manifold & runners",
    },
  },
  {
    id: "fuel_rail",
    re: /форсунк|тнвд|топливн[а-я]*\s+рамп|p0087|injector|hpfp|fuel\s+rail/i,
    weight: 11,
    parts: () => ({ primary: "fuel_rail", related: ["fuel_pump", "ignition_coils", "engine"] }),
    label: {
      ru: "Топливная рампа, форсунки и ТНВД",
      kk: "Отын рампасы, форсункалар және ТНВД",
      en: "Fuel rail, injectors & HPFP",
    },
  },
  {
    id: "ac_compressor",
    re: /компрессор\s+кондиц|кондиционер|фреон|не\s+холодит|дует\s+т[её]пл|a\/c\b|ac\s+compressor/i,
    weight: 10,
    parts: () => ({ primary: "ac_compressor", related: ["serpentine_belt", "radiator", "interior"] }),
    label: {
      ru: "Компрессор кондиционера",
      kk: "Кондиционер компрессоры",
      en: "A/C compressor",
    },
  },
  {
    id: "starter",
    re: /стартер|втягивающ|бендикс|щелка.*запуск|не\s+крутит|starter/i,
    weight: 11,
    parts: () => ({ primary: "starter", related: ["battery", "clutch_flywheel", "alternator"] }),
    label: {
      ru: "Стартер и втягивающее реле",
      kk: "Стартер және тарту релесі",
      en: "Starter motor & solenoid",
    },
  },
  {
    id: "alternator",
    re: /генератор|нет\s+заряд|недозаряд|ламп[аы]\s+акк|alternator/i,
    weight: 10,
    parts: () => ({ primary: "alternator", related: ["battery", "serpentine_belt", "starter"] }),
    label: {
      ru: "Генератор",
      kk: "Генератор",
      en: "Alternator",
    },
  },
  {
    id: "battery",
    re: /аккумулятор|акб|батаре|сел\s+акк|разряжа|клемм|не\s+заводит|заряд\s+пада|battery|dead\s+car/i,
    weight: 9,
    parts: () => ({ primary: "battery", related: ["alternator", "starter", "ecu"] }),
    label: {
      ru: "Аккумулятор (АКБ 12V AGM)",
      kk: "Аккумулятор (АКБ 12V AGM)",
      en: "12V AGM Battery",
    },
  },
  {
    id: "ecu",
    re: /(?:^|[^\p{L}])(?:эбу|dme|ecu)(?:$|[^\p{L}])|мозг[иа]\s+мотор|can.?шин|прошивк/iu,
    weight: 11,
    parts: () => ({ primary: "ecu", related: ["battery", "ignition_coils", "o2_sensor"] }),
    label: {
      ru: "ЭБУ двигателя (DME / ECU)",
      kk: "Қозғалтқыш ЭБУ (DME / ECU)",
      en: "Engine Control Unit (ECU)",
    },
  },
  {
    id: "engine_mounts",
    re: /подушк[аи]\s+двиг|опор[аы]\s+двиг|вибрац.*холост|engine\s+mount/i,
    weight: 11,
    parts: () => ({ primary: "engine_mounts", related: ["engine", "transmission"] }),
    label: {
      ru: "Опоры (подушки) двигателя",
      kk: "Қозғалтқыш тіректері (жастықтары)",
      en: "Hydraulic engine mounts",
    },
  },

  // =========================================================================
  // DRIVETRAIN, STEERING, BRAKE HYDRAULICS & SUSPENSION
  // =========================================================================
  {
    id: "clutch_flywheel",
    re: /сцеплен|маховик|гидротрансформатор|бублик|пробуксов|flywheel|clutch|torque\s+converter/i,
    weight: 11,
    parts: () => ({ primary: "clutch_flywheel", related: ["transmission", "crankshaft"] }),
    label: {
      ru: "Маховик и сцепление / гидротрансформатор",
      kk: "Маховик және ілінісу",
      en: "Flywheel & clutch / torque converter",
    },
  },
  {
    id: "driveshaft",
    re: /кардан|подвесн[а-я]*\s+подшипник|эластичн[а-я]*\s+муфт|крестовин|driveshaft/i,
    weight: 11,
    parts: () => ({ primary: "driveshaft", related: ["transmission", "rear_diff"] }),
    label: {
      ru: "Карданный вал и подвесной подшипник",
      kk: "Кардан білігі және аспалы подшипник",
      en: "Driveshaft & center bearing",
    },
  },
  {
    id: "rear_diff",
    re: /редуктор|дифференциал|шрус|полуос|задн[а-я]*\s+мост|differential|cv\s+axle/i,
    weight: 11,
    parts: () => ({ primary: "rear_diff", related: ["driveshaft", "transmission"] }),
    label: {
      ru: "Задний редуктор и приводы (ШРУСы)",
      kk: "Артқы редуктор және жетектер",
      en: "Rear differential & axles",
    },
  },
  {
    id: "transmission",
    re: /кпп|акпп|мкпп|вариатор|dsg|коробк|передач|пинает|толчк|мехатроник|беріліс|gearbox|transmission/i,
    weight: 10,
    parts: () => ({ primary: "transmission", related: ["clutch_flywheel", "driveshaft", "engine"] }),
    label: {
      ru: "Коробка передач (АКПП / КПП)",
      kk: "Беріліс қорабы (АКПП / КПП)",
      en: "Automatic transmission",
    },
  },
  {
    id: "sway_bar",
    re: /стабилизатор|косточк|втулк[аи]\s+стаб|греб[её]нк|sway\s+bar|anti.?roll/i,
    weight: 11,
    parts: () => ({ primary: "sway_bar", related: ["suspension_fl", "suspension_fr", "steering_rack"] }),
    label: {
      ru: "Стабилизатор и стойки стабилизатора",
      kk: "Тұрақтандырғыш және тіректері",
      en: "Front sway bar & end links",
    },
  },
  {
    id: "steering_rack",
    re: /рейк|рулев|гур|эур|люфт\s+рул|тяжел.*рул|туг.*рул|рулев[а-я]*\s+тяг|наконечник|руль|steering|rack/i,
    weight: 9,
    parts: () => ({ primary: "steering_rack", related: ["steering_wheel", "suspension_fl", "suspension_fr"] }),
    label: {
      ru: "Рулевая рейка и рулевое управление",
      kk: "Рульдік рейка және басқару",
      en: "Steering rack & linkage",
    },
  },
  {
    id: "abs_module",
    re: /(?:^|[^\p{L}])(?:abs|esp|dsc)(?:$|[^\p{L}])|гидроблок|антиблокиров/iu,
    weight: 11,
    parts: () => ({ primary: "abs_module", related: ["brake_booster", "caliper_fl", "rotor_fl"] }),
    label: {
      ru: "Блок ABS / ESP (гидроблок)",
      kk: "ABS / ESP блогы",
      en: "ABS / ESP hydraulic module",
    },
  },
  {
    id: "brake_booster",
    re: /вакуумн[а-я]*\s+усилител|(?:^|[^\p{L}])гтц(?:$|[^\p{L}])|главн[а-я]*\s+тормозн|ватн[а-я]*\s+педал|провалива.*педал|туг[а-я]*\s+педал\s+торм|brake\s+booster|master\s+cylinder/iu,
    weight: 11,
    parts: () => ({ primary: "brake_booster", related: ["abs_module", "caliper_fl", "caliper_fr"] }),
    label: {
      ru: "Вакуумный усилитель и ГТЦ",
      kk: "Вакуумды күшейткіш және ГТЦ",
      en: "Brake booster & master cylinder",
    },
  },
  {
    id: "caliper",
    re: /суппорт|заклини.*колес|греется\s+колес|caliper/i,
    weight: 11,
    parts: (d) => pickCorner(d, "caliper"),
    label: {
      ru: "Тормозной суппорт",
      kk: "Тежегіш суппорты",
      en: "Brake caliper",
    },
  },
  {
    id: "brakes",
    re: /тормоз|колодк|тормозн|скрип.*торм|бь[её]т.*торм|педаль\s+торм|тежегіш|тежеу|brake|rotor/i,
    weight: 10,
    parts: (d, text) => pickCorner(d, /суппорт|заклини|caliper/i.test(text) ? "caliper" : "rotor"),
    label: {
      ru: "Тормозная система (диски и суппорты)",
      kk: "Тежегіш жүйесі (дискілер мен суппорттар)",
      en: "Braking system (rotors & calipers)",
    },
  },
  {
    id: "suspension",
    re: /подвеск|амортизатор|стойк|пружин|рычаг|сайлентблок|шаров|ступиц|подшипник|кочк|ямах|неровност|раскачк|ходова|аспа|suspension|strut|shock/i,
    weight: 9,
    parts: (d) => pickCorner(d, "suspension"),
    label: {
      ru: "Подвеска и амортизаторы",
      kk: "Аспа және амортизаторлар",
      en: "Suspension struts & shocks",
    },
  },
  {
    id: "wheels",
    re: /колес|шин[аыу]|резин|диск[аи]|прокол|грыж|развал|схожден|балансир|дөңгелек|wheel|tyre|tire/i,
    weight: 8,
    parts: (d, text) => pickCorner(d, /шин|резин|прокол|грыж|tyre|tire/i.test(text) ? "tyre" : "wheel"),
    label: {
      ru: "Колёса и шины",
      kk: "Дөңгелектер мен шиналар",
      en: "Wheels & tyres",
    },
  },
  {
    id: "catalyst",
    re: /катализатор|p0420|p0430|сажев|dpf|резонатор|catalyst|catalytic/i,
    weight: 10,
    parts: () => ({ primary: "catalyst", related: ["o2_sensor", "exhaust", "exhaust_manifold"] }),
    label: {
      ru: "Катализатор и выпускной тракт",
      kk: "Катализатор және шығару жүйесі",
      en: "Catalytic converter & exhaust",
    },
  },
  {
    id: "exhaust",
    re: /выхлоп|глушител|гофр|ревет|рёв|рычит|дымит\s+сзади|exhaust|muffler/i,
    weight: 9,
    parts: () => ({ primary: "exhaust", related: ["catalyst", "exhaust_manifold"] }),
    label: {
      ru: "Выхлопная система",
      kk: "Шығару жүйесі",
      en: "Exhaust system",
    },
  },
  {
    id: "fuel_pump",
    re: /бензонасос|топливн[а-я]*\s+насос|топливн[а-я]*\s+фильтр|fuel\s+pump|fuel\s+filter/i,
    weight: 11,
    parts: () => ({ primary: "fuel_pump", related: ["fuel_tank", "fuel_rail"] }),
    label: {
      ru: "Бензонасос и топливный фильтр",
      kk: "Бензонасос және отын сүзгісі",
      en: "In-tank fuel pump & filter",
    },
  },
  {
    id: "fuel_tank",
    re: /топлив|бак|бензин|evap|расход\s+топл|отын|жанармай|fuel/i,
    weight: 9,
    parts: () => ({ primary: "fuel_tank", related: ["fuel_pump", "fuel_rail"] }),
    label: {
      ru: "Топливный бак и система подачи",
      kk: "Отын багы және жүйесі",
      en: "Fuel tank & feed system",
    },
  },
  {
    id: "engine",
    re: /двигател|мотор|двс|порш|компресс|задир|маслож|теч[её]т\s+масл|check\s*engine|чек\s+энж|қозғалтқыш|engine/i,
    weight: 8,
    parts: (_d, _t, pt) =>
      pt === "ev"
        ? { primary: "electric_motor_front", related: ["inverter", "hv_battery", "electric_motor_rear"] }
        : { primary: "engine", related: ["cylinder_head", "turbo", "oil_pan"] },
    label: {
      ru: "Силовой агрегат (двигатель / электропривод)",
      kk: "Қозғалтқыш блогы / электр жетегі",
      en: "Engine / traction drive unit",
    },
  },
  {
    id: "headlights",
    re: /фар[аыу]|ближн|дальн|ксенон|дхо|оптик|headlight/i,
    weight: 8,
    parts: () => ({ primary: "headlights", related: ["front_bumper", "battery"] }),
    label: { ru: "Передняя оптика (фары)", kk: "Алдыңғы фаралар", en: "Headlights" },
  },
  {
    id: "taillights",
    re: /фонар|стоп.?сигнал|габарит|taillight/i,
    weight: 8,
    parts: () => ({ primary: "taillights", related: ["rear_bumper", "boot"] }),
    label: { ru: "Задние фонари", kk: "Артқы шамдар", en: "Taillights" },
  },
  {
    id: "bumper_front",
    re: /передн.*бампер|реш[её]тк|парктроник.*перед|front\s+bumper/i,
    weight: 8,
    parts: () => ({ primary: "front_bumper", related: ["radiator", "intercooler", "headlights"] }),
    label: { ru: "Передний бампер", kk: "Алдыңғы бампер", en: "Front bumper" },
  },
  {
    id: "bumper_rear",
    re: /задн.*бампер|диффузор|rear\s+bumper/i,
    weight: 8,
    parts: () => ({ primary: "rear_bumper", related: ["exhaust", "taillights"] }),
    label: { ru: "Задний бампер", kk: "Артқы бампер", en: "Rear bumper" },
  },
  {
    id: "doors",
    re: /двер|стеклопод|замок\s+двер|есік|door/i,
    weight: 7,
    parts: (d) => ({
      primary: d.right && !d.left ? "door_right" : "door_left",
      related: [d.right && !d.left ? "mirror_right" : "mirror_left"],
    }),
    label: { ru: "Двери и механизмы", kk: "Есіктер", en: "Doors" },
  },
  {
    id: "mirrors",
    re: /зеркал|айна|mirror/i,
    weight: 8,
    parts: (d) => ({
      primary: d.right && !d.left ? "mirror_right" : "mirror_left",
      related: [d.right && !d.left ? "door_right" : "door_left"],
    }),
    label: { ru: "Боковые зеркала", kk: "Бүйірлік айналар", en: "Side mirrors" },
  },
  {
    id: "glass",
    re: /лобов|стекл|трещин|әйнек|windshield|glass/i,
    weight: 8,
    parts: () => ({ primary: "glass", related: ["interior"] }),
    label: { ru: "Остекление", kk: "Әйнектер", en: "Windshield & glass" },
  },
  {
    id: "interior",
    re: /климат|салон|приборк|hvac|cabin/i,
    weight: 7,
    parts: () => ({ primary: "interior", related: ["heater_core", "ac_evaporator", "bcm_module"] }),
    label: { ru: "Салон, климат и электроника", kk: "Салон, климат және электроника", en: "Cabin & electronics" },
  },
];

// Nearby / symptom-only heuristics when no explicit component name was typed.
const NEARBY_RULES: Rule[] = [
  {
    id: "power_loss",
    re: /тяг[аиу]|мощност|не\s+едет|тупит|провал|ускорен|разгон|тарту|қуат|power\s+loss|hesitat/i,
    weight: 6,
    parts: () => ({ primary: "turbo", related: ["boost_pipes", "intercooler", "fuel_rail"] }),
    label: {
      ru: "Потеря тяги — вероятная зона: наддув, патрубки или топливо",
      kk: "Тарту күшінің төмендеуі — ықтимал аймақ: турбина, үрлеу немесе отын",
      en: "Power loss — likely zone: turbo, boost pipes, or fuel",
    },
  },
  {
    id: "vibration",
    re: /вибрац|тряс[её]т|бь[её]т|колбас|діріл|vibrat|shak/i,
    weight: 5,
    parts: (d) => {
      if (d.front || d.rear || d.left || d.right) return pickCorner(d, "wheel");
      return { primary: "engine_mounts", related: ["ignition_coils", "wheel_fl", "driveshaft"] };
    },
    label: {
      ru: "Вибрация — ориентировочная зона (опоры ДВС / зажигание / колёса)",
      kk: "Діріл — болжамды аймақ (қозғалтқыш тіректері / дөңгелек / тежегіш)",
      en: "Vibration — approximate zone (engine mounts / wheels / brakes)",
    },
  },
  {
    id: "knock_noise",
    re: /стук|стучит|гремит|скрип|шум|гул|хруст|свист|шу|тарсыл|noise|knock|clunk|rattle/i,
    weight: 4,
    parts: (d) => {
      if (d.rear && !d.front) return pickCorner(d, "suspension");
      if (d.left || d.right) return pickCorner(d, "suspension");
      return { primary: "engine", related: ["timing_chain", "serpentine_belt", "suspension_fl"] };
    },
    label: {
      ru: "Посторонний звук — примерная область по описанию",
      kk: "Бөгде дыбыс — сипаттама бойынша болжамды аймақ",
      en: "Unusual noise — approximate area from description",
    },
  },
  {
    id: "underbody",
    re: /снизу|под\s+машин|днищ|подрамник|удар.*снизу|астынан|underneath|underbody/i,
    weight: 5,
    parts: () => ({ primary: "chassis", related: ["oil_pan", "catalyst", "driveshaft"] }),
    label: {
      ru: "Нижняя часть / под днищем (шасси, поддон, выхлоп)",
      kk: "Астыңғы бөлік (шасси, табан, шығару жүйесі)",
      en: "Underbody zone (chassis, oil pan, exhaust)",
    },
  },
  {
    id: "front_general",
    re: /под\s+капот|передн.*част|спереди|алдыңғы\s+бөлік|under\s+the\s+hood/i,
    weight: 3,
    parts: () => ({ primary: "engine", related: ["turbo", "radiator", "battery"] }),
    label: {
      ru: "Подкапотное пространство (ориентировочно)",
      kk: "Капот асты аймағы (болжамды)",
      en: "Engine bay area (approximate)",
    },
  },
];

export function locatePartsFromText(raw: string, powertrain: Powertrain = "ice"): PartMatchResult {
  const text = raw.trim();
  if (text.length < 3) {
    return {
      primary: null,
      related: [],
      confidence: "none",
      matchedTerms: [],
      reason: { ru: "", kk: "", en: "" },
    };
  }

  const filterForPt = (primary: PartId, related: PartId[]) => {
    const cleanRelated = related.filter((id) => id !== primary && partExistsIn(id, powertrain));
    return { primary, related: cleanRelated };
  };

  const dir = detectDirection(text);
  const exactHits: { rule: Rule; term: string }[] = [];
  for (const rule of EXACT_RULES) {
    const m = rule.re.exec(text);
    if (m) exactHits.push({ rule, term: m[0] });
  }

  if (exactHits.length > 0) {
    exactHits.sort((a, b) => b.rule.weight - a.rule.weight);
    const top = exactHits[0];
    const resolved = top.rule.parts(dir, text, powertrain);
    const extraRelated = exactHits
      .slice(1, 3)
      .map((h) => h.rule.parts(dir, text, powertrain).primary)
      .filter((id) => id !== resolved.primary);
    const merged = [...new Set([...extraRelated, ...resolved.related])];
    const filtered = filterForPt(resolved.primary, merged);
    return {
      primary: filtered.primary,
      related: filtered.related.slice(0, 4),
      confidence: "exact",
      matchedTerms: exactHits.map((h) => h.term),
      reason: top.rule.label,
    };
  }

  const nearbyHits: { rule: Rule; term: string }[] = [];
  for (const rule of NEARBY_RULES) {
    const m = rule.re.exec(text);
    if (m) nearbyHits.push({ rule, term: m[0] });
  }

  if (nearbyHits.length > 0) {
    nearbyHits.sort((a, b) => b.rule.weight - a.rule.weight);
    const top = nearbyHits[0];
    const resolved = top.rule.parts(dir, text, powertrain);
    const filtered = filterForPt(resolved.primary, resolved.related);
    return {
      primary: filtered.primary,
      related: filtered.related.slice(0, 4),
      confidence: "nearby",
      matchedTerms: nearbyHits.map((h) => h.term),
      reason: top.rule.label,
    };
  }

  return {
    primary: null,
    related: [],
    confidence: "none",
    matchedTerms: [],
    reason: { ru: "", kk: "", en: "" },
  };
}

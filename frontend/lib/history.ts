// Pure Vehicle History logic: ISO-3779 VIN validation, masking, zone-to-3D-part mapping,
// expert privacy sanitization, AI cross-reference findings, and synthetic demo presets.
// Zero real VINs, zero external links, zero network calls.

import type { PartId } from "../app/studio/parts";

export type HistoryCountry = "KZ" | "KR" | "US" | "EU" | "JP" | "AE" | "OTHER";

export type DamageZone =
  | "FRONT"
  | "FRONT_LEFT"
  | "FRONT_RIGHT"
  | "LEFT"
  | "RIGHT"
  | "REAR"
  | "REAR_LEFT"
  | "REAR_RIGHT"
  | "ROOF"
  | "UNDERBODY"
  | "INTERIOR"
  | "ENGINE"
  | "FLOOD"
  | "FIRE"
  | "HAIL";

export type HistoryEventType =
  | "REGISTRATION"
  | "IMPORT"
  | "ACCIDENT"
  | "INSURANCE_CLAIM"
  | "AUCTION"
  | "INSPECTION"
  | "SERVICE"
  | "MILEAGE"
  | "TITLE_BRAND"
  | "THEFT"
  | "LIEN";

export type HistorySource = {
  provider: string;
  country: HistoryCountry;
  status: "OK" | "EMPTY" | "ERROR" | "TIMEOUT";
  checkedAt: string;
};

export type HistoryPhoto = {
  photoId: string;
  caption: string | null;
};

export type HistoryEvent = {
  eventId: string;
  date: string | null;
  country: HistoryCountry;
  type: HistoryEventType;
  severity: "LOW" | "MEDIUM" | "HIGH" | null;
  zones: DamageZone[];
  parts: string[];
  mileageKm: number | null;
  cost: { amount: string; currency: string } | null;
  description: string;
  photos: HistoryPhoto[];
  source: string;
};

export type VehicleHistory = {
  historyId: string;
  caseId: string;
  vinMasked: string;
  origin: "LOOKUP" | "UPLOAD";
  status: "FOUND" | "PARTIAL" | "NOT_FOUND" | "UNAVAILABLE";
  sources: HistorySource[];
  events: HistoryEvent[];
};

export type SharedHistoryEvent = Omit<HistoryEvent, "cost">;

export type SharedHistory = Omit<VehicleHistory, "vinMasked" | "events"> & {
  events: SharedHistoryEvent[];
};

export type HistoryFinding = {
  kind:
    | "REPEAT_REPAIR"
    | "PRIOR_DAMAGE_ZONE"
    | "HIDDEN_DAMAGE_RISK"
    | "MILEAGE_MISMATCH"
    | "TITLE_RISK";
  severity: "INFO" | "WARN" | "HIGH";
  estimateItem: string | null;
  eventIds: string[];
  note: string;
};

const VIN_TRANSLIT: Record<string, number> = {
  A: 1, B: 2, C: 3, D: 4, E: 5, F: 6, G: 7, H: 8,
  J: 1, K: 2, L: 3, M: 4, N: 5, P: 7, R: 9,
  S: 2, T: 3, U: 4, V: 5, W: 6, X: 7, Y: 8, Z: 9,
};
const VIN_WEIGHTS = [8, 7, 6, 5, 4, 3, 2, 10, 0, 9, 8, 7, 6, 5, 4, 3, 2];

/** Validates ISO-3779 VIN (17 chars excluding I, O, Q) and North American check digit for WMI 1/4/5. */
export function validateVin(raw: string): string | null {
  const clean = raw.replace(/[\s-]+/g, "").toUpperCase();
  if (!/^[A-HJ-NPR-Z0-9]{17}$/.test(clean)) return null;
  if (clean[0] === "1" || clean[0] === "4" || clean[0] === "5") {
    let sum = 0;
    for (let i = 0; i < 17; i++) {
      const ch = clean[i];
      const val = ch >= "0" && ch <= "9" ? Number(ch) : VIN_TRANSLIT[ch];
      if (val === undefined) return null;
      sum += val * VIN_WEIGHTS[i];
    }
    const rem = sum % 11;
    const expected = rem === 10 ? "X" : String(rem);
    if (clean[8] !== expected) return null;
  }
  return clean;
}

export function maskVin(vin: string): string {
  const clean = vin.replace(/[\s-]+/g, "").toUpperCase();
  if (clean.length < 6) return "*****************";
  return `${clean.slice(0, 3)}***********${clean.slice(-3)}`;
}

const ZONE_TO_PARTS: Record<DamageZone, PartId[]> = {
  FRONT: ["front_bumper", "hood", "radiator", "headlights", "ac_condenser"],
  FRONT_LEFT: ["front_bumper", "headlights", "hood", "suspension_fl", "radiator"],
  FRONT_RIGHT: ["front_bumper", "headlights", "hood", "suspension_fr", "radiator"],
  LEFT: ["door_left", "mirror_left", "body_shell"],
  RIGHT: ["door_right", "mirror_right", "body_shell"],
  REAR: ["rear_bumper", "boot", "taillights", "exhaust"],
  REAR_LEFT: ["rear_bumper", "taillights", "suspension_rl"],
  REAR_RIGHT: ["rear_bumper", "taillights", "suspension_rr"],
  ROOF: ["body_shell", "glass"],
  UNDERBODY: ["chassis", "exhaust", "steering_rack", "sway_bar"],
  INTERIOR: ["interior", "airbag_srs", "heater_core"],
  ENGINE: ["engine", "turbo", "boost_pipes", "radiator", "intercooler"],
  FLOOD: ["ecu", "wiring_harness", "fuse_box", "interior"],
  FIRE: ["engine", "wiring_harness", "hood"],
  HAIL: ["hood", "body_shell", "glass", "boot"],
};

export function mapZoneToParts(zone: DamageZone): PartId[] {
  return [...(ZONE_TO_PARTS[zone] ?? [])];
}

export function extractHistoryParts(
  events: Pick<HistoryEvent, "zones" | "parts">[],
): PartId[] {
  const out: PartId[] = [];
  const seen = new Set<string>();
  const push = (id: string) => {
    if (!id || seen.has(id)) return;
    seen.add(id);
    out.push(id as PartId);
  };
  for (const ev of events) {
    for (const p of ev.parts ?? []) push(p);
    for (const z of ev.zones ?? []) {
      for (const p of mapZoneToParts(z)) push(p);
    }
  }
  return out;
}

const PII_PHONE =
  /(?:\+7|(?<![\d.,])8)(?:[\s()-]*\d){10}(?!\d)|\+(?!7)\d(?:[\s()-]*\d){9,13}(?!\d)/g;
const PII_EMAIL = /[\p{L}\d._%+-]+@[\p{L}\d-]+(?:\.[\p{L}\d-]+)+/gu;
const PII_VIN = /(?<![A-Za-z0-9])[A-HJ-NPR-Z0-9]{17}(?![A-Za-z0-9])/g;
const PII_PLATE =
  /(?<![A-Za-zА-Яа-я0-9])(?:\d{3}\s?[A-Z]{2,3}\s?(?:0[1-9]|1[0-9]|20)|[A-Z]\s?\d{3}\s?[A-Z]{2,3}|[АВЕКМНОРСТУХABEKMHOPCTYX]\s?\d{3}\s?[АВЕКМНОРСТУХABEKMHOPCTYX]{2}\s?\d{2,3})(?![A-Za-zА-Яа-я0-9])/g;

export function scrubHistoryText(text: string): string {
  return text
    .replace(PII_EMAIL, "[email]")
    .replace(PII_PHONE, "[телефон]")
    .replace(PII_VIN, (m) => (/[A-HJ-NPR-Z]/.test(m) && /\d/.test(m) ? "[VIN]" : m))
    .replace(PII_PLATE, "[госномер]");
}

/** Strips VIN, payout amounts, and any contacts/plates before sharing with a mechanic. */
export function sanitizeSharedHistory(history: VehicleHistory): SharedHistory {
  const { vinMasked: _omit, events, ...rest } = history;
  void _omit;
  return {
    ...rest,
    sources: history.sources.map((s) => ({ ...s })),
    events: events.map((ev) => {
      const { cost: _cost, ...safeEvent } = ev;
      void _cost;
      return {
        ...safeEvent,
        zones: [...ev.zones],
        parts: [...ev.parts],
        description: scrubHistoryText(ev.description),
        photos: ev.photos.map((p) => ({
          photoId: p.photoId,
          caption: p.caption ? scrubHistoryText(p.caption) : null,
        })),
      };
    }),
  };
}

const PART_KEYWORDS: Record<string, string[]> = {
  turbo: ["турбин", "турбокомпрессор", "наддув", "актуатор", "turbo"],
  boost_pipes: ["патруб", "интеркулер", "наддув", "boost"],
  intercooler: ["интеркулер", "intercooler"],
  front_bumper: ["бампер", "передн", "усилител", "bumper"],
  headlights: ["фар", "свет", "headlight"],
  hood: ["капот", "hood"],
  radiator: ["радиатор", "охлажден", "антифриз", "radiator"],
  ac_condenser: ["кондиционер", "конденсор", "фреон"],
  suspension_fl: ["амортизатор", "стойк", "подвеск", "рычаг", "хобов", "ходов", "аспа"],
  suspension_fr: ["амортизатор", "стойк", "подвеск", "рычаг", "ходов", "аспа"],
  steering_rack: ["рейк", "рулев", "steering"],
  chassis: ["лонжерон", "рама", "днищ", "подрамник", "геометр", "астыңғы"],
  engine: ["двигател", "мотор", "гбц", "қозғалтқыш", "engine"],
};

function matchesPart(textLower: string, partId: string): boolean {
  const kws = PART_KEYWORDS[partId];
  return Boolean(kws?.some((k) => textLower.includes(k)));
}

export function computeHistoryFindings(
  estimateItems: { name: string; amountKzt: number | null }[],
  summaryText: string,
  events: HistoryEvent[],
  language: "ru" | "kk" = "ru",
): HistoryFinding[] {
  if (!events.length) return [];
  const kk = language === "kk";
  const findings: HistoryFinding[] = [];
  const itemNames = estimateItems.map((i) => i.name).filter(Boolean);
  const combined = `${summaryText} ${itemNames.join(" ")}`.toLowerCase();

  // 1. Title / Salvage / Auction risk
  const titleEvents = events.filter(
    (e) => e.type === "TITLE_BRAND" || (e.type === "AUCTION" && e.severity === "HIGH"),
  );
  if (titleEvents.length > 0) {
    findings.push({
      kind: "TITLE_RISK",
      severity: "HIGH",
      estimateItem: null,
      eventIds: titleEvents.map((e) => e.eventId),
      note: kk
        ? "Көлік тарихында сақтандыру тоталы немесе апаттық аукцион белгісі бар — қосымша жасырын зақымдар болуы мүмкін."
        : "В истории есть отметка страхового тотала / аукциона битых авто — важно проверить геометрию и скрытые повреждения.",
    });
  }

  // 2. Mileage rollback / mismatch
  const datedMileage = events
    .filter((e) => typeof e.mileageKm === "number")
    .sort((a, b) => (a.date || "").localeCompare(b.date || ""));
  for (let i = 1; i < datedMileage.length; i++) {
    const prev = datedMileage[i - 1];
    const curr = datedMileage[i];
    if ((curr.mileageKm ?? 0) < (prev.mileageKm ?? 0)) {
      findings.push({
        kind: "MILEAGE_MISMATCH",
        severity: "HIGH",
        estimateItem: null,
        eventIds: [prev.eventId, curr.eventId],
        note: kk
          ? `Жүріс сәйкессіздігі: ${prev.date ?? "бұрын"} (${prev.mileageKm?.toLocaleString()} км) кейін ${curr.date ?? "кейін"} (${curr.mileageKm?.toLocaleString()} км) көрсетілген.`
          : `Расхождение пробега: ${prev.date ?? "ранее"} зафиксировано ${prev.mileageKm?.toLocaleString("ru-RU")} км, а ${curr.date ?? "позже"} — ${curr.mileageKm?.toLocaleString("ru-RU")} км.`,
      });
      break;
    }
  }

  // 3. Prior damage zone overlaps estimate item / description
  const damageEvents = events.filter(
    (e) =>
      (e.type === "ACCIDENT" || e.type === "AUCTION" || e.type === "INSURANCE_CLAIM") &&
      (e.zones.length > 0 || e.parts.length > 0),
  );
  for (const ev of damageEvents) {
    const evParts = extractHistoryParts([ev]);
    let matchedItem: string | null = null;
    for (const itemName of itemNames) {
      if (evParts.some((p) => matchesPart(itemName.toLowerCase(), p))) {
        matchedItem = itemName;
        break;
      }
    }
    const textHit =
      matchedItem !== null || evParts.some((p) => matchesPart(combined, p));
    if (textHit) {
      findings.push({
        kind: "PRIOR_DAMAGE_ZONE",
        severity: ev.severity === "HIGH" ? "HIGH" : "WARN",
        estimateItem: matchedItem,
        eventIds: [ev.eventId],
        note: kk
          ? `Сметадағы жұмыс бұрынғы соққы/жөндеу аймағымен (${ev.zones.join(", ") || ev.parts.join(", ")}) сәйкес келеді — бұрынғы жөндеу сапасын тексеріңіз.`
          : `Смета затрагивает зону прошлого ДТП/повреждений (${ev.date ?? "по истории"}, ${ev.source}): стоит проверить качество прошлого ремонта и не платить за последствия старой аварии.`,
      });
      break;
    }
  }

  // 4. Repeat repair of recently serviced part
  const serviceEvents = events.filter(
    (e) => e.type === "SERVICE" || e.type === "INSPECTION",
  );
  for (const ev of serviceEvents) {
    let matchedItem: string | null = null;
    for (const itemName of itemNames) {
      if (ev.parts.some((p) => matchesPart(itemName.toLowerCase(), p))) {
        matchedItem = itemName;
        break;
      }
    }
    const textHit =
      matchedItem !== null || ev.parts.some((p) => matchesPart(combined, p));
    if (textHit) {
      findings.push({
        kind: "REPEAT_REPAIR",
        severity: "WARN",
        estimateItem: matchedItem,
        eventIds: [ev.eventId],
        note: kk
          ? `Бұл торап тарих бойынша ${ev.date ?? "жақында"} тексерілген/ауыстырылған (${ev.source}). Қайта жөндеу негіздемесін сұраңыз.`
          : `Этот узел уже обслуживался по истории (${ev.date ?? "недавно"}, ${ev.source}). Запросите у СТО доказательства повторной поломки перед оплатой.`,
      });
      break;
    }
  }

  // 5. Hidden damage risk when car had HIGH severity accident/salvage but small estimate
  const totalKzt = estimateItems.reduce((acc, i) => acc + (i.amountKzt ?? 0), 0);
  if (
    titleEvents.length > 0 &&
    estimateItems.length > 0 &&
    totalKzt > 0 &&
    totalKzt < 120000
  ) {
    findings.push({
      kind: "HIDDEN_DAMAGE_RISK",
      severity: "WARN",
      estimateItem: null,
      eventIds: titleEvents.map((e) => e.eventId),
      note: kk
        ? "Смета сомасы шағын, бірақ көлік бұрын ауыр апат/аукцион тарихында болған — астыңғы бөлік пен қауіпсіздік жастықтарын тексеру ұсынылады."
        : "Смета выглядит небольшой на фоне серьёзного прошлого ДТП/аукциона — имеет смысл проверить скрытые узлы (геометрия, подушки SRS, проводка).",
    });
  }

  return findings;
}

export type DemoVinPreset = {
  vin: string;
  badge: string;
  label: { ru: string; kk: string; en: string };
  hint: { ru: string; kk: string; en: string };
};

export const DEMO_VINS: DemoVinPreset[] = [
  {
    vin: "KMHXX000000000101",
    badge: "KR · Encar",
    label: {
      ru: "Корея (ДТП + сервис турбины)",
      kk: "Корея (ЖКО + турбина сервисі)",
      en: "Korea (Front-left accident + turbo service)",
    },
    hint: {
      ru: "Синтетический VIN: фото Encar, Carhistory, повторный ремонт турбины",
      kk: "Синтетикалық VIN: Encar фотосы, Carhistory, қайта жөндеу",
      en: "Synthetic VIN: Encar photos, Carhistory, repeat turbo service",
    },
  },
  {
    vin: "1FA6P8CF9H5000202",
    badge: "US · Copart",
    label: {
      ru: "США (Salvage + скрутка пробега)",
      kk: "АҚШ (Salvage + жүріс сәйкессіздігі)",
      en: "USA (Salvage title + mileage rollback)",
    },
    hint: {
      ru: "Синтетический VIN: аукцион Copart, NMVTIS, откат 118k → 79k км",
      kk: "Синтетикалық VIN: Copart аукционы, NMVTIS, 118k → 79k км",
      en: "Synthetic VIN: Copart auction, NMVTIS, 118k → 79k km rollback",
    },
  },
  {
    vin: "WBAXX000000000303",
    badge: "EU · Clean",
    label: {
      ru: "Европа (чистая история ТО)",
      kk: "Еуропа (таза сервис тарихы)",
      en: "Europe (Clean service history)",
    },
    hint: {
      ru: "Синтетический VIN: carVertical + РК, без ДТП и скруток",
      kk: "Синтетикалық VIN: carVertical + ҚР, апатсыз",
      en: "Synthetic VIN: carVertical + KZ, clean record",
    },
  },
  {
    vin: "ZFAXX000000000404",
    badge: "PARTIAL",
    label: {
      ru: "Частичный ответ (таймаут EU)",
      kk: "Жартылай жауап (EU таймаут)",
      en: "Partial response (EU timeout)",
    },
    hint: {
      ru: "Синтетический VIN: один провайдер не ответил, честная пометка",
      kk: "Синтетикалық VIN: бір провайдер жауап бермеді",
      en: "Synthetic VIN: one provider timed out, honest disclaimer",
    },
  },
];

const SYNTHETIC_SVG: Record<string, string> = {
  "encar-front-left-01":
    "<svg xmlns='http://www.w3.org/2000/svg' width='640' height='360' viewBox='0 0 640 360'><rect width='640' height='360' fill='#0e1420'/><rect x='24' y='24' width='592' height='312' rx='16' fill='#151f30' stroke='#2b3d59' stroke-width='2'/><text x='48' y='64' fill='#94a3b8' font-family='sans-serif' font-size='13'>ENCAR PERFORMANCE SHEET · SYNTHETIC DIAGRAM</text><text x='48' y='92' fill='#f8fafc' font-family='sans-serif' font-size='20' font-weight='700'>Front-Left Zone Inspection (KR)</text><rect x='90' y='132' width='250' height='130' rx='36' fill='#1e293b' stroke='#475569' stroke-width='2'/><rect x='96' y='138' width='86' height='58' rx='14' fill='#a855f7' fill-opacity='0.45' stroke='#c084fc' stroke-width='2.5'/><text x='380' y='162' fill='#e2e8f0' font-family='sans-serif' font-size='14'>• Left fender &amp; bumper replaced</text><text x='380' y='188' fill='#e2e8f0' font-family='sans-serif' font-size='14'>• Left headlight housing replaced</text><text x='380' y='214' fill='#e2e8f0' font-family='sans-serif' font-size='14'>• Front-left strut aligned</text><text x='380' y='248' fill='#94a3b8' font-family='sans-serif' font-size='12'>Plates blurred · Demo synthetic asset</text></svg>",
  "encar-engine-02":
    "<svg xmlns='http://www.w3.org/2000/svg' width='640' height='360' viewBox='0 0 640 360'><rect width='640' height='360' fill='#0e1420'/><rect x='24' y='24' width='592' height='312' rx='16' fill='#151f30' stroke='#2b3d59' stroke-width='2'/><text x='48' y='64' fill='#94a3b8' font-family='sans-serif' font-size='13'>ENCAR SERVICE RECORD · SYNTHETIC DIAGRAM</text><text x='48' y='92' fill='#f8fafc' font-family='sans-serif' font-size='20' font-weight='700'>Turbo &amp; Boost Pipe Service</text><circle cx='200' cy='205' r='56' fill='#a855f7' fill-opacity='0.28' stroke='#c084fc' stroke-width='3'/><circle cx='200' cy='205' r='22' fill='#1e293b' stroke='#e9d5ff' stroke-width='2'/><text x='320' y='170' fill='#e2e8f0' font-family='sans-serif' font-size='14'>• Boost hose clamp &amp; seal replaced</text><text x='320' y='198' fill='#e2e8f0' font-family='sans-serif' font-size='14'>• Turbo actuator inspected (OK)</text><text x='320' y='226' fill='#c084fc' font-family='sans-serif' font-size='13'>Compare with current estimate</text></svg>",
  "copart-front-01":
    "<svg xmlns='http://www.w3.org/2000/svg' width='640' height='360' viewBox='0 0 640 360'><rect width='640' height='360' fill='#180e14'/><rect x='24' y='24' width='592' height='312' rx='16' fill='#261520' stroke='#6b2140' stroke-width='2'/><text x='48' y='64' fill='#fda4af' font-family='sans-serif' font-size='13'>US AUCTION RECORD · SYNTHETIC DIAGRAM</text><text x='48' y='92' fill='#fff1f2' font-family='sans-serif' font-size='20' font-weight='700'>Salvage Title · Primary Damage: FRONT</text><rect x='90' y='134' width='240' height='126' rx='32' fill='#1f1620' stroke='#64748b' stroke-width='2'/><rect x='90' y='134' width='66' height='126' rx='22' fill='#ef4444' fill-opacity='0.45' stroke='#f87171' stroke-width='2.5'/><text x='365' y='168' fill='#fecdd3' font-family='sans-serif' font-size='14'>• Salvage Title (NMVTIS)</text><text x='365' y='196' fill='#fecdd3' font-family='sans-serif' font-size='14'>• Front &amp; underbody impact</text><text x='365' y='224' fill='#fecdd3' font-family='sans-serif' font-size='14'>• Auction odometer: 118,450 km</text></svg>",
};

export function getMockHistoryPhotoDataUri(photoId: string): string {
  const svg =
    SYNTHETIC_SVG[photoId] ??
    "<svg xmlns='http://www.w3.org/2000/svg' width='640' height='360' viewBox='0 0 640 360'><rect width='640' height='360' fill='#0e1420'/><text x='48' y='185' fill='#e2e8f0' font-family='sans-serif' font-size='18'>Synthetic Inspection Diagram</text></svg>";
  return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
}

/** Local mock lookup mirroring backend :8003 stubs for offline/demo mode. */
export function lookupMockHistory(
  caseId: string,
  input: { vin: string } | { fileName: string },
  language: "ru" | "kk" = "ru",
): VehicleHistory {
  const checkedAt = new Date().toISOString();
  const kk = language === "kk";
  const historyId =
    typeof crypto !== "undefined" && crypto.randomUUID
      ? crypto.randomUUID()
      : "hist-" + Date.now();

  if ("fileName" in input) {
    return {
      historyId,
      caseId,
      vinMasked: "UPL***********DOC",
      origin: "UPLOAD",
      status: "FOUND",
      sources: [
        { provider: "upload", country: "OTHER", status: "OK", checkedAt },
      ],
      events: [
        {
          eventId: "ev-upload-1",
          date: "2024-06-14",
          country: "KR",
          type: "INSPECTION",
          severity: "MEDIUM",
          zones: ["FRONT_LEFT"],
          parts: ["front_bumper", "headlights", "suspension_fl"],
          mileageKm: 74200,
          cost: null,
          description: kk
            ? `Жүктелген есептен (${input.fileName}) алынды: алдыңғы сол жақ бояу және бампер ауыстыру белгісі.`
            : `Из загруженного отчёта (${input.fileName}): отмечены работы по передней левой зоне (бампер, фара, проверка стойки).`,
          photos: [],
          source: "upload",
        },
      ],
    };
  }

  const vin = validateVin(input.vin);
  if (!vin) {
    throw Error(
      kk
        ? "VIN қате (I, O, Q әріптерінсіз 17 таңба қажет)"
        : "Некорректный VIN (требуется 17 символов без I, O, Q)",
    );
  }

  if (vin.endsWith("999")) {
    return {
      historyId,
      caseId,
      vinMasked: maskVin(vin),
      origin: "LOOKUP",
      status: "NOT_FOUND",
      sources: [
        { provider: "kz-registry", country: "KZ", status: "EMPTY", checkedAt },
        { provider: "carvertical", country: "EU", status: "EMPTY", checkedAt },
      ],
      events: [],
    };
  }

  if (vin.endsWith("404")) {
    return {
      historyId,
      caseId,
      vinMasked: maskVin(vin),
      origin: "LOOKUP",
      status: "PARTIAL",
      sources: [
        { provider: "kz-registry", country: "KZ", status: "OK", checkedAt },
        { provider: "carvertical", country: "EU", status: "TIMEOUT", checkedAt },
      ],
      events: [
        {
          eventId: "ev-kz-1",
          date: "2024-05-12",
          country: "KZ",
          type: "REGISTRATION",
          severity: "LOW",
          zones: [],
          parts: [],
          mileageKm: 88500,
          cost: null,
          description: kk
            ? "ҚР тіркеу деректері табылды, шектеулер мен кепіл жоқ."
            : "Регистрация в РК: ограничений и залогов не выявлено. Зарубежный источник не ответил вовремя.",
          photos: [],
          source: "kz-registry",
        },
      ],
    };
  }

  if (vin.startsWith("K")) {
    return {
      historyId,
      caseId,
      vinMasked: maskVin(vin),
      origin: "LOOKUP",
      status: "FOUND",
      sources: [
        { provider: "encar", country: "KR", status: "OK", checkedAt },
        { provider: "carhistory", country: "KR", status: "OK", checkedAt },
        { provider: "kz-registry", country: "KZ", status: "OK", checkedAt },
      ],
      events: [
        {
          eventId: "ev-kr-1",
          date: "2023-08-19",
          country: "KR",
          type: "ACCIDENT",
          severity: "MEDIUM",
          zones: ["FRONT_LEFT"],
          parts: ["front_bumper", "headlights", "hood", "radiator", "suspension_fl"],
          mileageKm: 62400,
          cost: { amount: "4200000", currency: "KRW" },
          description: kk
            ? "Кореяда сақтандыру оқиғасы (Carhistory): алдыңғы сол қанат, бампер және фара ауыстырылды."
            : "Страховой случай в Корее (Carhistory / Encar): удар в переднюю левую часть, замена бампера, фары и проверка стойки.",
          photos: [
            {
              photoId: "encar-front-left-01",
              caption: kk
                ? "Encar тексеру парағы: алдыңғы сол аймақ (синтетика)"
                : "Лист осмотра Encar: передняя левая зона (синтетика)",
            },
          ],
          source: "encar",
        },
        {
          eventId: "ev-kr-2",
          date: "2024-09-04",
          country: "KR",
          type: "SERVICE",
          severity: "LOW",
          zones: ["ENGINE"],
          parts: ["turbo", "boost_pipes"],
          mileageKm: 89100,
          cost: { amount: "950000", currency: "KRW" },
          description: kk
            ? "Турбина мен үрлеу түтіктеріне сервис жүргізілді (қысқыштар мен тығыздағыштар ауыстырылды)."
            : "Плановое обслуживание наддува (Encar Service): проверка турбины, замена хомута и уплотнений патрубка.",
          photos: [
            {
              photoId: "encar-engine-02",
              caption: kk
                ? "Мотор бөлігі: турбина және патрубок (синтетика)"
                : "Моторный отсек: турбина и патрубок (синтетика)",
            },
          ],
          source: "encar",
        },
        {
          eventId: "ev-kr-3",
          date: "2025-01-18",
          country: "KZ",
          type: "IMPORT",
          severity: "LOW",
          zones: [],
          parts: [],
          mileageKm: 93200,
          cost: null,
          description: kk
            ? "Қазақстанға әкелінді, кедендік рәсімдеу және бастапқы тіркеу."
            : "Ввоз из Кореи, растаможка и первичная регистрация в РК. Залогов не обнаружено.",
          photos: [],
          source: "kz-registry",
        },
      ],
    };
  }

  if (vin[0] === "1" || vin[0] === "4" || vin[0] === "5") {
    return {
      historyId,
      caseId,
      vinMasked: maskVin(vin),
      origin: "LOOKUP",
      status: "FOUND",
      sources: [
        { provider: "copart", country: "US", status: "OK", checkedAt },
        { provider: "nmvtis", country: "US", status: "OK", checkedAt },
        { provider: "kz-registry", country: "KZ", status: "OK", checkedAt },
      ],
      events: [
        {
          eventId: "ev-us-1",
          date: "2023-03-22",
          country: "US",
          type: "TITLE_BRAND",
          severity: "HIGH",
          zones: ["FRONT", "UNDERBODY"],
          parts: ["front_bumper", "hood", "radiator", "ac_condenser", "chassis"],
          mileageKm: 118400,
          cost: { amount: "14200", currency: "USD" },
          description: kk
            ? "АҚШ сақтандыру тоталы (Salvage Title) — алдыңғы бөлік пен астыңғы рама зақымданған."
            : "Отметка Salvage Title (NMVTIS, США): страховое списание после фронтального удара.",
          photos: [
            {
              photoId: "copart-front-01",
              caption: kk
                ? "Аукцион фотосы: алдыңғы бөлік (синтетика)"
                : "Лот аукциона Copart: фронтальная зона (синтетика)",
            },
          ],
          source: "nmvtis",
        },
        {
          eventId: "ev-us-2",
          date: "2023-05-11",
          country: "US",
          type: "AUCTION",
          severity: "HIGH",
          zones: ["FRONT", "ENGINE"],
          parts: ["radiator", "intercooler", "suspension_fl", "steering_rack"],
          mileageKm: 118450,
          cost: { amount: "7900", currency: "USD" },
          description: kk
            ? "Copart аукционында сатылды: алдыңғы аспа мен салқындату тексерілуі тиіс."
            : "Продажа на аукционе битых авто Copart (US): заявлены повреждения передней части и подвески.",
          photos: [],
          source: "copart",
        },
        {
          eventId: "ev-us-3",
          date: "2024-11-02",
          country: "KZ",
          type: "MILEAGE",
          severity: "HIGH",
          zones: [],
          parts: [],
          mileageKm: 79500,
          cost: null,
          description: kk
            ? "Техбайқау кезінде тіркелген жүріс 79 500 км — АҚШ аукционындағы 118 450 км-ден төмен!"
            : "При регистрации/техосмотре в РК указан пробег 79 500 км — ниже зафиксированного в США (118 450 км).",
          photos: [],
          source: "kz-registry",
        },
      ],
    };
  }

  return {
    historyId,
    caseId,
    vinMasked: maskVin(vin),
    origin: "LOOKUP",
    status: "FOUND",
    sources: [
      { provider: "carvertical", country: "EU", status: "OK", checkedAt },
      { provider: "kz-registry", country: "KZ", status: "OK", checkedAt },
    ],
    events: [
      {
        eventId: "ev-eu-1",
        date: "2024-02-14",
        country: "EU",
        type: "SERVICE",
        severity: "LOW",
        zones: [],
        parts: ["oil_filter", "air_filter", "cabin_filter"],
        mileageKm: 54000,
        cost: { amount: "420", currency: "EUR" },
        description: kk
          ? "Еуропада жоспарлы ТО өтті, апаттар тіркелмеген."
          : "Плановое ТО у дилера (EU): замена масла и фильтров, ДТП не зафиксированы.",
        photos: [],
        source: "carvertical",
      },
      {
        eventId: "ev-eu-2",
        date: "2024-10-08",
        country: "KZ",
        type: "REGISTRATION",
        severity: "LOW",
        zones: [],
        parts: [],
        mileageKm: 67800,
        cost: null,
        description: kk
          ? "ҚР тіркелді, кепіл мен шектеулер жоқ."
          : "Первичная регистрация в РК, пробег подтверждён, ограничений нет.",
        photos: [],
        source: "kz-registry",
      },
    ],
  };
}

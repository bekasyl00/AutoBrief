// Repair Red Flags: deterministic rules over Analysis DTO (works in both Mock and API mode).
// Flags highlight missing justification, duplicates, unknown prices, or missing OEM specs
// without accusing a shop of fraud or inventing missing numbers.

import type { Analysis } from "./client";

export type RedFlagKind = "duplicate" | "unknown_price" | "no_part_spec" | "no_diagnostics";

export type RedFlag = {
  id: string;
  kind: RedFlagKind;
  severity: "high" | "medium";
  observation: string;
  source: string;
  /** Question formatted in the UI language for display. */
  questionUi: string;
  /** Question formatted in the case request language (ru | kk) for insertion into mechanic text. */
  questionReq: string;
  relatedIndices: number[];
};

type UiLang = "ru" | "kk" | "en";
type ReqLang = "ru" | "kk";

const PREFIX_RE =
  /^(?:замена|ремонт|установка|проведение|выполнение|компьютерная|первичная|повторная|ауыстыру|жөндеу|орнату)\s+/iu;

function normalizeKey(name: string): string {
  const cleaned = name
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  const stripped = cleaned.replace(PREFIX_RE, "").trim();
  if (/диагностик|диагноз/i.test(stripped)) return "diagnostics";
  if (/турбокомпрессор|турбин/i.test(stripped)) return "turbocharger";
  if (/масл/i.test(stripped)) return "oil_service";
  return stripped || cleaned;
}

const MAJOR_PART_RE =
  /турбокомпрессор|турбин|сцеплен|грм|форсунк|коробк|акпп|вариатор|рейк|двигател|амортизатор|катализатор|насос|генератор|компрессор|turbo|clutch|injector|gearbox/i;

const LABOR_ONLY_RE =
  /^(?:работ[аы]?|установк|монтаж|демонтаж|сняти|диагностик|регулировк|промывк|проверк|калибровк|орнату\s+жұмыс|жөндеу\s+жұмыс|labor|install|diagnostic)/iu;

const SPEC_RE =
  /\b(?:oem|оригинал|аналог|контракт|восстановлен|bosch|garrett|borgwarner|sachs|valeo|mahle|brembo|trw|denso|continental|kyb|bilstein|luk|ina|gates|febi|lemforder|ngk)\b|\b(?=[A-Z0-9-]{6,}\b)(?=.*\d)(?=.*[A-Z])[A-Z0-9-]{6,}\b/i;

const DIAG_EVIDENCE_RE =
  /код[а-я\s]*ошиб|p0\d{3}|u0\d{3}|давлен[а-я\s]*наддув|компресс|замер|распечат|протокол|осциллограм|дымогенератор|қате код|үрлеу қысым/i;

function pick<T>(lang: UiLang, map: Record<UiLang, T>): T {
  return map[lang] ?? map.ru;
}

export function detectRedFlags(
  analysis: Pick<Analysis, "summary" | "estimateItems" | "missing">,
  uiLang: UiLang = "ru",
  reqLang: ReqLang = "ru",
): RedFlag[] {
  const flags: RedFlag[] = [];
  const items = analysis.estimateItems;

  // 1. Duplicate or overlapping work lines.
  const groups = new Map<string, number[]>();
  items.forEach((it, idx) => {
    const k = normalizeKey(it.name);
    if (!k) return;
    const list = groups.get(k) ?? [];
    list.push(idx);
    groups.set(k, list);
  });
  for (const [k, indices] of groups) {
    if (indices.length < 2) continue;
    const names = indices.map((i) => `«${items[i].name}»`).join(" / ");
    const sources = [...new Set(indices.map((i) => items[i].source))].join(", ");
    flags.push({
      id: `dup:${k}`,
      kind: "duplicate",
      severity: "high",
      observation: pick(uiLang, {
        ru: `Похожая позиция указана ${indices.length} раза: ${names}.`,
        kk: `Ұқсас позиция ${indices.length} рет көрсетілген: ${names}.`,
        en: `Similar work appears ${indices.length} times: ${names}.`,
      }),
      source: sources,
      questionUi: pick(uiLang, {
        ru: `Позиции ${names} относятся к разным этапам работ или это повтор в смете?`,
        kk: `${names} позициялары әртүрлі жұмыс кезеңдеріне жата ма, әлде сметада қайталанған ба?`,
        en: `Do ${names} cover separate procedures, or is one line duplicated?`,
      }),
      questionReq: pick(reqLang, {
        ru: `Позиции ${names} относятся к разным этапам работ или это повтор в смете?`,
        kk: `${names} позициялары әртүрлі жұмыс кезеңдеріне жата ма, әлде сметада қайталанған ба?`,
        en: "",
      }),
      relatedIndices: indices,
    });
  }

  // 2. Lines with unknown price (must never be treated as 0 KZT).
  const unknownIdx = items.flatMap((it, i) => (it.amountKzt == null ? [i] : []));
  if (unknownIdx.length > 0) {
    const names = unknownIdx.map((i) => `«${items[i].name}»`).join(", ");
    const sources = [...new Set(unknownIdx.map((i) => items[i].source))].join(", ");
    flags.push({
      id: "unknown_price",
      kind: "unknown_price",
      severity: "medium",
      observation: pick(uiLang, {
        ru: `Для ${names} не указана цена — эта строка не учтена в сумме и не равна 0 ₸.`,
        kk: `${names} үшін баға көрсетілмеген — бұл жол сомаға кірмейді және 0 ₸ емес.`,
        en: `No price listed for ${names} — excluded from total and not treated as 0 ₸.`,
      }),
      source: sources,
      questionUi: pick(uiLang, {
        ru: `Какова точная стоимость по позициям без цены (${names}) до начала работ?`,
        kk: `Жұмыс басталмай тұрып бағасы көрсетілмеген позициялардың (${names}) нақты құны қандай?`,
        en: `What is the fixed cost for the unpriced line(s) (${names}) before work starts?`,
      }),
      questionReq: pick(reqLang, {
        ru: `Какова точная стоимость по позициям без цены (${names}) до начала работ?`,
        kk: `Жұмыс басталмай тұрып бағасы көрсетілмеген позициялардың (${names}) нақты құны қандай?`,
        en: "",
      }),
      relatedIndices: unknownIdx,
    });
  }

  // 3. Expensive / major component without OEM part number or manufacturer (skip pure labor lines).
  items.forEach((it, idx) => {
    const expensive = it.amountKzt != null && it.amountKzt >= 80000;
    const major = MAJOR_PART_RE.test(it.name);
    if ((!expensive && !major) || SPEC_RE.test(it.name) || (LABOR_ONLY_RE.test(it.name.trim()) && !major)) return;
    flags.push({
      id: `spec:${idx}`,
      kind: "no_part_spec",
      severity: "medium",
      observation: pick(uiLang, {
        ru: `В позиции «${it.name}» не указаны артикул, производитель и состояние детали (новая/аналог).`,
        kk: `«${it.name}» позициясында артикул, өндіруші және бөлшектің күйі (жаңа/аналог) көрсетілмеген.`,
        en: `“${it.name}” does not specify part number, manufacturer, or condition (OEM/aftermarket).`,
      }),
      source: it.source,
      questionUi: pick(uiLang, {
        ru: `Какой артикул и производитель детали заложены в «${it.name}», и какая гарантия даётся?`,
        kk: `«${it.name}» позициясында қандай артикул мен өндіруші қарастырылған және қандай кепілдік беріледі?`,
        en: `Which part number and manufacturer are quoted for “${it.name}”, and what warranty applies?`,
      }),
      questionReq: pick(reqLang, {
        ru: `Какой артикул и производитель детали заложены в «${it.name}», и какая гарантия даётся?`,
        kk: `«${it.name}» позициясында қандай артикул мен өндіруші қарастырылған және қандай кепілдік беріледі?`,
        en: "",
      }),
      relatedIndices: [idx],
    });
  });

  // 4. Missing diagnostic justification for expensive repair or explicit missing items.
  const expensiveIdx = items.flatMap((it, i) => (it.amountKzt != null && it.amountKzt >= 100000 ? [i] : []));
  const lacksEvidence = !DIAG_EVIDENCE_RE.test(analysis.summary);
  if (analysis.missing.length > 0 || (expensiveIdx.length > 0 && lacksEvidence)) {
    const missingList = analysis.missing.join(", ");
    flags.push({
      id: "no_diagnostics",
      kind: "no_diagnostics",
      severity: "high",
      observation: missingList
        ? pick(uiLang, {
            ru: `Нет подтверждающих измерений: ${missingList}. Отсутствие данных само по себе не доказывает ошибку, но их важно запросить.`,
            kk: `Растайтын өлшемдер жоқ: ${missingList}. Деректің болмауы қатені дәлелдемейді, бірақ оны сұрау маңызды.`,
            en: `Supporting measurements are missing: ${missingList}. Missing data alone does not prove an error, but should be requested.`,
          })
        : pick(uiLang, {
            ru: "К дорогостоящей замене в описании не приложены результаты измерений или коды ошибок.",
            kk: "Қымбат ауыстыруға сипаттамада өлшем нәтижелері немесе қате кодтары тіркелмеген.",
            en: "No diagnostic measurements or fault codes are attached for the high-cost replacement.",
          }),
      source: pick(uiLang, {
        ru: "Проверка полноты сметы",
        kk: "Смета толықтығын тексеру",
        en: "Completeness check",
      }),
      questionUi: missingList
        ? pick(uiLang, {
            ru: `Можно получить результаты измерений до согласования ремонта (${missingList})?`,
            kk: `Жөндеуді келіспес бұрын өлшем нәтижелерін алуға бола ма (${missingList})?`,
            en: `Can you share the diagnostic measurements before repair approval (${missingList})?`,
          })
        : pick(uiLang, {
            ru: "Можно получить распечатку кодов ошибок и замеров, на основании которых рекомендована замена?",
            kk: "Ауыстыру ұсынылған қате кодтары мен өлшемдердің басылған нұсқасын алуға бола ма?",
            en: "Can you share the fault codes and measurements supporting this replacement?",
          }),
      questionReq: missingList
        ? pick(reqLang, {
            ru: `Можно получить результаты измерений до согласования ремонта (${missingList})?`,
            kk: `Жөндеуді келіспес бұрын өлшем нәтижелерін алуға бола ма (${missingList})?`,
            en: "",
          })
        : pick(reqLang, {
            ru: "Можно получить распечатку кодов ошибок и замеров, на основании которых рекомендована замена?",
            kk: "Ауыстыру ұсынылған қате кодтары мен өлшемдердің басылған нұсқасын алуға бола ма?",
            en: "",
          }),
      relatedIndices: expensiveIdx,
    });
  }

  return flags;
}

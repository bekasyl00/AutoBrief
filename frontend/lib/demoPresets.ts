// Synthetic 2-estimate demo generator (works in both Mock and live API mode via /api/v1/cases)
// matching the 3-minute hackathon pitch: Demo 2.0 Turbo 2015: СТО A (755 000 ₸) vs СТО Б (550 000 ₸).
import * as api from "./client";

export async function seedComparisonDemo(lang: "ru" | "kk"): Promise<[api.CaseView, api.CaseView]> {
  const descA =
    lang === "kk"
      ? "СТО А (дилер). Тарту күші анда-санда жоғалады, Check Engine жанып тұр. VIN WBA3B1C50FK123456, мемлекеттік нөмір 123 ABC 02. Сметада: Турбокомпрессорды ауыстыру — 650 000 ₸; Орнату жұмыстары — 80 000 ₸; Диагностика — 25 000 ₸."
      : "СТО А (дилер). Периодически пропадает тяга, горит Check Engine. VIN WBA3B1C50FK123456, госномер 123 ABC 02. В смете: Замена турбокомпрессора — 650 000 ₸; Работы по установке — 80 000 ₸; Диагностика — 25 000 ₸.";

  const descB =
    lang === "kk"
      ? "СТО Б (профильді сервис). Тарту күші анда-санда жоғалады. Кепілдік 12 ай. Сметада: Турбокомпрессорды ауыстыру — 470 000 ₸; Орнату жұмыстары — 65 000 ₸; Диагностика — 15 000 ₸."
      : "СТО Б (профильный сервис). Периодически пропадает тяга, гарантия 12 месяцев. В смете: Замена турбокомпрессора — 470 000 ₸; Работы по установке — 65 000 ₸; Диагностика — 15 000 ₸.";

  const vehicle = { make: "Demo", model: "2.0 Turbo", year: 2015 };
  const cB = await api.createCase({ vehicle, description: descB, language: lang });
  const aB = await api.analyze(cB.caseId);
  const cA = await api.createCase({ vehicle, description: descA, language: lang });
  const aA = await api.analyze(cA.caseId);

  return [
    { ...cA, analysis: aA },
    { ...cB, analysis: aB },
  ];
}

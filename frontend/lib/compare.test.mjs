import { test } from "node:test";
import assert from "node:assert/strict";
import { buildComparison } from "./compare.ts";

const caseA = {
  caseId: "case-a-0001",
  language: "ru",
  vehicle: { make: "BMW", model: "320i", year: 2015 },
  state: "DRAFT",
  approvedSummary: null,
  description: "СТО А (дилер). Замена турбокомпрессора — 650 000 ₸.",
  analysis: {
    caseId: "case-a-0001",
    summary: "СТО А",
    estimateItems: [
      { name: "Замена турбокомпрессора", amountKzt: 650000, source: "Описание водителя" },
      { name: "Работы по установке", amountKzt: 80000, source: "Описание водителя" },
      { name: "Диагностика", amountKzt: 25000, source: "Описание водителя" },
    ],
    missing: [],
    questions: [],
    warnings: [],
  },
};

const caseB = {
  caseId: "case-b-0002",
  language: "ru",
  vehicle: { make: "BMW", model: "320i", year: 2015 },
  state: "DRAFT",
  approvedSummary: null,
  description: "СТО Б (профильный). Гарантия 12 месяцев.",
  analysis: {
    caseId: "case-b-0002",
    summary: "СТО Б, гарантия 12 месяцев",
    estimateItems: [
      { name: "  замена турбокомпрессора ", amountKzt: 470000, source: "Описание водителя" },
      { name: "Работы по установке", amountKzt: 65000, source: "Описание водителя" },
      { name: "Диагностика", amountKzt: 15000, source: "Описание водителя" },
    ],
    missing: [],
    questions: [],
    warnings: [],
  },
};

test("aligns normalized items and computes 205 000 KZT pitch spread", () => {
  const cmp = buildComparison([caseA, caseB]);
  assert.equal(cmp.rows.length, 3);
  assert.equal(cmp.columns[0].totalKnown, 755000);
  assert.equal(cmp.columns[1].totalKnown, 550000);
  assert.equal(cmp.totalSpreadKzt, 205000);
  assert.equal(cmp.minTotalCol, 1);
  assert.equal(cmp.anyIncomplete, false);
  assert.equal(cmp.columns[0].warrantyNote, null);
  assert.match(cmp.columns[1].warrantyNote ?? "", /12 месяцев/i);
});

test("supports unmerging a false match, re-merging manually, and marks incomplete totals", () => {
  const cmp = buildComparison([caseA, caseB], { unmergedRowIds: ["диагностика"] });
  assert.equal(cmp.rows.length, 4);
  assert.equal(cmp.anyIncomplete, true);
  assert.equal(cmp.columns[0].missingRows, 1);
  assert.equal(cmp.columns[1].missingRows, 1);

  const remerged = buildComparison([caseA, caseB], {
    unmergedRowIds: ["диагностика"],
    manualMerges: { "диагностика@1": "диагностика@0" },
  });
  assert.equal(remerged.rows.length, 3);
  assert.equal(remerged.anyIncomplete, false);
});

test("flags unknown price row and supports manual merge", () => {
  const caseC = {
    ...caseB,
    caseId: "case-c-0003",
    analysis: {
      ...caseB.analysis,
      caseId: "case-c-0003",
      estimateItems: [
        { name: "Турбина в сборе", amountKzt: 510000, source: "Документ" },
        { name: "Расходники", amountKzt: null, source: "Документ" },
      ],
    },
  };
  const merged = buildComparison([caseA, caseC], {
    manualMerges: { "турбина в сборе": "замена турбокомпрессора" },
  });
  const turboRow = merged.rows.find((r) => r.id === "замена турбокомпрессора");
  assert.ok(turboRow);
  assert.equal(turboRow.cells[0]?.amountKzt, 650000);
  assert.equal(turboRow.cells[1]?.amountKzt, 510000);
  assert.equal(turboRow.deltaKzt, 140000);
  assert.equal(merged.columns[1].unknownCount, 1);
  assert.equal(merged.columns[1].incomplete, true);
});

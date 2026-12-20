import { test } from "node:test";
import assert from "node:assert/strict";
import { detectRedFlags } from "./redflags.ts";

test("detects duplicate work lines and highlights both indices", () => {
  const flags = detectRedFlags(
    {
      summary: "Пропадает тяга, код ошибки P0299, давление наддува ниже нормы.",
      estimateItems: [
        { name: "Диагностика", amountKzt: 25000, source: "Описание водителя" },
        { name: "Компьютерная диагностика", amountKzt: 15000, source: "Описание водителя" },
      ],
      missing: [],
    },
    "ru",
    "ru",
  );
  const dup = flags.find((f) => f.kind === "duplicate");
  assert.ok(dup);
  assert.deepEqual(dup.relatedIndices, [0, 1]);
});

test("flags unknown price without treating it as zero", () => {
  const flags = detectRedFlags(
    {
      summary: "Замеры выполнены, код ошибки P0171.",
      estimateItems: [{ name: "Замена прокладки OEM", amountKzt: null, source: "Документ" }],
      missing: [],
    },
    "ru",
    "ru",
  );
  const unk = flags.find((f) => f.kind === "unknown_price");
  assert.ok(unk);
  assert.match(unk.observation, /0 ₸/);
});

test("clean estimate with OEM spec and diagnostics passes with zero red flags", () => {
  const flags = detectRedFlags(
    {
      summary: "Выполнена диагностика: код ошибки P0299, распечатка замеров давления наддува приложена.",
      estimateItems: [
        { name: "Замена турбокомпрессора Garrett OEM", amountKzt: 480000, source: "Документ" },
        { name: "Работы по установке", amountKzt: 90000, source: "Документ" },
      ],
      missing: [],
    },
    "ru",
    "ru",
  );
  assert.deepEqual(flags, []);
});

test("flags missing OEM spec and diagnostics on high-cost turbo quote", () => {
  const flags = detectRedFlags(
    {
      summary: "СТО предложило заменить турбину.",
      estimateItems: [{ name: "Замена турбокомпрессора", amountKzt: 650000, source: "Описание водителя" }],
      missing: ["Коды ошибок", "Давление наддува"],
    },
    "ru",
    "kk",
  );
  assert.ok(flags.some((f) => f.kind === "no_part_spec"));
  assert.ok(flags.some((f) => f.kind === "no_diagnostics"));
  // Request question is in kk when reqLang is kk
  assert.match(flags[0].questionReq, /артикул|өлшем/i);
});

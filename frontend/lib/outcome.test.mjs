import { test } from "node:test";
import assert from "node:assert/strict";
import { computeSavings, loadOutcome, parseKztInput, saveOutcome } from "./outcome.ts";

const store = new Map();
globalThis.sessionStorage = {
  getItem: (k) => store.get(k) ?? null,
  setItem: (k, v) => store.set(k, String(v)),
};

test("computes savings with and without consultation KZT equivalent", () => {
  const withConsult = computeSavings({
    status: "completed",
    initialEstimateKzt: 650000,
    actualSpendKzt: 120000,
    consultKzt: 5000,
  });
  assert.deepEqual(withConsult, {
    kind: "computed",
    grossDiffKzt: 530000,
    netDiffKzt: 525000,
    direction: "saved",
  });

  const withoutConsult = computeSavings({
    status: "completed",
    initialEstimateKzt: 650000,
    actualSpendKzt: 120000,
    consultKzt: null,
  });
  assert.deepEqual(withoutConsult, {
    kind: "computed",
    grossDiffKzt: 530000,
    netDiffKzt: null,
    direction: "saved",
  });
});

test("computes overrun honestly when actual spend exceeds initial estimate", () => {
  const overrun = computeSavings({
    status: "completed",
    initialEstimateKzt: 500000,
    actualSpendKzt: 620000,
    consultKzt: 5000,
  });
  assert.deepEqual(overrun, {
    kind: "computed",
    grossDiffKzt: -120000,
    netDiffKzt: -125000,
    direction: "overrun",
  });
});

test("cancelled or postponed repair never becomes zero spend", () => {
  const saved = saveOutcome({
    caseId: "case-cancel",
    status: "cancelled",
    actualWork: "Отказался от замены турбины",
    initialEstimateKzt: 650000,
    actualSpendKzt: 0,
    consultKzt: null,
    consultZat: "1000000",
    scopeChanged: "no",
    questionsHelped: true,
    rating: 5,
    updatedAt: "",
  });
  assert.equal(saved.actualSpendKzt, null);
  assert.deepEqual(computeSavings(saved), { kind: "not_applicable", reason: "not_completed" });
  assert.equal(loadOutcome("case-cancel")?.status, "cancelled");
});

test("updating an existing outcome overwrites without duplicates and parses spaced KZT", () => {
  assert.equal(parseKztInput("650 000"), 650000);
  assert.equal(parseKztInput("-100"), null);
  assert.equal(parseKztInput(""), null);
  saveOutcome({
    caseId: "case-1",
    status: "completed",
    actualWork: "Первая запись",
    initialEstimateKzt: 650000,
    actualSpendKzt: 200000,
    consultKzt: null,
    consultZat: "1000000",
    scopeChanged: "yes",
    questionsHelped: true,
    rating: 4,
    updatedAt: "",
  });
  saveOutcome({
    caseId: "case-1",
    status: "completed",
    actualWork: "Обновлённая запись",
    initialEstimateKzt: 650000,
    actualSpendKzt: 120000,
    consultKzt: 5000,
    consultZat: "1000000",
    scopeChanged: "yes",
    questionsHelped: true,
    rating: 5,
    updatedAt: "",
  });
  const loaded = loadOutcome("case-1");
  assert.equal(loaded?.actualWork, "Обновлённая запись");
  assert.equal(loaded?.actualSpendKzt, 120000);
});

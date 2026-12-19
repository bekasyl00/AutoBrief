// node --test lib/  (Node 23+ strips the TypeScript types of client.ts)
import { test } from "node:test";
import assert from "node:assert/strict";

const store = new Map();
globalThis.sessionStorage = {
  getItem: (k) => store.get(k) ?? null,
  setItem: (k, v) => store.set(k, String(v)),
};
const api = await import("./client.ts");

const vehicle = { make: "BMW", model: "320i", year: 2015 };
async function analyzed(description, file) {
  const c = await api.createCase({ vehicle, description, language: "ru" });
  return api.analyze(c.caseId, file);
}

test("price only from the driver's own text", async () => {
  const a = await analyzed(
    "Пропадает тяга. В смете: Замена турбокомпрессора — 650 000 ₸.",
  );
  assert.deepEqual(a.estimateItems, [
    { name: "Замена турбокомпрессора", amountKzt: 650000, source: "Описание водителя" },
  ]);
});

test("turbine mentioned without a price invents nothing", async () => {
  const a = await analyzed("СТО предложило заменить турбину.");
  assert.deepEqual(a.estimateItems, []);
});

test("attached file is never read in the demo", async () => {
  const a = await analyzed("Замена турбины", new Blob(["x"]));
  assert.deepEqual(a.estimateItems, []);
  assert.deepEqual(a.warnings, ["DOCUMENT_UNREADABLE"]);
});

test("zatoshi formatting and parsing", () => {
  assert.equal(api.formatZec("1000000"), "0.01 ZEC");
  assert.equal(api.formatZec("100000000"), "1 ZEC");
  assert.throws(() => api.formatZec("-5"), /Некорректная сумма/);
  assert.throws(() => api.formatZec("1e3"), /Некорректная сумма/);
  assert.equal(api.zecToZat("0,01"), "1000000");
  assert.throws(() => api.zecToZat("0"));
  assert.throws(() => api.zecToZat("abc"));
});

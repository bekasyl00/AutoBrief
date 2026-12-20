import test from "node:test";
import assert from "node:assert/strict";
import {
  validateVin,
  maskVin,
  mapZoneToParts,
  extractHistoryParts,
  sanitizeSharedHistory,
  computeHistoryFindings,
  lookupMockHistory,
} from "./history.ts";

test("validateVin accepts valid ISO-3779 VINs and enforces North American check digit", () => {
  assert.equal(validateVin("kmhxx-000000000101"), "KMHXX000000000101");
  assert.equal(validateVin("1FA6P8CF9H5000202"), "1FA6P8CF9H5000202");
  // Wrong NA check digit (5 instead of 9)
  assert.equal(validateVin("1FA6P8CF5H5000202"), null);
  // Forbidden letters I, O, Q and wrong length
  assert.equal(validateVin("KMHXX00000000010I"), null);
  assert.equal(validateVin("KMHXX00000000010O"), null);
  assert.equal(validateVin("KMHXX00000000010Q"), null);
  assert.equal(validateVin("SHORT123"), null);
});

test("maskVin keeps only WMI and last 3 characters", () => {
  assert.equal(maskVin("KMHXX000000000101"), "KMH***********101");
});

test("mapZoneToParts and extractHistoryParts map damage zones to valid studio PartIds", () => {
  const fl = mapZoneToParts("FRONT_LEFT");
  assert.ok(fl.includes("front_bumper"));
  assert.ok(fl.includes("suspension_fl"));
  const parts = extractHistoryParts([
    { zones: ["UNDERBODY"], parts: ["turbo", "chassis"] },
  ]);
  assert.ok(parts.includes("turbo"));
  assert.ok(parts.includes("chassis"));
  assert.ok(parts.includes("steering_rack"));
});

test("sanitizeSharedHistory strips vinMasked, cost, and PII from descriptions and captions", () => {
  const raw = {
    historyId: "h-1",
    caseId: "c-1",
    vinMasked: "KMH***********101",
    origin: "LOOKUP",
    status: "FOUND",
    sources: [{ provider: "encar", country: "KR", status: "OK", checkedAt: "2026-01-01T00:00:00Z" }],
    events: [
      {
        eventId: "ev-1",
        date: "2024-08-10",
        country: "KR",
        type: "ACCIDENT",
        severity: "MEDIUM",
        zones: ["FRONT_LEFT"],
        parts: ["front_bumper"],
        mileageKm: 62400,
        cost: { amount: "4200000", currency: "KRW" },
        description: "ДТП по авто 123ABC02, VIN KMHXX000000000101, тел +7 701 555-44-33, test@auto.kz, пробег 62400 км",
        photos: [{ photoId: "encar-front-left-01", caption: "Фото 123ABC02" }],
        source: "encar",
      },
    ],
  };
  const shared = sanitizeSharedHistory(raw);
  assert.equal("vinMasked" in shared, false);
  assert.equal("cost" in shared.events[0], false);
  assert.ok(!shared.events[0].description.includes("123ABC02"));
  assert.ok(!shared.events[0].description.includes("KMHXX000000000101"));
  assert.ok(!shared.events[0].description.includes("555-44-33"));
  assert.ok(!shared.events[0].description.includes("test@auto.kz"));
  assert.ok(shared.events[0].description.includes("62400"));
  assert.ok(!shared.events[0].photos[0].caption?.includes("123ABC02"));
});

test("computeHistoryFindings flags REPEAT_REPAIR, PRIOR_DAMAGE_ZONE, TITLE_RISK, and MILEAGE_MISMATCH", () => {
  const kr = lookupMockHistory("c-kr", { vin: "KMHXX000000000101" }, "ru");
  const krFindings = computeHistoryFindings(
    [
      { name: "Замена турбины", amountKzt: 420000 },
      { name: "Замена переднего бампера и фары", amountKzt: 180000 },
    ],
    "Свист турбины и ремонт переднего бампера",
    kr.events,
    "ru",
  );
  assert.ok(krFindings.some((f) => f.kind === "REPEAT_REPAIR"));
  assert.ok(krFindings.some((f) => f.kind === "PRIOR_DAMAGE_ZONE"));

  const us = lookupMockHistory("c-us", { vin: "1FA6P8CF9H5000202" }, "ru");
  const usFindings = computeHistoryFindings(
    [{ name: "Замена радиатора", amountKzt: 85000 }],
    "Течь радиатора после покупки",
    us.events,
    "ru",
  );
  assert.ok(usFindings.some((f) => f.kind === "TITLE_RISK"));
  assert.ok(usFindings.some((f) => f.kind === "MILEAGE_MISMATCH"));
  assert.ok(usFindings.some((f) => f.kind === "HIDDEN_DAMAGE_RISK"));
});

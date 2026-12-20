import { test } from "node:test";
import assert from "node:assert/strict";
import { findContacts, redact } from "./privacy.ts";

test("finds KZ phones and e-mails, masks them", () => {
  const found = findContacts("Звоните +7 (700) 123-45-67 или 87011234567, почта aidar@gmail.com");
  assert.deepEqual(
    found.map((c) => [c.kind, c.masked]),
    [
      ["phone", "+7 700 *** ** **"],
      ["phone", "8 701 *** ** **"],
      ["email", "a***@gmail.com"],
    ],
  );
});

test("prices and years are not phones", () => {
  assert.deepEqual(findContacts("Замена турбокомпрессора — 650 000 ₸, BMW 2015, 8 000 000 тг"), []);
});

test("redact replaces contacts with placeholders", () => {
  assert.equal(
    redact("тел. 8 700 111 22 33, mail a@b.kz", { phone: "[телефон скрыт]", email: "[email скрыт]" }),
    "тел. [телефон скрыт], mail [email скрыт]",
  );
});

test("finds VIN and KZ/RU license plates without false positives on model names", () => {
  const found = findContacts(
    "BMW 320i 2015, VIN WBA3B1C50FK123456, госномер 123 ABC 02 и А456ВС77",
  );
  assert.deepEqual(
    found.map((c) => [c.kind, c.value]),
    [
      ["vin", "WBA3B1C50FK123456"],
      ["plate", "123 ABC 02"],
      ["plate", "А456ВС77"],
    ],
  );
  assert.equal(
    redact("VIN WBA3B1C50FK123456, 123 ABC 02", {
      phone: "[тел]",
      email: "[email]",
      vin: "[VIN скрыт]",
      plate: "[госномер скрыт]",
    }),
    "VIN [VIN скрыт], [госномер скрыт]",
  );
});

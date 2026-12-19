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

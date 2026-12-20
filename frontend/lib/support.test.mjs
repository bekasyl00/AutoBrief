import test from "node:test";
import assert from "node:assert/strict";
import { localSupportReply, starterSuggestions } from "./support.ts";

test("starterSuggestions adapts to language and role", () => {
  const ownerRu = starterSuggestions("ru", "owner");
  const expertRu = starterSuggestions("ru", "expert");
  assert.equal(ownerRu.length, 4);
  assert.equal(expertRu.length, 4);
  assert.notEqual(ownerRu[0], expertRu[0]);
  assert.ok(starterSuggestions("kk", "owner").some((s) => /Zcash/.test(s)));
  assert.ok(starterSuggestions("en", "expert").some((s) => /photo/i.test(s)));
});

test("localSupportReply covers Zcash, privacy, VIN history, and expert photo attachments in RU/KK/EN", () => {
  const zec = localSupportReply("Как работает оплата Zcash?", "ru", "owner");
  assert.match(zec.reply, /CONFIRMED/);
  assert.ok(zec.suggestions.length >= 2);

  const priv = localSupportReply("Увидит ли механик мои контакты и приватность?", "ru", "owner");
  assert.match(priv.reply, /Privacy Check/);

  const hist = localSupportReply("How does VIN history work with Copart?", "en", "owner");
  assert.match(hist.reply, /violet/i);

  const photo = localSupportReply("Механик фото тіркей ала ма?", "kk", "expert");
  assert.match(photo.reply, /UNLOCKED/);
});

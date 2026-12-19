// Privacy Check: finds phone numbers and e-mails in the request text, on the
// device. Pure functions, no network. It can miss data; the UI says so.

export type Contact = {
  kind: "phone" | "email";
  value: string;
  masked: string;
  start: number;
  end: number;
};

// +7 / 8 followed by ten digits (KZ, RU), or any +country number of 10–14 digits.
const PHONE = /(?:\+7|(?<![\d.,])8)(?:[\s()-]*\d){10}(?!\d)|\+(?!7)\d(?:[\s()-]*\d){9,13}(?!\d)/g;
const EMAIL = /[\p{L}\d._%+-]+@[\p{L}\d-]+(?:\.[\p{L}\d-]+)+/gu;

function maskPhone(value: string) {
  const d = value.replace(/\D/g, "");
  return d.length === 11 && /^[78]/.test(d)
    ? `${value.trim().startsWith("+") ? "+7" : "8"} ${d.slice(1, 4)} *** ** **`
    : `+${d.slice(0, 2)} *** *** **`;
}

function maskEmail(value: string) {
  const [name, domain] = value.split("@");
  return `${name[0]}***@${domain}`;
}

export function findContacts(text: string): Contact[] {
  const out: Contact[] = [];
  for (const m of text.matchAll(EMAIL))
    out.push({ kind: "email", value: m[0], masked: maskEmail(m[0]), start: m.index!, end: m.index! + m[0].length });
  for (const m of text.matchAll(PHONE)) {
    const start = m.index!;
    if (out.some((c) => start < c.end && start + m[0].length > c.start)) continue;
    out.push({ kind: "phone", value: m[0], masked: maskPhone(m[0]), start, end: start + m[0].length });
  }
  return out.sort((a, b) => a.start - b.start);
}

/** Replaces every found contact with a placeholder in the request language. */
export function redact(text: string, labels: { phone: string; email: string }) {
  let out = "";
  let at = 0;
  for (const c of findContacts(text)) {
    out += text.slice(at, c.start) + labels[c.kind];
    at = c.end;
  }
  return out + text.slice(at);
}

// Privacy Check: finds phone numbers, e-mails, VINs, and license plates in the
// request text, on the device. Pure functions, no network. It can miss data; the UI says so.

export type ContactKind = "phone" | "email" | "vin" | "plate";

export type Contact = {
  kind: ContactKind;
  value: string;
  masked: string;
  start: number;
  end: number;
};

// +7 / 8 followed by ten digits (KZ, RU), or any +country number of 10–14 digits.
const PHONE = /(?:\+7|(?<![\d.,])8)(?:[\s()-]*\d){10}(?!\d)|\+(?!7)\d(?:[\s()-]*\d){9,13}(?!\d)/g;
const EMAIL = /[\p{L}\d._%+-]+@[\p{L}\d-]+(?:\.[\p{L}\d-]+)+/gu;
// ISO 3779 VIN: 17 chars excluding I, O, Q; validated below to have letters + trailing digits.
const VIN = /(?<![A-Za-z0-9])[A-HJ-NPR-Z0-9]{17}(?![A-Za-z0-9])/g;
// KZ civil plates (123 ABC 02, A 123 BCD) and RU plates (А123ВС77 / А 123 ВС 177).
const PLATE =
  /(?<![A-Za-zА-Яа-я0-9])(?:\d{3}\s?[A-Z]{2,3}\s?(?:0[1-9]|1[0-9]|20)|[A-Z]\s?\d{3}\s?[A-Z]{2,3}|[АВЕКМНОРСТУХABEKMHOPCTYX]\s?\d{3}\s?[АВЕКМНОРСТУХABEKMHOPCTYX]{2}\s?\d{2,3})(?![A-Za-zА-Яа-я0-9])/g;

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

function maskVin(value: string) {
  return `${value.slice(0, 3)}***********${value.slice(-3)}`;
}

function maskPlate(value: string) {
  const clean = value.trim();
  return clean.length > 4 ? `${clean.slice(0, 2)}***${clean.slice(-2)}` : "***";
}

function overlaps(list: Contact[], start: number, end: number) {
  return list.some((c) => start < c.end && end > c.start);
}

export function findContacts(text: string): Contact[] {
  const out: Contact[] = [];
  for (const m of text.matchAll(EMAIL))
    out.push({ kind: "email", value: m[0], masked: maskEmail(m[0]), start: m.index!, end: m.index! + m[0].length });
  for (const m of text.matchAll(PHONE)) {
    const start = m.index!;
    const end = start + m[0].length;
    if (overlaps(out, start, end)) continue;
    out.push({ kind: "phone", value: m[0], masked: maskPhone(m[0]), start, end });
  }
  for (const m of text.matchAll(VIN)) {
    const val = m[0];
    if (!/[A-HJ-NPR-Z]/.test(val) || !/\d{4}$/.test(val)) continue;
    const start = m.index!;
    const end = start + val.length;
    if (overlaps(out, start, end)) continue;
    out.push({ kind: "vin", value: val, masked: maskVin(val), start, end });
  }
  for (const m of text.matchAll(PLATE)) {
    const start = m.index!;
    const end = start + m[0].length;
    if (overlaps(out, start, end)) continue;
    out.push({ kind: "plate", value: m[0], masked: maskPlate(m[0]), start, end });
  }
  return out.sort((a, b) => a.start - b.start);
}

export type RedactLabels = {
  phone: string;
  email: string;
  vin?: string;
  plate?: string;
};

/** Replaces every found item whose kind has a label in `labels`. */
export function redact(text: string, labels: RedactLabels) {
  let out = "";
  let at = 0;
  for (const c of findContacts(text)) {
    const replacement = labels[c.kind];
    if (!replacement) continue;
    out += text.slice(at, c.start) + replacement;
    at = c.end;
  }
  return out + text.slice(at);
}

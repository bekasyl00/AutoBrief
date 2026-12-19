export type Role = "owner" | "expert";
type Input = {
  vehicle: { make: string; model: string; year: number };
  description: string;
  language: "ru" | "kk";
};
export type Analysis = {
  caseId: string;
  summary: string;
  estimateItems: { name: string; source: string; amountKzt: number | null }[];
  missing: string[];
  questions: string[];
  warnings: string[];
};
export type CaseView = Omit<Input, "description"> & {
  caseId: string;
  description?: string;
  analysis?: Analysis | null;
  approvedSummary: string | null;
  state:
    "DRAFT" | "SUBMITTED" | "REVIEW_READY" | "PAYMENT_PENDING" | "UNLOCKED";
};
export type ReviewView = {
  reviewId: string;
  caseId: string;
  preview: string;
  body: string | null;
  priceZat: string;
};
export type Invoice = {
  invoiceId: string;
  caseId: string;
  reviewId: string;
  network: "mock" | "testnet";
  recipientAddress: string;
  amountZat: string;
  status: "AWAITING_PAYMENT" | "UNDERPAID" | "CONFIRMING" | "CONFIRMED";
  confirmations: number;
  createdAt: string;
};
export const MOCK = process.env.NEXT_PUBLIC_MOCK_MODE !== "false";
const root =
  (process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:8080")
    .replace(/\/$/, "")
    .replace(/\/api\/v1$/, "") + "/api/v1/cases";
async function request<T>(
  role: Role,
  path: string,
  body?: object | null,
): Promise<T> {
  const multipart = body instanceof FormData;
  const response = await fetch(root + path, {
    method: body !== undefined ? "POST" : "GET",
    cache: "no-store",
    signal: AbortSignal.timeout(45000),
    headers: {
      Authorization: "Bearer demo-" + role,
      ...(body && !multipart ? { "Content-Type": "application/json" } : {}),
    },
    body: multipart ? body : body === null ? undefined : JSON.stringify(body),
  });
  if (!response.ok)
    throw Error(
      (await response.json().catch(() => null))?.message ||
        "Ошибка сервера " + response.status,
    );
  return response.json();
}
const path = (id: string) => "/" + encodeURIComponent(id);
const ZAT = /^[1-9]\d*$/;
/** Zatoshi amounts arrive as decimal strings; reject anything that is not a positive integer before BigInt. */
function zat(value: unknown) {
  if (typeof value !== "string" || !ZAT.test(value))
    throw Error("Некорректная сумма в ответе сервера");
  return value;
}
const checkReview = (r: ReviewView) => (zat(r.priceZat), r);
const checkInvoice = (i: Invoice) => (zat(i.amountZat), i);
export function formatZec(amount: string) {
  const n = BigInt(zat(amount));
  const fraction = String(n % 100000000n).padStart(8, "0").replace(/0+$/, "");
  return (n / 100000000n).toString() + (fraction ? "." + fraction : "") + " ZEC";
}
export function zecToZat(input: string) {
  const m = /^(\d{1,8})(?:[.,](\d{1,8}))?$/.exec(input.trim());
  const value = m ? BigInt(m[1] + (m[2] ?? "").padEnd(8, "0")) : 0n;
  if (value <= 0n) throw Error("Введите цену в ZEC больше нуля, например 0.01");
  return value.toString();
}
const PRICE =
  /(\p{L}[^.!?\n—–:;,«»"\d]{2,80}?)\s*[—–:-]?\s*(\d{1,3}(?:[ \u00a0]\d{3})+|\d+)\s*(?:₸|тг\.?|тенге|теңге)/giu;
/** Estimate lines the driver wrote with an explicit price. Nothing else is invented. */
export function pricedItems(text: string): Analysis["estimateItems"] {
  return [...text.matchAll(PRICE)].flatMap(([, name, amount]) => {
    const amountKzt = Number(amount.replace(/\D/g, ""));
    return Number.isSafeInteger(amountKzt) && amountKzt > 0
      ? [{ name: name.trim(), amountKzt, source: "Описание водителя" }]
      : [];
  });
}
type RecordData = { item: CaseView; review?: ReviewView; bill?: Invoice };
const key = "auto-brief:demo:1";
const records = (): RecordData[] =>
  JSON.parse(sessionStorage.getItem(key) || "[]");
function save(record: RecordData) {
  sessionStorage.setItem(
    key,
    JSON.stringify([
      record,
      ...records().filter((r) => r.item.caseId !== record.item.caseId),
    ]),
  );
}
function load(id: string, ...states: CaseView["state"][]) {
  const rec = records().find((r) => r.item.caseId === id);
  if (!rec) throw Error("Заявка недоступна");
  if (states.length && !states.includes(rec.item.state))
    throw Error("Статус заявки изменился. Обновите список.");
  return rec;
}
function view(role: Role, item: CaseView): CaseView {
  if (role === "owner") return item;
  if (item.state === "DRAFT") throw Error("Заявка не назначена");
  const { vehicle, language, approvedSummary, state, caseId } = item;
  return { vehicle, language, approvedSummary, state, caseId };
}
export async function listCases(role: Role) {
  if (!MOCK) return (await request<{ items: CaseView[] }>(role, "")).items;
  return records()
    .filter((r) => role === "owner" || r.item.state !== "DRAFT")
    .map((r) => view(role, r.item));
}
export async function getCase(role: Role, id: string) {
  return MOCK ? view(role, load(id).item) : request<CaseView>(role, path(id));
}
export async function createCase(input: Input) {
  if (!MOCK) return request<CaseView>("owner", "", input);
  const item: CaseView = {
    ...input,
    caseId: crypto.randomUUID(),
    state: "DRAFT",
    analysis: null,
    approvedSummary: null,
  };
  save({ item });
  return item;
}
export async function analyze(id: string, file?: File) {
  if (!MOCK) {
    const data = new FormData();
    if (file) data.append("file", file);
    return request<Analysis>("owner", path(id) + "/analysis", data);
  }
  const rec = load(id, "DRAFT");
  const kk = rec.item.language === "kk";
  const summary = (rec.item.description || "")
    .replace(/(?:\+7|8)(?:[\s()-]*\d){10}|\S+@\S+/g, "")
    .trim();
  const result: Analysis = {
    caseId: id,
    summary,
    // The demo never reads attachments, so prices come only from the driver's own text.
    estimateItems: pricedItems(summary),
    missing: kk
      ? ["Қате кодтары", "Үрлеу қысымы"]
      : ["Коды ошибок", "Результаты проверки давления наддува"],
    questions: [
      kk ? "Қандай қате кодтары тіркелді?" : "Какие коды ошибок зафиксированы?",
    ],
    warnings: file ? ["DOCUMENT_UNREADABLE"] : [],
  };
  if (!/турбин|турбокомпрессор/i.test(result.summary)) {
    result.missing = kk
      ? ["Диагностика нәтижелері"]
      : ["Результаты диагностики"];
    result.questions = kk
      ? ["Қандай тексерулер жүргізілді?"]
      : ["Какие проверки уже выполнены?"];
  }
  rec.item.analysis = result;
  save(rec);
  return result;
}
export async function submitCase(id: string, approvedSummary: string) {
  if (!MOCK)
    return request<CaseView>("owner", path(id) + "/submit", {
      approvedSummary,
    });
  const rec = load(id, "DRAFT");
  rec.item.approvedSummary = approvedSummary;
  rec.item.state = "SUBMITTED";
  save(rec);
  return rec.item;
}
export async function createReview(
  id: string,
  data: { body: string; priceZat: string; preview: string },
) {
  if (!MOCK)
    return checkReview(
      await request<ReviewView>("expert", path(id) + "/review", data),
    );
  if (!ZAT.test(data.priceZat)) throw Error("Введите положительную цену");
  const rec = load(id, "SUBMITTED");
  rec.review = { ...data, caseId: id, reviewId: crypto.randomUUID() };
  rec.item.state = "REVIEW_READY";
  save(rec);
  return rec.review;
}
export async function getReview(role: Role, id: string) {
  if (!MOCK)
    return checkReview(await request<ReviewView>(role, path(id) + "/review"));
  const { review, item } = load(id);
  if (!review) throw Error("Заключение ещё не готово");
  return {
    ...review,
    body: role === "expert" || item.state === "UNLOCKED" ? review.body : null,
  };
}
export async function createInvoice(id: string) {
  if (!MOCK)
    return checkInvoice(
      await request<Invoice>("owner", path(id) + "/invoice", null),
    );
  const rec = load(id, "REVIEW_READY", "PAYMENT_PENDING");
  if (rec.bill) return rec.bill;
  if (!rec.review) throw Error("Заключение недоступно");
  rec.bill = {
    caseId: id,
    invoiceId: crypto.randomUUID(),
    reviewId: rec.review.reviewId,
    amountZat: rec.review.priceZat,
    network: "mock",
    status: "AWAITING_PAYMENT",
    recipientAddress: "mock-recipient-" + id.slice(0, 8),
    confirmations: 0,
    createdAt: new Date().toISOString(),
  };
  rec.item.state = "PAYMENT_PENDING";
  save(rec);
  return rec.bill;
}
export async function getInvoice(id: string) {
  if (!MOCK)
    return checkInvoice(await request<Invoice>("owner", path(id) + "/invoice"));
  const { bill } = load(id);
  if (!bill) throw Error("Счёт недоступен");
  return bill;
}
export async function simulate(id: string, status: Invoice["status"]) {
  if (!MOCK) throw Error("Доступно только в демо");
  const rec = load(id, "PAYMENT_PENDING", "UNLOCKED");
  if (!rec.bill) throw Error("Нет счёта");
  if (rec.item.state === "UNLOCKED") return rec.bill;
  rec.bill.status = status;
  rec.bill.confirmations =
    status === "CONFIRMED" || status === "UNDERPAID" ? 1 : 0;
  if (status === "CONFIRMED") rec.item.state = "UNLOCKED";
  save(rec);
  return rec.bill;
}

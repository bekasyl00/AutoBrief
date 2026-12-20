import {
  computeHistoryFindings,
  getMockHistoryPhotoDataUri,
  lookupMockHistory,
  sanitizeSharedHistory,
  type HistoryFinding,
  type SharedHistory,
  type VehicleHistory,
} from "./history.ts";
export type {
  DamageZone,
  HistoryCountry,
  HistoryEvent,
  HistoryEventType,
  HistoryFinding,
  HistoryPhoto,
  HistorySource,
  SharedHistory,
  SharedHistoryEvent,
  VehicleHistory,
} from "./history.ts";

import {
  localSupportReply,
  type SupportLang,
  type SupportMessage,
  type SupportResponse,
} from "./support.ts";
export type {
  SupportLang,
  SupportMessage,
  SupportResponse,
} from "./support.ts";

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
  historyFindings?: HistoryFinding[];
};
export type CaseView = Omit<Input, "description"> & {
  caseId: string;
  description?: string;
  analysis?: Analysis | null;
  history?: VehicleHistory | null;
  sharedHistory?: SharedHistory | null;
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
  hasAttachment?: boolean;
  attachmentName?: string | null;
  attachmentMime?: string | null;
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
const apiBase =
  (process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:8080")
    .replace(/\/$/, "")
    .replace(/\/api\/v1$/, "") + "/api/v1";
const root = apiBase + "/cases";
async function request<T>(
  role: Role,
  path: string,
  body?: object | null,
  methodOverride?: "GET" | "POST" | "DELETE",
): Promise<T> {
  const multipart = body instanceof FormData;
  const method = methodOverride ?? (body !== undefined ? "POST" : "GET");
  const response = await fetch(root + path, {
    method,
    cache: "no-store",
    signal: AbortSignal.timeout(45000),
    headers: {
      Authorization: "Bearer demo-" + role,
      ...(body && !multipart ? { "Content-Type": "application/json" } : {}),
    },
    body:
      method === "GET" || method === "DELETE"
        ? undefined
        : multipart
          ? body
          : body === null
            ? undefined
            : JSON.stringify(body),
  });
  if (!response.ok)
    throw Error(
      (await response.json().catch(() => null))?.message ||
        "Ошибка сервера " + response.status,
    );
  if (response.status === 204) return undefined as T;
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
type RecordData = {
  item: CaseView;
  review?: ReviewView;
  reviewAttachment?: { name: string; mime: string; dataUrl: string };
  bill?: Invoice;
  shareHistory?: boolean;
};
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
function view(role: Role, rec: RecordData): CaseView {
  const { item } = rec;
  if (role === "owner") return item;
  if (item.state === "DRAFT") throw Error("Заявка не назначена");
  const { vehicle, language, approvedSummary, state, caseId } = item;
  const sharedHistory =
    rec.shareHistory && item.history
      ? sanitizeSharedHistory(item.history)
      : null;
  return { vehicle, language, approvedSummary, state, caseId, sharedHistory };
}
export async function listCases(role: Role) {
  if (!MOCK) return (await request<{ items: CaseView[] }>(role, "")).items;
  return records()
    .filter((r) => role === "owner" || r.item.state !== "DRAFT")
    .map((r) => view(role, r));
}
export async function getCase(role: Role, id: string) {
  return MOCK ? view(role, load(id)) : request<CaseView>(role, path(id));
}
export async function createCase(input: Input) {
  if (!MOCK) return request<CaseView>("owner", "", input);
  const item: CaseView = {
    ...input,
    caseId: crypto.randomUUID(),
    state: "DRAFT",
    analysis: null,
    history: null,
    approvedSummary: null,
  };
  save({ item });
  return item;
}
export async function addHistory(
  id: string,
  input: { vin: string } | { file: File },
): Promise<VehicleHistory> {
  if (!MOCK) {
    if ("file" in input) {
      const data = new FormData();
      data.append("file", input.file);
      return request<VehicleHistory>("owner", path(id) + "/history", data);
    }
    return request<VehicleHistory>("owner", path(id) + "/history", {
      vin: input.vin,
    });
  }
  const rec = load(id, "DRAFT");
  const history = lookupMockHistory(
    id,
    "file" in input ? { fileName: input.file.name } : { vin: input.vin },
    rec.item.language,
  );
  rec.item.history = history;
  rec.shareHistory = false;
  save(rec);
  return history;
}
export async function getHistory(id: string): Promise<VehicleHistory | null> {
  if (!MOCK) {
    try {
      return await request<VehicleHistory>("owner", path(id) + "/history");
    } catch {
      return null;
    }
  }
  return load(id).item.history ?? null;
}
export async function removeHistory(id: string): Promise<void> {
  if (!MOCK) {
    await request<void>("owner", path(id) + "/history", undefined, "DELETE");
    return;
  }
  const rec = load(id, "DRAFT");
  rec.item.history = null;
  rec.shareHistory = false;
  save(rec);
}
export async function fetchHistoryPhoto(
  role: Role,
  caseId: string,
  photoId: string,
): Promise<{ url: string; revoke: boolean }> {
  if (MOCK) {
    return { url: getMockHistoryPhotoDataUri(photoId), revoke: false };
  }
  const res = await fetch(
    `${root}${path(caseId)}/history/photos/${encodeURIComponent(photoId)}`,
    {
      method: "GET",
      cache: "no-store",
      signal: AbortSignal.timeout(20000),
      headers: { Authorization: "Bearer demo-" + role },
    },
  );
  if (!res.ok) throw Error("Фото недоступно (" + res.status + ")");
  const blob = await res.blob();
  return { url: URL.createObjectURL(blob), revoke: true };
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
  const estimateItems = pricedItems(summary);
  const historyFindings = rec.item.history?.events?.length
    ? computeHistoryFindings(
        estimateItems,
        summary,
        rec.item.history.events,
        rec.item.language,
      )
    : [];
  const result: Analysis = {
    caseId: id,
    summary,
    // The demo never reads attachments, so prices come only from the driver's own text.
    estimateItems,
    missing: kk
      ? ["Қате кодтары", "Үрлеу қысымы"]
      : ["Коды ошибок", "Результаты проверки давления наддува"],
    questions: [
      kk ? "Қандай қате кодтары тіркелді?" : "Какие коды ошибок зафиксированы?",
    ],
    warnings: file ? ["DOCUMENT_UNREADABLE"] : [],
    historyFindings,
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
export async function submitCase(
  id: string,
  approvedSummary: string,
  shareHistory = false,
) {
  if (!MOCK)
    return request<CaseView>("owner", path(id) + "/submit", {
      approvedSummary,
      shareHistory,
    });
  const rec = load(id, "DRAFT");
  rec.item.approvedSummary = approvedSummary;
  rec.item.state = "SUBMITTED";
  rec.shareHistory = Boolean(shareHistory && rec.item.history);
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
  const { review, reviewAttachment, item } = load(id);
  if (!review) throw Error("Заключение ещё не готово");
  return {
    ...review,
    body: role === "expert" || item.state === "UNLOCKED" ? review.body : null,
    hasAttachment: Boolean(reviewAttachment),
    attachmentName: reviewAttachment?.name ?? null,
    attachmentMime: reviewAttachment?.mime ?? null,
  };
}
function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(Error("Не удалось прочитать файл"));
    reader.readAsDataURL(file);
  });
}
export async function uploadReviewAttachment(
  id: string,
  file: File,
): Promise<{ name: string; mime: string; size: number }> {
  if (!MOCK) {
    const data = new FormData();
    data.append("file", file);
    return request<{ name: string; mime: string; size: number }>(
      "expert",
      path(id) + "/review/attachment",
      data,
    );
  }
  const rec = load(id);
  if (!rec.review) throw Error("Сначала сохраните заключение");
  const dataUrl = await fileToDataUrl(file);
  rec.reviewAttachment = { name: file.name, mime: file.type, dataUrl };
  save(rec);
  return { name: file.name, mime: file.type, size: file.size };
}
export async function fetchReviewAttachment(
  role: Role,
  id: string,
): Promise<{ url: string; mime: string; name: string; revoke: boolean }> {
  if (MOCK) {
    const rec = load(id);
    if (role !== "expert" && rec.item.state !== "UNLOCKED")
      throw Error("Доступно после оплаты");
    if (!rec.reviewAttachment) throw Error("Вложение не найдено");
    return {
      url: rec.reviewAttachment.dataUrl,
      mime: rec.reviewAttachment.mime,
      name: rec.reviewAttachment.name,
      revoke: false,
    };
  }
  const res = await fetch(`${root}${path(id)}/review/attachment`, {
    method: "GET",
    cache: "no-store",
    signal: AbortSignal.timeout(25000),
    headers: { Authorization: "Bearer demo-" + role },
  });
  if (!res.ok) throw Error("Вложение недоступно (" + res.status + ")");
  const mime = res.headers.get("content-type") || "application/octet-stream";
  const disp = res.headers.get("content-disposition") || "";
  const nameMatch = /filename="([^"]+)"/.exec(disp);
  const blob = await res.blob();
  return {
    url: URL.createObjectURL(blob),
    mime,
    name: nameMatch?.[1] || "expert-attachment",
    revoke: true,
  };
}
export async function askSupport(input: {
  message: string;
  language: SupportLang;
  role: Role;
  screen: string;
  history: SupportMessage[];
}): Promise<SupportResponse> {
  if (MOCK) {
    return localSupportReply(input.message, input.language, input.role);
  }
  try {
    const res = await fetch(`${apiBase}/support/chat`, {
      method: "POST",
      cache: "no-store",
      signal: AbortSignal.timeout(20000),
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
    if (!res.ok) throw Error(String(res.status));
    const data = (await res.json()) as Partial<SupportResponse>;
    if (typeof data.reply === "string" && data.reply.trim()) {
      return {
        reply: data.reply,
        suggestions: Array.isArray(data.suggestions) ? data.suggestions : [],
      };
    }
    return localSupportReply(input.message, input.language, input.role);
  } catch {
    return localSupportReply(input.message, input.language, input.role);
  }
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

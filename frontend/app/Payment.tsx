"use client";
import { Dictation } from "./Dictation";
import { useEffect, useMemo, useState } from "react";
import {
  Check,
  CircleAlert,
  ClipboardCheck,
  Expand,
  FileDown,
  FileText,
  Image as ImageIcon,
  LockKeyhole,
  Printer,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Star,
  Store,
  Unlock,
} from "lucide-react";
import qrcode from "qrcode-generator";
import * as api from "../lib/client";
import { useT } from "../lib/i18n";
import {
  computeSavings,
  loadOutcome,
  parseKztInput,
  saveOutcome,
  type RepairStatus,
  type ScopeChanged,
} from "../lib/outcome";
import { car } from "./Forms";
import { CopyButton, Modal, ZcashMark, useToast } from "./ui";

const STATUSES: api.Invoice["status"][] = ["AWAITING_PAYMENT", "UNDERPAID", "CONFIRMING", "CONFIRMED"];

// Shows a bad server amount as text instead of crashing the render.
function zec(zat: string) {
  try {
    return api.formatZec(zat);
  } catch (e) {
    return (e as Error).message;
  }
}
const group = (zat: string) => {
  try {
    return BigInt(zat).toLocaleString("ru-RU").replace(/[  ]/g, " ");
  } catch {
    return zat;
  }
};
const shortId = (id: string) => id.slice(0, 8).toUpperCase();

/** Numbered lines of the expert's text ("1. …", "2) …") become recommendations; nothing is invented. */
export function numbered(body: string) {
  return body
    .split("\n")
    .map((l) => /^\s*\d+[.)]\s+(.+)/.exec(l)?.[1].trim())
    .filter((x): x is string => !!x);
}
const questionsIn = (body: string) =>
  (body.match(/[^.!?\n]+\?/g) ?? []).map((s) => s.trim()).filter((s) => s.length > 8);

/** QR of the plain address only: no payment URI, the amount is typed in the wallet. */
function Qr({ value }: { value: string }) {
  const svg = useMemo(() => {
    const q = qrcode(0, "M");
    q.addData(value);
    q.make();
    return q.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
  }, [value]);
  return <div className="qr" dangerouslySetInnerHTML={{ __html: svg }} />;
}

export default function Payment({
  c,
  role,
  done,
  run,
}: {
  c: api.CaseView;
  role: api.Role;
  done: (c: api.CaseView) => void;
  run: (task: () => Promise<void>) => void;
}) {
  const { t, tErr } = useT();
  const notify = useToast();
  const [review, setReview] = useState<api.ReviewView>();
  const [bill, setBill] = useState<api.Invoice>();
  const [error, setError] = useState("");
  const [attempt, retry] = useState(0);
  const [qrBig, setQrBig] = useState(false);
  const id = c.caseId;
  const pending = role === "owner" && c.state === "PAYMENT_PENDING";
  useEffect(() => {
    let live = true,
      timer: ReturnType<typeof setTimeout>;
    async function refresh() {
      try {
        if (pending) {
          const next = await api.getInvoice(id);
          if (!live) return;
          setBill(next);
          if (next.status === "CONFIRMED") {
            const fresh = await api.getCase(role, id);
            if (fresh.state !== "UNLOCKED") throw Error("Ожидаем обновления доступа");
            if (live) {
              setReview(undefined);
              setError("");
              notify(t("ok.unlocked"));
              // let the unlock animation play before the report replaces the invoice
              setTimeout(() => live && done(fresh), 1100);
            }
            return;
          }
        } else {
          const result = await api.getReview(role, id);
          if (role === "owner" && c.state === "UNLOCKED" && !result.body)
            throw Error("Заключение ещё загружается. Повторите запрос.");
          if (live) setReview(result);
        }
        if (live) setError("");
      } catch (err) {
        if (live) setError((err as Error).message);
      }
      if (pending && live) timer = setTimeout(refresh, 5000);
    }
    refresh();
    return () => {
      live = false;
      clearTimeout(timer);
    };
    // notify/t are stable enough; re-running on language change would re-poll needlessly
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, role, pending, attempt, done, c.state]);
  const unlocked = role === "expert" || c.state === "UNLOCKED";

  const errorBox = error && (
    <div className="notice" data-tone="err" role="alert">
      <CircleAlert /> <span>{tErr(error)}</span>
      <button className="link" onClick={() => retry((x) => x + 1)}>
        {t("pay.retry")}
      </button>
    </div>
  );

  if (pending && bill)
    return (
      <div className="wallet" data-status={bill.status}>
        {errorBox}
        {bill.network === "mock" && <div className="banner">{t("pay.mockBanner")}</div>}
        <div className="wallet-grid">
          <section className="panel stack">
            <div className="row between">
              <span className="row">
                <ZcashMark />
                <b>{t("pay.title")}</b>
              </span>
              <span className="tag">
                {t("pay.network")}: {bill.network === "mock" ? t("pay.net.mock") : t("pay.net.testnet")}
              </span>
            </div>
            <div className="amount-block">
              <small>{t("pay.amount")}</small>
              <strong className="amount num">{zec(bill.amountZat)}</strong>
              <small className="num">{t("pay.zat", { zat: group(bill.amountZat) })}</small>
              <CopyButton value={zec(bill.amountZat).replace(/\s*ZEC$/, "")} label={t("pay.copyAmount")} className="ghost small" />
            </div>
            <div className="field">
              <small>{t("pay.address")}</small>
              <code className="address">{bill.recipientAddress}</code>
              <CopyButton value={bill.recipientAddress} label={t("pay.copyAddress")} className="secondary" />
            </div>
          </section>

          <section className="panel stack center">
            <button className="qr-button" onClick={() => setQrBig(true)} aria-label={t("pay.qrOpen")}>
              <Qr value={bill.recipientAddress} />
              <Expand aria-hidden="true" />
            </button>
            <small className="hint">{bill.network === "mock" ? t("pay.qrMock") : t("pay.qrHint")}</small>
          </section>
        </div>

        <section className="panel status-card" role="status" aria-live="polite" data-status={bill.status}>
          <div className="status-visual" aria-hidden="true">
            {bill.status === "CONFIRMED" ? <Unlock /> : bill.status === "UNDERPAID" ? <CircleAlert /> : <span className="pulse" />}
          </div>
          <div className="stack">
            <b key={bill.status}>{t(`pay.st.${bill.status}`)}</b>
            <p>{t(`pay.do.${bill.status}`)}</p>
            {bill.status === "CONFIRMING" && (
              <div className="meter" aria-hidden="true">
                <i style={{ width: `${Math.min(100, 20 + bill.confirmations * 20)}%` }} />
              </div>
            )}
            <small className="num">{t("pay.confirmations", { n: bill.confirmations })}</small>
          </div>
          <button className="icon" aria-label={t("pay.refresh")} onClick={() => retry((x) => x + 1)}>
            <RefreshCw />
          </button>
        </section>

        <section className="panel privacy-note stack">
          <h4>
            <ShieldCheck /> {t("pay.privacyTitle")}
          </h4>
          <p>{t("pay.privacyText")}</p>
          <div className="pv-table-wrap">
            <table className="pv-matrix zec-diff" aria-label={t("pay.diff.title")}>
              <thead>
                <tr>
                  <th>{t("pay.diff.field")}</th>
                  <th>{t("pay.diff.pub")}</th>
                  <th>{t("pay.diff.zec")}</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>{t("pay.diff.sender")}</td>
                  <td className="pv-warn">{t("pay.diff.visible")}</td>
                  <td className="pv-yes">{t("pay.diff.hidden")}</td>
                </tr>
                <tr>
                  <td>{t("pay.diff.receiver")}</td>
                  <td className="pv-warn">{t("pay.diff.visible")}</td>
                  <td className="pv-yes">{t("pay.diff.hidden")}</td>
                </tr>
                <tr>
                  <td>{t("pay.diff.amount")}</td>
                  <td className="pv-warn">{t("pay.diff.visible")}</td>
                  <td className="pv-yes">{t("pay.diff.hidden")}</td>
                </tr>
                <tr>
                  <td>{t("pay.diff.link")}</td>
                  <td className="pv-warn">{t("pay.diff.linkPub")}</td>
                  <td className="pv-yes">{t("pay.diff.linkZec")}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        {!api.MOCK && bill.network === "mock" && (
          <section className="panel stack">
            <div className="row between flow">
              <span className="tag">Invoice ID: {bill.invoiceId}</span>
              <CopyButton
                value={`curl -sS -X POST http://127.0.0.1:8002/internal/v1/invoices/${bill.invoiceId}/simulate -H 'Content-Type: application/json' -d '{"receivedZat":"${bill.amountZat}","confirmations":1}'`}
                label="curl · mock confirm"
                className="secondary small"
              />
            </div>
          </section>
        )}

        {api.MOCK && bill.network === "mock" && (
          <fieldset className="simulator">
            <legend>{t("pay.sim")}</legend>
            <div className="segmented small">
              {STATUSES.map((s) => (
                <button
                  key={s}
                  type="button"
                  aria-pressed={bill.status === s}
                  onClick={() =>
                    run(async () => {
                      await api.simulate(id, s);
                      retry((x) => x + 1);
                    })
                  }
                >
                  {t(`pay.st.${s}`)}
                </button>
              ))}
            </div>
          </fieldset>
        )}

        <Modal open={qrBig} onClose={() => setQrBig(false)} title={t("pay.qr")} className="qr-modal">
          <Qr value={bill.recipientAddress} />
          <code className="address">{bill.recipientAddress}</code>
          <small className="hint">{t("pay.qrHint")}</small>
        </Modal>
      </div>
    );

  if (!pending && review) {
    if (unlocked && review.body)
      return (
        <>
          {errorBox}
          <Report c={c} review={review} role={role} />
          {role === "owner" && <Checklist caseId={id} body={review.body} />}
          {role === "owner" && <OutcomeTracker c={c} priceZat={review.priceZat} />}
        </>
      );
    return (
      <div className="panel stack">
        {errorBox}
        <h3>{t("pay.preview")}</h3>
        <p className="prose">{review.preview}</p>
        <div className="locked-block" aria-hidden="true">
          <i />
          <i />
          <i />
        </div>
        <p className="hint">
          <LockKeyhole /> {review.hasAttachment ? t("pay.attachLocked") : t("pay.lockedHint")}
        </p>
        <div className="row between flow">
          <span className="row">
            <ZcashMark size={22} />
            <span>
              {t("pay.price")}: <b className="num">{zec(review.priceZat)}</b>
            </span>
          </span>
          <button
            className="primary"
            onClick={() =>
              run(async () => {
                const invoice = await api.createInvoice(id);
                setBill(invoice);
                notify(t("ok.invoice"));
                done({ ...c, state: "PAYMENT_PENDING" });
              })
            }
          >
            {t("pay.get", { price: zec(review.priceZat) })}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="panel stack">
      {errorBox}
      {!error && (
        <div className="skeleton lines" role="status" aria-label={t("pay.loading")}>
          <i />
          <i />
          <i />
        </div>
      )}
    </div>
  );
}

function ReportAttachment({
  caseId,
  role,
  name,
  mime,
}: {
  caseId: string;
  role: api.Role;
  name?: string | null;
  mime?: string | null;
}) {
  const { t } = useT();
  const [file, setFile] = useState<{ url: string; mime: string; name: string } | null>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let active = true;
    let revokeUrl: string | null = null;
    api
      .fetchReviewAttachment(role, caseId)
      .then((res) => {
        if (!active) {
          if (res.revoke) URL.revokeObjectURL(res.url);
          return;
        }
        if (res.revoke) revokeUrl = res.url;
        setFile({ url: res.url, mime: res.mime, name: name || res.name });
      })
      .catch(() => {});
    return () => {
      active = false;
      if (revokeUrl) URL.revokeObjectURL(revokeUrl);
    };
  }, [role, caseId, name]);

  if (!file) return null;
  const isImage = (mime || file.mime).startsWith("image/");

  return (
    <section className="review-attach">
      <h3>
        {isImage ? <ImageIcon /> : <FileText />} {t("rep.attachTitle")}
      </h3>
      {isImage ? (
        <>
          <button
            type="button"
            className="review-attach-img-btn"
            onClick={() => setOpen(true)}
            aria-label={t("rep.attachZoom")}
          >
            <img src={file.url} alt={file.name} />
            <span>{file.name}</span>
          </button>
          <Modal open={open} onClose={() => setOpen(false)} title={file.name}>
            <img className="hist-photo-full" src={file.url} alt={file.name} />
          </Modal>
        </>
      ) : (
        <a
          className="secondary small"
          href={file.url}
          download={file.name}
          target="_blank"
          rel="noopener noreferrer"
        >
          <FileDown /> {file.name}
        </a>
      )}
    </section>
  );
}

function Report({ c, review, role }: { c: api.CaseView; review: api.ReviewView; role: api.Role }) {
  const { t } = useT();
  const body = review.body ?? "";
  const recs = numbered(body);
  const asks = questionsIn(body);
  return (
    <article className="report panel">
      {role === "expert" && <p className="hint">{t("rep.expertView")}</p>}
      <header className="report-head">
        <div>
          <b className="brand">AutoBrief</b>
          <h2>{t("rep.title")}</h2>
          <p>
            {car(c)} · {t("rep.case", { id: shortId(c.caseId) })}
          </p>
        </div>
        {role === "owner" && (
          <span className="pill" data-tone="ok">
            <Check /> {t("rep.paid")}
          </span>
        )}
      </header>
      <section>
        <h3>{t("rep.summary")}</h3>
        <p className="prose">{review.preview}</p>
      </section>
      <section>
        <h3>{t("rep.full")}</h3>
        <p className="prose reveal">{body}</p>
      </section>
      {review.hasAttachment && (
        <ReportAttachment
          caseId={c.caseId}
          role={role}
          name={review.attachmentName}
          mime={review.attachmentMime}
        />
      )}
      {recs.length > 0 && (
        <section>
          <h3>{t("rep.recs")}</h3>
          <ol className="bullets">
            {recs.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ol>
        </section>
      )}
      {asks.length > 0 && (
        <section>
          <h3>{t("rep.questions")}</h3>
          <ul className="bullets">
            {asks.map((q) => (
              <li key={q}>{q}</li>
            ))}
          </ul>
        </section>
      )}
      <div className="row flow no-print">
        <button className="secondary" onClick={() => window.print()}>
          <Printer /> {t("rep.print")}
        </button>
        <button className="secondary" onClick={() => window.print()}>
          <FileDown /> {t("rep.pdf")}
        </button>
        {recs.length > 0 && <CopyButton value={recs.map((r, i) => `${i + 1}. ${r}`).join("\n")} label={t("rep.copy")} />}
      </div>
    </article>
  );
}

type Plan = { items: string[]; done: boolean[] };

/** "С собой на СТО": built only from the conclusion, saved per request in sessionStorage. */
function Checklist({ caseId, body }: { caseId: string; body: string }) {
  const { t } = useT();
  const key = "autobrief:checklist:" + caseId;
  const auto = numbered(body);
  const fragments = useMemo(
    () => body.split(/\n+|(?<=[.!?])\s+/).map((s) => s.trim()).filter((s) => s.length > 12),
    [body],
  );
  const [plan, setPlan] = useState<Plan>({ items: auto, done: auto.map(() => false) });
  const [shop, setShop] = useState(false);
  useEffect(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(key) ?? "null") as Plan | null;
      if (saved?.items) setPlan(saved);
    } catch {}
  }, [key]);
  const save = (p: Plan) => {
    setPlan(p);
    sessionStorage.setItem(key, JSON.stringify(p));
  };
  const count = plan.done.filter(Boolean).length;
  const n = plan.items.length;

  return (
    <section className="panel checklist" data-shop={shop || undefined}>
      <div className="row between flow">
        <div>
          <small className="kicker">{t("cl.lead")}</small>
          <h3>{t("cl.title")}</h3>
        </div>
        <button className="secondary small" onClick={() => setShop((x) => !x)} aria-pressed={shop}>
          <Store /> {shop ? t("cl.shopExit") : t("cl.shop")}
        </button>
      </div>
      {n > 0 && (
        <>
          <p className="num">{t("cl.progress", { d: count, n })}</p>
          <div className="meter" aria-hidden="true">
            <i style={{ width: `${(count / n) * 100}%` }} />
          </div>
          <ul className="checks">
            {plan.items.map((item, i) => (
              <li key={item}>
                <label data-done={plan.done[i] || undefined}>
                  <input
                    type="checkbox"
                    checked={plan.done[i]}
                    onChange={() => save({ ...plan, done: plan.done.map((d, j) => (j === i ? !d : d)) })}
                  />
                  <span className="box" aria-hidden="true">
                    <Check />
                  </span>
                  <span>{item}</span>
                </label>
                {!auto.length && !shop && (
                  <button
                    className="link"
                    onClick={() => save({ items: plan.items.filter((_, j) => j !== i), done: plan.done.filter((_, j) => j !== i) })}
                  >
                    {t("cl.remove")}
                  </button>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
      {!auto.length && !shop && (
        <div className="stack">
          <p className="hint">{n ? t("cl.pick") : t("cl.empty") + " " + t("cl.pick")}</p>
          <ul className="fragments">
            {fragments
              .filter((f) => !plan.items.includes(f))
              .map((f) => (
                <li key={f}>
                  <span>{f}</span>
                  <button className="secondary small" onClick={() => save({ items: [...plan.items, f], done: [...plan.done, false] })}>
                    {t("cl.add")}
                  </button>
                </li>
              ))}
          </ul>
        </div>
      )}
      {n > 0 && !shop && (
        <div className="row flow">
          <button className="ghost small" onClick={() => save({ ...plan, done: plan.done.map(() => false) })}>
            <RotateCcw /> {t("cl.reset")}
          </button>
          <CopyButton
            value={plan.items.map((x, i) => `${plan.done[i] ? "[x]" : "[ ]"} ${x}`).join("\n")}
            label={t("cl.copy")}
            className="ghost small"
          />
        </div>
      )}
    </section>
  );
}

/** Ideas #10 & #11: Plan vs Actual Savings Tracker + Repair Outcome (one editable record per case). */
function OutcomeTracker({ c, priceZat }: { c: api.CaseView; priceZat: string }) {
  const { t, money } = useT();
  const notify = useToast();
  const defaultInitial = useMemo(() => {
    const items = c.analysis?.estimateItems ?? [];
    const known = items.filter((i) => i.amountKzt != null);
    return known.length ? String(known.reduce((s, i) => s + (i.amountKzt ?? 0), 0)) : "";
  }, [c.analysis]);

  const [status, setStatus] = useState<RepairStatus>("completed");
  const [actualWork, setActualWork] = useState("");
  const [initialStr, setInitialStr] = useState(defaultInitial);
  const [actualStr, setActualStr] = useState("");
  const [consultStr, setConsultStr] = useState("");
  const [scopeChanged, setScopeChanged] = useState<ScopeChanged>("unknown");
  const [helped, setHelped] = useState<boolean | null>(null);
  const [rating, setRating] = useState<number | null>(null);
  const [savedAt, setSavedAt] = useState<string | null>(null);

  useEffect(() => {
    const existing = loadOutcome(c.caseId);
    if (!existing) return;
    setStatus(existing.status);
    setActualWork(existing.actualWork);
    setInitialStr(existing.initialEstimateKzt != null ? String(existing.initialEstimateKzt) : defaultInitial);
    setActualStr(existing.actualSpendKzt != null ? String(existing.actualSpendKzt) : "");
    setConsultStr(existing.consultKzt != null ? String(existing.consultKzt) : "");
    setScopeChanged(existing.scopeChanged);
    setHelped(existing.questionsHelped);
    setRating(existing.rating);
    setSavedAt(existing.updatedAt);
  }, [c.caseId, defaultInitial]);

  const initialKzt = parseKztInput(initialStr);
  const actualKzt = status === "completed" ? parseKztInput(actualStr) : null;
  const consultKzt = parseKztInput(consultStr);

  const summary = computeSavings({
    status,
    initialEstimateKzt: initialKzt,
    actualSpendKzt: actualKzt,
    consultKzt,
  });

  function onSave(e: React.FormEvent) {
    e.preventDefault();
    const rec = saveOutcome({
      caseId: c.caseId,
      status,
      actualWork: actualWork.trim(),
      initialEstimateKzt: initialKzt,
      actualSpendKzt: actualKzt,
      consultKzt,
      consultZat: priceZat,
      scopeChanged,
      questionsHelped: helped,
      rating,
      updatedAt: "",
    });
    setSavedAt(rec.updatedAt);
    notify(t("ok.outcomeSaved"));
  }

  return (
    <section className="panel stack outcome no-print">
      <div className="row between flow">
        <div>
          <small className="kicker">{t("out.lead")}</small>
          <h3>
            <ClipboardCheck /> {t("out.title")}
          </h3>
        </div>
        <span className="tag">{t("out.userReported")}</span>
      </div>

      <form className="stack" onSubmit={onSave}>
        <fieldset className="choice">
          <legend>{t("out.status")}</legend>
          <div className="segmented small">
            {(["completed", "postponed", "cancelled"] as const).map((s) => (
              <button type="button" key={s} aria-pressed={status === s} onClick={() => setStatus(s)}>
                {t(`out.st.${s}`)}
              </button>
            ))}
          </div>
        </fieldset>

        <div className="field">
          <label htmlFor="out-work">{t("out.work")}</label>
          <textarea
            id="out-work"
            rows={2}
            value={actualWork}
            onChange={(e) => setActualWork(e.target.value)}
            placeholder={t("out.workPh")}
          />
          <Dictation field="out-work" language={c.language} value={actualWork} onText={setActualWork} />
        </div>

        <div className="outcome-grid">
          <div className="field">
            <label htmlFor="out-initial">{t("out.initial")}</label>
            <input
              id="out-initial"
              inputMode="numeric"
              value={initialStr}
              onChange={(e) => setInitialStr(e.target.value)}
              placeholder="650000"
            />
          </div>
          {status === "completed" && (
            <div className="field">
              <label htmlFor="out-actual">{t("out.actual")}</label>
              <input
                id="out-actual"
                inputMode="numeric"
                value={actualStr}
                onChange={(e) => setActualStr(e.target.value)}
                placeholder="120000"
              />
            </div>
          )}
          <div className="field">
            <label htmlFor="out-consult">{t("out.consultKzt")}</label>
            <input
              id="out-consult"
              inputMode="numeric"
              value={consultStr}
              onChange={(e) => setConsultStr(e.target.value)}
              placeholder="5000"
            />
            <small className="hint">{t("out.consultKztHint")}</small>
          </div>
        </div>

        <div className="row between flow outcome-zec-row">
          <span className="hint">
            <ZcashMark size={16} /> {t("out.consultZec")}:
          </span>
          <strong className="num">{zec(priceZat)}</strong>
        </div>

        {status !== "completed" ? (
          <p className="hint">{t("out.notDone")}</p>
        ) : (
          summary.kind === "computed" && (
            <div
              className="outcome-result"
              data-dir={summary.direction}
              aria-live="polite"
            >
              <div className="row between flow">
                <span>{t("out.gross")}</span>
                <strong className="num">
                  {summary.grossDiffKzt > 0
                    ? t("out.saved", { diff: money(summary.grossDiffKzt) })
                    : summary.grossDiffKzt < 0
                      ? t("out.overrun", { diff: money(Math.abs(summary.grossDiffKzt)) })
                      : t("out.same")}
                </strong>
              </div>
              {summary.netDiffKzt != null && (
                <div className="row between flow outcome-net">
                  <span>{t("out.net")}</span>
                  <strong className="num">
                    {summary.netDiffKzt > 0
                      ? t("out.saved", { diff: money(summary.netDiffKzt) })
                      : summary.netDiffKzt < 0
                        ? t("out.overrun", { diff: money(Math.abs(summary.netDiffKzt)) })
                        : t("out.same")}
                  </strong>
                </div>
              )}
            </div>
          )
        )}

        <div className="outcome-meta">
          <fieldset className="choice">
            <legend>{t("out.scope")}</legend>
            <div className="segmented small">
              {(["yes", "no", "unknown"] as const).map((sc) => (
                <button type="button" key={sc} aria-pressed={scopeChanged === sc} onClick={() => setScopeChanged(sc)}>
                  {t(`out.scope.${sc}`)}
                </button>
              ))}
            </div>
          </fieldset>

          <fieldset className="choice">
            <legend>{t("out.helped")}</legend>
            <div className="segmented small">
              <button type="button" aria-pressed={helped === true} onClick={() => setHelped(true)}>
                {t("out.yes")}
              </button>
              <button type="button" aria-pressed={helped === false} onClick={() => setHelped(false)}>
                {t("out.no")}
              </button>
            </div>
          </fieldset>

          <fieldset className="choice">
            <legend>{t("out.rating")}</legend>
            <div className="stars" role="group" aria-label={t("out.rating")}>
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  key={n}
                  type="button"
                  className="star-btn"
                  aria-label={`${n} / 5`}
                  aria-pressed={rating != null && n <= rating}
                  data-on={rating != null && n <= rating || undefined}
                  onClick={() => setRating(n)}
                >
                  <Star />
                </button>
              ))}
            </div>
          </fieldset>
        </div>

        <small className="hint">{t("out.disclaimer")}</small>

        <div className="row between flow">
          <button type="submit" className="primary small">
            <Check /> {t("out.save")}
          </button>
          {savedAt && <span className="pill" data-tone="ok"><Check /> {t("ok.outcomeSaved")}</span>}
        </div>
      </form>
    </section>
  );
}


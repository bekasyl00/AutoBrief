"use client";
import { useEffect, useMemo, useState } from "react";
import {
  Check,
  CircleAlert,

  Expand,
  FileDown,
  LockKeyhole,
  Printer,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Store,
  Unlock,
} from "lucide-react";
import qrcode from "qrcode-generator";
import * as api from "../lib/client";
import { useT } from "../lib/i18n";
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

        <section className="panel privacy-note">
          <h4>
            <ShieldCheck /> {t("pay.privacyTitle")}
          </h4>
          <p>{t("pay.privacyText")}</p>
        </section>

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
          <LockKeyhole /> {t("pay.lockedHint")}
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


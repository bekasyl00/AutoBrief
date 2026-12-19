"use client";
// Driver's and expert's request lists. Every number here is counted from the loaded requests.
import { useMemo, useState } from "react";
import { ArrowRight, FolderOpen, Plus, RefreshCw, Search, SearchX } from "lucide-react";
import * as api from "../lib/client";
import { useT } from "../lib/i18n";
import { car } from "./Forms";
import { StatusBadge } from "./ui";

const ORDER: api.CaseView["state"][] = ["DRAFT", "SUBMITTED", "REVIEW_READY", "PAYMENT_PENDING", "UNLOCKED"];
type Sort = "recent" | "status" | "make" | "year";

export default function Dashboard({
  role,
  items,
  busy,
  error,
  open,
  start,
  reload,
}: {
  role: api.Role;
  items: api.CaseView[];
  busy: boolean;
  error: string;
  open: (c: api.CaseView) => void;
  start: () => void;
  reload: () => void;
}) {
  const { t } = useT();
  const expert = role === "expert";
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<"" | api.CaseView["state"]>("");
  const [sort, setSort] = useState<Sort>("recent");

  const count = (...s: api.CaseView["state"][]) => items.filter((c) => s.includes(c.state)).length;
  const stats = expert
    ? [
        { label: t("dash.new"), n: count("SUBMITTED") },
        { label: t("dash.answered"), n: count("REVIEW_READY", "PAYMENT_PENDING", "UNLOCKED") },
      ]
    : [
        { label: t("dash.total"), n: items.length },
        { label: t("dash.review"), n: count("SUBMITTED") },
        { label: t("dash.pay"), n: count("REVIEW_READY", "PAYMENT_PENDING") },
        { label: t("dash.done"), n: count("UNLOCKED") },
      ];

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    // shortcut: "recent" keeps the API order, the contract has no createdAt on cases yet.
    const list = items.filter(
      (c) => (!status || c.state === status) && (!needle || `${c.vehicle.make} ${c.vehicle.model}`.toLowerCase().includes(needle)),
    );
    if (sort === "status") list.sort((a, b) => ORDER.indexOf(a.state) - ORDER.indexOf(b.state));
    if (sort === "make") list.sort((a, b) => car(a).localeCompare(car(b)));
    if (sort === "year") list.sort((a, b) => b.vehicle.year - a.vehicle.year);
    return list;
  }, [items, q, status, sort]);

  const draft = !expert && items.find((c) => c.state === "DRAFT");
  const next = (c: api.CaseView) =>
    expert ? (c.state === "SUBMITTED" ? t("act.x.SUBMITTED") : t("act.x.done")) : t(`act.${c.state}`);

  if (busy && !items.length)
    return (
      <div className="skeleton" role="status" aria-label={t("dash.loading")}>
        <i />
        <i />
        <i />
      </div>
    );

  if (error && !items.length)
    return (
      <div className="panel empty">
        <button className="secondary" onClick={reload}>
          <RefreshCw /> {t("dash.retry")}
        </button>
      </div>
    );

  if (!items.length)
    return (
      <div className="panel empty">
        <FolderOpen className="tile" />
        <h3>{expert ? t("dash.empty.expert") : t("dash.empty.owner")}</h3>
        <p className="hint">{expert ? t("dash.empty.expertHint") : t("dash.empty.ownerHint")}</p>
        <button className="primary" onClick={expert ? reload : start}>
          {expert ? (
            <>
              <RefreshCw /> {t("dash.refresh")}
            </>
          ) : (
            <>
              <Plus /> {t("nav.new")}
            </>
          )}
        </button>
      </div>
    );

  return (
    <div className="dashboard stack">
      <dl className="stats" data-n={stats.length}>
        {stats.map((s) => (
          <div key={s.label}>
            <dt>{s.label}</dt>
            <dd className="num">{s.n}</dd>
          </div>
        ))}
      </dl>

      {draft && (
        <button className="resume" onClick={() => open(draft)}>
          <span>
            <small>{t("dash.resume")}</small>
            <b>{car(draft)}</b>
          </span>
          <ArrowRight />
        </button>
      )}

      <div className="filters">
        <label className="search">
          <Search aria-hidden="true" />
          <span className="sr">{t("dash.search")}</span>
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("dash.search")} />
        </label>
        <label>
          <span className="sr">{t("dash.filter")}</span>
          <select value={status} onChange={(e) => setStatus(e.target.value as typeof status)}>
            <option value="">{t("dash.all")}</option>
            {ORDER.map((s) => (
              <option key={s} value={s}>
                {t(`state.${s}`)}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className="sr">{t("dash.sort")}</span>
          <select value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
            {(["recent", "status", "make", "year"] as const).map((s) => (
              <option key={s} value={s}>
                {t(`dash.sort.${s}`)}
              </option>
            ))}
          </select>
        </label>
        <button className="icon" onClick={reload} aria-label={t("dash.refresh")}>
          <RefreshCw />
        </button>
      </div>

      {shown.length ? (
        <ul className="cases">
          {shown.map((c, i) => (
            <li key={c.caseId} style={{ "--i": i } as React.CSSProperties}>
              <button className="entry" onClick={() => open(c)}>
                <span className="entry-main">
                  <b>{car(c)}</b>
                  <small className="num">{t("dash.id", { id: c.caseId.slice(0, 8).toUpperCase() })}</small>
                  {(c.approvedSummary || c.description) && <span className="clamp">{c.approvedSummary || c.description}</span>}
                </span>
                <StatusBadge state={c.state} />
                <span className="entry-next">
                  {next(c)} <ArrowRight />
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <div className="panel empty">
          <SearchX className="tile" />
          <h3>{t("dash.none")}</h3>
          <p className="hint">{t("dash.noneHint")}</p>
          <button
            className="secondary"
            onClick={() => {
              setQ("");
              setStatus("");
            }}
          >
            {t("dash.reset")}
          </button>
        </div>
      )}
    </div>
  );
}

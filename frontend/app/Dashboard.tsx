"use client";
// Driver's and expert's request lists. Every number here is counted from the loaded requests.
import { useMemo, useState } from "react";
import { ArrowRight, Check, FolderOpen, Plus, RefreshCw, Scale, Search, SearchX, Sparkles } from "lucide-react";
import * as api from "../lib/client";
import { seedComparisonDemo } from "../lib/demoPresets";
import { useT } from "../lib/i18n";
import { computeSavings, loadAllOutcomes } from "../lib/outcome";
import Compare from "./Compare";
import { car } from "./Forms";
import { StatusBadge, useToast } from "./ui";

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
  const { t, tErr, lang, money } = useT();
  const notify = useToast();
  const expert = role === "expert";
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<"" | api.CaseView["state"]>("");
  const [sort, setSort] = useState<Sort>("recent");
  const [picking, setPicking] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [comparing, setComparing] = useState<api.CaseView[] | null>(null);
  const [seeding, setSeeding] = useState(false);

  const trackedNet = useMemo(() => {
    if (expert || !items.length) return null;
    const outcomes = loadAllOutcomes(items.map((i) => i.caseId));
    let total = 0;
    let count = 0;
    for (const o of outcomes) {
      const s = computeSavings(o);
      if (s.kind === "computed") {
        total += s.netDiffKzt ?? s.grossDiffKzt;
        count += 1;
      }
    }
    return count > 0 ? { total, count } : null;
  }, [expert, items]);

  function togglePick(id: string) {
    setSelected((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : prev.length < 3 ? [...prev, id] : prev,
    );
  }

  async function launchCompare(ids: string[]) {
    try {
      const loaded = await Promise.all(ids.map((id) => api.getCase("owner", id)));
      setComparing(loaded);
      setPicking(false);
    } catch {
      const fallback = ids
        .map((id) => items.find((x) => x.caseId === id))
        .filter((x): x is api.CaseView => !!x);
      if (fallback.length >= 2) {
        setComparing(fallback);
        setPicking(false);
      }
    }
  }

  async function runDemoPair() {
    if (seeding) return;
    setSeeding(true);
    try {
      const pair = await seedComparisonDemo(lang === "kk" ? "kk" : "ru");
      notify(t("ok.demoReady"));
      reload();
      setComparing(pair);
    } catch (e) {
      notify(tErr((e as Error).message), "err");
    } finally {
      setSeeding(false);
    }
  }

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

  if (comparing) {
    return (
      <Compare
        cases={comparing}
        onBack={() => {
          setComparing(null);
          reload();
        }}
        onOpen={(item) => {
          setComparing(null);
          open(item);
        }}
      />
    );
  }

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
        <div className="row flow center">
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
          {!expert && (
            <button type="button" className="secondary" disabled={seeding} onClick={runDemoPair}>
              <Sparkles /> {t("cmp.demo")}
            </button>
          )}
        </div>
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

      {trackedNet && (
        <div className="notice" data-tone={trackedNet.total >= 0 ? "ok" : "warn"}>
          <Check />
          <span>
            {t("out.dashSaved")} ({trackedNet.count}):{" "}
            <strong className="num">
              {trackedNet.total >= 0 ? `+${money(trackedNet.total)}` : `−${money(Math.abs(trackedNet.total))}`}
            </strong>
          </span>
        </div>
      )}

      {!expert && (
        <div className="row between flow compare-bar">
          <div className="row flow">
            {items.length >= 2 && (
              <button
                type="button"
                className={picking ? "secondary small" : "ghost small"}
                onClick={() => {
                  setPicking((x) => !x);
                  setSelected([]);
                }}
              >
                <Scale /> {picking ? t("cmp.cancelSelect") : t("cmp.select")}
              </button>
            )}
            {picking && (
              <button
                type="button"
                className="primary small"
                disabled={selected.length < 2}
                onClick={() => launchCompare(selected)}
              >
                <Scale /> {t("cmp.btn", { n: selected.length })}
              </button>
            )}
            {picking && <small className="hint">{t("cmp.pickHint")}</small>}
          </div>
          <button type="button" className="secondary small" disabled={seeding} onClick={runDemoPair}>
            <Sparkles /> {t("cmp.demo")}
          </button>
        </div>
      )}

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
          {shown.map((c, i) => {
            const picked = selected.includes(c.caseId);
            return (
              <li key={c.caseId} style={{ "--i": i } as React.CSSProperties}>
                <button
                  className="entry"
                  data-picked={picked || undefined}
                  aria-pressed={picking ? picked : undefined}
                  onClick={() => (picking ? togglePick(c.caseId) : open(c))}
                >
                  <span className="entry-main">
                    <b>
                      {picking && (
                        <span className="pick-box" data-checked={picked || undefined} aria-hidden="true">
                          {picked && <Check />}
                        </span>
                      )}
                      {car(c)}
                    </b>
                    <small className="num">{t("dash.id", { id: c.caseId.slice(0, 8).toUpperCase() })}</small>
                    {(c.approvedSummary || c.description) && <span className="clamp">{c.approvedSummary || c.description}</span>}
                  </span>
                  <StatusBadge state={c.state} />
                  <span className="entry-next">
                    {picking ? (picked ? "✓" : "+") : (
                      <>
                        {next(c)} <ArrowRight />
                      </>
                    )}
                  </span>
                </button>
              </li>
            );
          })}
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

"use client";
import { useMemo, useState } from "react";
import { ArrowLeft, ArrowUpRight, CircleAlert, RotateCcw, Scale, Split } from "lucide-react";
import * as api from "../lib/client";
import { buildComparison } from "../lib/compare";
import { useT } from "../lib/i18n";
import { CopyButton } from "./ui";

export default function Compare({
  cases,
  onBack,
  onOpen,
}: {
  cases: api.CaseView[];
  onBack: () => void;
  onOpen: (c: api.CaseView) => void;
}) {
  const { t, money } = useT();
  const [unmerged, setUnmerged] = useState<string[]>([]);
  const [merges, setMerges] = useState<Record<string, string>>({});

  const cmp = useMemo(
    () =>
      buildComparison(cases, {
        unmergedRowIds: unmerged,
        manualMerges: merges,
        extractFallback: api.pricedItems,
      }),
    [cases, unmerged, merges],
  );

  const hasWarranty = cmp.columns.some((c) => c.warrantyNote);
  const customized = unmerged.length > 0 || Object.keys(merges).length > 0;

  // Honest questions derived strictly from observed deltas and missing lines.
  const checks = useMemo(() => {
    const out: string[] = [];
    const biggest = [...cmp.rows]
      .filter((r) => r.deltaKzt != null && r.deltaKzt > 0)
      .sort((a, b) => (b.deltaKzt ?? 0) - (a.deltaKzt ?? 0))[0];
    if (biggest && biggest.deltaKzt) {
      out.push(
        `${biggest.label}: разница ${money(biggest.deltaKzt)} — уточните производителя, артикул и состояние детали (оригинал/аналог).`,
      );
    }
    cmp.rows.forEach((r) => {
      const missingCols = cmp.columns.filter((_, i) => !r.cells[i]).map((c) => c.label);
      if (missingCols.length > 0 && missingCols.length < cmp.columns.length) {
        out.push(`«${r.label}» отсутствует в ${missingCols.join(", ")} — входит ли эта работа в цену или оплачивается отдельно?`);
      }
    });
    if (hasWarranty) {
      out.push("Сравните условия и срок гарантии на детали и работы в письменном виде.");
    }
    return out;
  }, [cmp, hasWarranty, money]);

  const singleRows = cmp.rows.filter((r) => r.cells.filter(Boolean).length === 1);

  return (
    <div className="compare stack">
      <div className="row between flow">
        <button type="button" className="ghost small" onClick={onBack}>
          <ArrowLeft /> {t("cmp.back")}
        </button>
        <div className="row flow">
          {api.MOCK && <span className="tag">{t("cmp.demoMark")}</span>}
          {customized && (
            <button
              type="button"
              className="secondary small"
              onClick={() => {
                setUnmerged([]);
                setMerges({});
              }}
            >
              <RotateCcw /> {t("cmp.reset")}
            </button>
          )}
        </div>
      </div>

      <section className="panel stack">
        <div className="row between flow">
          <div className="row">
            <Scale />
            <h2>{t("cmp.title")}</h2>
          </div>
          {cmp.totalSpreadKzt != null && cmp.totalSpreadKzt > 0 && (
            <span className="pill" data-tone="ok">
              {t("cmp.delta")}: <span className="num">{money(cmp.totalSpreadKzt)}</span>
            </span>
          )}
        </div>

        {cmp.totalSpreadKzt != null && cmp.totalSpreadKzt > 0 && (
          <p className="prose">{t("cmp.spread", { diff: money(cmp.totalSpreadKzt) })}</p>
        )}

        {cmp.anyIncomplete && (
          <div className="notice" data-tone="warn">
            <CircleAlert />
            <span>{t("cmp.incompleteNote")}</span>
          </div>
        )}

        <div className="cmp-table-wrap">
          <table className="cmp-table">
            <thead>
              <tr>
                <th>{t("cmp.item")}</th>
                {cmp.columns.map((col, idx) => (
                  <th key={col.caseId}>
                    <div className="cmp-col-head">
                      <b>{col.label}</b>
                      <small>{col.vehicleLabel}</small>
                      <small className="num">№ {col.shortId}</small>
                      {cmp.minTotalCol === idx && !col.incomplete && (
                        <span className="pill" data-tone="ok">
                          {t("cmp.best")}
                        </span>
                      )}
                    </div>
                  </th>
                ))}
                <th>{t("cmp.delta")}</th>
              </tr>
            </thead>
            <tbody>
              {cmp.rows.map((row) => {
                const mergeTargets = cmp.rows.filter(
                  (other) =>
                    other.id !== row.id &&
                    other.cells.some((c, i) => c !== null && row.cells[i] === null) &&
                    row.cells.every((c, i) => c === null || other.cells[i] === null),
                );
                const isSingle = singleRows.some((s) => s.id === row.id);
                return (
                  <tr key={row.id}>
                    <td className="cmp-item-cell">
                      <div className="stack-tight">
                        <b>{row.label}</b>
                        <div className="row flow">
                          {row.canUnmerge && (
                            <button
                              type="button"
                              className="link small-link"
                              onClick={() => setUnmerged((prev) => [...prev, row.id])}
                            >
                              <Split /> {t("cmp.unmerge")}
                            </button>
                          )}
                          {isSingle && mergeTargets.length > 0 && (
                            <select
                              aria-label={t("cmp.mergePh")}
                              className="cmp-merge-select"
                              defaultValue=""
                              onChange={(e) => {
                                const target = e.target.value;
                                if (!target) return;
                                setMerges((prev) => ({ ...prev, [row.id]: target }));
                              }}
                            >
                              <option value="">{t("cmp.mergePh")}</option>
                              {mergeTargets.map((mt) => (
                                <option key={mt.id} value={mt.id}>
                                  {mt.label}
                                </option>
                              ))}
                            </select>
                          )}
                        </div>
                      </div>
                    </td>
                    {row.cells.map((cell, colIdx) => (
                      <td
                        key={cmp.columns[colIdx].caseId}
                        data-label={cmp.columns[colIdx].label}
                        data-best={row.cheapestCol === colIdx || undefined}
                        data-missing={!cell || undefined}
                      >
                        {!cell ? (
                          <span className="cmp-missing">{t("cmp.notListed")}</span>
                        ) : cell.amountKzt == null ? (
                          <span className="cmp-unknown">{t("an.noPrice")}</span>
                        ) : (
                          <strong className="num">{money(cell.amountKzt)}</strong>
                        )}
                      </td>
                    ))}
                    <td data-label={t("cmp.delta")} className="num cmp-delta-cell">
                      {row.deltaKzt != null && row.deltaKzt > 0 ? money(row.deltaKzt) : "—"}
                    </td>
                  </tr>
                );
              })}

              {hasWarranty && (
                <tr className="cmp-meta-row">
                  <td>
                    <b>{t("cmp.warranty")}</b>
                  </td>
                  {cmp.columns.map((col) => (
                    <td key={col.caseId} data-label={col.label}>
                      {col.warrantyNote ? col.warrantyNote : <span className="cmp-missing">{t("cmp.notListed")}</span>}
                    </td>
                  ))}
                  <td data-label={t("cmp.delta")}>—</td>
                </tr>
              )}
            </tbody>
            <tfoot>
              <tr className="cmp-total-row">
                <td>
                  <b>{t("cmp.total")}</b>
                </td>
                {cmp.columns.map((col, idx) => (
                  <td
                    key={col.caseId}
                    data-label={col.label}
                    data-best={(cmp.minTotalCol === idx && !col.incomplete) || undefined}
                  >
                    <div className="stack-tight">
                      <strong className="num">{col.knownCount > 0 ? money(col.totalKnown) : t("an.totalUnknown")}</strong>
                      {col.incomplete && (
                        <span className="pill" data-tone="warn">
                          {t("cmp.incomplete")}
                        </span>
                      )}
                      <button
                        type="button"
                        className="link small-link"
                        onClick={() => onOpen(cases[idx])}
                      >
                        {t("cmp.open")} <ArrowUpRight />
                      </button>
                    </div>
                  </td>
                ))}
                <td data-label={t("cmp.delta")} className="num">
                  {cmp.totalSpreadKzt != null ? <strong>{money(cmp.totalSpreadKzt)}</strong> : "—"}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </section>

      {checks.length > 0 && (
        <section className="panel stack">
          <div className="row between flow">
            <h3>{t("cmp.checksTitle")}</h3>
            <CopyButton value={checks.map((q, i) => `${i + 1}. ${q}`).join("\n")} label={t("cmp.copyChecks")} className="secondary small" />
          </div>
          <ol className="bullets">
            {checks.map((q) => (
              <li key={q}>{q}</li>
            ))}
          </ol>
        </section>
      )}
    </div>
  );
}

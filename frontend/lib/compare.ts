// Smart Compare (Idea #3): aligns 2–3 driver cases side by side using existing CaseView/Analysis DTOs.
// Matches exact normalized line names first, marks missing lines explicitly, flags incomplete totals,
// and lets the driver unmerge false matches or link ambiguous rows manually.

import type { Analysis, CaseView } from "./client";

export type EstimateLine = Analysis["estimateItems"][number];

export type CompareColumn = {
  caseId: string;
  shortId: string;
  label: string;
  vehicleLabel: string;
  totalKnown: number;
  knownCount: number;
  unknownCount: number;
  missingRows: number;
  incomplete: boolean;
  warrantyNote: string | null;
};

export type CompareCell = {
  name: string;
  amountKzt: number | null;
  source: string;
};

export type CompareRow = {
  id: string;
  label: string;
  cells: (CompareCell | null)[];
  minKzt: number | null;
  maxKzt: number | null;
  deltaKzt: number | null;
  cheapestCol: number | null;
  canUnmerge: boolean;
  isUnmerged: boolean;
};

export type ComparisonResult = {
  columns: CompareColumn[];
  rows: CompareRow[];
  minTotalCol: number | null;
  maxTotalCol: number | null;
  totalSpreadKzt: number | null;
  anyIncomplete: boolean;
};

export type CompareOptions = {
  /** Row IDs explicitly split by the driver because the auto-match was false. */
  unmergedRowIds?: string[];
  /** Manual row merges: maps source row id -> target row id. */
  manualMerges?: Record<string, string>;
  /** Optional fallback item extractor for cases without analysis yet. */
  extractFallback?: (text: string) => EstimateLine[];
};

export function normalizeLineName(name: string): string {
  return name
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const WARRANTY_RE = /(?:гаранти[яию]|кепілдік)[^.!?\n;]{0,40}/iu;

function extractWarranty(c: CaseView): string | null {
  const hay = [c.analysis?.summary, c.description, c.approvedSummary].filter(Boolean).join(" ");
  const m = WARRANTY_RE.exec(hay);
  return m ? m[0].trim() : null;
}

function itemsOf(c: CaseView, extractFallback?: (text: string) => EstimateLine[]): EstimateLine[] {
  if (c.analysis?.estimateItems?.length) return c.analysis.estimateItems;
  const text = c.description || c.approvedSummary || "";
  return extractFallback && text ? extractFallback(text) : [];
}

function shortShopLabel(c: CaseView, index: number): string {
  const text = c.description || c.approvedSummary || "";
  const m = /^(СТО\s+[^.!?\n(]{1,28})/iu.exec(text.trim());
  if (m) return m[1].trim();
  const letters = ["A", "Б", "В"];
  return `СТО ${letters[index] ?? index + 1}`;
}

export function buildComparison(cases: CaseView[], options: CompareOptions = {}): ComparisonResult {
  const unmerged = new Set(options.unmergedRowIds ?? []);
  const merges = options.manualMerges ?? {};
  const colCount = cases.length;

  type Bucket = {
    id: string;
    label: string;
    cells: (CompareCell | null)[];
    matchedCols: number;
    isUnmerged: boolean;
  };

  const buckets = new Map<string, Bucket>();
  const order: string[] = [];

  const ensureBucket = (id: string, label: string, isUnmerged: boolean) => {
    let b = buckets.get(id);
    if (!b) {
      b = { id, label, cells: Array(colCount).fill(null), matchedCols: 0, isUnmerged };
      buckets.set(id, b);
      order.push(id);
    }
    return b;
  };

  cases.forEach((c, colIdx) => {
    const lines = itemsOf(c, options.extractFallback);
    const seenInCol = new Map<string, number>();

    lines.forEach((line) => {
      const norm = normalizeLineName(line.name);
      const dupSeq = seenInCol.get(norm) ?? 0;
      seenInCol.set(norm, dupSeq + 1);

      const baseId = dupSeq === 0 ? norm : `${norm}#${dupSeq + 1}`;
      const isSplit = unmerged.has(baseId);
      const rawId = isSplit ? `${baseId}@${colIdx}` : baseId;
      const manuallyMerged = Boolean(merges[rawId]);
      const targetId = manuallyMerged ? merges[rawId] : rawId;

      const existing = buckets.get(targetId);
      // Avoid overwriting a cell already filled in this column during manual merge.
      const finalId = existing && existing.cells[colIdx] !== null ? `${targetId}@${colIdx}` : targetId;
      const bucket = ensureBucket(finalId, line.name, isSplit && !manuallyMerged);
      bucket.cells[colIdx] = {
        name: line.name,
        amountKzt: line.amountKzt,
        source: line.source,
      };
      bucket.matchedCols += 1;
    });
  });

  const rows: CompareRow[] = order.map((id) => {
    const b = buckets.get(id)!;
    const priced = b.cells
      .map((cell, idx) => (cell?.amountKzt != null ? { idx, amount: cell.amountKzt } : null))
      .filter((x): x is { idx: number; amount: number } => x !== null);
    const min = priced.length ? priced.reduce((a, x) => (x.amount < a.amount ? x : a)) : null;
    const max = priced.length ? priced.reduce((a, x) => (x.amount > a.amount ? x : a)) : null;
    const deltaKzt = min && max && priced.length >= 2 ? max.amount - min.amount : null;
    const cheapestCol = min && max && min.amount !== max.amount ? min.idx : null;

    return {
      id: b.id,
      label: b.label,
      cells: b.cells,
      minKzt: min ? min.amount : null,
      maxKzt: max ? max.amount : null,
      deltaKzt,
      cheapestCol,
      canUnmerge: b.matchedCols >= 2 && !b.isUnmerged,
      isUnmerged: b.isUnmerged,
    };
  });

  const columns: CompareColumn[] = cases.map((c, colIdx) => {
    let totalKnown = 0;
    let knownCount = 0;
    let unknownCount = 0;
    let missingRows = 0;
    rows.forEach((r) => {
      const cell = r.cells[colIdx];
      if (!cell) {
        missingRows += 1;
      } else if (cell.amountKzt == null) {
        unknownCount += 1;
      } else {
        totalKnown += cell.amountKzt;
        knownCount += 1;
      }
    });
    return {
      caseId: c.caseId,
      shortId: c.caseId.slice(0, 8).toUpperCase(),
      label: shortShopLabel(c, colIdx),
      vehicleLabel: [c.vehicle.make, c.vehicle.model, c.vehicle.year].filter(Boolean).join(" "),
      totalKnown,
      knownCount,
      unknownCount,
      missingRows,
      incomplete: unknownCount > 0 || missingRows > 0 || knownCount === 0,
      warrantyNote: extractWarranty(c),
    };
  });

  const withTotals = columns
    .map((col, idx) => (col.knownCount > 0 ? { idx, total: col.totalKnown } : null))
    .filter((x): x is { idx: number; total: number } => x !== null);

  const minCol = withTotals.length >= 2 ? withTotals.reduce((a, x) => (x.total < a.total ? x : a)) : null;
  const maxCol = withTotals.length >= 2 ? withTotals.reduce((a, x) => (x.total > a.total ? x : a)) : null;
  const totalSpreadKzt = minCol && maxCol ? maxCol.total - minCol.total : null;

  return {
    columns,
    rows,
    minTotalCol: minCol && maxCol && minCol.total !== maxCol.total ? minCol.idx : null,
    maxTotalCol: minCol && maxCol && minCol.total !== maxCol.total ? maxCol.idx : null,
    totalSpreadKzt,
    anyIncomplete: columns.some((c) => c.incomplete),
  };
}

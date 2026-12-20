// Savings Tracker & Repair Outcome (Ideas #10 & #11):
// One editable user-reported record per caseId in sessionStorage.
// Never fabricates a ZEC/KZT exchange rate and never turns cancelled/postponed repairs into 0 KZT spend.

export type RepairStatus = "completed" | "postponed" | "cancelled";
export type ScopeChanged = "yes" | "no" | "unknown";

export type RepairOutcome = {
  caseId: string;
  status: RepairStatus;
  actualWork: string;
  initialEstimateKzt: number | null;
  actualSpendKzt: number | null;
  consultKzt: number | null;
  consultZat: string | null;
  scopeChanged: ScopeChanged;
  questionsHelped: boolean | null;
  rating: number | null;
  updatedAt: string;
};

export type SavingsSummary =
  | { kind: "not_applicable"; reason: "not_completed" | "missing_amounts" }
  | {
      kind: "computed";
      grossDiffKzt: number; // initial - actual (>0 saved, <0 overrun)
      netDiffKzt: number | null; // gross - consultKzt when consultKzt is provided
      direction: "saved" | "overrun" | "same";
    };

export function computeSavings(o: Pick<RepairOutcome, "status" | "initialEstimateKzt" | "actualSpendKzt" | "consultKzt">): SavingsSummary {
  if (o.status !== "completed") return { kind: "not_applicable", reason: "not_completed" };
  if (o.initialEstimateKzt == null || o.actualSpendKzt == null) {
    return { kind: "not_applicable", reason: "missing_amounts" };
  }
  const grossDiffKzt = o.initialEstimateKzt - o.actualSpendKzt;
  const netDiffKzt = o.consultKzt != null && o.consultKzt >= 0 ? grossDiffKzt - o.consultKzt : null;
  const basis = netDiffKzt ?? grossDiffKzt;
  const direction = basis > 0 ? "saved" : basis < 0 ? "overrun" : "same";
  return { kind: "computed", grossDiffKzt, netDiffKzt, direction };
}

export function parseKztInput(raw: string): number | null {
  const cleaned = raw.replace(/[\s\u00a0]/g, "").trim();
  if (!cleaned) return null;
  if (!/^\d+$/.test(cleaned)) return null;
  const n = Number(cleaned);
  return Number.isSafeInteger(n) && n >= 0 ? n : null;
}

const PREFIX = "autobrief:outcome:";

export function loadOutcome(caseId: string): RepairOutcome | null {
  if (typeof sessionStorage === "undefined") return null;
  try {
    const raw = sessionStorage.getItem(PREFIX + caseId);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as RepairOutcome;
    return parsed?.caseId === caseId ? parsed : null;
  } catch {
    return null;
  }
}

export function saveOutcome(outcome: RepairOutcome): RepairOutcome {
  const clean: RepairOutcome = {
    ...outcome,
    // Non-completed repairs must not store 0 as actual spend unless explicitly completed.
    actualSpendKzt: outcome.status === "completed" ? outcome.actualSpendKzt : null,
    updatedAt: new Date().toISOString(),
  };
  if (typeof sessionStorage !== "undefined") {
    sessionStorage.setItem(PREFIX + clean.caseId, JSON.stringify(clean));
  }
  return clean;
}

export function loadAllOutcomes(caseIds: string[]): RepairOutcome[] {
  return caseIds.map(loadOutcome).filter((x): x is RepairOutcome => x !== null);
}

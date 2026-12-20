"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Car,
  CheckCircle2,
  FileUp,
  History as HistoryIcon,
  Image as ImageIcon,
  Layers,
  Search,
  ShieldCheck,
  Trash2,
  Upload,
} from "lucide-react";
import * as api from "../lib/client";
import {
  DEMO_VINS,
  extractHistoryParts,
  validateVin,
  type HistoryEvent,
  type SharedHistory,
  type SharedHistoryEvent,
  type VehicleHistory,
} from "../lib/history";
import { useT, type Key } from "../lib/i18n";
import DiagnosticStage from "./studio/DiagnosticStage";
import { PART_MAP, type PartId } from "./studio/parts";
import { Modal, useToast } from "./ui";

const MAX_REPORT = 5 * 1024 * 1024;
const REPORT_TYPES = ["application/pdf", "image/jpeg", "image/png"];

function formatDate(iso: string | null, lang: string): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString(lang === "kk" ? "kk-KZ" : lang === "en" ? "en-US" : "ru-RU", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

function formatMileage(km: number | null, lang: string): string | null {
  if (km == null) return null;
  const num = km.toLocaleString("ru-RU").replace(/[\u00a0\u202f]/g, " ");
  return lang === "en" ? `${num} km` : `${num} км`;
}

function formatCost(cost: HistoryEvent["cost"]): string | null {
  if (!cost) return null;
  const n = Number(cost.amount);
  const formatted = Number.isFinite(n)
    ? n.toLocaleString("ru-RU").replace(/[\u00a0\u202f]/g, " ")
    : cost.amount;
  return `${formatted} ${cost.currency}`;
}

function HistoryPhotoThumb({
  role,
  caseId,
  photoId,
  caption,
}: {
  role: api.Role;
  caseId: string;
  photoId: string;
  caption: string | null;
}) {
  const { t } = useT();
  const [src, setSrc] = useState<string | null>(null);
  const [err, setErr] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let active = true;
    let revokeUrl: string | null = null;
    api
      .fetchHistoryPhoto(role, caseId, photoId)
      .then(({ url, revoke }) => {
        if (!active) {
          if (revoke) URL.revokeObjectURL(url);
          return;
        }
        if (revoke) revokeUrl = url;
        setSrc(url);
      })
      .catch(() => {
        if (active) setErr(true);
      });
    return () => {
      active = false;
      if (revokeUrl) URL.revokeObjectURL(revokeUrl);
    };
  }, [role, caseId, photoId]);

  if (err) {
    return (
      <span className="tag">
        <ImageIcon /> {t("hist.photoErr")}
      </span>
    );
  }
  if (!src) {
    return <span className="hist-photo-skel" aria-busy="true" />;
  }
  return (
    <>
      <button
        type="button"
        className="hist-photo-btn"
        onClick={() => setOpen(true)}
        aria-label={caption || t("hist.openPhoto")}
      >
        <img src={src} alt={caption || t("hist.openPhoto")} />
        {caption && <span>{caption}</span>}
      </button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={caption || t("hist.photoTitle")}
      >
        <div className="stack">
          <img className="hist-photo-full" src={src} alt={caption || ""} />
          <small className="hint">{t("hist.photoNote")}</small>
        </div>
      </Modal>
    </>
  );
}

export function HistoryTimeline({
  history,
  role,
  compact,
}: {
  history: VehicleHistory | SharedHistory;
  role: api.Role;
  compact?: boolean;
}) {
  const { t, lang } = useT();
  const vinMasked = "vinMasked" in history ? history.vinMasked : null;
  const incomplete =
    history.status === "PARTIAL" ||
    history.status === "NOT_FOUND" ||
    history.status === "UNAVAILABLE";

  return (
    <div className="hist-timeline stack" data-compact={compact || undefined}>
      <div className="row between flow">
        <div className="row flow">
          <span
            className="pill"
            data-tone={history.status === "FOUND" ? "ok" : "warn"}
          >
            {history.status === "FOUND" ? <CheckCircle2 /> : <AlertTriangle />}
            {t(`hist.st.${history.status}` as Key)}
          </span>
          {vinMasked && <code className="hist-vin-code">{vinMasked}</code>}
          {!vinMasked && (
            <span className="tag">
              <ShieldCheck /> {t("hist.sharedBadge")}
            </span>
          )}
        </div>
        <span className="tag">
          {history.origin === "UPLOAD" ? t("hist.originUpload") : t("hist.originLookup")}
        </span>
      </div>

      {history.sources.length > 0 && (
        <ul className="hist-sources">
          {history.sources.map((s, idx) => (
            <li key={`${s.provider}-${idx}`} data-status={s.status}>
              <b>{s.provider}</b>
              <span className="hist-country">{s.country}</span>
              <small>
                {t(`hist.src.${s.status}` as Key)} · {formatDate(s.checkedAt, lang)}
              </small>
            </li>
          ))}
        </ul>
      )}

      {incomplete && (
        <div className="notice" data-tone="warn">
          <AlertTriangle />
          <span>
            {history.status === "NOT_FOUND"
              ? t("hist.notFoundNote")
              : t("hist.partialNote")}
          </span>
        </div>
      )}

      {history.events.length > 0 ? (
        <ol className="hist-events">
          {history.events.map((ev: HistoryEvent | SharedHistoryEvent) => {
            const costStr = "cost" in ev ? formatCost(ev.cost) : null;
            const mileageStr = formatMileage(ev.mileageKm, lang);
            const parts = ev.parts.filter((p) => Boolean(PART_MAP[p as PartId]));
            return (
              <li key={ev.eventId} className="hist-ev" data-sev={ev.severity ?? "LOW"}>
                <div className="row between flow">
                  <div className="row flow">
                    <span className="hist-country">{ev.country}</span>
                    <span
                      className="pill"
                      data-tone={ev.severity === "HIGH" || ev.severity === "MEDIUM" ? "warn" : "ok"}
                    >
                      {t(`hist.ev.${ev.type}` as Key)}
                    </span>
                    <small className="kicker">{ev.source}</small>
                  </div>
                  <small className="num">{formatDate(ev.date, lang)}</small>
                </div>
                <p className="hist-ev-desc">{ev.description}</p>
                {(mileageStr || costStr || parts.length > 0) && (
                  <div className="row flow hist-ev-meta">
                    {mileageStr && <span className="tag num">{mileageStr}</span>}
                    {costStr && <span className="tag num">{costStr}</span>}
                    {parts.slice(0, 5).map((p) => (
                      <span key={p} className="tag hist-part-tag">
                        {PART_MAP[p as PartId].name[lang]}
                      </span>
                    ))}
                  </div>
                )}
                {ev.photos.length > 0 && (
                  <div className="hist-photos">
                    {ev.photos.map((ph) => (
                      <HistoryPhotoThumb
                        key={ph.photoId}
                        role={role}
                        caseId={history.caseId}
                        photoId={ph.photoId}
                        caption={ph.caption}
                      />
                    ))}
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      ) : (
        <p className="hint">{t("hist.emptyEvents")}</p>
      )}

      <small className="hint">{t("hist.disclaimer")}</small>
    </div>
  );
}

export function HistoryCard({
  c,
  run,
  onUpdated,
  estimateText,
}: {
  c: api.CaseView;
  run: (task: () => Promise<void>) => void;
  onUpdated: (next: api.CaseView) => void;
  estimateText: string;
}) {
  const { t, lang } = useT();
  const notify = useToast();
  const [mode, setMode] = useState<"vin" | "upload">("vin");
  const [vinInput, setVinInput] = useState("");
  const [vinErr, setVinErr] = useState("");
  const [showForm, setShowForm] = useState(!c.history);
  const [show3d, setShow3d] = useState(false);
  const picker = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setShowForm(!c.history);
  }, [c.history]);

  const historyParts = useMemo(
    () => (c.history ? extractHistoryParts(c.history.events) : []),
    [c.history],
  );

  function lookup(raw: string) {
    const clean = validateVin(raw);
    if (!clean) {
      setVinErr(t("hist.vinInvalid"));
      return;
    }
    setVinErr("");
    run(async () => {
      const history = await api.addHistory(c.caseId, { vin: clean });
      const analysis = await api.analyze(c.caseId);
      setVinInput("");
      setShowForm(false);
      notify(t("hist.okLoaded"));
      onUpdated({ ...c, history, analysis });
    });
  }

  function uploadFile(files: FileList | null) {
    if (!files?.length) return;
    const f = files[0];
    if (!REPORT_TYPES.includes(f.type)) {
      setVinErr(t("in.errType"));
      return;
    }
    if (f.size > MAX_REPORT || !f.size) {
      setVinErr(t("in.errSize"));
      return;
    }
    setVinErr("");
    run(async () => {
      const history = await api.addHistory(c.caseId, { file: f });
      const analysis = await api.analyze(c.caseId);
      setShowForm(false);
      notify(t("hist.okUploaded"));
      onUpdated({ ...c, history, analysis });
    });
  }

  function remove() {
    run(async () => {
      await api.removeHistory(c.caseId);
      const analysis = await api.analyze(c.caseId);
      setShowForm(true);
      setShow3d(false);
      notify(t("hist.okRemoved"));
      onUpdated({ ...c, history: null, analysis });
    });
  }

  return (
    <section className="panel stack hist-panel" aria-label={t("hist.title")}>
      <div className="row between flow">
        <div className="row flow">
          <h3>
            <HistoryIcon /> {t("hist.title")}
          </h3>
          <span className="tag">{t("hist.optional")}</span>
        </div>
        {c.history && (
          <div className="row flow">
            {historyParts.length > 0 && (
              <button
                type="button"
                className={show3d ? "primary small" : "secondary small"}
                onClick={() => setShow3d((v) => !v)}
              >
                <Layers /> {show3d ? t("hist.hide3d") : t("hist.show3d")}
              </button>
            )}
            <button
              type="button"
              className="ghost small"
              onClick={() => setShowForm((v) => !v)}
            >
              {showForm ? t("hist.cancelReplace") : t("hist.replace")}
            </button>
            <button
              type="button"
              className="ghost small hist-del"
              onClick={remove}
              aria-label={t("hist.remove")}
            >
              <Trash2 /> {t("hist.remove")}
            </button>
          </div>
        )}
      </div>

      {showForm && (
        <div className="hist-form stack">
          <p className="hint">{t("hist.lead")}</p>
          <div className="segmented small" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={mode === "vin"}
              onClick={() => {
                setMode("vin");
                setVinErr("");
              }}
            >
              <Search /> {t("hist.tabVin")}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === "upload"}
              onClick={() => {
                setMode("upload");
                setVinErr("");
              }}
            >
              <FileUp /> {t("hist.tabUpload")}
            </button>
          </div>

          {mode === "vin" ? (
            <div className="stack">
              <div className="row flow hist-vin-row">
                <input
                  id="hist-vin-input"
                  value={vinInput}
                  onChange={(e) => {
                    setVinInput(e.target.value.toUpperCase());
                    setVinErr("");
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      lookup(vinInput);
                    }
                  }}
                  placeholder={t("hist.vinPh")}
                  maxLength={21}
                  autoComplete="off"
                  spellCheck={false}
                  aria-label={t("hist.tabVin")}
                />
                <button
                  type="button"
                  className="primary small"
                  onClick={() => lookup(vinInput)}
                >
                  <Car /> {t("hist.checkBtn")}
                </button>
              </div>
              <div className="hist-presets">
                <small className="hint">{t("hist.demoVins")}:</small>
                <div className="chips">
                  {DEMO_VINS.map((preset) => (
                    <button
                      key={preset.vin}
                      type="button"
                      className="chip"
                      title={preset.hint[lang]}
                      onClick={() => {
                        setVinInput(preset.vin);
                        lookup(preset.vin);
                      }}
                    >
                      <b>{preset.badge}</b> · {preset.label[lang]}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div className="hist-upload-box">
              <input
                ref={picker}
                type="file"
                hidden
                accept="application/pdf,image/jpeg,image/png"
                onChange={(e) => {
                  uploadFile(e.target.files);
                  e.target.value = "";
                }}
              />
              <button
                type="button"
                className="secondary small"
                onClick={() => picker.current?.click()}
              >
                <Upload /> {t("hist.chooseReport")}
              </button>
              <small className="hint">{t("hist.uploadHint")}</small>
            </div>
          )}

          {vinErr && (
            <p className="error" role="alert">
              <AlertTriangle /> {vinErr}
            </p>
          )}
          <small className="hint">
            <ShieldCheck /> {t("hist.privacyNote")}
          </small>
        </div>
      )}

      {show3d && c.history && historyParts.length > 0 && (
        <div className="hist-3d-wrap">
          <DiagnosticStage
            text={estimateText}
            variant="split"
            historyParts={historyParts}
          />
        </div>
      )}

      {c.history && <HistoryTimeline history={c.history} role="owner" />}
    </section>
  );
}

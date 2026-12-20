"use client";
import { Dictation } from "./Dictation";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  Check,
  CircleAlert,
  CircleCheck,
  Eye,
  FileText,
  Flag,
  Lock,
  Plus,
  Send,
  ShieldCheck,
  Upload,
  X,
} from "lucide-react";
import * as api from "../lib/client";
import { DEMO_VINS, validateVin, type HistoryFinding } from "../lib/history";
import { useT, type Key } from "../lib/i18n";
import { findContacts, redact, type ContactKind } from "../lib/privacy";
import { detectRedFlags } from "../lib/redflags";
import { HistoryCard, HistoryTimeline } from "./History";
import { Modal, useToast } from "./ui";

type Save = {
  run: (task: () => Promise<void>) => void;
  done: (c: api.CaseView) => void;
};

export const sample =
  "Периодически пропадает тяга. СТО предложило заменить турбину. В смете: Замена турбокомпрессора — 650 000 ₸.";
const sampleKk =
  "Тарту күші анда-санда жоғалады. СТО турбинаны ауыстыруды ұсынды. Сметада: Турбокомпрессорды ауыстыру — 650 000 ₸.";

export function car(c: Pick<api.CaseView, "vehicle">) {
  return [c.vehicle.make, c.vehicle.model, c.vehicle.year].filter(Boolean).join(" ");
}

/** Files stay on this device for the local preview; only the analysis request uploads them. */
const localFiles = new Map<string, File>();

const MAX = 5 * 1024 * 1024;
const TYPES = ["application/pdf", "image/jpeg", "image/png"];
const SYMPTOMS = ["sym.power", "sym.noise", "sym.check", "sym.fuel", "sym.vibration", "sym.brakes"] as const;
const ZONES = ["sym.zone.front", "sym.zone.brakes", "sym.zone.chassis", "sym.zone.unknown"] as const;
const WHEN = ["sym.when.accel", "sym.when.idle", "sym.when.brake"] as const;
const DURATIONS = ["sym.dur.days", "sym.dur.weeks", "sym.dur.month"] as const;
const thisYear = new Date().getFullYear();

function useObjectUrl(file?: File) {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    if (!file || !file.type.startsWith("image/")) return setUrl(undefined);
    const u = URL.createObjectURL(file);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [file]);
  return url;
}

const kib = (n: number) =>
  n < 1024 * 1024 ? Math.max(1, Math.round(n / 1024)) + " KiB" : (n / 1048576).toFixed(1) + " MiB";
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export function Intake({
  example,
  run,
  done,
  draft,
  presetText,
  onDescriptionChange,
}: {
  example: boolean;
  draft?: api.CaseView;
  presetText?: string;
  onDescriptionChange?: (text: string) => void;
} & Save) {
  const { t, tIn, lang } = useT();
  const notify = useToast();
  const [created, setCreated] = useState(draft);
  const [step, setStep] = useState(draft ? 3 : 1);
  const [v, setV] = useState({
    make: draft?.vehicle.make ?? (example ? "Demo" : ""),
    model: draft?.vehicle.model ?? (example ? "2.0 Turbo" : ""),
    year: String(draft?.vehicle.year ?? (example ? 2015 : "")),
    language: draft?.language ?? ("ru" as "ru" | "kk"),
    description: draft?.description ?? (presetText || (example ? sample : "")),
  });
  // Kazakh interface: suggest a Kazakh request; the user can still switch.
  useEffect(() => {
    if (!draft && lang === "kk")
      setV((x) => ({
        ...x,
        language: "kk",
        description: presetText ? x.description : example ? sampleKk : x.description,
      }));
  }, [lang, draft, example, presetText]);
  useEffect(() => {
    if (presetText && !draft) {
      setV((x) => ({ ...x, description: presetText }));
    }
  }, [presetText, draft]);
  useEffect(() => {
    onDescriptionChange?.(v.description);
  }, [v.description, onDescriptionChange]);
  const [errors, setErrors] = useState<Partial<Record<"make" | "model" | "year" | "description", string>>>({});
  const [file, setFile] = useState<File>();
  const [fileError, setFileError] = useState("");
  const [pendingVin, setPendingVin] = useState("");
  const [pendingHistFile, setPendingHistFile] = useState<File>();
  const [histError, setHistError] = useState("");
  const [drag, setDrag] = useState(false);
  const [stage, setStage] = useState(0);
  const picker = useRef<HTMLInputElement>(null);
  const histPicker = useRef<HTMLInputElement>(null);
  const camera = useRef<HTMLInputElement>(null);
  const text = useRef<HTMLTextAreaElement>(null);
  const preview = useObjectUrl(file);
  const locked = !!created;
  const detectedVin = useMemo(
    () => findContacts(v.description).find((x) => x.kind === "vin"),
    [v.description],
  );
  const set = (k: "make" | "model" | "year" | "description") => (e: { target: { value: string } }) => {
    setV((x) => ({ ...x, [k]: e.target.value }));
    setErrors((x) => ({ ...x, [k]: undefined }));
  };

  function moveVinToHistory() {
    if (!detectedVin) return;
    setPendingVin(detectedVin.value.toUpperCase());
    setPendingHistFile(undefined);
    setHistError("");
    setV((x) => ({
      ...x,
      description: redact(x.description, {
        phone: "",
        email: "",
        vin: x.language === "kk" ? "[VIN жасырылды]" : "[VIN скрыт]",
      }),
    }));
    notify(t("hist.movedVin"));
  }

  function selectHistFile(files: FileList | null) {
    if (!files?.length) return;
    const f = files[0];
    const error =
      files.length > 1
        ? t("in.errMany")
        : !TYPES.includes(f.type)
          ? t("in.errType")
          : f.size > MAX
            ? t("in.errSize")
            : !f.size
              ? t("in.errEmpty")
              : "";
    setHistError(error);
    if (!error) {
      setPendingHistFile(f);
      setPendingVin("");
    }
  }

  function check(n: number) {
    const e: typeof errors = {};
    if (n === 1) {
      if (!v.make.trim()) e.make = t("in.errMake");
      if (!v.model.trim()) e.model = t("in.errModel");
      const y = Number(v.year);
      if (!/^\d{4}$/.test(v.year) || y < 1950 || y > thisYear + 1)
        e.year = t("in.errYear", { max: thisYear + 1 });
    }
    if (n === 2 && v.description.trim().length < 8) e.description = t("in.errDesc");
    setErrors(e);
    const first = Object.keys(e)[0];
    if (first) document.getElementById("in-" + first)?.focus();
    return !first;
  }
  const go = (n: number) => {
    if (n > step && !locked && !check(step)) return;
    setStep(n);
    requestAnimationFrame(() => document.getElementById("intake-step")?.focus({ preventScroll: true }));
  };

  function select(files: FileList | null) {
    if (!files?.length) return;
    const f = files[0];
    const error =
      files.length > 1
        ? t("in.errMany")
        : !TYPES.includes(f.type)
          ? t("in.errType")
          : f.size > MAX
            ? t("in.errSize")
            : !f.size
              ? t("in.errEmpty")
              : "";
    setFileError(error);
    if (!error) setFile(f);
  }

  /** A chip adds its phrase in the request language; tapping again removes it. The text stays editable. */
  function toggle(key: Key) {
    const phrase = tIn(v.language, key);
    setV((x) => {
      const has = x.description.includes(phrase);
      const description = has
        ? x.description.replace(new RegExp(`\\s*${escape(phrase)}\\.?`), "").trim()
        : (x.description.trim() ? x.description.trim().replace(/[.,;]?$/, ". ") : "") + phrase + ".";
      return { ...x, description };
    });
    setErrors((x) => ({ ...x, description: undefined }));
  }

  function submit() {
    const cleanVin = pendingVin.trim() ? validateVin(pendingVin) : null;
    if (pendingVin.trim() && !cleanVin) {
      setHistError(t("hist.vinInvalid"));
      return;
    }
    setHistError("");
    run(async () => {
      try {
        setStage(1);
        const c =
          created ??
          (await api.createCase({
            vehicle: { make: v.make.trim(), model: v.model.trim(), year: Number(v.year) },
            description: v.description.trim(),
            language: v.language,
          }));
        setCreated(c);
        if (file) localFiles.set(c.caseId, file);
        let history = c.history ?? null;
        if (cleanVin) {
          history = await api.addHistory(c.caseId, { vin: cleanVin });
        } else if (pendingHistFile) {
          history = await api.addHistory(c.caseId, { file: pendingHistFile });
        }
        setStage(2);
        const analysis = await api.analyze(c.caseId, file);
        notify(t("ok.analysed"));
        done({ ...c, history, analysis });
      } finally {
        setStage(0);
      }
    });
  }

  const steps: Key[] = ["in.step1", "in.step2", "in.step3"];
  return (
    <form
      className="intake"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (step < 3) go(step + 1);
        else submit();
      }}
    >
      <ol className="wizard" aria-label={t("in.stepOf", { n: step })}>
        {steps.map((k, i) => (
          <li key={k} data-state={i + 1 < step ? "done" : i + 1 === step ? "now" : "next"}>
            <button type="button" onClick={() => go(i + 1)} disabled={i + 1 >= step || stage > 0}>
              <span className="dot">{i + 1 < step ? <Check /> : i + 1}</span>
              <span>{t(k)}</span>
            </button>
          </li>
        ))}
      </ol>
      <div className="meter" aria-hidden="true">
        <i style={{ width: `${((step - 1) / 2) * 100}%` }} />
      </div>

      {stage > 0 ? (
        <div className="panel analyzing" role="status" aria-live="polite">
          <div className="scanline" aria-hidden="true" />
          <h3>{t("in.analyzing")}</h3>
          <ol>
            {(["in.stage1", "in.stage2", "in.stage3"] as const).map((k, i) => (
              <li key={k} data-state={i + 1 < stage ? "done" : i + 1 === stage ? "now" : "next"}>
                {i + 1 < stage ? <CircleCheck /> : <span className="spinner" aria-hidden="true" />}
                {t(k)}
              </li>
            ))}
          </ol>
        </div>
      ) : (
        <div className="panel stack step" id="intake-step" tabIndex={-1} key={step}>
          <p className="kicker">{t("in.stepOf", { n: step })}</p>

          {step === 1 && (
            <>
              <h3>{t("in.step1")}</h3>
              <div className="fields">
                <Field id="make" label={t("in.make")} error={errors.make}>
                  <input id="in-make" value={v.make} onChange={set("make")} placeholder={t("in.makePh")} disabled={locked} autoComplete="off" aria-invalid={!!errors.make} />
                </Field>
                <Field id="model" label={t("in.model")} error={errors.model}>
                  <input id="in-model" value={v.model} onChange={set("model")} placeholder={t("in.modelPh")} disabled={locked} autoComplete="off" aria-invalid={!!errors.model} />
                </Field>
                <Field id="year" label={t("in.year")} error={errors.year}>
                  <input id="in-year" value={v.year} onChange={set("year")} placeholder="2015" inputMode="numeric" maxLength={4} disabled={locked} aria-invalid={!!errors.year} />
                </Field>
              </div>
              <fieldset className="choice" disabled={locked}>
                <legend>{t("in.lang")}</legend>
                <div className="segmented">
                  {(["ru", "kk"] as const).map((l) => (
                    <label key={l}>
                      <input type="radio" name="language" checked={v.language === l} onChange={() => setV((x) => ({ ...x, language: l }))} />
                      <span>{l === "ru" ? "Русский" : "Қазақша"}</span>
                    </label>
                  ))}
                </div>
                <small className="hint">{t("in.langHint")}</small>
              </fieldset>
            </>
          )}

          {step === 2 && (
            <>
              <h3>{t("in.desc")}</h3>
              <div className="chips" role="group" aria-label={t("in.symptoms")}>
                {SYMPTOMS.map((k) => {
                  const on = v.description.includes(tIn(v.language, k));
                  return (
                    <button type="button" key={k} className="chip" aria-pressed={on} onClick={() => toggle(k)} disabled={locked}>
                      {on && <Check />}
                      {t(k)}
                    </button>
                  );
                })}
                <button type="button" className="chip" onClick={() => text.current?.focus()} disabled={locked}>
                  {t("sym.other")}
                </button>
              </div>
              <details className="sym-builder">
                <summary>{t("sym.builder")}</summary>
                <div className="stack">
                  <div className="chips" role="group" aria-label={t("sym.builder")}>
                    {[...ZONES, ...WHEN, ...DURATIONS].map((k) => {
                      const on = v.description.includes(tIn(v.language, k));
                      return (
                        <button type="button" key={k} className="chip" aria-pressed={on} onClick={() => toggle(k)} disabled={locked}>
                          {on && <Check />}
                          {t(k)}
                        </button>
                      );
                    })}
                  </div>
                  <small className="hint">{t("sym.note")}</small>
                </div>
              </details>
              <Field id="description" label={t("in.desc")} error={errors.description} hint={t("in.descHint")} hideLabel>
                <textarea
                  id="in-description"
                  ref={text}
                  value={v.description}
                  onChange={set("description")}
                  placeholder={t("in.descPh")}
                  rows={6}
                  disabled={locked}
                  aria-invalid={!!errors.description}
                />
                {!locked && <Dictation field="in-description" language={v.language} value={v.description} onText={words => {
                   setV(x => ({ ...x, description: words }));
                   setErrors(x => ({ ...x, description: undefined }));
                 }} />}
              </Field>
              {!locked && detectedVin && (
                <div className="notice hist-vin-nudge" data-tone="warn" role="status">
                  <ShieldCheck />
                  <div className="stack" style={{ gap: 6, flex: 1 }}>
                    <span>
                      {t("hist.vinNudge", { vin: detectedVin.masked })}
                    </span>
                    <div className="row flow">
                      <button type="button" className="secondary small" onClick={moveVinToHistory}>
                        {t("hist.moveVinBtn")}
                      </button>
                    </div>
                  </div>
                </div>
              )}
              {!locked && (
                <button type="button" className="link" onClick={() => setV((x) => ({ ...x, description: x.language === "kk" ? sampleKk : sample }))}>
                  {t("in.sample")}
                </button>
              )}
            </>
          )}

          {step === 3 && (
            <>
              <h3>{t("in.file")}</h3>
              <input ref={picker} type="file" hidden accept="image/jpeg,image/png,application/pdf" onChange={(e) => { select(e.target.files); e.target.value = ""; }} />
              <input ref={camera} type="file" hidden accept="image/jpeg,image/png" capture="environment" onChange={(e) => { select(e.target.files); e.target.value = ""; }} />
              {file ? (
                <div className="file">
                  {preview ? <img src={preview} alt="" /> : <span className="file-icon"><FileText /></span>}
                  <div>
                    <b>{file.name}</b>
                    <small>{file.type === "application/pdf" ? t("in.pdf") : file.type.replace("image/", "").toUpperCase()} · {kib(file.size)}</small>
                  </div>
                  <div className="row">
                    <button type="button" className="secondary small" onClick={() => picker.current?.click()}>{t("in.replace")}</button>
                    <button type="button" className="icon" aria-label={t("in.remove")} onClick={() => setFile(undefined)}><X /></button>
                  </div>
                </div>
              ) : (
                <div
                  className="drop"
                  data-drag={drag || undefined}
                  onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
                  onDragLeave={() => setDrag(false)}
                  onDrop={(e) => { e.preventDefault(); setDrag(false); select(e.dataTransfer.files); }}
                >
                  <Upload aria-hidden="true" />
                  <b>{t("in.drop")}</b>
                  <small>{t("in.dropHint")}</small>
                  <div className="row flow center">
                    <button type="button" className="secondary small" onClick={() => picker.current?.click()}>{t("in.choose")}</button>
                    <button type="button" className="secondary small" onClick={() => camera.current?.click()}><Camera /> {t("in.photo")}</button>
                  </div>
                </div>
              )}
              {fileError && <p className="error" role="alert"><CircleAlert /> {fileError}</p>}
              <details className="sym-builder hist-intake-opt" open={Boolean(pendingVin || pendingHistFile)}>
                <summary>
                  {t("hist.intakeSummary")}
                  {pendingVin ? ` · ${pendingVin.slice(0, 3)}***${pendingVin.slice(-3)}` : pendingHistFile ? ` · ${pendingHistFile.name}` : ""}
                </summary>
                <div className="stack">
                  <small className="hint">{t("hist.lead")}</small>
                  <div className="row flow hist-vin-row">
                    <input
                      id="in-hist-vin"
                      value={pendingVin}
                      onChange={(e) => {
                        setPendingVin(e.target.value.toUpperCase());
                        setPendingHistFile(undefined);
                        setHistError("");
                      }}
                      placeholder={t("hist.vinPh")}
                      maxLength={21}
                      autoComplete="off"
                      spellCheck={false}
                      aria-label={t("hist.tabVin")}
                    />
                    <input
                      ref={histPicker}
                      type="file"
                      hidden
                      accept="image/jpeg,image/png,application/pdf"
                      onChange={(e) => {
                        selectHistFile(e.target.files);
                        e.target.value = "";
                      }}
                    />
                    <button type="button" className="secondary small" onClick={() => histPicker.current?.click()}>
                      <Upload /> {t("hist.tabUpload")}
                    </button>
                  </div>
                  <div className="chips">
                    {DEMO_VINS.slice(0, 3).map((preset) => (
                      <button
                        key={preset.vin}
                        type="button"
                        className="chip"
                        aria-pressed={pendingVin === preset.vin}
                        onClick={() => {
                          setPendingVin(pendingVin === preset.vin ? "" : preset.vin);
                          setPendingHistFile(undefined);
                          setHistError("");
                        }}
                      >
                        <b>{preset.badge}</b> · {preset.label[lang]}
                      </button>
                    ))}
                  </div>
                  {pendingHistFile && (
                    <div className="row between flow">
                      <small className="hint">{pendingHistFile.name} · {kib(pendingHistFile.size)}</small>
                      <button type="button" className="link" onClick={() => setPendingHistFile(undefined)}>
                        {t("in.remove")}
                      </button>
                    </div>
                  )}
                  {histError && <p className="error" role="alert"><CircleAlert /> {histError}</p>}
                  <small className="hint"><ShieldCheck /> {t("hist.privacyNote")}</small>
                </div>
              </details>
              <dl className="recap">
                <div><dt>{t("in.step1")}</dt><dd>{car({ vehicle: { make: v.make, model: v.model, year: Number(v.year) } })} · {v.language === "kk" ? "Қазақша" : "Русский"}</dd></div>
                <div><dt>{t("in.step2")}</dt><dd>{v.description}</dd></div>
              </dl>
              {api.MOCK && <p className="hint">{t("in.mockHint")}</p>}
            </>
          )}

          <div className="row actions">
            {step > 1 && !locked && (
              <button type="button" className="ghost" onClick={() => go(step - 1)}>
                <ArrowLeft /> {t("in.back")}
              </button>
            )}
            <button className="primary">
              {step < 3 ? t("in.next") : created ? t("in.retry") : t("in.submit")} <ArrowRight />
            </button>
          </div>
        </div>
      )}
    </form>
  );
}

function Field({
  id,
  label,
  error,
  hint,
  hideLabel,
  children,
}: {
  id: string;
  label: string;
  error?: string;
  hint?: string;
  hideLabel?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="field" data-invalid={!!error || undefined}>
      <label htmlFor={"in-" + id} className={hideLabel ? "sr" : undefined}>
        {label}
      </label>
      {children}
      {error ? (
        <small className="error" role="alert">
          {error}
        </small>
      ) : (
        hint && <small className="hint">{hint}</small>
      )}
    </div>
  );
}

const KIND_KEY: Record<ContactKind, Key> = {
  phone: "pv.phone",
  email: "pv.email",
  vin: "pv.vin",
  plate: "pv.plate",
};

export function Approval({ c, run, done }: { c: api.CaseView } & Save) {
  const { t, tIn, lang, money } = useT();
  const notify = useToast();
  const a = c.analysis!;
  const file = localFiles.get(c.caseId);
  const preview = useObjectUrl(file);
  const [tab, setTab] = useState<"items" | "questions" | "text">("items");
  const lines = a.estimateItems.map((i) =>
    [i.name, i.amountKzt == null ? tIn(c.language, "an.noPrice") : money(i.amountKzt)].join(" — "),
  );
  const [text, setText] = useState(
    [
      a.summary,
      // the driver's own price line is already in the summary
      ...lines.filter((_, i) => !a.summary.includes(a.estimateItems[i].name)),
      ...a.missing.map((m) => (c.language === "kk" ? "Нақтылау: " : "Уточнить: ") + m),
      ...a.questions,
    ].join("\n"),
  );
  const [undo, setUndo] = useState<string>();
  const [kept, setKept] = useState(false);
  const [asked, setAsked] = useState(false);
  const [shareHistory, setShareHistory] = useState(false);
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const [highlighted, setHighlighted] = useState<number[]>([]);
  const area = useRef<HTMLTextAreaElement>(null);
  const contacts = useMemo(() => findContacts(text), [text]);
  const redFlags = useMemo(() => detectRedFlags(a, lang, c.language), [a, lang, c.language]);
  const historyFindings: HistoryFinding[] = a.historyFindings ?? [];
  const known = a.estimateItems.filter((i) => i.amountKzt != null);
  const total = known.reduce((s, i) => s + (i.amountKzt ?? 0), 0);
  const unreadable = a.warnings.includes("DOCUMENT_UNREADABLE");
  const status = unreadable ? "unreadable" : a.missing.length ? "clarify" : "done";

  useEffect(() => {
    if (!c.history) setShareHistory(false);
  }, [c.history]);

  function send() {
    if (contacts.length && !kept) {
      setAsked(true);
      setTab("text");
      return;
    }
    run(async () => {
      const next = await api.submitCase(
        c.caseId,
        text.trim(),
        Boolean(c.history && shareHistory),
      );
      notify(t("ok.sent"));
      done(next);
    });
  }
  function hide() {
    setUndo(text);
    setText(
      redact(text, {
        phone: c.language === "kk" ? "[телефон жасырылды]" : "[телефон скрыт]",
        email: c.language === "kk" ? "[email жасырылды]" : "[email скрыт]",
        vin: c.language === "kk" ? "[VIN жасырылды]" : "[VIN скрыт]",
        plate: c.language === "kk" ? "[нөмір жасырылды]" : "[госномер скрыт]",
      }),
    );
    setAsked(false);
    notify(t("ok.hidden"));
  }
  function addFlagQuestion(q: string) {
    if (!q || text.includes(q)) return;
    setText((prev) => (prev.trim() ? prev.trim() + "\n" + q : q));
    notify(t("ok.addedQ"));
  }
  function focusRows(indices: number[]) {
    setHighlighted(indices);
    setTab("items");
  }
  function review() {
    const first = contacts[0];
    setPrivacyOpen(false);
    setTab("text");
    requestAnimationFrame(() => {
      area.current?.focus();
      if (first) area.current?.setSelectionRange(first.start, first.end);
    });
  }

  return (
    <div className="analysis">
      <dl className="summary-strip">
        <div>
          <dt>{t("an.car")}</dt>
          <dd>{car(c)}</dd>
        </div>
        <div>
          <dt>{t("an.status")}</dt>
          <dd>
            <span className="pill" data-tone={status === "done" ? "ok" : "warn"}>
              {status === "done" ? <CircleCheck /> : <CircleAlert />}
              {t(`an.st.${status}`)}
            </span>
          </dd>
        </div>
        <div>
          <dt>{t("an.items")}</dt>
          <dd className="num">{a.estimateItems.length}</dd>
        </div>
        <div>
          <dt>{t("an.total")}</dt>
          <dd className="num">{known.length ? money(total) : t("an.totalUnknown")}</dd>
        </div>
      </dl>

      <div className="tabs" role="tablist">
        {(["items", "questions", "text"] as const).map((k) => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>
            {t(`an.tab.${k}`)}
          </button>
        ))}
      </div>

      <div className="columns" data-tab={tab}>
        <section className="panel stack" data-pane="items">
          {unreadable && (
            <div className="notice" data-tone="warn">
              <CircleAlert /> {api.MOCK ? t("an.unreadableMock") : t("an.unreadable")}
            </div>
          )}
          {file && (
            <figure className="doc">
              {preview ? <img src={preview} alt={t("an.doc")} /> : <span className="file-icon"><FileText /></span>}
              <figcaption>
                {t("an.doc")} · {file.name}
              </figcaption>
            </figure>
          )}
          <div className="row between">
            <h3>{t("an.found")}</h3>
            <span className="tag">{t("an.auto")}</span>
          </div>
          {a.estimateItems.length ? (
            <ul className="items">
              {a.estimateItems.map((it, i) => (
                <li
                  key={i}
                  style={{ "--i": i } as React.CSSProperties}
                  data-unknown={it.amountKzt == null || undefined}
                  data-flagged={highlighted.includes(i) || undefined}
                >
                  <span>{it.name}</span>
                  <strong className="num">{it.amountKzt == null ? t("an.noPrice") : money(it.amountKzt)}</strong>
                  <small>{t("an.source", { s: it.source })}</small>
                </li>
              ))}
            </ul>
          ) : (
            <p className="hint">{t("an.noItems")}</p>
          )}

          <div className="redflags stack">
            <div className="row between">
              <h4>
                <Flag /> {t("rf.title")}
              </h4>
              <span className="pill" data-tone={redFlags.length ? "warn" : "ok"}>
                {redFlags.length ? t("rf.badge", { n: redFlags.length }) : <CircleCheck />}
              </span>
            </div>
            {redFlags.length ? (
              <ul className="rf-list">
                {redFlags.map((flag) => {
                  const alreadyIn = text.includes(flag.questionReq);
                  return (
                    <li key={flag.id} className="rf-card" data-sev={flag.severity}>
                      <div className="row between flow">
                        <span className="pill" data-tone={flag.severity === "high" ? "warn" : "ok"}>
                          {t(`rf.sev.${flag.severity}`)}
                        </span>
                        <small className="kicker">{t("rf.source", { s: flag.source })}</small>
                      </div>
                      <p>{flag.observation}</p>
                      <p className="rf-ask">
                        <b>{t("rf.ask")}:</b> {flag.questionUi}
                      </p>
                      <div className="row flow">
                        <button
                          type="button"
                          className={alreadyIn ? "ghost small" : "secondary small"}
                          disabled={alreadyIn}
                          onClick={() => addFlagQuestion(flag.questionReq)}
                        >
                          {alreadyIn ? <Check /> : <Plus />}
                          {alreadyIn ? t("rf.added") : t("rf.add")}
                        </button>
                        {flag.relatedIndices.length > 0 && (
                          <button type="button" className="link" onClick={() => focusRows(flag.relatedIndices)}>
                            {t("rf.highlight")}
                          </button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="hint">{t("rf.clean")}</p>
            )}
          </div>

          {historyFindings.length > 0 && (
            <div className="redflags hist-findings stack">
              <div className="row between">
                <h4>
                  <Flag /> {t("hist.findingsTitle")}
                </h4>
                <span className="pill hist-pill">
                  <span className="hist-dot" aria-hidden="true" />
                  {historyFindings.length}
                </span>
              </div>
              <ul className="rf-list">
                {historyFindings.map((f, idx) => {
                  const q =
                    c.language === "kk"
                      ? `Көлік тарихы бойынша нақтылау: ${f.note}`
                      : `Уточнить с учётом истории авто: ${f.note}`;
                  const alreadyIn = text.includes(q);
                  return (
                    <li
                      key={`${f.kind}-${idx}`}
                      className="rf-card hist-finding-card"
                      data-sev={f.severity === "HIGH" ? "high" : "med"}
                    >
                      <div className="row between flow">
                        <span
                          className="pill"
                          data-tone={f.severity === "INFO" ? "ok" : "warn"}
                        >
                          {t(`hist.fk.${f.kind}` as Key)}
                        </span>
                        {f.estimateItem && <small className="kicker">{f.estimateItem}</small>}
                      </div>
                      <p>{f.note}</p>
                      <div className="row flow">
                        <button
                          type="button"
                          className={alreadyIn ? "ghost small" : "secondary small"}
                          disabled={alreadyIn}
                          onClick={() => addFlagQuestion(q)}
                        >
                          {alreadyIn ? <Check /> : <Plus />}
                          {alreadyIn ? t("rf.added") : t("rf.add")}
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </section>

        <div className="stack" data-pane="side">
          <HistoryCard c={c} run={run} onUpdated={done} estimateText={text} />
          <section className="panel stack" data-pane="questions">
            <h3>{t("an.summary")}</h3>
            <p className="prose">{a.summary}</p>
            <h3>{t("an.missing")}</h3>
            {a.missing.length ? (
              <ul className="bullets warn">{a.missing.map((m) => <li key={m}>{m}</li>)}</ul>
            ) : (
              <p className="hint">{t("an.none")}</p>
            )}
            <h3>{t("an.questions")}</h3>
            {a.questions.length ? (
              <ol className="bullets">{a.questions.map((q) => <li key={q}>{q}</li>)}</ol>
            ) : (
              <p className="hint">{t("an.none")}</p>
            )}
          </section>

          <section className="panel stack" data-pane="text">
            <div className="row between">
              <label htmlFor="mech-text">
                <h3>{t("an.editor")}</h3>
              </label>
              <span className="pill" data-tone={contacts.length ? "warn" : "ok"}>
                <ShieldCheck /> {contacts.length ? t("pv.title") : t("pv.clean")}
              </span>
            </div>
            <textarea
              id="mech-text"
              ref={area}
              rows={10}
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                setKept(false);
              }}
            />
            <Dictation field="mech-text" language={c.language} value={text} paragraph onText={words => {
              setText(words);
              setKept(false);
            }} />
            <div className="row between flow">
              <p className="hint">
                <Lock /> {t("an.editorHint")}
              </p>
              <button type="button" className="secondary small" onClick={() => setPrivacyOpen(true)}>
                <Eye /> {t("pv.previewBtn")}
              </button>
            </div>

            {asked && contacts.length > 0 && (
              <div className="privacy" role="alert">
                <h4>
                  <ShieldCheck /> {t("pv.title")}
                </h4>
                <p>{t("pv.text")}</p>
                <ul>
                  {contacts.map((x, i) => (
                    <li key={i}>
                      <span>{t(KIND_KEY[x.kind])}</span>
                      <code>{x.masked}</code>
                    </li>
                  ))}
                </ul>
                <div className="row flow">
                  <button className="primary small" onClick={hide}>{t("pv.hideAll")}</button>
                  <button className="secondary small" onClick={review}>
                    <Eye /> {t("pv.review")}
                  </button>
                  <button
                    className="ghost small"
                    onClick={() => {
                      setKept(true);
                      setAsked(false);
                    }}
                  >
                    {t("pv.keep")}
                  </button>
                </div>
                <small>{t("pv.note")}</small>
              </div>
            )}
            {undo !== undefined && (
              <div className="notice" data-tone="ok">
                <CircleCheck /> <span>{t("pv.hidden")}</span>
                <button
                  className="link"
                  onClick={() => {
                    setText(undo);
                    setUndo(undefined);
                  }}
                >
                  {t("pv.undo")}
                </button>
              </div>
            )}
            {c.history && (
              <label className="hist-share-check">
                <input
                  type="checkbox"
                  checked={shareHistory}
                  onChange={(e) => setShareHistory(e.target.checked)}
                />
                <span>
                  <b>{t("hist.shareLabel")}</b>
                  <small>{t("hist.shareHint")}</small>
                </span>
              </label>
            )}
            <button className="primary" disabled={!text.trim()} onClick={send}>
              {t("an.send")} <Send />
            </button>
          </section>
        </div>
      </div>

      <Modal open={privacyOpen} onClose={() => setPrivacyOpen(false)} title={t("pv.modalTitle")} className="privacy-modal">
        <div className="stack">
          <p className="hint">{t("pv.modalLead")}</p>
          <div className="pv-table-wrap">
            <table className="pv-matrix">
              <thead>
                <tr>
                  <th>{t("pv.colData")}</th>
                  <th>{t("pv.colDriver")}</th>
                  <th>{t("pv.colExpert")}</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>{t("pv.rowFile")}</td>
                  <td>{t("pv.rowFileD")}</td>
                  <td className="pv-no">{t("pv.rowFileE")}</td>
                </tr>
                <tr>
                  <td>{t("pv.rowRaw")}</td>
                  <td>{t("pv.rowRawD")}</td>
                  <td className="pv-no">{t("pv.rowRawE")}</td>
                </tr>
                <tr>
                  <td>{t("pv.rowApproved")}</td>
                  <td>{t("pv.rowApprovedD")}</td>
                  <td className="pv-yes">{t("pv.rowApprovedE")}</td>
                </tr>
                <tr>
                  <td>{t("pv.rowHistory")}</td>
                  <td>{c.history ? t("pv.rowHistoryD") : t("pv.rowHistoryNone")}</td>
                  <td className={c.history && shareHistory ? "pv-yes" : "pv-no"}>
                    {c.history && shareHistory ? t("pv.rowHistoryEShared") : t("pv.rowHistoryEHidden")}
                  </td>
                </tr>
                <tr>
                  <td>{t("pv.rowReport")}</td>
                  <td>{t("pv.rowReportD")}</td>
                  <td>{t("pv.rowReportE")}</td>
                </tr>
              </tbody>
            </table>
          </div>

          <div className="pv-preview stack">
            <div className="row between flow">
              <h4>{t("pv.expertPayload")}</h4>
              <span className="pill" data-tone={contacts.length ? "warn" : "ok"}>
                <ShieldCheck /> {contacts.length ? t("pv.title") : t("pv.clean")}
              </span>
            </div>
            <dl className="facts">
              <div>
                <dt>{t("ex.car")}</dt>
                <dd>{car(c)}</dd>
              </div>
              <div>
                <dt>{t("in.lang")}</dt>
                <dd>{c.language === "kk" ? "Қазақша" : "Русский"}</dd>
              </div>
            </dl>
            <p className="prose quote">{text.trim() || "—"}</p>
            {contacts.length > 0 ? (
              <div className="notice" data-tone="warn">
                <CircleAlert />
                <span>{t("pv.foundWarn", { n: contacts.length })}</span>
              </div>
            ) : (
              <p className="hint">
                <CircleCheck /> {t("pv.foundOk")}
              </p>
            )}
            {contacts.length > 0 && (
              <ul className="pv-chips">
                {contacts.map((x, i) => (
                  <li key={i} className="tag">
                    {t(KIND_KEY[x.kind])}: <code>{x.masked}</code>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <small className="hint">{t("pv.layerNote")}</small>

          <div className="row actions flow">
            {contacts.length > 0 && (
              <button type="button" className="primary small" onClick={hide}>
                <ShieldCheck /> {t("pv.hideAll")}
              </button>
            )}
            <button type="button" className="secondary small" onClick={review}>
              {t("pv.backEdit")}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

const exampleReview = {
  ru: {
    preview: "Разобрал, что запросить у СТО до согласования замены турбины.",
    body: "По одной смете причина потери тяги не установлена.\n\n1. Запросите распечатку кодов ошибок с пробегом на момент считывания.\n2. Попросите сравнить фактическое давление наддува с заданным под нагрузкой.\n3. Уточните, проверена ли герметичность системы впуска.\n4. Попросите письменно обосновать необходимость замены турбокомпрессора.",
  },
  kk: {
    preview: "Турбинаны ауыстыруға келісер алдында СТО-дан нені сұрау керегін қарастырдым.",
    body: "Бір смета бойынша тарту күшінің жоғалу себебі анықталмаған.\n\n1. Оқылған кездегі жүрісі көрсетілген қате кодтарының басылған нұсқасын сұраңыз.\n2. Жүктеме кезіндегі нақты үрлеу қысымын белгіленген мәнмен салыстыруды сұраңыз.\n3. Сору жүйесінің герметикалығы тексерілгенін нақтылаңыз.\n4. Турбокомпрессорды ауыстыру қажеттігін жазбаша негіздеуді сұраңыз.",
  },
};

/** Expert workspace: the driver's approved text on the left, the conclusion with a driver's-eye preview on the right. */
export function ExpertDesk({ c, run, done }: { c: api.CaseView } & Save) {
  const { t } = useT();
  const notify = useToast();
  const [preview, setPreview] = useState("");
  const [body, setBody] = useState("");
  const [price, setPrice] = useState("0.01");
  const [view, setView] = useState<"before" | "after">("before");
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState("");
  const [exFile, setExFile] = useState<File>();
  const [exFileErr, setExFileErr] = useState("");
  const [exDrag, setExDrag] = useState(false);
  const exPicker = useRef<HTMLInputElement>(null);
  const exCamera = useRef<HTMLInputElement>(null);
  const exPreview = useObjectUrl(exFile);
  let zat = "";
  try {
    zat = api.zecToZat(price);
  } catch {
    zat = "";
  }
  const priceText = zat ? api.formatZec(zat) : "—";

  function pickExFile(files: FileList | null) {
    if (!files?.length) return;
    const f = files[0];
    const err =
      files.length > 1
        ? t("in.errMany")
        : !TYPES.includes(f.type)
          ? t("in.errType")
          : f.size > MAX
            ? t("in.errSize")
            : !f.size
              ? t("in.errEmpty")
              : "";
    setExFileErr(err);
    if (!err) setExFile(f);
  }

  function ask(e: React.FormEvent) {
    e.preventDefault();
    if (!preview.trim() || !body.trim()) return setError(t("ex.errBoth"));
    if (!zat) return setError(t("ex.zatBad"));
    setError("");
    setConfirm(true);
  }
  function send() {
    setConfirm(false);
    run(async () => {
      await api.createReview(c.caseId, { preview: preview.trim(), body: body.trim(), priceZat: zat });
      if (exFile) {
        await api.uploadReviewAttachment(c.caseId, exFile);
      }
      notify(t("ok.review"));
      done(await api.getCase("expert", c.caseId));
    });
  }

  return (
    <div className="columns">
      <section className="panel stack">
        <dl className="facts">
          <div>
            <dt>{t("ex.car")}</dt>
            <dd>{car(c)}</dd>
          </div>
          <div>
            <dt>{t("in.lang")}</dt>
            <dd>{c.language === "kk" ? "Қазақша" : "Русский"}</dd>
          </div>
        </dl>
        <h3>{t("ex.summary")}</h3>
        <p className="prose quote">{c.approvedSummary}</p>
        {c.sharedHistory && (
          <div className="stack ex-shared-history">
            <h3>{t("hist.expertTitle")}</h3>
            <HistoryTimeline history={c.sharedHistory} role="expert" compact />
          </div>
        )}
        <p className="hint">
          <Lock /> {t("ex.private")}
        </p>
      </section>

      <form className="panel stack" onSubmit={ask} noValidate>
        <div className="row between">
          <h3>{t("ex.title")}</h3>
          <button
            type="button"
            className="link"
            onClick={() => {
              const s = exampleReview[c.language];
              setPreview(s.preview);
              setBody(s.body);
            }}
          >
            {t("ex.sample")}
          </button>
        </div>
        <div className="field">
          <label htmlFor="ex-preview">{t("ex.preview")}</label>
          <textarea id="ex-preview" rows={3} value={preview} onChange={(e) => setPreview(e.target.value)} placeholder={t("ex.previewPh")} />
          <Dictation field="ex-preview" language={c.language} value={preview} onText={setPreview} />
        </div>
        <div className="field">
          <label htmlFor="ex-body">{t("ex.body")}</label>
          <textarea id="ex-body" rows={8} value={body} onChange={(e) => setBody(e.target.value)} placeholder={t("ex.bodyPh")} />
          <Dictation field="ex-body" language={c.language} value={body} paragraph onText={setBody} />
          <small className="hint">{t("ex.bodyHint")}</small>
        </div>
        <div className="field">
          <label>{t("ex.attachLabel")}</label>
          <input
            ref={exPicker}
            type="file"
            hidden
            accept="image/jpeg,image/png,application/pdf"
            onChange={(e) => {
              pickExFile(e.target.files);
              e.target.value = "";
            }}
          />
          <input
            ref={exCamera}
            type="file"
            hidden
            accept="image/jpeg,image/png"
            capture="environment"
            onChange={(e) => {
              pickExFile(e.target.files);
              e.target.value = "";
            }}
          />
          {exFile ? (
            <div className="file">
              {exPreview ? (
                <img src={exPreview} alt="" />
              ) : (
                <span className="file-icon">
                  <FileText />
                </span>
              )}
              <div>
                <b>{exFile.name}</b>
                <small>
                  {exFile.type === "application/pdf"
                    ? t("in.pdf")
                    : exFile.type.replace("image/", "").toUpperCase()}{" "}
                  · {kib(exFile.size)}
                </small>
              </div>
              <div className="row">
                <button type="button" className="secondary small" onClick={() => exPicker.current?.click()}>
                  {t("in.replace")}
                </button>
                <button type="button" className="icon" aria-label={t("in.remove")} onClick={() => setExFile(undefined)}>
                  <X />
                </button>
              </div>
            </div>
          ) : (
            <div
              className="drop ex-drop"
              data-drag={exDrag || undefined}
              onDragOver={(e) => {
                e.preventDefault();
                setExDrag(true);
              }}
              onDragLeave={() => setExDrag(false)}
              onDrop={(e) => {
                e.preventDefault();
                setExDrag(false);
                pickExFile(e.dataTransfer.files);
              }}
            >
              <Upload aria-hidden="true" />
              <b>{t("ex.attachDrop")}</b>
              <small>{t("ex.attachHint")}</small>
              <div className="row flow center">
                <button type="button" className="secondary small" onClick={() => exPicker.current?.click()}>
                  {t("in.choose")}
                </button>
                <button type="button" className="secondary small" onClick={() => exCamera.current?.click()}>
                  <Camera /> {t("in.photo")}
                </button>
              </div>
            </div>
          )}
          {exFileErr && (
            <p className="error" role="alert">
              <CircleAlert /> {exFileErr}
            </p>
          )}
        </div>
        <div className="field">
          <label htmlFor="ex-price">{t("ex.price")}</label>
          <input id="ex-price" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} aria-invalid={!zat} />
          <small className={zat ? "hint num" : "error"}>
            {zat ? t("ex.zat", { zat: BigInt(zat).toLocaleString("ru-RU").replace(/[  ]/g, " ") }) : t("ex.zatBad")}
          </small>
        </div>

        <div className="driver-view">
          <div className="row between">
            <h4>{t("ex.see")}</h4>
            <div className="segmented small" role="tablist">
              {(["before", "after"] as const).map((k) => (
                <button type="button" key={k} role="tab" aria-selected={view === k} onClick={() => setView(k)}>
                  {t(`ex.${k}`)}
                </button>
              ))}
            </div>
          </div>
          <div className="phone-frame" key={view}>
            <b>{view === "before" ? t("pay.preview") : t("rep.title")}</b>
            <p>{preview || <em>{t("ex.empty")}</em>}</p>
            {view === "before" ? (
              <>
                <p className="locked" aria-hidden="true">
                  {body.slice(0, 140) || "••••••••••••••••••••••••"}
                </p>
                <span className="lockline">
                  <Lock /> {exFile ? t("pay.attachLocked") : t("pay.lockedHint")}
                </span>
                <span className="price-chip">{t("pay.get", { price: priceText })}</span>
              </>
            ) : (
              <>
                <p className="prose">{body || <em>{t("ex.empty")}</em>}</p>
                {exPreview && (
                  <img
                    className="ex-phone-photo"
                    src={exPreview}
                    alt={exFile?.name || ""}
                  />
                )}
              </>
            )}
          </div>
        </div>

        {error && (
          <p className="error" role="alert">
            <CircleAlert /> {error}
          </p>
        )}
        <button className="primary">
          {t("ex.submit")} <Send />
        </button>
      </form>

      <Modal open={confirm} onClose={() => setConfirm(false)} title={t("ex.confirmTitle")}>
        <p>{t("ex.confirmText", { price: priceText })}</p>
        <div className="row actions">
          <button className="ghost" onClick={() => setConfirm(false)}>
            {t("ex.cancel")}
          </button>
          <button className="primary" onClick={send}>
            <Lock /> {t("ex.confirm")}
          </button>
        </div>
      </Modal>
    </div>
  );
}

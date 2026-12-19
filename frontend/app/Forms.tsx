"use client";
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
  Lock,
  Send,
  ShieldCheck,
  Upload,
  X,
} from "lucide-react";
import * as api from "../lib/client";
import { useT, type Key } from "../lib/i18n";
import { findContacts, redact } from "../lib/privacy";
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
}: { example: boolean; draft?: api.CaseView } & Save) {
  const { t, tIn, lang } = useT();
  const notify = useToast();
  const [created, setCreated] = useState(draft);
  const [step, setStep] = useState(draft ? 3 : 1);
  const [v, setV] = useState({
    make: draft?.vehicle.make ?? (example ? "BMW" : ""),
    model: draft?.vehicle.model ?? (example ? "320i" : ""),
    year: String(draft?.vehicle.year ?? (example ? 2015 : "")),
    language: draft?.language ?? ("ru" as "ru" | "kk"),
    description: draft?.description ?? (example ? sample : ""),
  });
  // Kazakh interface: suggest a Kazakh request; the user can still switch.
  useEffect(() => {
    if (!draft && lang === "kk")
      setV((x) => ({ ...x, language: "kk", description: example ? sampleKk : x.description }));
  }, [lang, draft, example]);
  const [errors, setErrors] = useState<Partial<Record<"make" | "model" | "year" | "description", string>>>({});
  const [file, setFile] = useState<File>();
  const [fileError, setFileError] = useState("");
  const [drag, setDrag] = useState(false);
  const [stage, setStage] = useState(0);
  const picker = useRef<HTMLInputElement>(null);
  const camera = useRef<HTMLInputElement>(null);
  const text = useRef<HTMLTextAreaElement>(null);
  const preview = useObjectUrl(file);
  const locked = !!created;
  const set = (k: "make" | "model" | "year" | "description") => (e: { target: { value: string } }) => {
    setV((x) => ({ ...x, [k]: e.target.value }));
    setErrors((x) => ({ ...x, [k]: undefined }));
  };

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
  function toggle(key: (typeof SYMPTOMS)[number]) {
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
        setStage(2);
        const analysis = await api.analyze(c.caseId, file);
        notify(t("ok.analysed"));
        done({ ...c, analysis });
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
              </Field>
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

export function Approval({ c, run, done }: { c: api.CaseView } & Save) {
  const { t, tIn, money } = useT();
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
  const area = useRef<HTMLTextAreaElement>(null);
  const contacts = useMemo(() => findContacts(text), [text]);
  const known = a.estimateItems.filter((i) => i.amountKzt != null);
  const total = known.reduce((s, i) => s + (i.amountKzt ?? 0), 0);
  const unreadable = a.warnings.includes("DOCUMENT_UNREADABLE");
  const status = unreadable ? "unreadable" : a.missing.length ? "clarify" : "done";

  function send() {
    if (contacts.length && !kept) {
      setAsked(true);
      setTab("text");
      return;
    }
    run(async () => {
      const next = await api.submitCase(c.caseId, text.trim());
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
      }),
    );
    setAsked(false);
    notify(t("ok.hidden"));
  }
  function review() {
    const first = contacts[0];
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
                <li key={i} style={{ "--i": i } as React.CSSProperties} data-unknown={it.amountKzt == null || undefined}>
                  <span>{it.name}</span>
                  <strong className="num">{it.amountKzt == null ? t("an.noPrice") : money(it.amountKzt)}</strong>
                  <small>{t("an.source", { s: it.source })}</small>
                </li>
              ))}
            </ul>
          ) : (
            <p className="hint">{t("an.noItems")}</p>
          )}
        </section>

        <div className="stack" data-pane="side">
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
            <p className="hint">
              <Lock /> {t("an.editorHint")}
            </p>

            {asked && contacts.length > 0 && (
              <div className="privacy" role="alert">
                <h4>
                  <ShieldCheck /> {t("pv.title")}
                </h4>
                <p>{t("pv.text")}</p>
                <ul>
                  {contacts.map((x, i) => (
                    <li key={i}>
                      <span>{x.kind === "phone" ? t("pv.phone") : t("pv.email")}</span>
                      <code>{x.masked}</code>
                    </li>
                  ))}
                </ul>
                <div className="row flow">
                  <button className="primary small" onClick={hide}>{t("pv.hide")}</button>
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
            <button className="primary" disabled={!text.trim()} onClick={send}>
              {t("an.send")} <Send />
            </button>
          </section>
        </div>
      </div>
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
  let zat = "";
  try {
    zat = api.zecToZat(price);
  } catch {
    zat = "";
  }
  const priceText = zat ? api.formatZec(zat) : "—";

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
        <p className="hint">
          <Lock /> {t("ex.private")}
        </p>
      </section>

      <form className="panel stack" onSubmit={ask} noValidate>
        <div className="row between">
          <h3>{t("ex.title")}</h3>
          {api.MOCK && (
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
          )}
        </div>
        <div className="field">
          <label htmlFor="ex-preview">{t("ex.preview")}</label>
          <textarea id="ex-preview" rows={3} value={preview} onChange={(e) => setPreview(e.target.value)} placeholder={t("ex.previewPh")} />
        </div>
        <div className="field">
          <label htmlFor="ex-body">{t("ex.body")}</label>
          <textarea id="ex-body" rows={8} value={body} onChange={(e) => setBody(e.target.value)} placeholder={t("ex.bodyPh")} />
          <small className="hint">{t("ex.bodyHint")}</small>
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
                  <Lock /> {t("pay.lockedHint")}
                </span>
                <span className="price-chip">{t("pay.get", { price: priceText })}</span>
              </>
            ) : (
              <p className="prose">{body || <em>{t("ex.empty")}</em>}</p>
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

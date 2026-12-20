"use client";
import { useEffect, useState } from "react";
import {
  ArrowRight,
  Bot,
  CarFront,
  ChevronDown,
  CircleCheck,
  FileUp,
  Menu,
  ScanSearch,
  UserCheck,
  Wrench,
  X,
} from "lucide-react";
import Studio, { glide } from "./studio/Studio";
import DiagnosticStage from "./studio/DiagnosticStage";
import { PART_MAP, type PartId } from "./studio/parts";
import { Intake } from "./Forms";
import type * as api from "../lib/client";
import { LANGS, useT } from "../lib/i18n";
import { Logo, ZcashMark } from "./ui";

type Actions = {
  home: () => void;
  how: () => void;
  list: () => void;
  switchRole: () => void;
  expert: boolean;
  start: () => void;
  example: () => void;
};
type Save = {
  run: (task: () => Promise<void>) => void;
  done: (c: api.CaseView) => void;
};

function LangSwitch() {
  const { lang, setLang, t } = useT();
  return (
    <div className="segmented small" role="group" aria-label={t("lang.label")}>
      {LANGS.map((l) => (
        <button key={l.id} type="button" aria-pressed={lang === l.id} title={l.name} onClick={() => setLang(l.id)}>
          {l.short}
        </button>
      ))}
    </div>
  );
}

function RoleSwitch({ expert, switchRole }: Pick<Actions, "expert" | "switchRole">) {
  const { t } = useT();
  return (
    <div className="segmented small" role="group" aria-label={t("role.label")}>
      <button type="button" aria-pressed={!expert} onClick={() => expert && switchRole()}>
        <CarFront /> {t("role.owner")}
      </button>
      <button type="button" aria-pressed={expert} onClick={() => !expert && switchRole()}>
        <Wrench /> {t("role.expert")}
      </button>
    </div>
  );
}

export function Header({ home, how, list, switchRole, expert, start, screen }: Actions & { screen: string }) {
  const { t } = useT();
  const [open, set] = useState(false);
  const [compact, setCompact] = useState(false);
  useEffect(() => {
    const on = () => setCompact(window.scrollY > 24);
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);
  useEffect(() => {
    if (!open) return;
    const close = (e: KeyboardEvent) => e.key === "Escape" && set(false);
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [open]);
  const current = (s: string) => (screen === s ? "page" : undefined);
  return (
    <header className="site-header" data-compact={compact || undefined}>
      <div className="wrap bar">
        <button className="brand-btn" onClick={home} aria-label="AutoBrief">
          <Logo />
        </button>
        <nav id="site-nav" aria-label={t("nav.main")} data-open={open || undefined} onClick={() => set(false)}>
          <button onClick={home} aria-current={current("home")}>{t("nav.home")}</button>
          <button onClick={how}>{t("nav.how")}</button>
          <button onClick={list} aria-current={current("list")}>{expert ? t("nav.assigned") : t("nav.cases")}</button>
          <div className="nav-tools" onClick={(e) => e.stopPropagation()}>
            <LangSwitch />
            <RoleSwitch expert={expert} switchRole={() => { set(false); switchRole(); }} />
          </div>
        </nav>
        {/* The hero already has the main action; the header CTA appears on inner pages only. */}
        {screen !== "home" && !expert && screen !== "new" && (
          <button className="primary small header-cta" onClick={start}>
            {t("nav.new")}
          </button>
        )}
        <button
          className="icon menu"
          onClick={() => set(!open)}
          aria-label={open ? t("nav.close") : t("nav.menu")}
          aria-expanded={open}
          aria-controls="site-nav"
        >
          {open ? <X /> : <Menu />}
        </button>
      </div>
    </header>
  );
}

const STEPS = [
  { icon: FileUp, t: "how.s1.t", d: "how.s1.d", mini: "how.m2" },
  { icon: ScanSearch, t: "how.s2.t", d: "how.s2.d", mini: "how.m2" },
  { icon: UserCheck, t: "how.s3.t", d: "how.s3.d", mini: "how.m3" },
  { icon: CircleCheck, t: "how.s4.t", d: "how.s4.d", mini: "how.m4" },
] as const;

function How() {
  const { t } = useT();
  return (
    <section id="how" tabIndex={-1} className="wrap how" aria-labelledby="how-title">
      <h2 id="how-title">{t("how.title")}</h2>
      <p className="lead">{t("how.lead")}</p>
      <ol className="timeline">
        {STEPS.map((s, i) => (
          <li key={s.t} style={{ "--i": i } as React.CSSProperties}>
            <span className="step-no num">{String(i + 1).padStart(2, "0")}</span>
            <span className="step-icon" aria-hidden="true">
              <s.icon />
            </span>
            <h3>{t(s.t)}</h3>
            <p>{t(s.d)}</p>
            <div className="mini" aria-hidden="true">
              {i === 0 && (
                <span className="mini-file">
                  <FileUp /> smeta.pdf <small>1.2 MiB</small>
                </span>
              )}
              {i === 1 && (
                <span className="mini-row">
                  <Bot /> {t(s.mini)}
                </span>
              )}
              {i === 2 && <span className="mini-pill">{t(s.mini)}</span>}
              {i === 3 && (
                <span className="mini-pill gold">
                  <ZcashMark size={16} /> {t(s.mini)}
                </span>
              )}
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

const ROWS = [
  { id: "r1", name: "story.item", price: 650000 },
  { id: "r2", name: "demo.r2", price: 15000 },
  { id: "r3", name: "demo.r3", price: 45000 },
] as const;
type Row = (typeof ROWS)[number]["id"] | "total";

function Demo({ example }: { example: () => void }) {
  const { t, money } = useT();
  const [row, setRow] = useState<Row>("r1");
  const total = ROWS.reduce((s, r) => s + r.price, 0);
  const pick = ROWS.find((r) => r.id === row);
  const name = pick ? t(pick.name) : t("demo.total");
  const price = pick ? pick.price : total;
  return (
    <section id="demo" className="wrap demo" aria-labelledby="demo-title">
      <div className="row between flow">
        <h2 id="demo-title">{t("demo.title")}</h2>
        <span className="tag">{t("demo.badge")}</span>
      </div>
      <p className="lead">{t("demo.lead")}</p>
      <div className="demo-grid">
        <div className="sheet-doc" role="listbox" aria-label={t("demo.doc")}>
          <div className="sheet-head">
            <b>{t("demo.doc")}</b>
            <small className="num">№ 0417</small>
          </div>
          <div className="sheet-cols" aria-hidden="true">
            <span>{t("demo.colName")}</span>
            <span>{t("demo.colPrice")}</span>
          </div>
          {ROWS.map((r) => (
            <button key={r.id} role="option" aria-selected={row === r.id} className="sheet-row" onClick={() => setRow(r.id)}>
              <span>{t(r.name)}</span>
              <span className="num">{money(r.price)}</span>
            </button>
          ))}
          <button role="option" aria-selected={row === "total"} className="sheet-row total" onClick={() => setRow("total")}>
            <span>{t("demo.total")}</span>
            <span className="num">{money(total)}</span>
          </button>
        </div>
        <div className="panel demo-panel" key={row} aria-live="polite">
          <h3>{name}</h3>
          <dl className="facts">
            <div>
              <dt>{t("demo.price")}</dt>
              <dd className="num">{money(price)}</dd>
            </div>
            <div>
              <dt>{t("demo.source")}</dt>
              <dd>{t("demo.sourceVal")}</dd>
            </div>
          </dl>
          <h4>{t("demo.need")}</h4>
          <p>{t(`demo.${row}.need`)}</p>
          <h4>{t("demo.ask")}</h4>
          <p className="ask">{t(`demo.${row}.ask`)}</p>
          <button className="link" onClick={example}>
            {t("story.open")} <ArrowRight />
          </button>
        </div>
      </div>
    </section>
  );
}

export function Home({ example, run, done }: Actions & Save) {
  const { t, lang } = useT();
  const [zoneDraft, setZoneDraft] = useState<string>();
  const [liveDesc, setLiveDesc] = useState("");
  const pickPart = (id: PartId) => {
    const snippet = PART_MAP[id].symptomDraft[lang === "kk" ? "kk" : "ru"];
    setZoneDraft((prev) => {
      const base = (liveDesc || prev || "").trim();
      if (base.includes(snippet)) return base;
      return base ? `${base} ${snippet}` : snippet;
    });
  };
  return (
    <>
      <Studio example={example} onSelectZone={(text) => setZoneDraft(text)} />
      <How />
      <Demo example={example} />
      <section id="check" className="wrap check" aria-labelledby="check-title">
        <h2 id="check-title">{t("check.title")}</h2>
        <p className="lead">{t("check.lead")}</p>
        <div className="check-split">
          <Intake
            example={false}
            presetText={zoneDraft}
            onDescriptionChange={setLiveDesc}
            run={run}
            done={done}
          />
          <DiagnosticStage text={liveDesc} variant="split" onPickPart={pickPart} />
        </div>
      </section>
      <section id="after-story" tabIndex={-1} className="wrap after" aria-labelledby="faq-title">
        <h2 id="faq-title">{t("faq.title")}</h2>
        <div className="faq">
          {([1, 2, 3, 4] as const).map((n) => (
            <details key={n}>
              <summary>
                {t(`faq.q${n}`)}
                <ChevronDown />
              </summary>
              <p>{t(`faq.a${n}`)}</p>
            </details>
          ))}
        </div>
      </section>
    </>
  );
}

export const scrollToId = (id: string) => {
  const el = document.getElementById(id);
  if (el) glide(el);
};

"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, CarFront, Clock3, House, ListChecks, Plus, Wrench } from "lucide-react";
import { Home, Header, scrollToId } from "./Home";
import { Intake, Approval, ExpertDesk, car } from "./Forms";
import { VehicleProvider } from "./studio/Vehicle";
import DiagnosticStage from "./studio/DiagnosticStage";
import { PART_MAP, type PartId } from "./studio/parts";
import Payment from "./Payment";
import Dashboard from "./Dashboard";
import SupportChat from "./SupportChat";
import * as api from "../lib/client";
import { I18n, useT } from "../lib/i18n";
import { useNear } from "./near";
import { StatusBadge, Toasts, useToast } from "./ui";

type Screen = "home" | "new" | "example" | "list" | "detail";

export default function Page() {
  return (
    <I18n>
      <VehicleProvider><App /></VehicleProvider>
    </I18n>
  );
}

/** Turns a failed action into an error toast in the interface language. */
function ErrorToast({ error, clear }: { error: string; clear: () => void }) {
  const notify = useToast();
  const { tErr } = useT();
  useEffect(() => {
    if (!error) return;
    notify(tErr(error), "err");
    clear();
  }, [error, notify, tErr, clear]);
  return null;
}

function App() {
  const { t, lang } = useT();
  const [screen, setScreen] = useState<Screen>("home");
  const [role, setRole] = useState<api.Role>("owner");
  const [items, setItems] = useState<api.CaseView[]>([]);
  const [c, setCase] = useState<api.CaseView>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [listError, setListError] = useState("");
  const [intakeDesc, setIntakeDesc] = useState("");
  const [intakePreset, setIntakePreset] = useState<string>();
  const expert = role === "expert";
  const locked = useRef(false);
  useNear();
  const go = useCallback((next: Screen) => {
    setScreen(next);
    window.scrollTo(0, 0);
  }, []);
  const done = useCallback(
    (item: api.CaseView) => {
      setCase(item);
      go("detail");
    },
    [go],
  );
  const clearError = useCallback(() => setError(""), []);
  async function run(task: () => Promise<void>) {
    if (locked.current) return;
    locked.current = true;
    // Spinner on the control that started the action; the rest of the page keeps focus and input.
    const active = document.activeElement as HTMLElement | null;
    const trigger = active?.closest("button") ?? active?.closest("form")?.querySelector<HTMLElement>(".primary");
    trigger?.setAttribute("data-busy", "");
    trigger?.setAttribute("aria-busy", "true");
    setBusy(true);
    try {
      await task();
    } catch (e) {
      setError((e as Error).message || "Не удалось выполнить действие");
    } finally {
      trigger?.removeAttribute("data-busy");
      trigger?.removeAttribute("aria-busy");
      locked.current = false;
      setBusy(false);
    }
  }
  function list(next: api.Role) {
    setRole(next);
    setItems([]);
    setCase(undefined);
    setListError("");
    go("list");
    run(async () => {
      try {
        setItems(await api.listCases(next));
      } catch (e) {
        setListError((e as Error).message);
        throw e;
      }
    });
  }
  const actions = {
    expert,
    home: () => go("home"),
    how: () => {
      if (screen === "home") return scrollToId("how");
      go("home");
      setTimeout(() => scrollToId("how"), 60);
    },
    start: () => {
      setRole("owner");
      setIntakeDesc("");
      setIntakePreset(undefined);
      go("new");
    },
    example: () => {
      setRole("owner");
      setIntakePreset(undefined);
      go("example");
    },
    list: () => list(role),
    switchRole: () => list(expert ? "owner" : "expert"),
  };
  const open = (item: api.CaseView) => run(async () => done(await api.getCase(role, item.caseId)));
  const step =
    screen !== "detail" || !c
      ? 0
      : c.state === "DRAFT"
        ? Number(!!c.analysis)
        : c.state === "SUBMITTED"
          ? 2
          : c.state === "UNLOCKED"
            ? 4
            : 3;
  const title =
    screen === "list"
      ? expert
        ? t("nav.assigned")
        : t("nav.cases")
      : screen === "new"
        ? t("work.title.new")
        : screen === "example"
          ? t("work.title.example")
          : c?.state === "DRAFT"
            ? t("work.title.check")
            : c
              ? car(c)
              : "";
  const view = screen + (c ? c.state + Number(!!c.analysis) : "");
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (screen !== "home") heading.current?.focus({ preventScroll: true });
  }, [view, screen]);
  useEffect(() => {
    document.title = (title || t("hero.title1")) + " · AutoBrief";
  }, [title, t]);

  return (
    <Toasts busy={busy}>
      <ErrorToast error={error} clear={clearError} />
      <div className={screen === "home" ? "landing" : "work"}>
        <Header {...actions} screen={screen} />
        {screen === "home" ? (
          <main>
            <Home {...actions} run={run} done={done} />
          </main>
        ) : (
          <main className="desk wrap">
            <div className="row between">
              <button className="ghost small" onClick={screen === "detail" ? actions.list : actions.home}>
                <ArrowLeft />
                {screen === "detail" ? t("work.back") : t("nav.home")}
              </button>
              <span className="tag">
                {expert ? t("role.expert") : t("role.owner")}
              </span>
            </div>
            <div className="row title flow">
              <h1 ref={heading} tabIndex={-1}>
                {title}
              </h1>
              {screen === "detail" && c && c.state !== "DRAFT" && <StatusBadge state={c.state} />}
            </div>
            {!expert && screen !== "list" && (
              <ol className="progress" aria-label={t("work.steps")}>
                {(["step.estimate", "step.check", "step.expert", "step.pay", "step.report"] as const).map((k, index) => (
                  <li key={k} aria-current={index === step ? "step" : undefined} data-done={index < step || undefined} className={index <= step ? "active" : ""}>
                    <span>{t(k)}</span>
                  </li>
                ))}
              </ol>
            )}
            <div className="view" key={view}>
              {screen === "list" && (
                <Dashboard key={role} role={role} items={items} busy={busy} error={listError} open={open} start={actions.start} reload={actions.list} />
              )}
              {(screen === "new" || screen === "example") && (
                <div className="intake-backdrop-layout">
                  <div className="intake-backdrop-bg">
                    <DiagnosticStage
                      text={intakeDesc}
                      variant="backdrop"
                      onPickPart={(id: PartId) => {
                        const snippet = PART_MAP[id].symptomDraft[lang === "kk" ? "kk" : "ru"];
                        setIntakePreset((prev) => {
                          const base = (intakeDesc || prev || "").trim();
                          if (base.includes(snippet)) return base;
                          return base ? `${base} ${snippet}` : snippet;
                        });
                      }}
                    />
                  </div>
                  <div className="intake-backdrop-fg">
                    <Intake
                      key={screen}
                      example={screen === "example"}
                      presetText={intakePreset}
                      onDescriptionChange={setIntakeDesc}
                      run={run}
                      done={done}
                    />
                  </div>
                </div>
              )}
              {screen === "detail" &&
                c &&
                (c.state === "DRAFT" ? (
                  c.analysis ? (
                    <Approval c={c} run={run} done={done} />
                  ) : (
                    <Intake draft={c} example={false} run={run} done={done} />
                  )
                ) : c.state === "SUBMITTED" && expert ? (
                  <ExpertDesk c={c} run={run} done={done} />
                ) : c.state === "UNLOCKED" ? (
                  <Payment c={c} role={role} run={run} done={done} />
                ) : (
                  <div className="columns">
                    <section className="panel stack">
                      <h3>{t("ex.summary")}</h3>
                      <p className="prose quote">{c.approvedSummary}</p>
                    </section>
                    {c.state === "SUBMITTED" ? (
                      <div className="panel stack waiting">
                        <Clock3 className="tile" />
                        <h3>{t("ex.waiting")}</h3>
                        <p>{t("ex.waitingText")}</p>
                        <button className="secondary" onClick={() => open(c)}>
                          {t("ex.check")}
                        </button>
                        {api.MOCK && (
                          <button className="link" onClick={actions.switchRole}>
                            {t("dash.switchExpert")} <ArrowRight />
                          </button>
                        )}
                      </div>
                    ) : (
                      <Payment c={c} role={role} run={run} done={done} />
                    )}
                  </div>
                ))}
            </div>
          </main>
        )}
        <SupportChat role={role} screen={screen} />
        {screen !== "home" && (
          <nav className="bottom-nav" aria-label={t("nav.main")}>
            <button onClick={actions.home}>
              <House />
              <span>{t("nav.home")}</span>
            </button>
            <button onClick={actions.list} aria-current={screen === "list" ? "page" : undefined}>
              <ListChecks />
              <span>{expert ? t("nav.assigned") : t("nav.cases")}</span>
            </button>
            <button onClick={actions.start} aria-current={screen === "new" ? "page" : undefined}>
              <Plus />
              <span>{t("nav.new")}</span>
            </button>
            <button onClick={actions.switchRole}>
              {expert ? <CarFront /> : <Wrench />}
              <span>{expert ? t("role.owner") : t("role.expert")}</span>
            </button>
          </nav>
        )}
      </div>
    </Toasts>
  );
}

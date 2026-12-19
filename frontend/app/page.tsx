"use client";
import { useState, useCallback, useEffect, useRef } from "react";
import {
  ArrowLeft,
  ArrowRight,
  FolderOpen,
  Clock3,
  Plus,
  LoaderCircle,
} from "lucide-react";
import { Home, Header } from "./Home";
import { Intake, Approval, ExpertForm, car } from "./Forms";
import Payment from "./Payment";
import * as api from "../lib/client";
import { useNear } from "./near";
const states = {
  DRAFT: "Черновик",
  SUBMITTED: "У механика",
  REVIEW_READY: "Ответ готов",
  PAYMENT_PENDING: "Ожидает оплаты",
  UNLOCKED: "Заключение открыто",
};
type Screen = "home" | "new" | "example" | "list" | "detail";
export default function Page() {
  const [screen, setScreen] = useState<Screen>("home");
  const [role, setRole] = useState<api.Role>("owner");
  const [items, setItems] = useState<api.CaseView[]>([]);
  const [c, setCase] = useState<api.CaseView>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const expert = role === "expert";
  const locked = useRef(false);
  useNear();
  function go(next: Screen) {
    setScreen(next);
    setError("");
    window.scrollTo(0, 0);
  }
  const done = useCallback((item: api.CaseView) => {
    setCase(item);
    go("detail");
  }, []);
  async function run(task: () => Promise<void>) {
    if (locked.current) return;
    locked.current = true;
    // Spinner on the control that started the action; the rest of the page keeps focus and input.
    const active = document.activeElement as HTMLElement | null;
    const trigger =
      active?.closest("button") ??
      active?.closest("form")?.querySelector<HTMLElement>(".primary");
    trigger?.setAttribute("data-busy", "");
    trigger?.setAttribute("aria-busy", "true");
    setBusy(true);
    setError("");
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
    go("list");
    run(async () => setItems(await api.listCases(next)));
  }
  const actions = {
    expert,
    home: () => {
      setRole("owner");
      go("home");
    },
    start: () => {
      setRole("owner");
      go("new");
    },
    example: () => go("example"),
    list: () => list(role),
    switchRole: () => list(expert ? "owner" : "expert"),
  };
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
        ? "Назначенные заявки"
        : "Мои заявки"
      : screen === "new"
        ? "Новая заявка"
        : screen === "example"
          ? "Пример заявки"
          : c?.state === "DRAFT"
            ? "Проверьте заявку"
            : c
              ? car(c)
              : "";
  const view = screen + (c ? c.state + Number(!!c.analysis) : "");
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (screen !== "home") heading.current?.focus({ preventScroll: true });
  }, [view, screen]);
  useEffect(() => {
    document.title = (title || "Второе мнение до ремонта") + " · AutoBrief";
  }, [title]);
  return (
    <div className={screen === "home" ? "landing" : "work"}>
      <>
        <Header {...actions} />
        {screen === "home" ? (
          <main>
            <Home {...actions} run={run} done={done} />
          </main>
        ) : (
          <main className="desk">
            <div className="row">
              <button
                onClick={screen === "detail" ? actions.list : actions.home}
              >
                <ArrowLeft />
                {screen === "detail" ? "К заявкам" : "Главная"}
              </button>
              <span className="mode">
                {expert ? "Эксперт" : "Водитель"} · {api.MOCK ? "Демо" : "API"}
              </span>
            </div>
            <div className="row title">
              <h2 ref={heading} tabIndex={-1}>
                {title}
              </h2>
              {screen === "list" && !expert && (
                <button className="secondary" onClick={actions.start}>
                  <Plus /> Новая заявка
                </button>
              )}
            </div>
            {!expert && screen !== "list" && (
              <ol className="progress" aria-label="Этапы заявки">
                {["Смета", "Проверка", "Эксперт", "Оплата", "Отчёт"].map(
                  (label, index) => (
                    <li
                      key={label}
                      aria-current={index === step ? "step" : undefined}
                      className={index <= step ? "active" : ""}
                    >
                      {label}
                    </li>
                  ),
                )}
              </ol>
            )}
            <div className="view" key={view}>
            {screen === "list" && busy && (
              <div className="skeleton" role="status" aria-label="Загружаем заявки">
                <i />
                <i />
                <i />
              </div>
            )}
            {screen === "list" &&
              !busy &&
              (error ? (
                <button className="secondary" onClick={actions.list}>
                  Повторить загрузку
                </button>
              ) : items.length ? (
                items.map((item) => (
                  <button
                    className="panel row entry"
                    key={item.caseId}
                    onClick={() =>
                      run(async () =>
                        done(await api.getCase(role, item.caseId)),
                      )
                    }
                  >
                    <strong>{car(item)}</strong>
                    <span>{states[item.state]}</span>
                    <ArrowRight />
                  </button>
                ))
              ) : (
                <div className="panel empty">
                  <FolderOpen className="tile" />
                  <h3>
                    {expert
                      ? "Назначенных заявок пока нет"
                      : "Здесь появятся ваши заявки"}
                  </h3>
                  <p className="hint">
                    {expert
                      ? "Новые заявки появятся после отправки водителем."
                      : "Добавьте описание проблемы и смету для проверки."}
                  </p>
                  <button
                    className="secondary"
                    onClick={expert ? actions.list : actions.start}
                  >
                    {expert ? "Обновить" : "Создать заявку"}
                  </button>
                </div>
              ))}
            {(screen === "new" || screen === "example") && (
              <Intake
                key={screen}
                example={screen === "example"}
                run={run}
                done={done}
              />
            )}
            {screen === "detail" &&
              c &&
              (c.state === "DRAFT" ? (
                c.analysis ? (
                  <Approval c={c} run={run} done={done} />
                ) : (
                  <Intake draft={c} example={false} run={run} done={done} />
                )
              ) : (
                <div className="columns">
                  <section className="panel stack">
                    <h3>Заявка водителя</h3>
                    <p className="prose">{c.approvedSummary}</p>
                  </section>
                  {c.state === "SUBMITTED" ? (
                    expert ? (
                      <ExpertForm c={c} run={run} done={done} />
                    ) : (
                      <div className="panel stack">
                        <Clock3 className="tile" />
                        <h3>Механик получил заявку</h3>
                        <p>
                          Когда ответ будет готов, здесь появится краткое
                          описание и стоимость консультации.
                        </p>
                        <button
                          className="secondary"
                          onClick={() =>
                            run(async () =>
                              done(await api.getCase(role, c.caseId)),
                            )
                          }
                        >
                          Проверить ответ
                        </button>
                        {api.MOCK && (
                          <button onClick={actions.switchRole}>
                            Перейти к роли эксперта <ArrowRight />
                          </button>
                        )}
                      </div>
                    )
                  ) : (
                    <Payment c={c} role={role} run={run} done={done} />
                  )}
                </div>
              ))}
            </div>
          </main>
        )}
        <footer>
          <div className="wrap row">
            <b>AutoBrief</b>
            <span>
              {api.MOCK ? "Демо · симуляция AI и платежей" : "Режим API"}
            </span>
          </div>
        </footer>
      </>
      {busy && (
        <div className="toast" role="status">
          <LoaderCircle /> Обрабатываем запрос…
        </div>
      )}
      {error && (
        <div className="toast" role="alert">
          {error}
          <button onClick={() => setError("")}>Закрыть</button>
        </div>
      )}
    </div>
  );
}

"use client";
import { useEffect, useRef, useState } from "react";
import { ArrowRight, ArrowUpRight, Cpu, Disc3, Fan, Rotate3d, RotateCcw, ShieldCheck, UserCheck, Wind, X } from "lucide-react";
import Poster from "./Poster";
import { CHAPTERS, spanAt, type Span } from "./path";
import type { AnchorName } from "./car";
import type { FrameInfo, Studio as Engine } from "./engine";
import { useT } from "../../lib/i18n";

type ChapterName = keyof typeof CHAPTERS;

const QUESTIONS = [
  { key: "q1", anchor: "codes" },
  { key: "q2", anchor: "boost" },
  { key: "q3", anchor: "intake" },
] as const;

const MARKS: { key: ChapterName; anchor: AnchorName; n?: number }[] = [
  { key: "estimate", anchor: "turbo" },
  ...QUESTIONS.map((q, i) => ({ key: q.key, anchor: q.anchor, n: i + 1 })),
];

const SPOTS = [
  { id: "engine", icon: Cpu },
  { id: "turbo", icon: Fan },
  { id: "intake", icon: Wind },
  { id: "brakes", icon: Disc3 },
] as const;
type SpotId = (typeof SPOTS)[number]["id"];

const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

/** Scrolls slowly enough to play the story on the way down; any wheel or touch takes over. */
export function glide(to: HTMLElement) {
  const y0 = window.scrollY;
  const y1 = to.getBoundingClientRect().top + y0 - 24;
  const focus = () => to.querySelector<HTMLElement>("input, textarea")?.focus({ preventScroll: true });
  if (reducedMotion()) {
    window.scrollTo({ top: y1, behavior: "instant" });
    return focus();
  }
  const duration = Math.min(2400, Math.max(700, Math.abs(y1 - y0) * 0.45));
  const t0 = performance.now();
  let stopped = false;
  const stop = () => (stopped = true);
  const events = ["wheel", "touchstart", "keydown"] as const;
  for (const e of events) window.addEventListener(e, stop, { once: true, passive: true });
  const step = (now: number) => {
    if (stopped) return;
    const t = Math.min(1, (now - t0) / duration);
    window.scrollTo({ top: y0 + (y1 - y0) * easeInOut(t), behavior: "instant" });
    if (t < 1) return void requestAnimationFrame(step);
    for (const e of events) window.removeEventListener(e, stop);
    focus();
  };
  requestAnimationFrame(step);
}

function progressOf(el: HTMLElement) {
  const r = el.getBoundingClientRect();
  const span = r.height - window.innerHeight;
  return span > 0 ? Math.min(1, Math.max(0, -r.top / span)) : 0;
}

export default function Studio({ example }: { example: () => void }) {
  const { t, money } = useT();
  const root = useRef<HTMLElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const loader = useRef<HTMLDivElement>(null);
  const engineRef = useRef<Engine | undefined>(undefined);
  // The poster is only the fallback; while the model loads a progress ring holds its place.
  const [mode, setMode] = useState<"loading" | "poster" | "3d">("loading");
  const [orbit, setOrbit] = useState(false);
  const [spot, setSpot] = useState<SpotId | null>(null);
  const start = () => {
    const form = document.getElementById("check");
    if (form) glide(form);
  };

  useEffect(() => {
    const el = root.current;
    const st = stage.current;
    const cv = canvas.current;
    if (!el || !st || !cv) return;
    const reduced = reducedMotion();
    let engine: Engine | undefined;
    let disposed = false;
    let live = false;

    const chapters = [...st.querySelectorAll<HTMLElement>("[data-span]")].map(
      (node) => [node, CHAPTERS[node.dataset.span as ChapterName]] as const,
    );
    const marks = MARKS.map((m) => ({
      ...m,
      span: CHAPTERS[m.key],
      pin: st.querySelector<HTMLElement>(`[data-pin="${m.key}"]`)!,
      line: st.querySelector<SVGPathElement>(`[data-line="${m.key}"]`)!,
      label: st.querySelector<HTMLElement>(`[data-label="${m.key}"]`)!,
    }));
    const spots = SPOTS.map((s) => ({ id: s.id, node: st.querySelector<HTMLElement>(`[data-spot="${s.id}"]`)! }));

    // Reads first, then writes: one layout per frame.
    const paint = (p: number, info?: FrameInfo) => {
      if (info?.orbit) {
        for (const s of spots) {
          const a = info.anchors[s.id];
          s.node.toggleAttribute("data-hidden", !a.facing);
          s.node.style.transform = `translate3d(${a.x.toFixed(1)}px, ${a.y.toFixed(1)}px, 0)`;
        }
        return;
      }
      const sr = st.getBoundingClientRect();
      const narrow = sr.width / sr.height < 0.9;
      const rects = marks.map((m) => m.label.getBoundingClientRect());
      for (const [node, span] of chapters) {
        const v = spanAt(span, p);
        node.style.setProperty("--v", v.toFixed(3));
        node.toggleAttribute("data-on", v > 0.5);
      }
      marks.forEach((m, i) => {
        const a = info?.anchors[m.anchor];
        const v = a && a.facing ? spanAt(m.span, p) : 0;
        const line = v > 0.01 && !(narrow && m.n);
        m.pin.style.setProperty("--v", v.toFixed(3));
        m.line.style.opacity = line ? "1" : "0";
        if (!a || v <= 0.01) return;
        m.pin.style.transform = `translate3d(${a.x.toFixed(1)}px, ${a.y.toFixed(1)}px, 0)`;
        if (!line) return;
        const lr = rects[i];
        const x = narrow ? lr.right - sr.left - 24 : lr.right - sr.left + 14;
        const y = narrow ? lr.bottom - sr.top + 6 : lr.top - sr.top + Math.min(lr.height / 2, 26);
        const len = Math.hypot(x - a.x, y - a.y);
        m.line.setAttribute("d", `M${a.x.toFixed(1)} ${a.y.toFixed(1)}L${x.toFixed(1)} ${y.toFixed(1)}`);
        m.line.style.strokeDasharray = len.toFixed(1);
        m.line.style.strokeDashoffset = (len * (1 - Math.min(1, v * 1.5))).toFixed(1);
      });
    };

    const onScroll = () => {
      const p = progressOf(el);
      if (engine && live) engine.setProgress(p);
      else paint(p);
    };

    const fallback = () => {
      live = false;
      engine?.dispose();
      engine = engineRef.current = undefined;
      setMode("poster");
      onScroll();
    };

    import("./engine")
      .then(({ createStudio }) => {
        if (disposed) return;
        try {
          engine = engineRef.current = createStudio(cv, {
            reduced,
            onFrame(info) {
              if (!live) {
                live = true;
                setMode("3d");
              }
              paint(info.p, info);
            },
            onLost: fallback,
            onProgress(share) {
              const l = loader.current;
              if (!l) return;
              l.style.setProperty("--load", share.toFixed(3));
              l.dataset.pct = String(Math.round(share * 100));
            },
          });
          engine.setProgress(progressOf(el));
          engine.setActive(true);
        } catch {
          fallback();
        }
      })
      .catch(fallback);

    const point = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" || !engine) return;
      const r = cv.getBoundingClientRect();
      engine.setPointer({ x: ((e.clientX - r.left) / r.width) * 2 - 1, y: -((e.clientY - r.top) / r.height) * 2 + 1 });
    };
    const leave = () => engine?.setPointer(null);
    st.addEventListener("pointermove", point);
    st.addEventListener("pointerleave", leave);

    // Pauses rendering off-screen.
    const io = new IntersectionObserver(([entry]) => engine?.setActive(entry.isIntersecting));
    io.observe(el);
    const ro = new ResizeObserver(() => {
      engine?.resize();
      onScroll();
    });
    ro.observe(st);
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
    return () => {
      disposed = true;
      io.disconnect();
      ro.disconnect();
      window.removeEventListener("scroll", onScroll);
      st.removeEventListener("pointermove", point);
      st.removeEventListener("pointerleave", leave);
      engine?.dispose();
      engineRef.current = undefined;
    };
  }, []);

  // 360° mode is a full-screen layer: wheel and drag go to the car only after the user opens it.
  useEffect(() => {
    const engine = engineRef.current;
    engine?.setOrbit(orbit);
    engine?.setActive(true);
    if (!orbit) return setSpot(null);
    const html = document.documentElement;
    html.style.overflow = "hidden";
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setSpot((s) => (s ? null : (setOrbit(false), null)));
    };
    window.addEventListener("keydown", key);
    requestAnimationFrame(() => engineRef.current?.resize());
    return () => {
      html.style.overflow = "";
      window.removeEventListener("keydown", key);
      requestAnimationFrame(() => engineRef.current?.resize());
    };
  }, [orbit]);

  // Keyboard users: focusing something in a later chapter scrolls the story to it.
  const reveal = (span: Span) => () => {
    const el = root.current;
    if (!el || orbit || spanAt(span, progressOf(el)) > 0.6) return;
    const total = el.offsetHeight - window.innerHeight;
    const p = (span[1] + Math.min(span[2], 1)) / 2;
    window.scrollTo({
      top: el.getBoundingClientRect().top + window.scrollY + p * total,
      behavior: reducedMotion() ? "auto" : "smooth",
    });
  };

  return (
    <section ref={root} className="studio" data-mode={mode} data-orbit={orbit || undefined} aria-labelledby="story-title">
      <a className="skip" href="#how">
        {t("hero.skip")}
      </a>
      <div ref={stage} className="stage">
        {mode === "poster" && <Poster />}
        <canvas ref={canvas} aria-hidden="true" />
        <div ref={loader} className="loader" role="progressbar" aria-label={t("hero.loading")} data-pct="0" />
        <svg className="leaders" aria-hidden="true">
          {MARKS.map((m) => (
            <path key={m.key} data-line={m.key} />
          ))}
        </svg>
        {MARKS.map((m) => (
          <span key={m.key} className="pin" data-pin={m.key} aria-hidden="true">
            {m.n}
          </span>
        ))}

        <div className="chapter intro" data-span="intro" onFocus={reveal(CHAPTERS.intro)}>
          <p className="eyebrow">{t("hero.eyebrow")}</p>
          <h1 id="story-title">
            <span>{t("hero.title1")}</span> <span>{t("hero.title2")}</span>
          </h1>
          <p className="lead">{t("hero.lead")}</p>
          <div className="actions">
            <button className="primary" onClick={start}>
              {t("hero.check")} <ArrowRight />
            </button>
            <button className="ghost" onClick={example}>
              {t("hero.example")}
            </button>
          </div>
          <ul className="benefits">
            <li>
              <Cpu aria-hidden="true" /> {t("hero.b1")}
            </li>
            <li>
              <UserCheck aria-hidden="true" /> {t("hero.b2")}
            </li>
            <li>
              <ShieldCheck aria-hidden="true" /> {t("hero.b3")}
            </li>
          </ul>
        </div>

        {mode === "3d" && !orbit && (
          <button className="secondary view360" onClick={() => setOrbit(true)}>
            <Rotate3d /> {t("hero.view360")}
          </button>
        )}

        <div className="chapter estimate" data-span="estimate" onFocus={reveal(CHAPTERS.estimate)}>
          <span className="tag">{t("story.demo")}</span>
          <button className="item" data-label="estimate" onClick={example}>
            <span>{t("story.item")}</span>
            <strong className="num">{money(650000)}</strong>
            <small>
              {t("story.open")} <ArrowUpRight />
            </small>
          </button>
          <p className="note">{t("story.note")}</p>
        </div>

        <div className="chapter questions" data-span="questions" onFocus={reveal(CHAPTERS.questions)}>
          <h2>{t("story.qTitle")}</h2>
          <ol>
            {QUESTIONS.map((q) => (
              <li key={q.key} data-span={q.key} data-label={q.key}>
                <b>{t(`${q.key}.title`)}</b>
                <span>{t(`${q.key}.why`)}</span>
              </li>
            ))}
          </ol>
          <button className="primary" onClick={start}>
            {t("hero.check")} <ArrowRight />
          </button>
        </div>

        <div className="orbit-ui" hidden={!orbit}>
          <div className="orbit-bar">
            <div>
              <b>{t("orbit.title")}</b>
              <small>{t("orbit.hint")}</small>
            </div>
            <div className="row">
              <button className="secondary small" onClick={() => engineRef.current?.resetOrbit()}>
                <RotateCcw /> {t("orbit.reset")}
              </button>
              <button className="primary small" onClick={() => setOrbit(false)}>
                <X /> {t("orbit.exit")}
              </button>
            </div>
          </div>
          {SPOTS.map(({ id, icon: Icon }) => (
            <button
              key={id}
              className="spot"
              data-spot={id}
              aria-pressed={spot === id}
              aria-label={t(`spot.${id}.title`)}
              onClick={() => setSpot(spot === id ? null : id)}
              onMouseEnter={() => matchMedia("(hover: hover)").matches && setSpot(id)}
            >
              <Icon aria-hidden="true" />
            </button>
          ))}
          {spot && (
            <aside className="spot-panel" aria-live="polite">
              <div className="row between">
                <span className="tag">{t("spot.example")}</span>
                <button className="icon" aria-label={t("spot.close")} onClick={() => setSpot(null)}>
                  <X />
                </button>
              </div>
              <h3>{t(`spot.${spot}.title`)}</h3>
              {spot === "turbo" ? (
                <>
                  <p>
                    {t("spot.turbo.price")} <b className="num">{money(650000)}</b>
                  </p>
                  <p>{t("spot.turbo.ask")}</p>
                  <ul className="bullets">
                    <li>{t("spot.turbo.l1")}</li>
                    <li>{t("spot.turbo.l2")}</li>
                    <li>{t("spot.turbo.l3")}</li>
                  </ul>
                </>
              ) : (
                <p>{t(`spot.${spot}.text`)}</p>
              )}
              <button className="link" onClick={() => { setOrbit(false); example(); }}>
                {t("spot.more")} <ArrowUpRight />
              </button>
            </aside>
          )}
          <p className="orbit-note">{t("orbit.demo")}</p>
        </div>
      </div>
    </section>
  );
}

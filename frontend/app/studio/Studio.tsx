"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  Cpu,
  Crosshair,
  Layers,
  Rotate3d,
  RotateCcw,
  Search,
  ShieldCheck,
  UserCheck,
  X,
} from "lucide-react";
import { PowertrainPicker, usePowertrain, useVehicleFile, VehiclePicker } from "./Vehicle";
import Poster from "./Poster";
import { CHAPTERS, spanAt, type Span } from "./path";
import type { AnchorName } from "./car";
import type { FrameInfo, Studio as Engine } from "./engine";
import { isPartInPowertrain, PART_MAP, PARTS, type PartId } from "./parts";
import { locatePartsFromText } from "../../lib/partLocator";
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

const GROUP_FILTERS = [
  "all",
  "engine_bay",
  "brakes_wheels",
  "suspension",
  "drivetrain",
  "exhaust_fuel",
  "interior",
  "body_exterior",
] as const;
type GroupFilter = (typeof GROUP_FILTERS)[number];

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

export default function Studio({
  example,
  onSelectZone,
}: {
  example: () => void;
  onSelectZone?: (text: string) => void;
}) {
  const { t, lang, money } = useT();
  const vehicle = useVehicleFile();
  const { powertrain } = usePowertrain();
  const root = useRef<HTMLElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const loader = useRef<HTMLDivElement>(null);
  const hudPct = useRef<HTMLSpanElement>(null);
  const engineRef = useRef<Engine | undefined>(undefined);
  const [mode, setMode] = useState<"loading" | "poster" | "3d">("loading");
  const [orbit, setOrbit] = useState(false);
  const [explodeSlider, setExplodeSlider] = useState(82);
  const [hoverPart, setHoverPart] = useState<PartId | null>(null);
  const [selectedPart, setSelectedPart] = useState<PartId | null>(null);
  const [groupFilter, setGroupFilter] = useState<GroupFilter>("all");
  const [engineFocus, setEngineFocus] = useState(false);
  const [symptomQuery, setSymptomQuery] = useState("");
  const [partCount, setPartCount] = useState(PARTS.length);
  const dragStart = useRef<{ x: number; y: number } | null>(null);
  const pendingFocus = useRef<PartId | null>(null);
  const selectedRef = useRef<PartId | null>(null);
  const queryRef = useRef("");
  const orbitRef = useRef(false);
  const explodeRef = useRef(explodeSlider);
  const engineFocusRef = useRef(false);
  selectedRef.current = selectedPart;
  queryRef.current = symptomQuery;
  orbitRef.current = orbit;
  explodeRef.current = explodeSlider;
  engineFocusRef.current = engineFocus;

  const aiMatch = useMemo(() => locatePartsFromText(symptomQuery, powertrain), [symptomQuery, powertrain]);
  const engineCount = useMemo(
    () => PARTS.filter((p) => p.group === "engine_bay" && isPartInPowertrain(p, powertrain)).length,
    [powertrain],
  );
  const activePartId = selectedPart ?? aiMatch.primary;
  const activeSpec = activePartId ? PART_MAP[activePartId] : null;

  const start = () => {
    const form = document.getElementById("check");
    if (form) glide(form);
  };

  useEffect(() => {
    const el = root.current;
    const st = stage.current;
    setMode("loading");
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

    const paint = (p: number, info?: FrameInfo) => {
      if (hudPct.current && info) {
        hudPct.current.textContent = String(Math.round(info.explode * 100));
      }
      if (info?.orbit) return;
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
            vehicle,
            powertrain,
            reduced,
            mode: "hero",
            onFrame(info) {
              if (!live) {
                live = true;
                setMode("3d");
              }
              if (info.partCount > 0) setPartCount((prev) => (prev === info.partCount ? prev : info.partCount));
              paint(info.p, info);
            },
            onLost: fallback,
            onProgress(share) {
              const l = loader.current;
              if (!l) return;
              l.style.setProperty("--load", share.toFixed(3));
              l.dataset.pct = String(Math.round(share * 100));
            },
            onHoverPart(id) {
              setHoverPart(id);
            },
          });
          engine.setProgress(progressOf(el));
          if (orbitRef.current) {
            engine.setOrbit(true);
            engine.setExplodeOverride(explodeRef.current / 100);
            if (engineFocusRef.current) engine.setIsolateEngine(true);
          }
          engine.setActive(true);
        } catch {
          fallback();
        }
      })
      .catch(fallback);

    const point = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" || !engine) return;
      const r = cv.getBoundingClientRect();
      engine.setPointer({
        x: ((e.clientX - r.left) / r.width) * 2 - 1,
        y: -((e.clientY - r.top) / r.height) * 2 + 1,
      });
    };
    const leave = () => engine?.setPointer(null);
    st.addEventListener("pointermove", point);
    st.addEventListener("pointerleave", leave);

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
  }, [vehicle]);

  // Live powertrain switch (ICE / Hybrid / EV) without reloading the 3D GLB!
  useEffect(() => {
    engineRef.current?.setPowertrain(powertrain);
    setSelectedPart((prev) => (prev && isPartInPowertrain(PART_MAP[prev], powertrain) ? prev : null));
  }, [powertrain]);

  // 360° exploded inspector mode
  useEffect(() => {
    const engine = engineRef.current;
    engine?.setOrbit(orbit);
    engine?.setActive(true);
    if (!orbit) {
      setSelectedPart(null);
      setSymptomQuery("");
      setGroupFilter("all");
      setEngineFocus(false);
      return;
    }
    const pending = pendingFocus.current;
    pendingFocus.current = null;
    if (pending) {
      const targetEx = Math.max(0.75, PART_MAP[pending].focusExplode);
      setSelectedPart(pending);
      setExplodeSlider(Math.round(targetEx * 100));
      engine?.setExplodeOverride(targetEx);
      engine?.focusPart(pending);
    } else {
      engine?.setExplodeOverride(explodeSlider / 100);
    }
    const html = document.documentElement;
    html.style.overflow = "hidden";
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (selectedRef.current || queryRef.current) {
        setSelectedPart(null);
        setSymptomQuery("");
        engineRef.current?.setSelectedPart(null);
        engineRef.current?.setSymptomTarget({ primary: null, related: [] });
      } else {
        setOrbit(false);
      }
    };
    window.addEventListener("keydown", key);
    requestAnimationFrame(() => engineRef.current?.resize());
    return () => {
      html.style.overflow = "";
      window.removeEventListener("keydown", key);
      requestAnimationFrame(() => engineRef.current?.resize());
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orbit]);

  // Sync AI symptom search inside 360° inspector
  useEffect(() => {
    if (!orbit) return;
    const engine = engineRef.current;
    if (!engine) return;
    engine.setSymptomTarget({ primary: aiMatch.primary, related: aiMatch.related });
    if (aiMatch.primary) {
      setSelectedPart(aiMatch.primary);
      setExplodeSlider(Math.round(Math.max(0.75, PART_MAP[aiMatch.primary].focusExplode) * 100));
    }
  }, [orbit, aiMatch]);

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

  function handleCanvasClick(e: React.PointerEvent<HTMLCanvasElement>) {
    const s = dragStart.current;
    dragStart.current = null;
    if (!s || Math.hypot(e.clientX - s.x, e.clientY - s.y) > 6) return;
    const cv = canvas.current;
    const engine = engineRef.current;
    if (!cv || !engine) return;
    const r = cv.getBoundingClientRect();
    const hit = engine.pickAt({
      x: ((e.clientX - r.left) / r.width) * 2 - 1,
      y: -((e.clientY - r.top) / r.height) * 2 + 1,
    });
    if (!hit) return;
    if (!orbit) {
      pendingFocus.current = hit;
      setOrbit(true);
    } else {
      setSelectedPart(hit);
      setExplodeSlider(Math.round(Math.max(explodeSlider / 100, PART_MAP[hit].focusExplode) * 100));
      engine.focusPart(hit);
    }
  }

  return (
    <section ref={root} className="studio" data-mode={mode} data-orbit={orbit || undefined} aria-labelledby="story-title">
      <a className="skip" href="#how">
        {t("hero.skip")}
      </a>
      <div ref={stage} className="stage">
        {mode === "poster" && <Poster />}
        <canvas
          key={vehicle} ref={canvas}
          style={{ cursor: hoverPart ? "pointer" : orbit ? "grab" : "default" }}
          onPointerDown={(e) => {
            dragStart.current = { x: e.clientX, y: e.clientY };
          }}
          onPointerUp={handleCanvasClick}
        />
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
          <VehiclePicker />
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
          <div className="explode-hud">
            <PowertrainPicker compact />
            <span className="tag explode-stat">
              <Layers />
              <span>
                {t("exp.hud", { n: partCount, pct: "" }).replace("%", "")}
                <b ref={hudPct} className="num">
                  0
                </b>
                %
              </span>
            </span>
            {hoverPart && (
              <span className="tag explode-hover">
                <Crosshair /> {PART_MAP[hoverPart].name[lang]}
              </span>
            )}
            <button className="secondary view360-btn" onClick={() => setOrbit(true)}>
              <Rotate3d /> {t("exp.open", { n: partCount })}
            </button>
          </div>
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
          <div className="orbit-top">
            <div className="orbit-bar orbit-bar-pro">
              <div className="orbit-title-wrap">
                <b>{t("exp.open", { n: partCount })}</b>
                <small>{t("exp.clickHint")}</small>
              </div>

              <label className="orbit-search">
                <Search aria-hidden="true" />
                <input
                  type="text"
                  value={symptomQuery}
                  onChange={(e) => setSymptomQuery(e.target.value)}
                  placeholder={t("exp.searchPh")}
                />
                {symptomQuery && (
                  <button
                    type="button"
                    className="icon"
                    aria-label={t("spot.close")}
                    onClick={() => {
                      setSymptomQuery("");
                      engineRef.current?.setSymptomTarget({ primary: null, related: [] });
                    }}
                  >
                    <X />
                  </button>
                )}
              </label>

              <div className="orbit-slider">
                <small>{t("exp.slider")}</small>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={explodeSlider}
                  aria-label={t("exp.slider")}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    setExplodeSlider(val);
                    engineRef.current?.setExplodeOverride(val / 100);
                  }}
                />
                <span className="num">{explodeSlider}%</span>
              </div>

              <div className="row">
                <button
                  type="button"
                  className={engineFocus ? "primary small" : "secondary small"}
                  aria-pressed={engineFocus}
                  onClick={() => {
                    const next = !engineFocus;
                    setEngineFocus(next);
                    if (next) {
                      setExplodeSlider(96);
                      setGroupFilter("engine_bay");
                      engineRef.current?.setGroupFilter(null);
                    } else {
                      setGroupFilter("all");
                    }
                    engineRef.current?.setIsolateEngine(next);
                  }}
                >
                  <Cpu />{" "}
                  {engineFocus
                    ? t("exp.engineExit")
                    : t(powertrain === "ev" ? "exp.engineFocusEv" : "exp.engineFocus", { n: engineCount })}
                </button>
                <button
                  className="secondary small"
                  onClick={() => {
                    setSelectedPart(null);
                    setSymptomQuery("");
                    setGroupFilter("all");
                    setEngineFocus(false);
                    engineRef.current?.setGroupFilter(null);
                    engineRef.current?.setSymptomTarget({ primary: null, related: [] });
                    engineRef.current?.resetOrbit();
                  }}
                >
                  <RotateCcw /> {t("orbit.reset")}
                </button>
                <button className="primary small" onClick={() => setOrbit(false)}>
                  <X /> {t("orbit.exit")}
                </button>
              </div>
            </div>

            <div className="orbit-groups" role="group" aria-label={t("exp.slider")}>
              <PowertrainPicker compact />
              {GROUP_FILTERS.map((g) => (
                <button
                  key={g}
                  type="button"
                  className="chip"
                  aria-pressed={groupFilter === g}
                  onClick={() => {
                    setGroupFilter(g);
                    if (g === "engine_bay") {
                      setEngineFocus(true);
                      setExplodeSlider(96);
                      engineRef.current?.setGroupFilter(null);
                      engineRef.current?.setIsolateEngine(true);
                    } else {
                      if (engineFocus) {
                        setEngineFocus(false);
                        engineRef.current?.setIsolateEngine(false);
                      }
                      engineRef.current?.setGroupFilter(g === "all" ? null : g);
                    }
                  }}
                >
                  {t(`exp.grp.${g}`)}
                </button>
              ))}
            </div>
          </div>

          {hoverPart && hoverPart !== activePartId && (
            <div className="orbit-hover-pill">
              <Crosshair /> {PART_MAP[hoverPart].name[lang]}
            </div>
          )}

          {activeSpec && (
            <aside className="spot-panel part-inspector" aria-live="polite">
              <div className="row between">
                <span
                  className="pill"
                  data-tone={
                    aiMatch.primary === activeSpec.id || activeSpec.defaultStatus === "critical"
                      ? "warn"
                      : "ok"
                  }
                >
                  {aiMatch.primary === activeSpec.id
                    ? aiMatch.confidence === "nearby"
                      ? t("diag.nearby")
                      : t("diag.exact")
                    : t(`exp.st.${activeSpec.defaultStatus}`)}
                </span>
                <button
                  className="icon"
                  aria-label={t("spot.close")}
                  onClick={() => {
                    setSelectedPart(null);
                    setSymptomQuery("");
                    engineRef.current?.setSelectedPart(null);
                    engineRef.current?.setSymptomTarget({ primary: null, related: [] });
                  }}
                >
                  <X />
                </button>
              </div>
              <h3>{activeSpec.name[lang]}</h3>
              {aiMatch.primary === activeSpec.id && aiMatch.reason[lang] && (
                <p className="part-ai-reason">{aiMatch.reason[lang]}</p>
              )}
              <div className="part-meta">
                <small>{t("exp.typical")}</small>
                <p>{activeSpec.typicalIssues[lang]}</p>
              </div>
              <div className="part-meta">
                <small>{t("exp.est")}</small>
                <b className="num">{activeSpec.estimateHint[lang]}</b>
              </div>
              {aiMatch.related.length > 0 && aiMatch.primary === activeSpec.id && (
                <div className="part-meta">
                  <small>{t("exp.related")}</small>
                  <div className="row flow">
                    {aiMatch.related.map((rid) => (
                      <button
                        key={rid}
                        type="button"
                        className="tag"
                        onClick={() => {
                          const targetEx = Math.max(explodeSlider / 100, PART_MAP[rid].focusExplode);
                          setSelectedPart(rid);
                          setExplodeSlider(Math.round(targetEx * 100));
                          engineRef.current?.focusPart(rid);
                        }}
                      >
                        {PART_MAP[rid].name[lang]}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              <div className="row between flow">
                {onSelectZone && (
                  <button
                    className="primary small"
                    onClick={() => {
                      const draft = activeSpec.symptomDraft[lang === "kk" ? "kk" : "ru"];
                      setOrbit(false);
                      onSelectZone(draft);
                      setTimeout(start, 80);
                    }}
                  >
                    {t("spot.describe")} <ArrowRight />
                  </button>
                )}
                <button
                  className="link"
                  onClick={() => {
                    setOrbit(false);
                    example();
                  }}
                >
                  {t("spot.more")} <ArrowUpRight />
                </button>
              </div>
            </aside>
          )}
          <p className="orbit-note">{t("orbit.demo")}</p>
        </div>
      </div>
    </section>
  );
}

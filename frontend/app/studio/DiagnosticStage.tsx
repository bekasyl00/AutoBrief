"use client";
// Live AI 3D Diagnostic Stage: reacts in real time as the driver types a problem description.
// Automatically explodes the 3D vehicle, flies the camera to the exact or nearest part,
// pulses it red/amber, and lets the user click any of 46 parts to add it to their request.

import { useEffect, useMemo, useRef, useState } from "react";
import { Cpu, Crosshair, Layers, Sparkles } from "lucide-react";
import { locatePartsFromText } from "../../lib/partLocator";
import { useT } from "../../lib/i18n";
import type { Studio as Engine } from "./engine";
import { isPartInPowertrain, PART_MAP, PARTS, type PartId } from "./parts";
import { PowertrainPicker, usePowertrain, useVehicleFile } from "./Vehicle";
import Poster from "./Poster";

const reducedMotion = () =>
  typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export default function DiagnosticStage({
  text,
  variant = "split",
  historyParts,
  onPickPart,
}: {
  text: string;
  variant?: "split" | "backdrop";
  historyParts?: PartId[];
  onPickPart?: (partId: PartId) => void;
}) {
  const { t, lang } = useT();
  const vehicle = useVehicleFile();
  const { powertrain } = usePowertrain();
  const root = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const beacon = useRef<HTMLDivElement>(null);
  const engineRef = useRef<Engine | undefined>(undefined);
  const [mode, setMode] = useState<"loading" | "poster" | "3d">("loading");
  const [engineReady, setEngineReady] = useState(false);
  const [hoverPart, setHoverPart] = useState<PartId | null>(null);
  const [exploded, setExploded] = useState(true);
  const [engineFocus, setEngineFocus] = useState(false);
  const [manualPart, setManualPart] = useState<PartId | null>(null);
  const [activeCount, setActiveCount] = useState(PARTS.length);

  const match = useMemo(() => locatePartsFromText(text, powertrain), [text, powertrain]);
  const engineCount = useMemo(
    () => PARTS.filter((p) => p.group === "engine_bay" && isPartInPowertrain(p, powertrain)).length,
    [powertrain],
  );
  // Manual click on a 3D part or related chip takes priority until the driver edits the text.
  const activePrimary = manualPart ?? match.primary;
  const activeRelated = useMemo(
    () => (manualPart ? [] : match.primary ? match.related : []),
    [manualPart, match.primary, match.related],
  );
  const relatedKey = activeRelated.join(",");
  const historyKey = (historyParts ?? []).join(",");
  const activeSpec = activePrimary ? PART_MAP[activePrimary] : null;

  useEffect(() => {
    setManualPart(null);
  }, [text]);

  useEffect(() => {
    const el = root.current;
    setMode("loading");
    setEngineReady(false);
    const cv = canvas.current;
    if (!el || !cv) return;
    let disposed = false;
    let engine: Engine | undefined;
    let live = false;

    const fallback = () => {
      live = false;
      engine?.dispose();
      engine = engineRef.current = undefined;
      setMode("poster");
    };

    import("./engine")
      .then(({ createStudio }) => {
        if (disposed) return;
        try {
          engine = engineRef.current = createStudio(cv, {
            vehicle,
            powertrain,
            reduced: reducedMotion(),
            mode: "diagnostic",
            initialExplode: 0.62,
            onFrame(info) {
              if (!live) {
                live = true;
                setMode("3d");
              }
              if (info.partCount > 0) setActiveCount((prev) => (prev === info.partCount ? prev : info.partCount));
              const b = beacon.current;
              if (b && info.focusScreen) {
                b.style.opacity = info.focusScreen.visible ? "1" : "0";
                b.style.transform = `translate3d(${info.focusScreen.x.toFixed(1)}px, ${info.focusScreen.y.toFixed(1)}px, 0)`;
              } else if (b) {
                b.style.opacity = "0";
              }
            },
            onLost: fallback,
            onHoverPart(id) {
              setHoverPart(id);
            },
          });
          engine.setActive(true);
          setEngineReady(true);
        } catch {
          fallback();
        }
      })
      .catch(fallback);

    const io = new IntersectionObserver(([entry]) => engine?.setActive(entry.isIntersecting));
    io.observe(el);
    const ro = new ResizeObserver(() => engine?.resize());
    ro.observe(el);

    return () => {
      disposed = true;
      io.disconnect();
      ro.disconnect();
      engine?.dispose();
      engineRef.current = undefined;
    };
  }, [vehicle]);

  // Sync powertrain switch instantaneously in DiagnosticStage too
  useEffect(() => {
    if (!engineReady) return;
    engineRef.current?.setPowertrain(powertrain);
    setManualPart((prev) => (prev && isPartInPowertrain(PART_MAP[prev], powertrain) ? prev : null));
  }, [engineReady, powertrain]);

  // Sync AI match / manual part focus cleanly once the engine is ready.
  useEffect(() => {
    const engine = engineRef.current;
    if (!engineReady || !engine) return;
    engine.setSymptomTarget({ primary: activePrimary, related: activeRelated });
    if (activePrimary) setExploded(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [engineReady, activePrimary, relatedKey]);

  // Sync historical damage zones in distinct violet color.
  useEffect(() => {
    const engine = engineRef.current;
    if (!engineReady || !engine) return;
    engine.setHistoryParts(historyParts ?? []);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [engineReady, historyKey]);

  const dragStart = useRef<{ x: number; y: number } | null>(null);

  function toNdc(e: React.PointerEvent<HTMLCanvasElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    return {
      x: ((e.clientX - r.left) / r.width) * 2 - 1,
      y: -((e.clientY - r.top) / r.height) * 2 + 1,
    };
  }

  return (
    <div
      ref={root}
      className={`diag-stage diag-${variant}`}
      data-mode={mode}
      data-has-match={Boolean(activePrimary) || undefined}
      aria-label={t("diag.badge")}
    >
      {mode === "poster" && <Poster />}
      <canvas
        key={vehicle} ref={canvas}
        style={{ cursor: hoverPart ? "pointer" : "grab" }}
        onPointerMove={(e) => {
          if (e.pointerType !== "mouse") return;
          engineRef.current?.setPointer(toNdc(e));
        }}
        onPointerLeave={() => engineRef.current?.setPointer(null)}
        onPointerDown={(e) => {
          dragStart.current = { x: e.clientX, y: e.clientY };
        }}
        onPointerUp={(e) => {
          const s = dragStart.current;
          dragStart.current = null;
          if (!s || Math.hypot(e.clientX - s.x, e.clientY - s.y) > 6) return;
          const hit = engineRef.current?.pickAt(toNdc(e));
          if (hit) {
            setManualPart(hit);
            onPickPart?.(hit);
          }
        }}
      />

      <div ref={beacon} className="diag-beacon" aria-hidden="true">
        <span />
      </div>

      <div className="diag-hud">
        <div className="row between flow">
          <span className="pill" data-tone={match.confidence === "exact" ? "warn" : "ok"}>
            <Sparkles />
            {t("diag.badge")}
            {match.confidence === "exact"
              ? ` · ${t("diag.exact")}`
              : match.confidence === "nearby"
                ? ` · ${t("diag.nearby")}`
                : ` · ${activeCount}`}
          </span>
          <div className="row flow">
            {historyParts && historyParts.length > 0 && (
              <span className="pill hist-pill">
                <span className="hist-dot" aria-hidden="true" />
                {t("hist.3dLegend", { n: historyParts.length })}
              </span>
            )}
            <PowertrainPicker compact />
            <button
              type="button"
              className={engineFocus ? "primary small diag-toggle" : "secondary small diag-toggle"}
              aria-pressed={engineFocus}
              onClick={() => {
                const next = !engineFocus;
                setEngineFocus(next);
                if (next) setExploded(true);
                engineRef.current?.setIsolateEngine(next);
              }}
            >
              <Cpu />{" "}
              {engineFocus
                ? t("exp.engineExit")
                : t(powertrain === "ev" ? "exp.engineFocusEv" : "exp.engineFocus", { n: engineCount })}
            </button>
            <button
              type="button"
              className="secondary small diag-toggle"
              onClick={() => {
                const next = !exploded;
                setExploded(next);
                if (!next && engineFocus) {
                  setEngineFocus(false);
                  engineRef.current?.setIsolateEngine(false);
                }
                engineRef.current?.setExplodeOverride(next ? 0.85 : 0);
              }}
            >
              <Layers /> {exploded ? t("exp.assembled") : t("exp.exploded")}
            </button>
          </div>
        </div>

        {activeSpec ? (
          <div className="diag-card" aria-live="polite">
            <div className="row between flow">
              <b>
                <Crosshair /> {activeSpec.name[lang]}
              </b>
              <span className="pill" data-tone="warn">
                {match.confidence === "nearby" ? t("diag.nearby") : t("exp.st.critical")}
              </span>
            </div>
            {match.reason[lang] && <p className="diag-reason">{match.reason[lang]}</p>}
            {activeRelated.length > 0 && (
              <div className="diag-related">
                <small>{t("exp.related")}:</small>
                <div className="row flow">
                  {activeRelated.map((rid) => (
                    <button
                      key={rid}
                      type="button"
                      className="tag"
                      onClick={() => {
                        setManualPart(rid);
                        engineRef.current?.focusPart(rid);
                      }}
                    >
                      {PART_MAP[rid].name[lang]}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : (
          <p className="diag-idle">{t("diag.idle")}</p>
        )}

        {hoverPart && hoverPart !== activePrimary && (
          <div className="diag-hover-chip">{PART_MAP[hoverPart].name[lang]}</div>
        )}

        <small className="diag-footnote">
          {variant === "split" ? `${t("diag.clickTip")} ${t("diag.note")}` : t("diag.note")}
        </small>
      </div>
    </div>
  );
}

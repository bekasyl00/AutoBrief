"use client";
// Proximity hover: controls react before the pointer touches them. Each target
// gets --near (0..1, by distance), --mx/--my (pointer inside it) and, for
// buttons, --dx/--dy (a small pull toward the pointer). Mouse only.
import { useEffect } from "react";

const TARGETS =
  ".primary, .ghost, .secondary, .item, .entry, .finding, .panel, .sheet, .faq details";
const BUTTONS = ".primary, .ghost, .secondary";
const RANGE = 140;

export function useNear() {
  useEffect(() => {
    if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let x = -1e4;
    let y = -1e4;
    let frame = 0;
    const lit = new Set<HTMLElement>();

    const paint = () => {
      frame = 0;
      const now = new Set<HTMLElement>();
      const nodes = [...document.querySelectorAll<HTMLElement>(TARGETS)];
      const rects = nodes.map((n) => n.getBoundingClientRect()); // read all, then write
      nodes.forEach((n, i) => {
        const r = rects[i];
        const dx = Math.max(r.left - x, 0, x - r.right);
        const dy = Math.max(r.top - y, 0, y - r.bottom);
        const near = 1 - Math.hypot(dx, dy) / RANGE;
        if (near <= 0 || !r.width) return;
        now.add(n);
        n.classList.add("near");
        n.style.setProperty("--near", near.toFixed(3));
        n.style.setProperty("--mx", `${(x - r.left).toFixed(0)}px`);
        n.style.setProperty("--my", `${(y - r.top).toFixed(0)}px`);
        if (still || !n.matches(BUTTONS) || n.matches(":disabled")) return;
        n.classList.add("magnet");
        const pull = near * near * 0.14;
        n.style.setProperty("--dx", ((x - (r.left + r.width / 2)) * pull).toFixed(2));
        n.style.setProperty("--dy", ((y - (r.top + r.height / 2)) * pull).toFixed(2));
      });
      for (const n of lit)
        if (!now.has(n)) {
          n.style.setProperty("--near", "0");
          n.style.setProperty("--dx", "0");
          n.style.setProperty("--dy", "0");
        }
      lit.clear();
      for (const n of now) lit.add(n);
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(paint);
    };
    const move = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      x = e.clientX;
      y = e.clientY;
      schedule();
    };
    const out = () => {
      x = y = -1e4;
      schedule();
    };
    window.addEventListener("pointermove", move, { passive: true });
    window.addEventListener("scroll", schedule, { passive: true });
    document.documentElement.addEventListener("pointerleave", out);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("scroll", schedule);
      document.documentElement.removeEventListener("pointerleave", out);
    };
  }, []);
}

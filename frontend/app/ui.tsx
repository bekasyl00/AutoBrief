"use client";
// Small shared pieces: toasts, logo, Zcash mark, status badge, copy button, modal.
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { Check, Copy, X } from "lucide-react";
import type * as api from "../lib/client";
import { useT } from "../lib/i18n";

type Toast = { id: number; text: string; kind: "ok" | "err" };
const ToastContext = createContext<(text: string, kind?: Toast["kind"]) => void>(() => {});
export const useToast = () => useContext(ToastContext);

export function Toasts({ children, busy }: { children: React.ReactNode; busy: boolean }) {
  const { t } = useT();
  const [items, setItems] = useState<Toast[]>([]);
  const drop = (id: number) => setItems((all) => all.filter((x) => x.id !== id));
  const notify = useCallback((text: string, kind: Toast["kind"] = "ok") => {
    const id = Date.now() + Math.random();
    setItems((all) => [...all.filter((x) => x.text !== text), { id, text, kind }].slice(-3));
    setTimeout(() => drop(id), kind === "err" ? 7000 : 3200);
  }, []);
  return (
    <ToastContext.Provider value={notify}>
      {children}
      <div className="toasts">
        {busy && (
          <div className="toast" data-kind="busy" role="status">
            <span className="spinner" aria-hidden="true" /> {t("toast.busy")}
          </div>
        )}
        {items.map((x) => (
          <div key={x.id} className="toast" data-kind={x.kind} role={x.kind === "err" ? "alert" : "status"}>
            {x.kind === "ok" && <Check aria-hidden="true" />}
            <span>{x.text}</span>
            <button className="icon" aria-label={t("toast.close")} onClick={() => drop(x.id)}>
              <X />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

/** Brand mark: an estimate sheet whose last line is a check — the review of a document. */
export function Logo() {
  return (
    <span className="logo">
      <svg viewBox="0 0 28 28" aria-hidden="true">
        <rect x="1" y="1" width="26" height="26" rx="8" className="logo-bg" />
        <path d="M9 8.5h10M9 12.5h7" className="logo-line" />
        <path d="M8.5 17.6l3 3 7-7.4" className="logo-check" />
      </svg>
      <b>AutoBrief</b>
    </span>
  );
}

/** Zcash mark drawn after the official logo geometry: Z with top and bottom bars in a gold disc. */
export function ZcashMark({ size = 28 }: { size?: number }) {
  return (
    <svg className="zec-mark" width={size} height={size} viewBox="0 0 32 32" role="img" aria-label="Zcash">
      <circle cx="16" cy="16" r="16" fill="#F4B728" />
      <path
        d="M14.8 6.5h2.4v3h4.6v2.9l-7.2 8.7h7.2v3.4h-4.6v3h-2.4v-3h-4.6v-2.9l7.2-8.7h-7.2V9.5h4.6z"
        fill="#1b1708"
      />
    </svg>
  );
}

export function StatusBadge({ state }: { state: api.CaseView["state"] }) {
  const { t } = useT();
  return (
    <span className="badge" data-state={state}>
      <i aria-hidden="true" />
      {t(`state.${state}`)}
    </span>
  );
}

export function CopyButton({
  value,
  label,
  className = "secondary",
  compact,
}: {
  value: string;
  label: string;
  className?: string;
  compact?: boolean;
}) {
  const { t } = useT();
  const notify = useToast();
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className={className + " copy"}
      data-done={done || undefined}
      aria-label={compact ? label : undefined}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          setDone(true);
          notify(t("ok.copied"));
          setTimeout(() => setDone(false), 1800);
        } catch {
          notify(t("pay.copyFail"), "err");
        }
      }}
    >
      {done ? <Check /> : <Copy />}
      {!compact && <span>{done ? t("pay.copied") : label}</span>}
    </button>
  );
}

/** Native <dialog>: focus trap, Esc and the backdrop come from the browser. */
export function Modal({
  open,
  onClose,
  title,
  children,
  className = "",
}: {
  open: boolean;
  onClose(): void;
  title: string;
  children: React.ReactNode;
  className?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const { t } = useT();
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      className={"modal " + className}
      aria-label={title}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
    >
      <div className="modal-body">
        <div className="row modal-head">
          <h3>{title}</h3>
          <button className="icon" aria-label={t("toast.close")} onClick={onClose}>
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

"use client";
import { useEffect, useRef, useState } from "react";
import { Bot, MessageCircleQuestion, RotateCcw, Send, Sparkles, X } from "lucide-react";
import * as api from "../lib/client";
import { useT } from "../lib/i18n";
import { starterSuggestions, type SupportMessage } from "../lib/support";

export default function SupportChat({
  role,
  screen,
}: {
  role: api.Role;
  screen: string;
}) {
  const { t, lang } = useT();
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState<SupportMessage[]>([]);
  const [suggestions, setSuggestions] = useState<string[]>(() =>
    starterSuggestions(lang, role),
  );
  const bodyRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (messages.length === 0) {
      setSuggestions(starterSuggestions(lang, role));
    }
  }, [lang, role, messages.length]);

  useEffect(() => {
    if (!open) return;
    requestAnimationFrame(() => inputRef.current?.focus());
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  useEffect(() => {
    if (bodyRef.current) {
      bodyRef.current.scrollTop = bodyRef.current.scrollHeight;
    }
  }, [messages, loading, open]);

  async function sendText(raw: string) {
    const text = raw.trim();
    if (!text || loading) return;
    const nextHistory: SupportMessage[] = [...messages, { role: "user", text }];
    setMessages(nextHistory);
    setInput("");
    setLoading(true);
    try {
      const res = await api.askSupport({
        message: text,
        language: lang,
        role,
        screen,
        history: nextHistory.slice(-6),
      });
      setMessages((prev) => [...prev, { role: "assistant", text: res.reply }]);
      if (res.suggestions.length > 0) setSuggestions(res.suggestions);
    } finally {
      setLoading(false);
    }
  }

  function reset() {
    setMessages([]);
    setSuggestions(starterSuggestions(lang, role));
  }

  return (
    <div className="support-root no-print" data-open={open || undefined}>
      {open && (
        <section
          className="support-panel"
          role="dialog"
          aria-label={t("sup.title")}
        >
          <header className="support-head">
            <div className="row flow">
              <span className="support-avatar" aria-hidden="true">
                <Bot />
              </span>
              <div>
                <b>{t("sup.title")}</b>
                <small>{t("sup.sub")}</small>
              </div>
            </div>
            <div className="row">
              {messages.length > 0 && (
                <button
                  type="button"
                  className="icon"
                  onClick={reset}
                  aria-label={t("sup.clear")}
                  title={t("sup.clear")}
                >
                  <RotateCcw />
                </button>
              )}
              <button
                type="button"
                className="icon"
                onClick={() => setOpen(false)}
                aria-label={t("sup.close")}
              >
                <X />
              </button>
            </div>
          </header>

          <div className="support-body" ref={bodyRef} aria-live="polite">
            <div className="support-msg" data-role="assistant">
              <Sparkles aria-hidden="true" />
              <p>{t("sup.welcome")}</p>
            </div>

            {messages.map((m, i) => (
              <div key={i} className="support-msg" data-role={m.role}>
                <p>{m.text}</p>
              </div>
            ))}

            {loading && (
              <div className="support-msg" data-role="assistant" aria-busy="true">
                <span className="spinner" aria-hidden="true" />
                <p>{t("sup.thinking")}</p>
              </div>
            )}

            {suggestions.length > 0 && !loading && (
              <div className="support-suggs">
                {suggestions.map((s) => (
                  <button
                    key={s}
                    type="button"
                    className="chip"
                    onClick={() => sendText(s)}
                  >
                    {s}
                  </button>
                ))}
              </div>
            )}
          </div>

          <form
            className="support-form"
            onSubmit={(e) => {
              e.preventDefault();
              sendText(input);
            }}
          >
            <input
              ref={inputRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={t("sup.ph")}
              maxLength={600}
              disabled={loading}
              aria-label={t("sup.ph")}
            />
            <button
              type="submit"
              className="primary small"
              disabled={loading || !input.trim()}
              aria-label={t("sup.send")}
            >
              <Send />
            </button>
          </form>
        </section>
      )}

      <button
        type="button"
        className="support-fab"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label={t("sup.fab")}
      >
        {open ? <X /> : <MessageCircleQuestion />}
        <span>{t("sup.fab")}</span>
      </button>
    </div>
  );
}

import { useEffect, useRef, useState } from "react";
import { Mic, Square, Check, LoaderCircle } from "lucide-react";
import { LANGS, useT, type Lang } from "../lib/i18n";
import styles from "./Dictation.module.css";

interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onstart(): void;
  onresult(event: { results: SpeechRecognitionResultList }): void;
  onerror(event: { error: string }): void;
  onspeechend(): void;
  onend(): void;
  start(): void;
  stop(): void;
  abort(): void;
}
type Engine = new () => Recognition;
function engine() {
  const browser = window as Window & { SpeechRecognition?: Engine; webkitSpeechRecognition?: Engine };
  return browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
}

const copy = {
  ru: {
    idle: "Надиктовать", wait: "Подключение…", listening: "Говорите", finishing: "Распознаю…", done: "Добавлено",
    stop: "Остановить запись", language: "Язык речи",
    note: "Браузер может передать речь внешнему сервису. Не диктуйте личные данные.",
    unsupported: "Попробуйте микрофон на клавиатуре телефона. Браузер не поддерживает диктовку.",
    denied: "Разрешите доступ к микрофону в настройках сайта и устройства.",
    silent: "Не расслышал. Попробуйте ещё раз.", failed: "Проверьте микрофон, сеть и язык речи.",
  },
  kk: {
    idle: "Дауыспен енгізу", wait: "Қосылуда…", listening: "Сөйлеңіз", finishing: "Өңделуде…", done: "Қосылды",
    stop: "Жазуды тоқтату", language: "Сөйлеу тілі",
    note: "Браузер дауысты сыртқы қызметке жіберуі мүмкін. Жеке деректерді айтпаңыз.",
    unsupported: "Браузерде дауыспен енгізу қолжетімсіз. Телефон пернетақтасындағы микрофонды қолданыңыз.",
    denied: "Сайт пен құрылғы баптауларында микрофонға рұқсат беріңіз.",
    silent: "Сөз танылмады. Қайталап көріңіз.", failed: "Микрофонды, желіні және тілді тексеріңіз.",
  },
  en: {
    idle: "Dictate", wait: "Connecting…", listening: "Listening", finishing: "Processing…", done: "Added",
    stop: "Stop recording", language: "Spoken language",
    note: "Your browser may send audio to an external service. Avoid personal details.",
    unsupported: "Dictation is unavailable here. Try the microphone on your phone keyboard.",
    denied: "Allow microphone access in your site and device settings.",
    silent: "No speech detected. Try again.", failed: "Check your microphone, connection and language.",
  },
};

type Phase = "idle" | "wait" | "listening" | "finishing" | "done";
type Issue = "unsupported" | "silent" | "denied" | "failed";
let cancelCurrent: (() => void) | undefined;

export function Dictation({ language, field, value, onText, paragraph }: {
  language: Lang; field: string; value: string; onText(text: string): void; paragraph?: boolean;
}) {
  const { lang } = useT();
  const t = copy[lang];
  const [speech, setSpeech] = useState(language);
  const [phase, setPhase] = useState<Phase>("idle");
  const [error, setError] = useState<Issue>();
  const active = useRef<{ cancel(): void; stop(): void; expected: string } | null>(null);
  const busy = phase !== "idle" && phase !== "done";

  useEffect(() => {
    const hide = () => { if (document.hidden) active.current?.cancel(); };
    document.addEventListener("visibilitychange", hide);
    return () => {
      document.removeEventListener("visibilitychange", hide);
      active.current?.cancel();
    };
  }, []);
  useEffect(() => {
    if (active.current && active.current.expected !== value) active.current.cancel();
  }, [value]);
  useEffect(() => {
    if (phase !== "done") return;
    const timer = window.setTimeout(() => setPhase("idle"), 1400);
    return () => clearTimeout(timer);
  }, [phase]);

  function toggle() {
    if (active.current) return active.current.stop();
    cancelCurrent?.();
    const Engine = engine();
    if (!Engine) return setError("unsupported");
    setError(undefined);
    setPhase("wait");
    try {
      const session = new Engine();
      session.lang = { ru: "ru-RU", kk: "kk-KZ", en: "en-US" }[speech];
      session.continuous = false;
      session.interimResults = true;
      let timer: number;
      let stopping = false;
      const current = { expected: value, cancel, stop };
      active.current = current;
      cancelCurrent = cancel;

      function end(issue?: Issue, cancelled = false) {
        if (active.current !== current) return;
        clearTimeout(timer);
        active.current = null;
        cancelCurrent = undefined;
        const changed = current.expected !== value;
        setError(cancelled ? undefined : issue ?? (changed ? undefined : "silent"));
        setPhase(changed && !issue && !cancelled ? "done" : "idle");
      }
      function cancel() {
        end(undefined, true);
        session.abort();
      }
      function stop() {
        if (stopping || active.current !== current) return;
        stopping = true;
        setPhase("finishing");
        clearTimeout(timer);
        timer = window.setTimeout(() => { end(); session.abort(); }, 4000);
        session.stop();
      }
      session.onstart = () => {
        if (active.current === current && !stopping) setPhase("listening");
      };
      session.onspeechend = stop;
      session.onresult = ({ results }) => {
        if (active.current !== current) return;
        // Each interim hypothesis replaces the previous one, preserving the original field.
        const words = Array.from(results, r => r[0].transcript.trim()).filter(Boolean).join(" ");
        if (!words) return;
        const prefix = value.trimEnd();
        current.expected = prefix ? prefix + (paragraph ? "\n" : " ") + words : words;
        onText(current.expected);
        if (!stopping) {
          clearTimeout(timer);
          timer = window.setTimeout(stop, 2200);
        }
      };
      session.onerror = ({ error }) => end(error === "no-speech" ? "silent" : error.endsWith("not-allowed") ? "denied" : "failed");
      session.onend = () => end();
      session.start();
    } catch {
      active.current?.cancel();
      setPhase("idle");
      setError("failed");
    }
  }

  const Icon = phase === "listening" ? Square : busy ? LoaderCircle : phase === "done" ? Check : Mic;
  return <div className={styles.wrap}>
    <div className={styles.row}>
      <button type="button" className={styles.trigger} data-phase={phase} aria-controls={field}
        aria-label={busy ? t.stop : t.idle} aria-pressed={busy} aria-describedby={field + "-voice"}
        disabled={phase === "finishing"} onClick={toggle}>
        <Icon size={18} aria-hidden="true" />
        {phase === "listening" && <span className={styles.wave} aria-hidden="true"><i/><i/><i/><i/><i/><i/><i/></span>}
        <span role="status">{t[phase]}</span>
      </button>
      <select className={styles.language} aria-label={t.language} value={speech} disabled={busy}
        onChange={e => setSpeech(e.target.value as Lang)}>
        {LANGS.map(l => <option key={l.id} value={l.id}>{l.short}</option>)}
      </select>
    </div>
    <small id={field + "-voice"} className={error ? "error" : "hint"} role={error ? "alert" : undefined}>
      {error ? t[error] : t.note}
    </small>
  </div>;
}

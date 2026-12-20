import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { BatteryCharging, Flame, Zap } from "lucide-react";
import { useT } from "../../lib/i18n";
import type { Powertrain } from "./parts";
import styles from "./Vehicle.module.css";

const bodies = ["sedan", "crossover", "minivan"] as const;
type Body = (typeof bodies)[number];
const powertrains: readonly Powertrain[] = ["ice", "hybrid", "ev"];
const fleetFiles: Record<Body, Record<Powertrain, string>> = {
  sedan: { ice: "car", hybrid: "sedan-hybrid", ev: "sedan-ev" },
  crossover: { ice: "crossover", hybrid: "crossover-hybrid", ev: "crossover-ev" },
  minivan: { ice: "minivan", hybrid: "minivan-hybrid", ev: "minivan-ev" },
};

const labels = {
  ru: ["Выберите тип кузова", "Седан", "Кроссовер", "Минивэн"],
  kk: ["Кузов түрін таңдаңыз", "Седан", "Кроссовер", "Минивэн"],
  en: ["Choose your body style", "Sedan", "Crossover", "Minivan"],
};

const ptLabels: Record<"ru" | "kk" | "en", { title: string; items: Record<Powertrain, string>; short: Record<Powertrain, string> }> = {
  ru: {
    title: "Силовая установка",
    items: { ice: "ДВС (Бензин)", hybrid: "Гибрид (HEV)", ev: "Электро (EV)" },
    short: { ice: "ДВС", hybrid: "Гибрид", ev: "Электро" },
  },
  kk: {
    title: "Қозғалтқыш түрі",
    items: { ice: "ІЖҚ (Бензин)", hybrid: "Гибрид (HEV)", ev: "Электр (EV)" },
    short: { ice: "ІЖҚ", hybrid: "Гибрид", ev: "Электр" },
  },
  en: {
    title: "Powertrain",
    items: { ice: "ICE (Gasoline)", hybrid: "Hybrid (HEV)", ev: "Electric (EV)" },
    short: { ice: "ICE", hybrid: "Hybrid", ev: "EV" },
  },
};

const profile = {
  sedan: "M3 21L4 14L17 12L29 5H48L62 13L78 16L81 21",
  crossover: "M3 21L4 12L10 3H46L60 11L77 13L81 21",
  minivan: "M3 21L4 5Q4 1 10 1H55L69 11L79 14L81 21",
};

const Vehicle = createContext<{
  body: Body;
  choose: (body: Body) => void;
  powertrain: Powertrain;
  choosePowertrain: (pt: Powertrain) => void;
}>({
  body: "sedan",
  choose: () => {},
  powertrain: "ice",
  choosePowertrain: () => {},
});

const storageKey = "autobrief.body";
const ptStorageKey = "autobrief.powertrain";

export function VehicleProvider({ children }: { children: ReactNode }) {
  const [body, setBody] = useState<Body>("sedan");
  const [powertrain, setPowertrain] = useState<Powertrain>("ice");

  useEffect(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      const match = bodies.find((b) => b === saved);
      if (match) setBody(match);
      const savedPt = localStorage.getItem(ptStorageKey);
      const ptMatch = powertrains.find((p) => p === savedPt);
      if (ptMatch) setPowertrain(ptMatch);
    } catch {
      /* Session only when storage is blocked. */
    }
  }, []);

  function choose(next: Body) {
    setBody(next);
    try {
      localStorage.setItem(storageKey, next);
    } catch {
      /* Session only. */
    }
  }

  function choosePowertrain(next: Powertrain) {
    setPowertrain(next);
    try {
      localStorage.setItem(ptStorageKey, next);
    } catch {
      /* Session only. */
    }
  }

  return (
    <Vehicle.Provider value={{ body, choose, powertrain, choosePowertrain }}>
      {children}
    </Vehicle.Provider>
  );
}

export function useVehicleFile() {
  const { body, powertrain } = useContext(Vehicle);
  return fleetFiles[body][powertrain];
}

export function usePowertrain() {
  const { powertrain, choosePowertrain } = useContext(Vehicle);
  return { powertrain, choosePowertrain };
}

export function PowertrainPicker({ compact = false }: { compact?: boolean }) {
  const { powertrain, choosePowertrain } = useContext(Vehicle);
  const { lang } = useT();
  const copy = ptLabels[lang];
  const icons: Record<Powertrain, ReactNode> = {
    ice: <Flame aria-hidden="true" />,
    hybrid: <BatteryCharging aria-hidden="true" />,
    ev: <Zap aria-hidden="true" />,
  };

  return (
    <div
      className={compact ? styles.ptCompact : styles.ptBar}
      role="group"
      aria-label={copy.title}
    >
      {powertrains.map((pt) => (
        <button
          type="button"
          key={pt}
          data-pt={pt}
          aria-pressed={powertrain === pt}
          onClick={() => choosePowertrain(pt)}
        >
          {icons[pt]}
          <span>{compact ? copy.short[pt] : copy.items[pt]}</span>
        </button>
      ))}
    </div>
  );
}

export function VehiclePicker() {
  const { body, choose } = useContext(Vehicle);
  const { lang } = useT();
  const names = labels[lang];
  return (
    <div className={styles.picker} role="group" aria-label={names[0]}>
      <span>{names[0]}</span>
      <div>
        {bodies.map((key, i) => (
          <button type="button" key={key} aria-pressed={body === key} onClick={() => choose(key)}>
            <svg
              viewBox="0 -1 84 31"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d={profile[key] + "H71M59 21H25M13 21H3"} />
              <circle cx="19" cy="21" r="5.5" />
              <circle cx="65" cy="21" r="5.5" />
            </svg>
            {names[i + 1]}
          </button>
        ))}
      </div>
      <PowertrainPicker />
    </div>
  );
}

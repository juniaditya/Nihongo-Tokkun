"use client";

import { useId } from "react";
import { Monitor, Moon, Sun } from "lucide-react";
import { LEVELS } from "@/lib/levels";
import { useAppSettings } from "./AppSettingsProvider";
import type { ThemePreference } from "@/lib/theme";

/** N5–N1 segmented control bound to the user's saved study level. */
export function LevelPicker({ compact = false }: { compact?: boolean }) {
  const labelId = useId();
  const { studyLevel, availableLevels, setStudyLevel, levelPending, levelError } = useAppSettings();
  const onlyOne = availableLevels.length <= 1;

  return (
    <div className={`settings-field${compact ? " is-compact" : ""}`}>
      <span className="settings-field-label" id={labelId}>Level belajar</span>
      <div className="level-switch-group settings-segment" role="group" aria-labelledby={labelId} aria-busy={levelPending}>
        {LEVELS.map((level) => {
          const available = availableLevels.includes(level);
          return (
            <button
              key={level}
              type="button"
              className="level-switch-btn"
              aria-pressed={studyLevel === level}
              disabled={!available || levelPending}
              title={available ? undefined : "Materi level ini belum tersedia"}
              onClick={() => void setStudyLevel(level)}
            >
              {level}
            </button>
          );
        })}
      </div>
      {levelError ? (
        <p className="settings-field-error" role="alert">{levelError}</p>
      ) : (
        <p className="settings-field-hint">
          {onlyOne ? `Saat ini baru ada materi ${availableLevels[0] ?? studyLevel}.` : "Mengatur isi Kursus, Cari Kotoba, dan Dashboard."}
        </p>
      )}
    </div>
  );
}

const THEME_OPTIONS: Array<{ value: ThemePreference; label: string; icon: typeof Sun }> = [
  { value: "light", label: "Terang", icon: Sun },
  { value: "dark", label: "Gelap", icon: Moon },
  { value: "system", label: "Sistem", icon: Monitor },
];

export function ThemePicker({ value, onChange, compact = false }: { value: ThemePreference; onChange: (value: ThemePreference) => void; compact?: boolean }) {
  const labelId = useId();
  return (
    <div className={`settings-field${compact ? " is-compact" : ""}`}>
      <span className="settings-field-label" id={labelId}>Tema</span>
      <div className="level-switch-group settings-segment" role="group" aria-labelledby={labelId}>
        {THEME_OPTIONS.map(({ value: option, label, icon: Icon }) => (
          <button key={option} type="button" className="level-switch-btn settings-segment-icon" aria-pressed={value === option} onClick={() => onChange(option)}>
            <Icon size={15} aria-hidden="true" /> {label}
          </button>
        ))}
      </div>
    </div>
  );
}

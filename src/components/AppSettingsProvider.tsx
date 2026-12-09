"use client";

import { createContext, useCallback, useContext, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { DEFAULT_APP_SETTINGS, type AppSettings } from "@/lib/settings";
import { LEGACY_LEVEL, type JlptLevel } from "@/lib/levels";

type AppSettingsContextValue = {
  settings: AppSettings;
  /** The user's active JLPT level (always one that has content). */
  studyLevel: JlptLevel;
  /** Levels with at least one lesson, easiest first. */
  availableLevels: string[];
  isAdmin: boolean;
  /** Saves the level to the profile and re-renders server data for it. */
  setStudyLevel: (level: JlptLevel) => Promise<void>;
  levelPending: boolean;
  levelError: string;
};

const AppSettingsContext = createContext<AppSettingsContextValue>({
  settings: DEFAULT_APP_SETTINGS,
  studyLevel: LEGACY_LEVEL,
  availableLevels: [LEGACY_LEVEL],
  isAdmin: false,
  setStudyLevel: async () => {},
  levelPending: false,
  levelError: "",
});

export function AppSettingsProvider({
  settings,
  studyLevel: initialLevel,
  availableLevels,
  isAdmin,
  children,
}: {
  settings: AppSettings;
  studyLevel: JlptLevel;
  availableLevels: string[];
  isAdmin: boolean;
  children: React.ReactNode;
}) {
  const router = useRouter();
  // Optimistic copy of the server value; the server value wins again after router.refresh().
  const [optimistic, setOptimistic] = useState<{ base: JlptLevel; value: JlptLevel } | null>(null);
  const studyLevel = optimistic && optimistic.base === initialLevel ? optimistic.value : initialLevel;
  const [levelError, setLevelError] = useState("");
  const [saving, setSaving] = useState(false);
  const [refreshing, startTransition] = useTransition();

  const setStudyLevel = useCallback(async (level: JlptLevel) => {
    if (level === studyLevel) return;
    setLevelError("");
    setOptimistic({ base: initialLevel, value: level });
    setSaving(true);
    try {
      const response = await fetch("/api/settings", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ scope: "user", studyLevel: level }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok || !body?.ok) throw new Error(body?.error || `HTTP ${response.status}`);
      startTransition(() => router.refresh());
    } catch (error) {
      setOptimistic(null);
      setLevelError(error instanceof Error ? error.message : String(error));
    } finally {
      setSaving(false);
    }
  }, [initialLevel, router, studyLevel]);

  const value = useMemo<AppSettingsContextValue>(() => ({
    settings,
    studyLevel,
    availableLevels,
    isAdmin,
    setStudyLevel,
    levelPending: saving || refreshing,
    levelError,
  }), [availableLevels, isAdmin, levelError, refreshing, saving, setStudyLevel, settings, studyLevel]);

  return <AppSettingsContext.Provider value={value}>{children}</AppSettingsContext.Provider>;
}

export function useAppSettings() {
  return useContext(AppSettingsContext);
}

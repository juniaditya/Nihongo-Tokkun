"use client";

import { useCallback, useEffect, useState } from "react";

import { THEME_STORAGE_KEY, type ThemePreference } from "@/lib/theme";

export type { ThemePreference };

function resolve(pref: ThemePreference): "light" | "dark" {
  if (pref !== "system") return pref;
  return window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
}

function readPreference(): ThemePreference {
  const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
  return saved === "light" || saved === "dark" || saved === "system" ? saved : "dark";
}

export function useTheme() {
  // Server render uses "dark"; synced from storage after mount (the pre-paint script already set <html>).
  const [preference, setPreferenceState] = useState<ThemePreference>("dark");
  const [resolved, setResolved] = useState<"light" | "dark">("dark");

  useEffect(() => {
    const pref = readPreference();
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPreferenceState(pref);
    setResolved(resolve(pref));
  }, []);

  useEffect(() => {
    if (preference !== "system") return;
    const media = window.matchMedia("(prefers-color-scheme: light)");
    const onChange = () => {
      const next = resolve("system");
      setResolved(next);
      document.documentElement.setAttribute("data-theme", next);
    };
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, [preference]);

  const setPreference = useCallback((pref: ThemePreference) => {
    const next = resolve(pref);
    setPreferenceState(pref);
    setResolved(next);
    document.documentElement.setAttribute("data-theme", next);
    try { window.localStorage.setItem(THEME_STORAGE_KEY, pref); } catch { /* storage unavailable */ }
  }, []);

  return { preference, resolved, setPreference };
}

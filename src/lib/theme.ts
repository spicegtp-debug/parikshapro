"use client";

import { useEffect, useState } from "react";

export type ThemeMode = "light" | "dark";

const THEME_STORAGE_KEY = "parikshapro_theme_v1";
const THEME_UPDATED_EVENT = "parikshapro-theme-updated";

export function getStoredTheme(): ThemeMode {
  if (typeof window === "undefined") return "light";
  try {
    const val = window.localStorage.getItem(THEME_STORAGE_KEY);
    return val === "dark" ? "dark" : "light";
  } catch {
    return "light";
  }
}

export function applyThemeToDocument(mode: ThemeMode): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  if (mode === "dark") {
    root.classList.add("dark");
  } else {
    root.classList.remove("dark");
  }
}

export function saveThemeMode(mode: ThemeMode): void {
  applyThemeToDocument(mode);
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, mode);
    window.dispatchEvent(new CustomEvent(THEME_UPDATED_EVENT));
  } catch {
    // Ignore storage quota errors
  }
}

export function useThemeMode(): [ThemeMode, (next: ThemeMode) => void, boolean] {
  const [theme, setTheme] = useState<ThemeMode>("light");
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    const sync = () => {
      const current = getStoredTheme();
      setTheme(current);
      applyThemeToDocument(current);
      setMounted(true);
    };
    const raf = requestAnimationFrame(sync);
    window.addEventListener(THEME_UPDATED_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener(THEME_UPDATED_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  const updateTheme = (next: ThemeMode) => {
    setTheme(next);
    saveThemeMode(next);
  };

  return [theme, updateTheme, mounted];
}

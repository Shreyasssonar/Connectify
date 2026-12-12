import { createContext, useContext } from "react";
import {
  APP_THEMES,
  DEFAULT_APP_THEME_ID,
  DEFAULT_THEME_PRESET_ID,
  HERO_UI_THEME_PRESETS,
} from "../data/herouiThemePresets";

export const ThemeContext = createContext(null);

const PRESET_IDS = new Set(HERO_UI_THEME_PRESETS.map((p) => p.id));
const APP_THEME_MAP = new Map(APP_THEMES.map((t) => [t.id, t]));

export function isValidThemePreset(presetId) {
  return PRESET_IDS.has(presetId);
}

export function isValidAppTheme(themeId) {
  return APP_THEME_MAP.has(themeId);
}

export function getAppThemeMeta(themeId) {
  return APP_THEME_MAP.get(themeId) || APP_THEME_MAP.get(DEFAULT_APP_THEME_ID);
}

/** apply preset to `<html>` immediately so `--accent` updates before paint. */
export function applyThemePresetToDocument(presetId) {
  const id = isValidThemePreset(presetId) ? presetId : DEFAULT_THEME_PRESET_ID;
  document.documentElement.setAttribute("data-theme-preset", id);
}

export function applyAppThemeToDocument(themeId) {
  const meta = getAppThemeMeta(themeId);
  const root = document.documentElement;
  root.setAttribute("data-app-theme", meta.id);
  root.classList.toggle("dark", meta.mode === "dark");
  root.setAttribute("data-theme", meta.mode);
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error("useTheme must be used within ThemeProvider");
  }
  return ctx;
}

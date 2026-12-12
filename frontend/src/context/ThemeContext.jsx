import { useEffect, useLayoutEffect, useState } from "react";
import {
  DEFAULT_APP_THEME_ID,
  DEFAULT_THEME_PRESET_ID,
} from "../data/herouiThemePresets";
import {
  applyAppThemeToDocument,
  applyThemePresetToDocument,
  getAppThemeMeta,
  isValidAppTheme,
  isValidThemePreset,
  ThemeContext,
} from "./theme";

function readStoredAppTheme() {
  const stored = localStorage.getItem("app-theme");
  if (stored && isValidAppTheme(stored)) return stored;
  return DEFAULT_APP_THEME_ID;
}

function readStoredThemePreset() {
  const themePreset = localStorage.getItem("theme-preset");
  if (themePreset && isValidThemePreset(themePreset)) return themePreset;
  return DEFAULT_THEME_PRESET_ID;
}

export function ThemeProvider({ children }) {
  const [appTheme, setAppThemeState] = useState(readStoredAppTheme);
  const [themePreset, setThemePresetState] = useState(readStoredThemePreset);

  const meta = getAppThemeMeta(appTheme);
  const theme = meta.mode;

  useLayoutEffect(() => {
    applyAppThemeToDocument(appTheme);
  }, [appTheme]);

  useLayoutEffect(() => {
    applyThemePresetToDocument(themePreset);
  }, [themePreset]);

  useEffect(() => {
    localStorage.setItem("app-theme", appTheme);
    localStorage.setItem("theme", theme);
    localStorage.setItem("theme-preset", themePreset);
  }, [appTheme, theme, themePreset]);

  const setAppTheme = (next) => {
    setAppThemeState((prev) => {
      const resolved = typeof next === "function" ? next(prev) : next;
      return isValidAppTheme(resolved) ? resolved : DEFAULT_APP_THEME_ID;
    });
  };

  const setTheme = (nextMode) => {
    if (nextMode === "light") {
      setAppThemeState((prev) =>
        prev === "soft-lavender" ? "soft-lavender" : "arctic-minimal",
      );
    } else {
      setAppThemeState((prev) =>
        prev === "obsidian-glass" || prev === "midnight-aurora" ? prev : "nexus-dark",
      );
    }
  };

  const toggleTheme = () => {
    setTheme(theme === "dark" ? "light" : "dark");
  };

  const setThemePreset = (next) => {
    setThemePresetState((prev) => {
      const resolved = typeof next === "function" ? next(prev) : next;
      return isValidThemePreset(resolved) ? resolved : DEFAULT_THEME_PRESET_ID;
    });
  };

  const value = {
    theme,
    setTheme,
    toggleTheme,
    appTheme,
    setAppTheme,
    themePreset,
    setThemePreset,
  };

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

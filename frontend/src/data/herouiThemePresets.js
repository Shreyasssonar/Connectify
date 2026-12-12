export const APP_THEMES = [
  {
    id: "nexus-dark",
    name: "Nexus Dark",
    subtitle: "Default • Layered dark architecture",
    mode: "dark",
    preview: {
      bg: "#121316",
      surface: "#272A32",
      accent: "#6366F1",
      secondary: "#A855F7",
      text: "#F3F4F6",
    },
  },
  {
    id: "midnight-aurora",
    name: "Midnight Aurora",
    subtitle: "Deep emerald glass",
    mode: "dark",
    preview: {
      bg: "#061B16",
      surface: "#12332B",
      accent: "#6757F5",
      secondary: "#22D3EE",
      text: "#F4F8F6",
    },
  },
  {
    id: "arctic-minimal",
    name: "Arctic Minimal",
    subtitle: "Crisp light glass",
    mode: "light",
    preview: {
      bg: "#F3F7FA",
      surface: "#FFFFFF",
      accent: "#6757F5",
      secondary: "#369CFF",
      text: "#0F172A",
    },
  },
  {
    id: "obsidian-glass",
    name: "Obsidian Glass",
    subtitle: "Dark neutral glass",
    mode: "dark",
    preview: {
      bg: "#09090B",
      surface: "#1C1C22",
      accent: "#6757F5",
      secondary: "#8B5CF6",
      text: "#FAFAFA",
    },
  },
  {
    id: "soft-lavender",
    name: "Soft Lavender",
    subtitle: "Pastel lavender light",
    mode: "light",
    preview: {
      bg: "#F4F1FF",
      surface: "#FFFFFF",
      accent: "#6757F5",
      secondary: "#8B5CF6",
      text: "#1E1B4B",
    },
  },
];

export const DEFAULT_APP_THEME_ID = "nexus-dark";

/** HeroUI-style accent presets (Theme Builder palette). IDs match `data-theme-preset` in CSS. */
export const HERO_UI_THEME_PRESETS = [
  {
    id: "default",
    label: "Aurora Violet",
    swatch:
      "radial-gradient(circle at 30% 25%, #8B5CF6, #6757F5 55%, #369CFF)",
  },
  {
    id: "sky",
    label: "Sky",
    swatch:
      "radial-gradient(circle at 30% 25%, oklch(0.9 0.08 220), oklch(0.72 0.12 225) 55%, oklch(0.62 0.1 230))",
  },
  {
    id: "lavender",
    label: "Lavender",
    swatch:
      "radial-gradient(circle at 30% 25%, oklch(0.88 0.1 290), oklch(0.72 0.14 285) 55%, oklch(0.58 0.16 280))",
  },
  {
    id: "mint",
    label: "Mint",
    swatch:
      "radial-gradient(circle at 30% 25%, oklch(0.92 0.1 165), oklch(0.75 0.14 160) 55%, oklch(0.62 0.12 155))",
  },
  {
    id: "spotify",
    label: "Emerald",
    swatch:
      "radial-gradient(circle at 30% 25%, oklch(0.78 0.22 145), oklch(0.62 0.2 145) 55%, oklch(0.48 0.18 145))",
  },
  {
    id: "discord",
    label: "Indigo",
    swatch:
      "radial-gradient(circle at 30% 25%, oklch(0.58 0.2 275), oklch(0.48 0.18 275) 55%, oklch(0.4 0.16 275))",
  },
];

export const DEFAULT_THEME_PRESET_ID = "default";

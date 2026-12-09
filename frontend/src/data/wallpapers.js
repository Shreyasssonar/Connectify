export const WALLPAPER_SECTIONS = [
  { id: "desktop", title: "Desktop" },
  { id: "abstract", title: "Abstract" },
];

export const WALLPAPERS = [
  {
    id: "desert-night",
    category: "desktop",
    label: "Desert Night",
    url: "/wallpapers/desert-night.jpg",
  },
  {
    id: "misty-peak",
    category: "desktop",
    label: "Misty Peak",
    url: "/wallpapers/misty-peak.jpg",
  },
  {
    id: "oceanic-curves",
    category: "abstract",
    label: "Oceanic Curves",
    url: "/wallpapers/oceanic-curves.jpg",
  },
];

export function frameStyleFromUrl(url) {
  return {
    backgroundImage: `url("${url}")`,
    backgroundSize: "cover",
    backgroundPosition: "center",
  };
}

export function getWallpaperById(id) {
  return WALLPAPERS.find((w) => w.id === id) ?? WALLPAPERS[0];
}

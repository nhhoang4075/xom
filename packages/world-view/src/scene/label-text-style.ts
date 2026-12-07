const FALLBACK_FONT = "system-ui, sans-serif";

export const labelFont = (): string => {
  if (typeof document === "undefined") return FALLBACK_FONT;
  const family = getComputedStyle(document.documentElement).getPropertyValue("--xom-font-sans").trim();
  return family || FALLBACK_FONT;
};

export const labelResolution = (): number => Math.min(3, Math.max(2, window.devicePixelRatio || 1));

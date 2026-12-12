export function getTurnstileSiteKey(value: string | undefined): string | null {
  const siteKey = value?.trim();
  return siteKey || null;
}

export function resolveHumanCheckToken(siteKey: string | null, widgetToken: string | null): string | null {
  if (!siteKey) return "dev";
  return widgetToken?.trim() || null;
}

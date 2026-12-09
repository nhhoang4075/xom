const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

export function parseAssetsUrl(raw: string | undefined): string {
  const value = raw?.trim() ?? "";
  if (value === "") return "";
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`NEXT_PUBLIC_ASSETS_URL is not a valid URL: ${value}`);
  }
  const local = LOCAL_HOSTS.has(url.hostname);
  if (url.protocol !== "https:" && !(url.protocol === "http:" && local))
    throw new Error(`NEXT_PUBLIC_ASSETS_URL must be an https URL (http only for localhost): ${value}`);
  if (url.search !== "" || url.hash !== "")
    throw new Error(`NEXT_PUBLIC_ASSETS_URL must not have a query or fragment: ${value}`);
  return `${url.origin}${url.pathname}`.replace(/\/+$/, "");
}

export function worldAssetUrl(path: string, assetsUrl = ""): string {
  return `${assetsUrl}/world/${path.replace(/^\/+/, "")}`;
}

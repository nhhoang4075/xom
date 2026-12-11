export interface LibraryInstall {
  libraryUrl: string;
  token: string | null;
}

const KEYS = ["addLibrary", "token"] as const;

function takeFrom(params: URLSearchParams): LibraryInstall | null {
  const libraryUrl = params.get("addLibrary");
  const token = params.get("token");
  for (const key of KEYS) params.delete(key);
  return libraryUrl ? { libraryUrl, token } : null;
}

export function readLibraryInstall(href: string): { install: LibraryInstall | null; cleanHref: string } {
  const url = new URL(href);
  const fromHash = takeFrom(new URLSearchParams(url.hash.slice(1)));
  const hash = new URLSearchParams(url.hash.slice(1));
  for (const key of KEYS) hash.delete(key);
  const query = new URLSearchParams(url.search);
  const fromQuery = takeFrom(query);
  const search = query.toString();
  const rest = hash.toString();
  return {
    install: fromHash ?? fromQuery,
    cleanHref: `${url.pathname}${search ? `?${search}` : ""}${rest ? `#${rest}` : ""}`,
  };
}

type Listener = (install: LibraryInstall) => void;

let pending: LibraryInstall | null = null;
const listeners = new Set<Listener>();

function capture(): LibraryInstall | null {
  const { install, cleanHref } = readLibraryInstall(window.location.href);
  if (install) window.history.replaceState(window.history.state, "", cleanHref);
  return install;
}

function onHashChange(event: HashChangeEvent): void {
  const install = capture();
  if (!install) return;
  event.stopImmediatePropagation();
  if (listeners.size === 0) pending = install;
  for (const listener of listeners) listener(install);
}

if (typeof window !== "undefined") {
  pending = capture();
  window.addEventListener("hashchange", onHashChange, true);
}

export function watchLibraryInstall(listener: Listener): () => void {
  listeners.add(listener);
  const waiting = pending;
  pending = null;
  if (waiting) listener(waiting);
  return () => {
    listeners.delete(listener);
  };
}

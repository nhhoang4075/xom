import type { LibraryItems } from "@excalidraw/excalidraw/types";

const HOST = "raw.githubusercontent.com";
const PATH_PREFIX = "/excalidraw/excalidraw-libraries/main/";

export function libraryStorage(userId: string) {
  const key = `xom:whiteboard-library:${userId}`;
  return {
    load: async (): Promise<{ libraryItems: LibraryItems } | null> => {
      try {
        const raw = window.localStorage.getItem(key);
        return raw ? { libraryItems: JSON.parse(raw) as LibraryItems } : null;
      } catch {
        return null;
      }
    },
    save: async ({ libraryItems }: { libraryItems: LibraryItems }): Promise<void> => {
      try {
        window.localStorage.setItem(key, JSON.stringify(libraryItems));
      } catch {}
    },
  };
}

export function isAllowedLibraryUrl(url: string): boolean {
  if (/\.\.|%2e/i.test(url)) return false;
  try {
    const parsed = new URL(url);
    return (
      parsed.protocol === "https:" &&
      parsed.hostname === HOST &&
      parsed.pathname.startsWith(PATH_PREFIX) &&
      parsed.pathname.endsWith(".excalidrawlib")
    );
  } catch {
    return false;
  }
}

import type { LibraryItems } from "@excalidraw/excalidraw/types";

const KEY = "xom:whiteboard-library";
const ALLOWED_PREFIX = "https://raw.githubusercontent.com/excalidraw/excalidraw-libraries/main/";

export const libraryStorage = {
  load: async (): Promise<{ libraryItems: LibraryItems } | null> => {
    try {
      const raw = window.localStorage.getItem(KEY);
      return raw ? { libraryItems: JSON.parse(raw) as LibraryItems } : null;
    } catch {
      return null;
    }
  },
  save: async ({ libraryItems }: { libraryItems: LibraryItems }): Promise<void> => {
    try {
      window.localStorage.setItem(KEY, JSON.stringify(libraryItems));
    } catch {}
  },
};

export function isAllowedLibraryUrl(url: string): boolean {
  return url.startsWith(ALLOWED_PREFIX);
}

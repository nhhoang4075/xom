import type { LibraryItems } from "@excalidraw/excalidraw/types";
import type { LibraryItem, WhiteboardLibrary } from "@xom/protocol";
import { isConflictError } from "#src/lib/optimistic-patch.ts";
import { mergeLibraryItems } from "./library-merge.ts";

const SOURCES = [
  { host: "libraries.excalidraw.com", pathPrefix: "/libraries/" },
  { host: "raw.githubusercontent.com", pathPrefix: "/excalidraw/excalidraw-libraries/main/" },
] as const;

export interface LibraryRemote {
  get(): Promise<WhiteboardLibrary>;
  put(items: LibraryItem[], baseVersion: number): Promise<WhiteboardLibrary>;
}

export function sharedLibraryStorage(remote: LibraryRemote, readOnly: boolean) {
  let version = 0;
  return {
    load: async (): Promise<{ libraryItems: LibraryItems }> => {
      const current = await remote.get();
      version = current.version;
      return { libraryItems: current.items as unknown as LibraryItems };
    },
    save: async ({ libraryItems }: { libraryItems: LibraryItems }): Promise<void> => {
      if (readOnly) return;
      const local = libraryItems as unknown as LibraryItem[];
      try {
        version = (await remote.put(local, version)).version;
      } catch (error) {
        if (!isConflictError(error)) throw error;
        const latest = await remote.get();
        version = (await remote.put(mergeLibraryItems(latest.items, local), latest.version)).version;
      }
    },
  };
}

export function isAllowedLibraryUrl(url: string): boolean {
  if (/\.\.|%2e/i.test(url)) return false;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:" || parsed.username || parsed.password || parsed.port) return false;
    return SOURCES.some(
      (source) =>
        parsed.hostname === source.host &&
        parsed.pathname.startsWith(source.pathPrefix) &&
        parsed.pathname.endsWith(".excalidrawlib"),
    );
  } catch {
    return false;
  }
}

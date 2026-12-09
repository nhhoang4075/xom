import type { Configuration } from "@hocuspocus/server";
import { loadBoardState, saveBoardState } from "@xom/services";
import * as Y from "yjs";

type StorageDeps = Parameters<typeof saveBoardState>[0];

export function boardStorage(deps: StorageDeps): Partial<Configuration> {
  const contributors = new Map<string, Set<string>>();
  return {
    debounce: 2000,
    maxDebounce: 10_000,
    async onLoadDocument({ documentName, document }) {
      const state = await loadBoardState(deps, documentName);
      if (state) Y.applyUpdate(document, state);
    },
    async onChange({ documentName, context }) {
      if (typeof context?.userId !== "string") return;
      const users = contributors.get(documentName) ?? new Set<string>();
      contributors.set(documentName, users.add(context.userId));
    },
    async onStoreDocument({ documentName, document }) {
      const users = contributors.get(documentName) ?? new Set<string>();
      contributors.delete(documentName);
      try {
        await saveBoardState(deps, {
          name: documentName,
          state: Y.encodeStateAsUpdate(document),
          contributorIds: [...users],
        });
      } catch (error) {
        contributors.set(documentName, new Set([...users, ...(contributors.get(documentName) ?? [])]));
        throw error;
      }
    },
  };
}

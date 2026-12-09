import type { Configuration } from "@hocuspocus/server";
import { loadBoardState, saveBoardState } from "@xom/services";
import * as Y from "yjs";

export const BOARD_DEBOUNCE_MS = 2000;
export const BOARD_MAX_DEBOUNCE_MS = 10_000;

export interface BoardStore {
  load(name: string): Promise<Uint8Array | null>;
  save(input: { name: string; state: Uint8Array; contributorIds: readonly string[] }): Promise<void>;
}

export interface BoardTiming {
  debounce: number;
  maxDebounce: number;
}

export function boardStoreOf(deps: Parameters<typeof saveBoardState>[0]): BoardStore {
  return {
    load: (name) => loadBoardState(deps, name),
    save: (input) => saveBoardState(deps, input),
  };
}

export function boardStorage(
  store: BoardStore,
  timing: BoardTiming = { debounce: BOARD_DEBOUNCE_MS, maxDebounce: BOARD_MAX_DEBOUNCE_MS },
): Partial<Configuration> {
  const contributors = new Map<string, Set<string>>();
  return {
    debounce: timing.debounce,
    maxDebounce: timing.maxDebounce,
    async onLoadDocument({ documentName, document }) {
      const state = await store.load(documentName);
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
        await store.save({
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

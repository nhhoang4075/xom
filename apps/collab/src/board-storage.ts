import type { Configuration } from "@hocuspocus/server";
import { randomIds, wallClock } from "@xom/adapters";
import { AppError, loadBoardState, type SaveBoardStateInput, saveBoardState } from "@xom/services";
import * as Y from "yjs";

export const BOARD_DEBOUNCE_MS = 2000;
export const BOARD_MAX_DEBOUNCE_MS = 10_000;

export interface BoardStore {
  load(name: string): Promise<Uint8Array | null>;
  save(input: SaveBoardStateInput): Promise<void>;
}

export interface BoardTiming {
  debounce: number;
  maxDebounce: number;
}

export interface BoardStorageOptions {
  onContributionsSaved?: () => void;
}

type Contribution = SaveBoardStateInput["contributions"][number];

interface PendingContributions {
  collecting: Map<string, Contribution>;
  retry: readonly Contribution[];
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
  options: BoardStorageOptions = {},
): Partial<Configuration> {
  const pending = new Map<string, PendingContributions>();
  return {
    debounce: timing.debounce,
    maxDebounce: timing.maxDebounce,
    async onLoadDocument({ documentName, document }) {
      const state = await store.load(documentName);
      if (state) Y.applyUpdate(document, state);
    },
    async onChange({ documentName, connection, context }) {
      if (!connection || connection.readOnly || typeof context?.userId !== "string") return;
      const { userId } = context;
      const board = pending.get(documentName) ?? { collecting: new Map(), retry: [] };
      const contribution = board.collecting.get(userId) ?? {
        busEventId: randomIds.uuid(),
        userId,
        updates: [],
      };
      contribution.updates.push({ id: randomIds.uuid(), updatedAt: wallClock.now() });
      board.collecting.set(userId, contribution);
      pending.set(documentName, board);
    },
    async onStoreDocument(payload) {
      const { documentName, document, instance } = payload;
      const board = pending.get(documentName);
      const contributions = board ? [...board.retry, ...board.collecting.values()] : [];
      pending.delete(documentName);
      try {
        await store.save({
          name: documentName,
          state: Y.encodeStateAsUpdate(document),
          contributions,
        });
        if (contributions.length > 0) options.onContributionsSaved?.();
      } catch (error) {
        if (error instanceof AppError && error.code === "not_found") return;
        if (contributions.length) {
          pending.set(documentName, {
            collecting: pending.get(documentName)?.collecting ?? new Map(),
            retry: contributions,
          });
        }
        void instance.storeDocumentHooks(document, payload);
        throw error;
      }
    },
  };
}

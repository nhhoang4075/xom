import type { Configuration } from "@hocuspocus/server";
import { randomIds, wallClock } from "@xom/adapters";
import {
  AppError,
  loadCollabDocState,
  type SaveCollabDocStateInput,
  saveCollabDocState,
} from "@xom/services";
import * as Y from "yjs";
import { notePreviewOf } from "#src/note-preview.ts";

export const COLLAB_DEBOUNCE_MS = 2000;
export const COLLAB_MAX_DEBOUNCE_MS = 10_000;

export interface CollabStore {
  load(name: string): Promise<Uint8Array | null>;
  save(input: SaveCollabDocStateInput): Promise<void>;
}

export interface CollabTiming {
  debounce: number;
  maxDebounce: number;
}

export interface CollabStorageOptions {
  onContributionsSaved?: () => void;
}

type Contribution = SaveCollabDocStateInput["contributions"][number];

interface PendingContributions {
  collecting: Map<string, Contribution>;
  retry: readonly Contribution[];
}

export function collabStoreOf(deps: Parameters<typeof saveCollabDocState>[0]): CollabStore {
  return {
    load: (name) => loadCollabDocState(deps, name),
    save: (input) => saveCollabDocState(deps, input),
  };
}

export function collabStorage(
  store: CollabStore,
  timing: CollabTiming = { debounce: COLLAB_DEBOUNCE_MS, maxDebounce: COLLAB_MAX_DEBOUNCE_MS },
  options: CollabStorageOptions = {},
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
      const batch = pending.get(documentName) ?? { collecting: new Map(), retry: [] };
      const contribution = batch.collecting.get(userId) ?? {
        busEventId: randomIds.uuid(),
        userId,
        updates: [],
      };
      contribution.updates.push({ id: randomIds.uuid(), updatedAt: wallClock.now() });
      batch.collecting.set(userId, contribution);
      pending.set(documentName, batch);
    },
    async onStoreDocument(payload) {
      const { documentName, document, instance } = payload;
      const batch = pending.get(documentName);
      const contributions = batch ? [...batch.retry, ...batch.collecting.values()] : [];
      pending.delete(documentName);
      const textPreview = notePreviewOf(documentName, document);
      try {
        await store.save({
          name: documentName,
          state: Y.encodeStateAsUpdate(document),
          ...(textPreview === null ? {} : { textPreview }),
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

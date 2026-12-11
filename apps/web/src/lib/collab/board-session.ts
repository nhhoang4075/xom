import { HocuspocusProvider } from "@hocuspocus/provider";
import { accessTokens } from "#src/lib/api/client.ts";
import { BoardDocument } from "./board-document.ts";
import { type BoardStatus, INITIAL_BOARD_STATUS } from "./board-status.ts";
import { revivePresence } from "./presence.ts";
import type { SyncElement } from "./scene-sync.ts";
import { COLLAB_URL } from "./url.ts";

const MEMBER_CHANGED_CLOSE = 4403;
const MAX_AUTH_RETRIES = 3;

export type BoardElement = SyncElement;
export type BoardFile = { id: string };

export class BoardSession {
  readonly board = new BoardDocument<BoardElement, BoardFile>();
  readonly provider: HocuspocusProvider;
  private status: BoardStatus = INITIAL_BOARD_STATUS;
  private listeners = new Set<() => void>();
  private authRetries = 0;
  private users = 0;
  private closed = false;

  constructor(
    readonly name: string,
    private onDispose: () => void,
  ) {
    this.provider = new HocuspocusProvider({
      url: COLLAB_URL,
      name,
      document: this.board.doc,
      token: async () => (await accessTokens.ready()) ?? "",
      onStatus: ({ status }) => this.update({ connected: status === "connected" }),
      onDisconnect: () => this.update({ connected: false, synced: false }),
      onSynced: ({ state }) => {
        this.update({ synced: state, everSynced: this.status.everSynced || state });
        this.disposeIfIdle();
      },
      onUnsyncedChanges: ({ number }) => {
        this.update({ unsyncedChanges: number });
        this.disposeIfIdle();
      },
      onAuthenticated: ({ scope }) => {
        this.authRetries = 0;
        this.update({ readOnly: scope === "readonly", refusal: null });
      },
      onAuthenticationFailed: ({ reason }) => {
        void this.authFailed(reason);
      },
      onClose: ({ event }) => {
        if (event.code !== MEMBER_CHANGED_CLOSE || this.closed) return;
        this.provider.disconnect();
        void this.provider.connect();
      },
    });
  }

  snapshot = (): BoardStatus => this.status;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  retain(): void {
    this.users++;
    if (this.provider.awareness) revivePresence(this.provider.awareness);
  }

  release(): void {
    this.users--;
    this.provider.awareness?.setLocalState(null);
    this.disposeIfIdle();
  }

  private disposeIfIdle(): void {
    if (this.users > 0 || this.closed) return;
    if (this.provider.hasUnsyncedChanges && !this.status.refusal && !this.status.readOnly) return;
    this.closed = true;
    this.provider.destroy();
    this.onDispose();
  }

  private async authFailed(reason: string): Promise<void> {
    const retryable = reason === "token_expired" || reason === "unauthenticated";
    if (retryable && this.authRetries++ < MAX_AUTH_RETRIES) {
      await accessTokens.refresh();
      this.provider.disconnect();
      void this.provider.connect();
      return;
    }
    this.update({
      refusal: retryable ? "unauthenticated" : reason === "doc_not_found" ? "doc_not_found" : "forbidden",
    });
    this.disposeIfIdle();
  }

  private update(patch: Partial<BoardStatus>): void {
    this.status = { ...this.status, ...patch };
    for (const listener of this.listeners) listener();
  }
}

const sessions = new Map<string, BoardSession>();

export function openBoard(name: string): BoardSession {
  let session = sessions.get(name);
  if (!session) {
    session = new BoardSession(name, () => sessions.delete(name));
    sessions.set(name, session);
  }
  session.retain();
  return session;
}

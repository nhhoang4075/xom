import type { ChatMessageDto, ServerMessage } from "@xom/protocol";

type RealtimeDmMessage = Extract<ServerMessage, { type: "chat:message" }>["chatMessage"];

export type DmThreadEntry = {
  chatMessageId: string | null;
  clientMsgId: string | null;
  senderId: string;
  senderName: string | null;
  text: string;
  chatImageId?: string | undefined;
  createdAt: number;
  status: "sending" | "sent" | "failed";
  errorCode?: string;
};

const EMPTY_ENTRIES: readonly DmThreadEntry[] = [];

function fromHistory(chatMessage: ChatMessageDto): DmThreadEntry {
  return {
    chatMessageId: chatMessage.chatMessageId,
    clientMsgId: null,
    senderId: chatMessage.sender.userId,
    senderName: chatMessage.sender.displayName,
    text: chatMessage.text,
    ...(chatMessage.chatImageId ? { chatImageId: chatMessage.chatImageId } : {}),
    createdAt: Date.parse(chatMessage.createdAt),
    status: "sent",
  };
}

function fromRealtime(chatMessage: RealtimeDmMessage): DmThreadEntry {
  return {
    chatMessageId: chatMessage.chatMessageId,
    clientMsgId: null,
    senderId: chatMessage.senderId,
    senderName: null,
    text: chatMessage.text,
    ...(chatMessage.chatImageId ? { chatImageId: chatMessage.chatImageId } : {}),
    createdAt: chatMessage.t,
    status: "sent",
  };
}

function mergeEntry(current: DmThreadEntry, next: DmThreadEntry): DmThreadEntry {
  return {
    ...current,
    ...next,
    clientMsgId: next.clientMsgId ?? current.clientMsgId,
    senderName: next.senderName ?? current.senderName,
    errorCode: next.errorCode ?? current.errorCode,
    status: next.chatMessageId ? "sent" : next.status,
  };
}

export function mergeDmMessages(
  current: readonly DmThreadEntry[],
  additions: readonly DmThreadEntry[],
): DmThreadEntry[] {
  const merged = new Map<string, DmThreadEntry>();
  for (const entry of [...current, ...additions]) {
    const key = entry.chatMessageId
      ? `chatMessage:${entry.chatMessageId}`
      : `clientMsg:${entry.clientMsgId ?? `${entry.senderId}:${entry.createdAt}:${entry.text}`}`;
    const previous = merged.get(key);
    merged.set(key, previous ? mergeEntry(previous, entry) : entry);
  }
  return [...merged.values()].sort((a, b) => {
    if (a.createdAt !== b.createdAt) return a.createdAt - b.createdAt;
    return (a.chatMessageId ?? a.clientMsgId ?? "").localeCompare(b.chatMessageId ?? b.clientMsgId ?? "");
  });
}

export function reconcileDmMessage(
  messages: readonly DmThreadEntry[],
  clientMsgId: string,
  chatMessageId: string,
): DmThreadEntry[] {
  return mergeDmMessages(
    [],
    messages.map((entry) =>
      entry.clientMsgId === clientMsgId
        ? { ...entry, chatMessageId, status: "sent", errorCode: undefined }
        : entry,
    ),
  );
}

export class DmThreadStore {
  private readonly entries = new Map<string, readonly DmThreadEntry[]>();
  private readonly listeners = new Set<() => void>();
  private readonly acknowledgements = new Map<
    string,
    { resolve: () => void; reject: (error: Error) => void }
  >();
  private selfUserId = "";

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getMessages(userId: string): readonly DmThreadEntry[] {
    return this.entries.get(userId) ?? EMPTY_ENTRIES;
  }

  setSelfUserId(userId: string): void {
    this.selfUserId = userId;
  }

  waitForAcknowledgement(clientMsgId: string): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      this.acknowledgements.set(clientMsgId, { resolve, reject });
    });
  }

  mergeHistory(userId: string, chatMessages: readonly ChatMessageDto[]): void {
    const additions = chatMessages.filter((message) => message.channel === "dm").map(fromHistory);
    this.setMessages(userId, mergeDmMessages(this.getMessages(userId), additions));
  }

  receive(chatMessage: RealtimeDmMessage): void {
    if (chatMessage.channel !== "dm") return;
    const userId = chatMessage.senderId === this.selfUserId ? chatMessage.toUserId : chatMessage.senderId;
    if (!userId) return;
    const current = this.getMessages(userId);
    this.setMessages(userId, mergeDmMessages(current, [fromRealtime(chatMessage)]));
  }

  addPending(
    userId: string,
    clientMsgId: string,
    text: string,
    senderName: string,
    createdAt = Date.now(),
    chatImageId?: string,
  ): void {
    this.setMessages(
      userId,
      mergeDmMessages(this.getMessages(userId), [
        {
          chatMessageId: null,
          clientMsgId,
          senderId: this.selfUserId,
          senderName,
          text,
          ...(chatImageId ? { chatImageId } : {}),
          createdAt,
          status: "sending",
        },
      ]),
    );
  }

  acknowledge(clientMsgId: string, chatMessageId: string): void {
    this.updateEntry(clientMsgId, (entry) => ({
      ...entry,
      chatMessageId,
      status: "sent",
      errorCode: undefined,
    }));
    this.acknowledgements.get(clientMsgId)?.resolve();
    this.acknowledgements.delete(clientMsgId);
  }

  reject(clientMsgId: string, errorCode: string): void {
    this.updateEntry(clientMsgId, (entry) => ({ ...entry, status: "failed", errorCode }));
    this.acknowledgements.get(clientMsgId)?.reject(new Error(errorCode));
    this.acknowledgements.delete(clientMsgId);
  }

  retry(clientMsgId: string): { userId: string; text: string } | null {
    for (const [userId, entries] of this.entries) {
      const entry = entries.find((item) => item.clientMsgId === clientMsgId);
      if (!entry) continue;
      this.updateEntry(clientMsgId, (item) => ({ ...item, status: "sending", errorCode: undefined }));
      return { userId, text: entry.text };
    }
    return null;
  }

  remove(chatMessageId: string): void {
    let changed = false;
    for (const [userId, entries] of this.entries) {
      const next = entries.filter((entry) => entry.chatMessageId !== chatMessageId);
      if (next.length === entries.length) continue;
      this.entries.set(userId, next);
      changed = true;
    }
    if (changed) this.publish();
  }

  private updateEntry(clientMsgId: string, update: (entry: DmThreadEntry) => DmThreadEntry): void {
    for (const [userId, entries] of this.entries) {
      if (!entries.some((entry) => entry.clientMsgId === clientMsgId)) continue;
      const next = mergeDmMessages(
        [],
        entries.map((entry) => (entry.clientMsgId === clientMsgId ? update(entry) : entry)),
      );
      this.setMessages(userId, next);
      return;
    }
  }

  private setMessages(userId: string, messages: readonly DmThreadEntry[]): void {
    if (this.entries.get(userId) === messages) return;
    this.entries.set(userId, messages);
    this.publish();
  }

  private publish(): void {
    for (const listener of this.listeners) listener();
  }
}

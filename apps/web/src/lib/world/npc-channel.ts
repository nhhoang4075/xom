import type { ClientMessage, NpcKey, NpcReply, NpcRequest, ServerMessage } from "@xom/protocol";

type Pending = {
  npcKey: NpcKey;
  action: NpcRequest["action"];
  resolve: (reply: NpcReply) => void;
  reject: (error: Error) => void;
  timer: ReturnType<typeof setTimeout>;
};

export class NpcChannel {
  private pending = new Map<string, Pending>();

  constructor(private send: (message: ClientMessage) => boolean) {}

  request(npcKey: NpcKey, request: NpcRequest): Promise<NpcReply> {
    for (const current of this.pending.values()) {
      if (current.npcKey === npcKey) return Promise.reject(new Error("Hãy đợi nhân vật trả lời nhé."));
    }
    const requestId = crypto.randomUUID();
    return new Promise((resolve, reject) => {
      const timer = setTimeout(
        () => this.fail(requestId, "Chưa nhận được phản hồi. Cậu thử lại nhé."),
        65000,
      );
      this.pending.set(requestId, { npcKey, action: request.action, resolve, reject, timer });
      if (!this.send({ type: "npc:request", requestId, npcKey, request })) this.fail(requestId);
    });
  }

  receive(message: Extract<ServerMessage, { type: "npc:replied" }>) {
    const pending = this.pending.get(message.requestId);
    if (!pending) return;
    if (message.error) return this.fail(message.requestId, message.error);
    clearTimeout(pending.timer);
    this.pending.delete(message.requestId);
    pending.resolve(message.reply);
  }

  fail(id: string, reason = "Mất kết nối với nhân vật.") {
    const pending = this.pending.get(id);
    if (!pending) return;
    clearTimeout(pending.timer);
    this.pending.delete(id);
    pending.reject(new Error(reason));
  }

  reset(reason?: string) {
    for (const id of this.pending.keys()) this.fail(id, reason);
  }

  cancel(npcKey: NpcKey) {
    for (const [id, pending] of this.pending) {
      if (pending.npcKey !== npcKey) continue;
      if (pending.action === "radio_confirm") return;
      this.fail(id);
    }
    this.send({
      type: "npc:request",
      requestId: crypto.randomUUID(),
      npcKey,
      request: { action: "cancel" },
    });
  }
}

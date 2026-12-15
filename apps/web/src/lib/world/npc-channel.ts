import type { ClientMessage, NpcReply, NpcRequest, ServerMessage } from "@xom/protocol";

type Pending = {
  id: string;
  resolve: (reply: NpcReply) => void;
  reject: (error: Error) => void;
  timer: ReturnType<typeof setTimeout>;
};

export class NpcChannel {
  private pending?: Pending;

  constructor(private send: (message: ClientMessage) => boolean) {}

  request(request: NpcRequest): Promise<NpcReply> {
    if (this.pending) return Promise.reject(new Error("Hãy đợi Mây trả lời nhé."));
    const requestId = crypto.randomUUID();
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => this.reset("Mây chưa phản hồi. Cậu thử lại nhé."), 24000);
      this.pending = { id: requestId, resolve, reject, timer };
      if (!this.send({ type: "npc:request", requestId, request })) this.reset();
    });
  }

  receive(message: Extract<ServerMessage, { type: "npc:replied" }>) {
    if (this.pending?.id !== message.requestId) return;
    const pending = this.pending;
    clearTimeout(pending.timer);
    this.pending = undefined;
    if (message.error) pending.reject(new Error(message.error));
    else pending.resolve(message.reply);
  }

  reset(reason = "Mất kết nối với Mây.") {
    if (!this.pending) return;
    clearTimeout(this.pending.timer);
    this.pending.reject(new Error(reason));
    this.pending = undefined;
  }

  cancel() {
    this.reset();
    this.send({ type: "npc:request", requestId: crypto.randomUUID(), request: { action: "cancel" } });
  }
}

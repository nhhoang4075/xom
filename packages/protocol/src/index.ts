/**
 * @xom/protocol: contract dùng chung giữa web, api, world, collab, worker và ngôn ngữ khác.
 * - realtime: message WebSocket (MessagePack) + PROTOCOL_VERSION
 * - bus: BusEvent trên Redis Streams
 * - rest: DTO và danh sách endpoint
 * - codec: encode/decode MessagePack có kiểm tra
 */

export * from "./bus/index.ts";
export * from "./codec.ts";
export * from "./enums.ts";
export * from "./patch.ts";
export * from "./primitives.ts";
export * from "./realtime/index.ts";
export * from "./registry.ts";
export * from "./rest/index.ts";
export * from "./world/collision.ts";

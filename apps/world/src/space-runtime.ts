/**
 * Runtime của từng xóm trong bộ nhớ world: `SpaceSim`, các connection đang nối, tick và định tuyến `SimResult` ra connection.
 * Spec: spec/04-realtime.md, spec/03-architecture.md §2, §5.
 */
import type { Outgoing, SimFact, SimResult } from "@xom/core/sim";
import { SpaceSim } from "@xom/core/sim";
import type { Db } from "@xom/db";
import type { ServerMessage } from "@xom/protocol";
import { loadSpaceMap, loadZoneHistory } from "@xom/services";
import type { Conn } from "./connection.ts";
import type { DedupCache } from "./dedup.ts";
import type { FactWriter } from "./fact-writer.ts";
import type { Logger } from "./logger.ts";

/** Hằng số: runtime của xóm trống được giải phóng sau chừng này ms kể từ khi avatar cuối biến mất (30 giây ân hạn nằm trong `SpaceSim`). */
export const SPACE_DISPOSE_GRACE_MS = 60_000;

/** Trạng thái sống của một xóm trong bộ nhớ world: `SpaceSim` cùng các connection đang nối. Tạo khi có người vào đầu tiên, bỏ sau `SPACE_DISPOSE_GRACE_MS` khi trống. */
export interface SpaceRuntime {
  spaceId: string;
  sim: SpaceSim;
  /** The one live connection per user in this space (a second tab replaces the first). */
  conns: Map<string, Conn>;
  /** Everyone who joined during this runtime's life; used to `leave` them on shutdown. */
  known: Set<string>;
  /** Id các zone có trong bảng `zones`; chỉ zone này được ghi `zone_visits` và chat. */
  persistedZoneIds: Set<string>;
  /** Mốc (epoch ms) runtime bắt đầu trống, hoặc `null` nếu còn người. */
  emptySince: number | null;
  /** Số lượt `space:join` đang nạp dở, để runtime không bị giải phóng giữa chừng. */
  pendingJoins: number;
}

/** Những thứ `createSpaceRuntimes` cần từ world: DB, nguồn id/ngẫu nhiên/giờ, hàng đợi fact, bộ khử trùng, bảng connection theo người dùng và hàm gửi. */
export interface SpaceRuntimesDeps {
  db: Db;
  log: Logger;
  newId: () => string;
  random: () => number;
  now: () => number;
  writer: FactWriter;
  dedup: DedupCache;
  /** userId -> mọi connection đang sống của người đó (ở mọi xóm), dùng để chuyển tin riêng đến mọi tab. */
  userConns: Map<string, Set<Conn>>;
  sendBytes: (conn: Conn, bytes: Uint8Array) => void;
  encode: (msg: ServerMessage) => Uint8Array | null;
}

/** Quản lý các {@link SpaceRuntime} đang chạy: tạo, tick, định tuyến kết quả, giải phóng xóm trống. */
export function createSpaceRuntimes(d: SpaceRuntimesDeps) {
  const { db, log, newId, random, now, writer, dedup, userConns, sendBytes, encode } = d;
  const ready = new Map<string, SpaceRuntime>();
  const creating = new Map<string, Promise<SpaceRuntime>>();

  const persistable = (rt: SpaceRuntime, f: SimFact): boolean => {
    if (f.kind === "chat_sent") {
      const m = f.chatMessage;
      return m.channel !== "zone" || (m.zoneId !== null && rt.persistedZoneIds.has(m.zoneId));
    }
    return rt.persistedZoneIds.has(f.zoneId);
  };

  /**
   * Gửi một `Outgoing` của `SpaceSim` theo `Target`: cả xóm (trừ `except`) hoặc một danh sách người.
   * Message mã hoá một lần cho mọi người nhận. Tin riêng (`chat:message` kênh `dm`) đến mọi tab của cả hai người ở mọi xóm (spec/04 §9).
   */
  const route = (rt: SpaceRuntime, out: Outgoing) => {
    const bytes = encode(out.message);
    if (!bytes) return;
    const msg = out.message;
    if (out.to.kind === "space") {
      for (const c of rt.conns.values()) if (c.userId !== out.to.except) sendBytes(c, bytes);
      return;
    }
    if (msg.type === "chat:message" && msg.chatMessage.channel === "dm") {
      // DM reaches every tab of both people, in every space (spec/04 §9). Single process, so no Redis hop yet.
      // TODO: publish on a Redis user topic when more than one world process exists.
      for (const id of out.to.userIds) for (const c of userConns.get(id) ?? []) sendBytes(c, bytes);
      return;
    }
    for (const id of out.to.userIds) {
      const c = rt.conns.get(id);
      if (c) sendBytes(c, bytes);
    }
  };

  /** Đưa kết quả `SimResult` của `SpaceSim` ra ngoài: định tuyến mọi `Outgoing`, nhớ `message:acked` vào bộ khử trùng, và xếp các fact đáng lưu (zone có trong DB) vào hàng đợi ghi. */
  const emit = (rt: SpaceRuntime, res: SimResult, at: number) => {
    for (const o of res.out) {
      route(rt, o);
      const m = o.message;
      if (m.type === "message:acked" && o.to.kind === "users" && o.to.userIds[0])
        dedup.set(o.to.userIds[0], m, at);
    }
    if (res.facts.length > 0) {
      writer.enqueue(
        res.facts.filter((f) => persistable(rt, f)).map((fact) => ({ spaceId: rt.spaceId, fact })),
      );
    }
  };

  /** Dựng runtime của một xóm: nạp bản đồ, tạo `SpaceSim`, gieo lịch sử chat 24 giờ cho từng zone. */
  const createRuntime = async (spaceId: string): Promise<SpaceRuntime> => {
    const { data, persistedZoneIds } = await loadSpaceMap({ db }, spaceId);
    const sim = new SpaceSim({ spaceId, map: data, newId, random });
    const t = now();
    for (const zoneId of persistedZoneIds)
      sim.seedZoneHistory(zoneId, await loadZoneHistory({ db }, spaceId, zoneId, t));
    const rt: SpaceRuntime = {
      spaceId,
      sim,
      conns: new Map(),
      known: new Set(),
      persistedZoneIds,
      emptySince: null,
      pendingJoins: 0,
    };
    ready.set(spaceId, rt);
    return rt;
  };

  /** Lấy runtime của xóm; nếu chưa có thì tạo, và nhiều người vào cùng lúc dùng chung một lần tạo. */
  const runtimeFor = (spaceId: string): Promise<SpaceRuntime> => {
    const have = ready.get(spaceId);
    if (have) return Promise.resolve(have);
    let p = creating.get(spaceId);
    if (!p) {
      p = createRuntime(spaceId).finally(() => creating.delete(spaceId));
      creating.set(spaceId, p);
    }
    return p;
  };

  /** Một nhịp `SpaceSim.tick` cho từng xóm rồi phát kết quả (lỗi một xóm không cản xóm khác). */
  const tick = (at: number) => {
    for (const rt of ready.values()) {
      try {
        emit(rt, rt.sim.tick(at), at);
      } catch (err) {
        log.error(`tick failed for space ${rt.spaceId}`, err);
      }
    }
  };

  /** Giải phóng xóm đã trống quá `SPACE_DISPOSE_GRACE_MS` (không còn avatar, connection hay lượt join dở). */
  const disposeIdle = (at: number) => {
    for (const [spaceId, rt] of ready) {
      if (rt.sim.avatarCount > 0 || rt.conns.size > 0 || rt.pendingJoins > 0) {
        rt.emptySince = null;
      } else if (rt.emptySince === null) {
        rt.emptySince = at;
      } else if (at - rt.emptySince >= SPACE_DISPOSE_GRACE_MS) {
        ready.delete(spaceId);
        log.info(`disposed idle space ${spaceId}`);
      }
    }
  };

  /** Cho mọi avatar từng vào cùng rời, dùng khi tắt world. */
  const leaveAll = (at: number) => {
    for (const rt of ready.values()) {
      for (const userId of rt.known) emit(rt, rt.sim.leave(userId, at), at);
    }
  };

  return { ready, runtimeFor, emit, tick, disposeIdle, leaveAll };
}

/** Tập các runtime đang chạy của world. */
export type SpaceRuntimes = ReturnType<typeof createSpaceRuntimes>;

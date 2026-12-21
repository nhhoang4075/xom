import type { SpaceSim } from "@xom/core/sim";
import type { Db } from "@xom/db";
import type { NpcKey, NpcReply, NpcRequest } from "@xom/protocol";
import { getSpace, listMembers, readNpcFacts, rememberNpcPreferences } from "@xom/services";
import { runLibrarianTool } from "./librarian.ts";
import { createQuizzes } from "./quiz.ts";
import { radioTool } from "./radio.ts";
import { reception } from "./reception.ts";

type Options = {
  sim: SpaceSim;
  db: Db;
  key: NpcKey;
  now: () => number;
  move: (id: string, action: "go_to_place" | "follow_player" | "stop_following", roomId?: string) => string;
};
export function createResidentTools({ db, sim, key, now, move }: Options) {
  const spaceId = sim.spaceId;
  const games = createQuizzes(db, spaceId, now);
  return {
    snapshot: games.snapshot,
    async quiz(id: string, input: NpcRequest) {
      if (key !== "may") return {};
      return games.act(id, input);
    },
    async chat(id: string, active: () => boolean, text: string) {
      const [space, facts] = await Promise.all([
        getSpace({ db, clock: { now: () => new Date(now()) } }, spaceId, id),
        readNpcFacts(db, spaceId, id, key),
      ]);
      const tz = space.timezone ?? "UTC";
      const reply: Partial<NpcReply> = {};
      let hidden = false;
      let searches = 0;
      let reads = 0;
      let files = false;
      const context = JSON.stringify({
        space: space.name,
        now: new Date(now()).toISOString(),
        timeZone: tz,
        localTime: new Date(now()).toLocaleString("vi-VN", { timeZone: tz }),
        preferences: facts.preferences,
        quiz: facts.stats.quiz,
      });
      async function execute(name: string, args: Record<string, unknown>) {
        if (!active()) throw new Error("Inactive NPC session");
        hidden = true;
        const done = (content: string) => ({ done: true, content });
        const result = (data: unknown) => ({ content: JSON.stringify(data) });
        const snapshot = sim.snapshot(id, now());
        if (snapshot.self.role === "guest") throw new Error("Guest");
        const rooms = snapshot.zones.map((z) => ({
          roomId: z.zoneId,
          name: z.name,
          mapKey: z.mapKey,
          available:
            !z.locked &&
            !sim.map.areas.some((a) => a.areaKey === z.mapKey && !a.unlocked) &&
            (z.privacy === "open" ||
              snapshot.zoneAccess?.includes(z.zoneId) === true ||
              ["owner", "admin"].includes(snapshot.self.role)),
        }));
        if (key === "muc") {
          if (name === "web_search" || name === "read_webpage") {
            if (files) return done("Cậu gửi riêng câu hỏi công khai để tớ tra cứu trên web nhé.");
            if ((name === "web_search" && ++searches > 1) || (name === "read_webpage" && ++reads > 3))
              return done("Tớ đã đạt giới hạn tra cứu cho lượt này.");
            if (
              name === "read_webpage" &&
              (typeof args.url !== "string" ||
                (!text.includes(args.url) && !reply.sources?.some((s) => s.url === args.url)))
            )
              return done("Cậu gửi đường dẫn công khai muốn đọc nhé.");
          } else files = true;
          const out = await runLibrarianTool({ db, spaceId, userId: id }, name, args);
          if (out.sources)
            reply.sources = [
              ...new Map([...(reply.sources ?? []), ...out.sources].map((s) => [s.url, s])).values(),
            ].slice(0, 5);
          return { content: out.content };
        }
        if (name === "get_rooms") return result(rooms);
        if (name === "remember_preferences") {
          if (!/(ghi nhớ|nhớ giúp|hãy nhớ|lưu lại|từ giờ|sau này|mặc định|nhớ gọi)/iu.test(text))
            return done("Bạn muốn mình ghi nhớ điều này cho những lần sau chứ?");
          if (key !== "an" && !args.address) return done("Tớ chỉ nhớ cách xưng hô thôi nhé.");
          if (args.preferredRoom && !rooms.some((r) => r.roomId === args.preferredRoom && r.available))
            return done("Bạn chọn lại phòng đang mở nhé.");
          await rememberNpcPreferences(db, spaceId, id, key, key === "an" ? args : { address: args.address });
          return done("Mình đã ghi nhớ rồi nhé.");
        }
        if (key === "may") {
          if (name === "start_quiz") {
            reply.quiz = games.start(id, args.questions);
            return done("Bắt đầu nhé! Mỗi câu có một đáp án đúng.");
          }
          if (name === "go_to_place" && args.roomId !== "lobby") {
            const room = rooms.find((r) => r.roomId === args.roomId);
            if (room?.mapKey === "meeting-a" || room?.mapKey === "meeting-b")
              return done("Tớ không vào phòng họp được. Mình gặp ở sảnh nhé?");
            if (!room?.available) return done("Tớ chưa vào được phòng này.");
          }
          if (name === "follow_player" || name === "stop_following" || name === "go_to_place")
            return done(move(id, name, typeof args.roomId === "string" ? args.roomId : undefined));
          return radioTool(sim, db, id, now(), reply, name, args);
        }
        if (name === "get_space_info")
          return result({
            name: space.name,
            description: space.description,
            level: space.spaceLevel,
            memberCount: space.memberCount,
            timeZone: tz,
          });
        if (["search_members", "get_member_info", "get_online_members", "get_room_info"].includes(name)) {
          const query = String(args.query ?? "")
            .trim()
            .toLocaleLowerCase("vi");
          const room = rooms.find((r) => r.roomId === args.roomId);
          if (name === "get_room_info" && !room) return result({ rooms });
          const list = await listMembers(
            { db, config: { cursorSecret: process.env.CURSOR_SECRET ?? crypto.randomUUID() } },
            id,
            spaceId,
            { limit: 500 },
          );
          const online = new Map(snapshot.avatars.map((a) => [a.userId, a]));
          const members = list.items.flatMap(({ user, role }) => {
            const avatar = online.get(user.userId);
            if (
              (name === "get_online_members" && !avatar) ||
              (name === "get_room_info" && (!room?.available || avatar?.zoneId !== room.roomId))
            )
              return [];
            if (
              query &&
              ![user.displayName, user.handle, role].some((v) => v.toLocaleLowerCase("vi").includes(query))
            )
              return [];
            return [
              {
                isMe: user.userId === id,
                displayName: user.displayName,
                handle: user.handle,
                role,
                online: !!avatar,
                room: avatar?.zoneId
                  ? rooms.find((r) => r.roomId === avatar.zoneId && r.available)?.name
                  : avatar
                    ? "Sảnh"
                    : undefined,
              },
            ];
          });
          return result({ room, count: members.length, members: members.slice(0, 60) });
        }
        return reception(
          { db, role: snapshot.self.role, id, spaceId, now: now(), tz, rooms, reply },
          name,
          args,
        );
      }
      return { input: { npcKey: key, context, execute }, private: () => hidden, reply: () => reply };
    },
  };
}

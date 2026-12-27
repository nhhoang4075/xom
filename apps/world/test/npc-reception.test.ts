import { describe, expect, test } from "bun:test";
import type { NpcReply } from "@xom/protocol";
import { describeProposal, reception } from "#src/npc/tools/reception.ts";

const roomId = "01a250b9-29a1-7614-b563-86c6d84afca2";

async function propose(args: Record<string, unknown>) {
  const reply: Partial<NpcReply> = {};
  const result = await reception(
    {
      db: {} as never,
      role: "owner",
      id: "01a250b9-29a1-7614-b563-86c6d84afca3",
      spaceId: "01a250b9-29a1-7614-b563-86c6d84afca4",
      now: Date.parse("2026-12-27T09:00:00.000Z"),
      tz: "Asia/Ho_Chi_Minh",
      rooms: [{ roomId, name: "Phòng Hà Nội", available: true }],
      reply,
    },
    "create_event",
    args,
  );
  return { content: result.content, reply };
}

describe("the line An saves with a calendar proposal", () => {
  test("names the event, its time in the xóm time zone and its room", async () => {
    const { content, reply } = await propose({
      title: "CNW",
      startsAt: "2026-12-27T13:00:00.000Z",
      endsAt: "2026-12-27T14:00:00.000Z",
      zoneId: roomId,
    });
    expect(reply.proposal?.action).toBe("create");
    expect(content).toBe(
      "Mình đề xuất tạo sự kiện «CNW», 20:00–21:00 ngày 27/12/2026, Phòng Hà Nội. Bạn kiểm tra lại thông tin rồi xác nhận nhé.",
    );
  });

  test("shows both dates when the event ends on another day", async () => {
    const { content } = await propose({
      title: "Trực đêm",
      startsAt: "2026-12-27T16:30:00.000Z",
      endsAt: "2026-12-27T18:00:00.000Z",
    });
    expect(content).toBe(
      "Mình đề xuất tạo sự kiện «Trực đêm», 23:30 ngày 27/12/2026 – 01:00 ngày 28/12/2026. Bạn kiểm tra lại thông tin rồi xác nhận nhé.",
    );
  });
});

describe("the line for each kind of proposal", () => {
  const event = {
    title: "CNW",
    description: "",
    kind: "meeting",
    visibility: "members",
    zoneId: null,
    reserveZone: false,
    startsAt: "2026-12-27T13:00:00.000Z",
    endsAt: "2026-12-27T14:00:00.000Z",
  } as const;
  const when = "20:00–21:00 ngày 27/12/2026";
  const confirm = "Bạn kiểm tra lại thông tin rồi xác nhận nhé.";

  test.each([
    ["update", undefined, `Mình đề xuất sửa sự kiện «CNW», ${when}. ${confirm}`],
    ["cancel", undefined, `Mình đề xuất huỷ sự kiện «CNW», ${when}. ${confirm}`],
    ["rsvp", "yes", `Mình đề xuất trả lời Tham gia cho sự kiện «CNW», ${when}. ${confirm}`],
    ["rsvp", "maybe", `Mình đề xuất trả lời Có thể cho sự kiện «CNW», ${when}. ${confirm}`],
    ["rsvp", "no", `Mình đề xuất trả lời Không cho sự kiện «CNW», ${when}. ${confirm}`],
  ] as const)("says what %s %s will do", (action, answer, line) => {
    expect(describeProposal({ action, answer, event }, "Asia/Ho_Chi_Minh")).toBe(line);
  });
});

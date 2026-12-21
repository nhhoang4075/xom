import { radioPlayhead } from "@xom/core/rules/radio-playlist";
import { coffeeRadioDrawnReach, coffeeRadioReaches, type SimResult, type SpaceSim } from "@xom/core/sim";
import type { Db } from "@xom/db";
import type { NpcReply } from "@xom/protocol";
import { listRadioTracks, loadCoffeeRadio, setCoffeeRadio } from "@xom/services";

export async function radioTool(
  sim: SpaceSim,
  db: Db,
  id: string,
  now: number,
  reply: Partial<NpcReply>,
  name: string,
  args: Record<string, unknown>,
) {
  const item = await loadCoffeeRadio({ db }, sim.spaceId);
  if (item?.state?.function !== "radio") return { done: true, content: "Ở đây chưa có Radio." };
  const { items } = await listRadioTracks({ db }, id, sim.spaceId);
  const state = item.state;
  if (name === "get_radio_playlist") {
    const head =
      state.playing && state.startedAt !== null
        ? radioPlayhead(
            items.map((t) => ({ key: t.trackId, durationMs: t.durationMs })),
            state.startedAt,
            now,
            state.repeatIndex,
          )
        : null;
    return {
      content: JSON.stringify({
        playing: head ? items[head.index]?.title : null,
        tracks: items.map((t) => ({ trackId: t.trackId, title: t.title })),
      }),
    };
  }
  if (name === "play_radio_track") {
    const track = items.find((t) => t.trackId === args.trackId);
    if (!track) return { content: "Không có bài này, hãy kiểm tra lại danh sách phát." };
    reply.radio = {
      proposalId: crypto.randomUUID(),
      action: "play",
      title: track.title,
      trackId: track.trackId,
      spaceItemId: item.spaceItemId,
    };
  } else if (name === "skip_radio_track" || name === "stop_radio") {
    const next = name === "skip_radio_track";
    reply.radio = {
      proposalId: crypto.randomUUID(),
      action: next ? "next" : "stop",
      title: next ? "Bài tiếp theo" : "Dừng phát",
      spaceItemId: item.spaceItemId,
    };
  } else throw new Error("Unexpected radio action");
  return { done: true, content: "Cậu xác nhận nhé, tớ sẽ đến Radio đổi nhạc cho cả xóm." };
}

export async function applyResidentRadio(
  sim: SpaceSim,
  db: Db,
  memberId: string,
  npcId: string,
  command: NonNullable<NpcReply["radio"]>,
  now: () => number,
  emit: (result: SimResult, at: number) => void,
  live: () => boolean,
) {
  const { items, playlistRevision } = await listRadioTracks({ db }, memberId, sim.spaceId);
  const item = sim.itemOf(command.spaceItemId);
  const avatar = sim.avatarOf(npcId);
  if (
    !live() ||
    !avatar ||
    !item ||
    item.state?.function !== "radio" ||
    !coffeeRadioReaches(item, avatar, coffeeRadioDrawnReach()) ||
    (command.action !== "stop" && item.state.playlistRevision !== playlistRevision) ||
    (command.action === "play" && !items.some((t) => t.trackId === command.trackId))
  )
    throw new Error("Radio request no longer available");
  const saved = await setCoffeeRadio({ db }, sim.spaceId, item.spaceItemId, command.action !== "stop", now, {
    actorId: memberId,
    control:
      command.action === "play"
        ? { action: "select", trackId: command.trackId ?? "" }
        : command.action === "next"
          ? { action: "next" }
          : undefined,
    revision: item.state.playlistRevision,
    startedAt: item.state.startedAt,
  });
  if (!saved) throw new Error("Radio request rejected");
  item.state = saved.state;
  emit(
    {
      facts: [],
      out: [
        {
          to: { kind: "space" },
          message: {
            type: "item:state_changed",
            spaceItemId: item.spaceItemId,
            byUserId: memberId,
            ...saved,
          },
        },
      ],
    },
    saved.t,
  );
  if (!saved.state.playing || saved.state.startedAt === null) return "Đã dừng Radio.";
  const head = radioPlayhead(
    items.map((t) => ({ key: t.trackId, durationMs: t.durationMs })),
    saved.state.startedAt,
    saved.t,
    saved.state.repeatIndex,
  );
  const title = head && items[head.index]?.title;
  return title ? `Đang phát ${title}.` : "Radio đang phát nhạc.";
}

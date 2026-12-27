import { NPC_PROFILES } from "@xom/protocol";
import type { WorldModel } from "#src/lib/world/model.ts";

export function MapTextAlternative({ model }: { model: WorldModel }) {
  const residentNames = NPC_PROFILES.filter((profile) => model.npcs.has(profile.key)).map(
    (profile) => profile.displayName,
  );
  const npcUserIds = new Set([...model.npcs.values()].map((npc) => npc.userId));
  return (
    <section className="xom-visually-hidden" aria-label="Nội dung thay thế của bản đồ">
      <h3>Các phòng trong xóm</h3>
      <ul>
        {[...model.zones.values()].map((z) => {
          const eventTitle = model.liveEventTitle(z.zoneId);
          const eventTime = model.liveEventTime(z.zoneId);
          return (
            <li key={z.zoneId}>
              {z.name} {z.locked ? "(đã khoá)" : ""}{" "}
              {eventTitle !== null
                ? `(đang có lịch: ${eventTitle}${eventTime !== null ? ` · ${eventTime}` : ""})`
                : ""}
            </li>
          );
        })}
      </ul>
      {residentNames.length > 0 && <p>Nhân vật trong xóm · {residentNames.join(", ")}</p>}
      <h3>Người đang có mặt</h3>
      <ul>
        {[...model.avatars.values()]
          .filter((a) => !npcUserIds.has(a.userId))
          .map((a) => (
            <li key={a.userId}>{a.displayName}</li>
          ))}
      </ul>
    </section>
  );
}

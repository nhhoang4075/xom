import type { WorldModel } from "#src/lib/world/model.ts";

export function MapTextAlternative({ model }: { model: WorldModel }) {
  return (
    <section className="xom-visually-hidden" aria-label="Nội dung thay thế của bản đồ">
      <h3>Các phòng trong xóm</h3>
      <ul>
        {[...model.zones.values()].map((z) => (
          <li key={z.zoneId}>
            {z.name} {z.locked ? "(đã khoá)" : ""}
          </li>
        ))}
      </ul>
      {model.npc && <p>Nhân vật trong xóm · Mây</p>}
      <h3>Người đang có mặt</h3>
      <ul>
        {[...model.avatars.values()]
          .filter((a) => a.userId !== model.npc?.userId)
          .map((a) => (
            <li key={a.userId}>{a.displayName}</li>
          ))}
      </ul>
    </section>
  );
}

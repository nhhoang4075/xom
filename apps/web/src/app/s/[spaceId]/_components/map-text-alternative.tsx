import type { WorldModel } from "#src/lib/world/model.ts";

/** Text alternative of the map for screen readers (spec/10-ui.md §7.2): the rooms and the people present. */
export function MapTextAlternative({ model }: { model: WorldModel }) {
  return (
    <section className="sr-only" aria-label="Nội dung thay thế của bản đồ">
      <h3>Các phòng trong xóm</h3>
      <ul>
        {[...model.zones.values()].map((z) => (
          <li key={z.zoneId}>
            {z.name} {z.locked ? "(đã khoá)" : ""}
          </li>
        ))}
      </ul>
      <h3>Người đang có mặt</h3>
      <ul>
        {[...model.avatars.values()].map((a) => (
          <li key={a.userId}>{a.displayName}</li>
        ))}
      </ul>
    </section>
  );
}

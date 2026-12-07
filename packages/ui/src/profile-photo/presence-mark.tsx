import type { ACTIVITIES, PRESENCE_STATES } from "@xom/protocol/enums";
import { Headphones } from "lucide-react";
import { Icon } from "#src/icon/icon.tsx";

export type PhotoPresence = (typeof PRESENCE_STATES)[number];
export type PhotoActivity = (typeof ACTIVITIES)[number];

export const PRESENCE_LABELS: Record<PhotoPresence, string> = {
  online: "Trực tuyến",
  away: "Vắng mặt",
  busy: "Bận",
  offline: "Ngoại tuyến",
};

export const FOCUSING_LABEL = "Đang tập trung";

export type PresenceMarkProps = {
  presence: PhotoPresence;
  activity?: PhotoActivity | null;
};

export function PresenceMark({ presence, activity }: PresenceMarkProps) {
  const focusing = activity === "focusing" && presence !== "offline";
  return (
    <span
      className="xom-presence"
      data-presence={focusing ? "focusing" : presence}
      role="img"
      aria-label={focusing ? FOCUSING_LABEL : PRESENCE_LABELS[presence]}
    >
      {focusing ? <Icon icon={Headphones} size={16} /> : <PresenceShape presence={presence} />}
    </span>
  );
}

function PresenceShape({ presence }: { presence: PhotoPresence }) {
  return (
    <svg viewBox="0 0 10 10" aria-hidden="true" focusable="false">
      {presence === "online" ? <circle cx="5" cy="5" r="5" /> : null}
      {presence === "away" ? <path d="M5 0a5 5 0 1 0 5 5 4 4 0 0 1-5-5z" /> : null}
      {presence === "busy" ? (
        <>
          <circle cx="5" cy="5" r="5" />
          <rect className="xom-presence-bar" x="2" y="4" width="6" height="2" rx="1" />
        </>
      ) : null}
      {presence === "offline" ? <circle className="xom-presence-ring" cx="5" cy="5" r="4" /> : null}
    </svg>
  );
}

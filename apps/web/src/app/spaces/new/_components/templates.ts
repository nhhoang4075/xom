import { templateMap } from "@xom/core/sim";

export const SPACE_TEMPLATES = [
  {
    templateKey: "team_office",
    name: "Văn phòng nhóm",
    suits: "Nhóm dự án, nhóm làm việc",
    rooms: templateMap("team_office").zones.map((zone) => zone.name),
  },
] as const;

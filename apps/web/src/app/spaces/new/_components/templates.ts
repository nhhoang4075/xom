import { templateMap } from "@xom/core/sim";

const office = templateMap("team_office");

export const SPACE_TEMPLATES = [
  {
    templateKey: "team_office",
    name: "Văn phòng nhóm",
    suits: "Nhóm dự án, nhóm làm việc",
    rooms: office.zones.map((zone) => zone.name),
    size: `${office.width} × ${office.height} ô`,
    available: true,
  },
  {
    templateKey: "club_house",
    name: "Nhà CLB",
    suits: "Câu lạc bộ, cộng đồng",
    rooms: ["Hội trường", "Phòng ban 1", "Phòng ban 2", "Góc trò chuyện"],
    size: "70 × 45 ô",
    available: false,
  },
] as const;

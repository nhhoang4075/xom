import { templateMap } from "@xom/core/sim";
import { TEMPLATE_ART } from "#src/components/template-art.ts";

const office = templateMap("team_office");

export const SPACE_TEMPLATES = [
  {
    templateKey: "team_office",
    name: "Văn phòng nhóm",
    suits: "Nhóm dự án, nhóm làm việc",
    rooms: office.zones.map((zone) => zone.name),
    size: `${office.width} × ${office.height} ô`,
    art: TEMPLATE_ART.team_office,
    available: true,
  },
  {
    templateKey: "club_house",
    name: "Nhà CLB",
    suits: "Câu lạc bộ, cộng đồng, buổi chia sẻ 30–40 người",
    rooms: ["Hội trường", "Phòng ban 1", "Phòng ban 2", "Góc trò chuyện"],
    size: "70 × 45 ô",
    art: TEMPLATE_ART.club_house,
    available: false,
  },
  {
    templateKey: "class_hall",
    name: "Dãy lớp",
    suits: "Lớp học, giờ hỏi đáp, nhóm môn học",
    rooms: ["Phòng chung", "Phòng nhóm 1", "Phòng nhóm 2", "Phòng nhóm 3", "Phòng đọc", "Phòng tiếp"],
    size: "64 × 42 ô",
    art: TEMPLATE_ART.class_hall,
    available: false,
  },
  {
    templateKey: "cozy_house",
    name: "Nhà chung",
    suits: "Nhóm bạn, tụ tập, vui chơi",
    rooms: ["Bếp", "Phòng chơi", "Góc yên lặng"],
    size: "50 × 36 ô",
    art: TEMPLATE_ART.cozy_house,
    available: false,
  },
];

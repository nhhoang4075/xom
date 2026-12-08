import { TEMPLATE_MAX_MEMBERS } from "@xom/core/rules";
import type { Template } from "@xom/protocol";

const templates = {
  team_office: {
    name: "Văn phòng nhóm",
    description: "Team làm dự án, nhóm làm việc",
    maxMembers: TEMPLATE_MAX_MEMBERS,
  },
  club_house: {
    name: "Nhà CLB",
    description: "CLB, cộng đồng, workshop 30–40 người",
    maxMembers: TEMPLATE_MAX_MEMBERS,
  },
  class_hall: {
    name: "Dãy lớp",
    description: "Lớp học, giờ tiếp sinh viên, nhóm môn",
    maxMembers: TEMPLATE_MAX_MEMBERS,
  },
  cozy_house: {
    name: "Nhà chung",
    description: "Nhóm bạn, sinh hoạt, giải trí",
    maxMembers: TEMPLATE_MAX_MEMBERS,
  },
} as const;

type TemplateKey = keyof typeof templates;

export const TEMPLATE_KEYS = Object.keys(templates) as TemplateKey[];

export function maxMembersOf(templateKey: string): number {
  return Object.hasOwn(templates, templateKey)
    ? templates[templateKey as TemplateKey].maxMembers
    : TEMPLATE_MAX_MEMBERS;
}

export function listTemplates(): { items: Template[] } {
  return {
    items: TEMPLATE_KEYS.map((templateKey) => ({
      templateKey,
      ...templates[templateKey],
      previewKey: `templates/${templateKey}.webp`,
    })),
  };
}

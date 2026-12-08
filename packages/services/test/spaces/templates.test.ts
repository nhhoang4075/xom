import { expect, test } from "bun:test";
import { endpointById } from "@xom/protocol";
import { listTemplates, maxMembersOf, TEMPLATE_KEYS } from "#src/index.ts";

test("public templates match spec/12 §8 and the approved metadata in spec/02 §2.3", () => {
  const response = endpointById("listTemplates").response.parse(listTemplates());
  expect(
    response.items.map(({ templateKey, name, maxMembers, previewKey }) => [
      templateKey,
      name,
      maxMembers,
      previewKey,
    ]),
  ).toEqual([
    ["team_office", "Văn phòng nhóm", 50, "templates/team_office.webp"],
    ["club_house", "Nhà CLB", 50, "templates/club_house.webp"],
    ["class_hall", "Dãy lớp", 50, "templates/class_hall.webp"],
    ["cozy_house", "Nhà chung", 50, "templates/cozy_house.webp"],
  ]);
  expect(response.items.map((template) => template.templateKey)).toEqual(TEMPLATE_KEYS);
});

test("maxMembersOf gives each template's own maxMembers, 50 for all four (spec/02 §2.3)", () => {
  for (const template of listTemplates().items)
    expect(maxMembersOf(template.templateKey)).toBe(template.maxMembers);
  for (const key of ["team_office", "club_house", "class_hall", "cozy_house"])
    expect(maxMembersOf(key)).toBe(50);
});

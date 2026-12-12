import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { ProfileMessageAction } from "#src/app/u/[handle]/_components/profile-message-action.tsx";

const userId = "0197a111-2222-7333-8444-555555555555";
const spaceId = "0197a111-2222-7333-8444-666666666666";
const profile = {
  userId,
  sharedSpaces: [{ spaceId, name: "Nhóm CTDL", lastVisitedAt: null }],
};

describe("ProfileMessageAction", () => {
  test("links signed-in viewers to the first shared space", () => {
    const html = renderToStaticMarkup(<ProfileMessageAction profile={profile} canMessage />);
    expect(html).toContain(`<a href="/s/${spaceId}?dm=${userId}"`);
    expect(html).toContain("Nhắn tin");
    expect(html).not.toContain("disabled");
  });

  test("disables messaging with a visible hint when no space is shared", () => {
    const html = renderToStaticMarkup(
      <ProfileMessageAction profile={{ userId, sharedSpaces: [] }} canMessage />,
    );
    expect(html).toContain('disabled=""');
    expect(html).toContain("Hai bạn chưa chung xóm nào");
    expect(html).toContain('aria-describedby="profile-direct-message-hint"');
  });

  test("keeps messaging disabled without showing the hint to a signed-out viewer", () => {
    const html = renderToStaticMarkup(<ProfileMessageAction profile={profile} canMessage={false} />);
    expect(html).toContain('disabled=""');
    expect(html).not.toContain("Hai bạn chưa chung xóm nào");
    expect(html).not.toContain("<a ");
  });
});

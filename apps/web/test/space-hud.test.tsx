import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { Dock } from "#src/app/s/[spaceId]/_components/hud/dock.tsx";
import { RoomChip } from "#src/app/s/[spaceId]/_components/hud/room-chip.tsx";
import { SidePanel } from "#src/app/s/[spaceId]/_components/hud/side-panel.tsx";
import { countsAsUnread, nextPanel } from "#src/app/s/[spaceId]/_components/hud/side-panel-state.ts";
import { KnockCard } from "#src/app/s/[spaceId]/_components/knock-card.tsx";
import type { ZoneView } from "#src/lib/world/model.ts";

const hudCss = readFileSync(
  new URL("../src/app/s/[spaceId]/_components/hud/hud.css", import.meta.url),
  "utf8",
);

const zone: ZoneView = {
  zoneId: "zone-1",
  mapKey: "meeting-a",
  name: "Phòng họp A",
  privacy: "open",
  mode: "talk",
  locked: false,
  lockedBy: null,
};

const noop = () => {};

describe("Dock", () => {
  test("marks only the open panel's button as pressed", () => {
    const html = renderToStaticMarkup(<Dock panel="chat" unread={0} onToggle={noop} />);
    expect(html).toContain('role="toolbar"');
    expect(html).toMatch(/aria-label="Chat"[^>]*aria-pressed="true"/);
    expect(html).toMatch(/aria-label="Thành viên"[^>]*aria-pressed="false"/);
  });

  test("shows the unread count on the chat button and names it for screen readers", () => {
    const html = renderToStaticMarkup(<Dock panel={null} unread={120} onToggle={noop} />);
    expect(html).toContain("99+");
    expect(html).toContain('aria-label="Chat, 120 tin chưa đọc"');
  });

  test("has no badge when nothing is unread", () => {
    expect(renderToStaticMarkup(<Dock panel={null} unread={0} onToggle={noop} />)).not.toContain("xom-badge");
  });
});

describe("side panel state", () => {
  test("toggling the open panel closes it and another request replaces it", () => {
    expect(nextPanel(null, "chat")).toBe("chat");
    expect(nextPanel("chat", "chat")).toBeNull();
    expect(nextPanel("chat", "people")).toBe("people");
  });

  test("counts only messages from others while the chat panel is closed", () => {
    expect(countsAsUnread(false, "other", "me")).toBe(true);
    expect(countsAsUnread(true, "other", "me")).toBe(false);
    expect(countsAsUnread(false, "me", "me")).toBe(false);
  });
});

describe("SidePanel", () => {
  test("is hidden while closed", () => {
    const html = renderToStaticMarkup(<SidePanel open={null} onClose={noop} chat="c" people="p" />);
    expect(html).toContain("<aside");
    expect(html).toMatch(/<aside[^>]* hidden/);
  });

  test("has a close button and shows the open panel's title", () => {
    const html = renderToStaticMarkup(<SidePanel open="people" onClose={noop} chat="c" people="p" />);
    expect(html).not.toMatch(/<aside[^>]* hidden/);
    expect(html).toContain('aria-label="Đóng"');
    expect(html).toContain(">Thành viên</h2>");
  });
});

describe("RoomChip", () => {
  test("shows the room name, mode and people count with the lock toggle unpressed", () => {
    const html = renderToStaticMarkup(<RoomChip zone={zone} peopleCount={5} onLock={noop} onUnlock={noop} />);
    expect(html).toContain("Phòng họp A");
    expect(html).toContain("Trò chuyện");
    expect(html).toContain("5 người");
    expect(html).toContain('aria-pressed="false"');
  });

  test("presses the lock toggle while the room is locked", () => {
    const html = renderToStaticMarkup(
      <RoomChip zone={{ ...zone, locked: true }} peopleCount={2} onLock={noop} onUnlock={noop} />,
    );
    expect(html).toContain('aria-pressed="true"');
  });

  test("shows the movement hint outside any room", () => {
    const html = renderToStaticMarkup(
      <RoomChip zone={undefined} peopleCount={0} onLock={noop} onUnlock={noop} />,
    );
    expect(html).toContain("Dùng phím W A S D hoặc mũi tên để đi");
  });
});

describe("KnockCard", () => {
  test("is an alert dialog with the summary, a 60 second countdown and both answers", () => {
    const html = renderToStaticMarkup(
      <KnockCard
        knocks={[{ userId: "u1", zoneId: "zone-1", displayName: "An", photoKey: null, expiresAt: 60_000 }]}
        zoneName="Phòng họp A"
        now={0}
        onAnswer={noop}
      />,
    );
    expect(html).toContain('role="alertdialog"');
    expect(html).toContain("An muốn vào Phòng họp A");
    expect(html).toContain('aria-valuemax="60"');
    expect(html).toContain("Chấp nhận");
    expect(html).toContain("Từ chối");
  });
});

describe("hud.css", () => {
  test("HUD cards use the HUD tokens, blur 20 with saturate 1.4, and fall back to the solid colour", () => {
    expect(hudCss).toContain("background: var(--xom-color-hud);");
    expect(hudCss).toContain("border-color: var(--xom-color-hud-border);");
    expect(hudCss).toContain("backdrop-filter: blur(var(--xom-blur-hud)) saturate(1.4);");
    expect(hudCss).toContain("@supports not ((backdrop-filter: blur(1px))");
    expect(hudCss).toContain("background: var(--xom-color-hud-solid);");
    expect(hudCss).toContain("border-radius: var(--xom-radius-lg);");
  });

  test("the frame lets clicks through to the map and the cards catch them", () => {
    expect(hudCss).toMatch(/\.hud-frame \{[^}]*pointer-events: none;/);
    expect(hudCss).toMatch(/\.xom-card\.hud-card \{[^}]*pointer-events: auto;/);
  });

  test("cards never wrap their text and sit 16 px from the edge with 12 px between cards", () => {
    expect(hudCss).toMatch(/\.xom-card\.hud-card \{[^}]*white-space: nowrap;/);
    expect(hudCss).toContain("--hud-edge: var(--xom-size-hud-edge);");
    expect(hudCss).toContain("--hud-gap: var(--xom-size-hud-gap);");
  });

  test("the side panel is 360 wide, 320 between 1024 and 1279, and a bottom sheet below 768", () => {
    expect(hudCss).toContain("--hud-panel-width: var(--xom-size-panel-width);");
    expect(hudCss).toMatch(
      /@media \(min-width: 1024px\) and \(max-width: 1279px\) \{\s*\.hud-frame \{\s*--hud-panel-width: 320px;/,
    );
    expect(hudCss).toMatch(/@media \(max-width: 767px\) \{\s*\.xom-card\.hud-panel \{\s*top: auto;/);
  });

  test("touch targets reach 44 px on coarse pointers and phones", () => {
    expect(hudCss).toMatch(
      /@media \(pointer: coarse\), \(max-width: 767px\) \{[^@]*--button-height: var\(--xom-size-control-lg\);/,
    );
  });
});

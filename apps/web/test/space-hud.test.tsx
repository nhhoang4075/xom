import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import type { Me, Member } from "@xom/protocol";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Dock } from "#src/app/s/[spaceId]/_components/hud/dock.tsx";
import { FocusSummaryCard } from "#src/app/s/[spaceId]/_components/hud/focus-summary-card.tsx";
import { HudFrame } from "#src/app/s/[spaceId]/_components/hud/hud-frame.tsx";
import { MediaErrorNotice } from "#src/app/s/[spaceId]/_components/hud/media-error-notice.tsx";
import { RoomChip } from "#src/app/s/[spaceId]/_components/hud/room-chip.tsx";
import { SidePanel } from "#src/app/s/[spaceId]/_components/hud/side-panel.tsx";
import {
  countsAsUnread,
  countUnreadChatMessage,
  nextPanel,
} from "#src/app/s/[spaceId]/_components/hud/side-panel-state.ts";
import { VideoGridOverlay } from "#src/app/s/[spaceId]/_components/hud/video-grid-overlay.tsx";
import { VideoStrip } from "#src/app/s/[spaceId]/_components/hud/video-strip.tsx";
import { KnockCard } from "#src/app/s/[spaceId]/_components/knock-card.tsx";
import { MemberPanel } from "#src/app/s/[spaceId]/_components/member-panel.tsx";
import type { MediaParticipantView } from "#src/lib/media/types.ts";
import { WorldModel, type ZoneView } from "#src/lib/world/model.ts";
import { MediaContext, type MediaContextValue } from "#src/providers/media-context.ts";

const hudDir = "../src/app/s/[spaceId]/_components/hud/";
const readCss = (name: string) => readFileSync(new URL(`${hudDir}${name}`, import.meta.url), "utf8");
const surfaceCss = readCss("hud-surface.module.css");
const frameCss = readCss("hud-frame.module.css");
const dockCss = readCss("dock.module.css");
const tileCss = readCss("video-tile.module.css");
const cardCss = readCss("overlay-card.module.css");

const zone: ZoneView = {
  zoneId: "zone-1",
  mapKey: "meeting-a",
  name: "Phòng họp A",
  privacy: "open",
  mode: "talk",
  locked: false,
  lockedBy: null,
  zoneRhythm: null,
};

const noop = () => {};

const me = { userId: "me", displayName: "Hoàng", photoKey: null } as Me;
const focusSession = {
  focusSessionId: "focus-1",
  rhythm: "free",
  startedAt: 10_000,
  zoneRhythmZoneId: null,
  nextCheckAt: 3_610_000,
} as const;

function person(n: number, patch: Partial<MediaParticipantView> = {}): MediaParticipantView {
  return {
    userId: `u${n}`,
    displayName: `Người ${n}`,
    handle: null,
    speaking: n === 1,
    micOn: n !== 2,
    cameraOn: false,
    videoActive: false,
    screenShareOn: false,
    screenShareActive: false,
    volume: 1,
    distanceTiles: 1,
    attachVideo: () => noop,
    attachScreenShare: () => noop,
    ...patch,
  };
}

function mediaValue(patch: Partial<MediaContextValue> = {}): MediaContextValue {
  return {
    rooms: { space: "connected", zone: "idle" },
    activeRoom: "space",
    standby: false,
    canPublish: true,
    canShareScreen: false,
    localMic: false,
    localSpeaking: false,
    localCamera: false,
    localScreenShare: false,
    localCameraStream: null,
    localScreenSurface: null,
    participants: [],
    network: "unknown",
    errors: [],
    toggleMic: noop,
    toggleCamera: noop,
    retry: noop,
    startScreenShare: noop,
    stopScreenShare: noop,
    attachScreenShare: () => noop,
    setVisibleVideoUsers: noop,
    clearError: noop,
    ...patch,
  };
}

function withMedia(node: React.ReactNode, patch: Partial<MediaContextValue> = {}) {
  return renderToStaticMarkup(
    <MediaContext.Provider value={mediaValue(patch)}>{node}</MediaContext.Provider>,
  );
}

describe("Dock", () => {
  test("marks only the open panel's button as pressed", () => {
    const html = withMedia(
      <Dock panel="chat" unread={0} onToggle={noop} hudHidden={false} onToggleHud={noop} />,
    );
    expect(html).toContain('role="toolbar"');
    expect(html).toMatch(/aria-label="Chat"[^>]*aria-pressed="true"/);
    expect(html).toMatch(/aria-label="Người"[^>]*aria-pressed="false"/);
  });

  test("shows Stop sharing with sharing tone while sharing, and renders large share tile in VideoStrip", () => {
    const sharingDock = withMedia(
      <Dock panel={null} unread={0} onToggle={noop} hudHidden={false} onToggleHud={noop} />,
      { activeRoom: "zone", canShareScreen: true, localScreenShare: true },
    );
    expect(sharingDock).toContain('aria-label="Dừng chia sẻ"');
    expect(sharingDock).toContain('data-tone="sharing"');

    const strip = withMedia(<VideoStrip me={me} onOpenGrid={noop} />, {
      activeRoom: "zone",
      participants: [person(1, { screenShareOn: true, screenShareActive: true })],
    });
    expect(strip).toContain("data-screen-share");
    expect(strip).toContain("Màn hình của Người 1");
    expect(strip).toContain('aria-label="Phóng to Màn hình của Người 1"');
  });

  test("shows the unread count on the chat button and names it for screen readers", () => {
    const html = withMedia(
      <Dock panel={null} unread={120} onToggle={noop} hudHidden={false} onToggleHud={noop} />,
    );
    expect(html).toContain("99+");
    expect(html).toContain('aria-label="Chat, 120 tin chưa đọc"');
  });

  test("has no badge when nothing is unread", () => {
    expect(
      withMedia(<Dock panel={null} unread={0} onToggle={noop} hudHidden={false} onToggleHud={noop} />),
    ).not.toContain("xom-badge");
  });

  test("shows every button of the design, the ones without a feature disabled", () => {
    const html = withMedia(
      <Dock panel={null} unread={0} onToggle={noop} hudHidden={false} onToggleHud={noop} />,
    );
    for (const label of [
      "Chia sẻ màn hình",
      "Biểu cảm",
      "Bắt đầu tập trung",
      "Tủ tài liệu",
      "Lịch",
      "Cửa hàng",
      "Thêm",
    ]) {
      expect(html).toContain(label);
    }
    expect(html).toMatch(/aria-label="Lịch"/);
    expect(html).not.toMatch(/aria-label="Lịch"[^>]*disabled/);
    expect(html).toMatch(/aria-label="Chia sẻ màn hình[^"]*"[^>]*disabled/);
  });

  test("dock icon buttons use the 44 px token on coarse pointers regardless of viewport width", () => {
    expect(dockCss).toMatch(
      /@media \(any-pointer: coarse\)\s*\{\s*\.dock \.button\s*\{\s*--button-height:\s*var\(--xom-size-control-lg\)/,
    );
  });

  test("the disabled share button gives the room reason only outside a room", () => {
    const outside = withMedia(
      <Dock panel={null} unread={0} onToggle={noop} hudHidden={false} onToggleHud={noop} />,
    );
    expect(outside).toContain('aria-label="Chia sẻ màn hình (chỉ dùng trong phòng)"');
    const inside = withMedia(
      <Dock panel={null} unread={0} onToggle={noop} hudHidden={false} onToggleHud={noop} inZone />,
      { activeRoom: "zone", canPublish: false },
    );
    expect(inside).not.toContain("chỉ dùng trong phòng");
    expect(inside).toMatch(/aria-label="Chia sẻ màn hình"[^>]*disabled/);
  });

  test("starts focus on demand and shows the server session clock with a stop action", () => {
    const idle = withMedia(
      <Dock
        panel={null}
        unread={0}
        onToggle={noop}
        hudHidden={false}
        onToggleHud={noop}
        onStartFocus={noop}
      />,
    );
    const start = idle.match(/<button[^>]*aria-label="Bắt đầu tập trung"[^>]*>/)?.[0];
    expect(start).toBeDefined();
    expect(start).not.toMatch(/\bdisabled\b/);

    const active = withMedia(
      <Dock
        panel={null}
        unread={0}
        onToggle={noop}
        hudHidden={false}
        onToggleHud={noop}
        focusSession={focusSession}
        focusNow={72_000}
        onStopFocus={noop}
      />,
    );
    expect(active).toContain('data-focus-session=""');
    expect(active).toContain('role="timer"');
    expect(active).toContain("01:02");
    expect(active).toMatch(/aria-label="Dừng phiên tập trung"/);
  });

  test("counts a rhythm session down with its phase", () => {
    const html = withMedia(
      <Dock
        panel={null}
        unread={0}
        onToggle={noop}
        hudHidden={false}
        onToggleHud={noop}
        focusSession={{ ...focusSession, rhythm: "25_5", startedAt: 0 }}
        focusNow={26 * 60_000}
        onStopFocus={noop}
      />,
    );
    expect(html).toContain('data-phase="break"');
    expect(html).toContain("Nghỉ");
    expect(html).toContain("04:00");
  });

  test("disables focus controls when the session command is unavailable", () => {
    const render = (session?: typeof focusSession) =>
      withMedia(
        <Dock
          panel={null}
          unread={0}
          onToggle={noop}
          hudHidden={false}
          onToggleHud={noop}
          focusSession={session ?? null}
          focusWaiting
          onStartFocus={noop}
          onStopFocus={noop}
        />,
      );

    const start = render().match(/<button[^>]*aria-label="Bắt đầu tập trung"[^>]*>/)?.[0];
    const stop = render(focusSession).match(/<button[^>]*aria-label="Dừng phiên tập trung"[^>]*>/)?.[0];
    expect(start).toContain("disabled");
    expect(stop).toContain("disabled");
  });

  test("mic and camera show what is really on and follow canPublish", () => {
    const on = withMedia(
      <Dock panel={null} unread={0} onToggle={noop} hudHidden={false} onToggleHud={noop} />,
      {
        localMic: true,
        localCamera: true,
      },
    );
    expect(on).toMatch(/aria-label="Micro[^"]*"[^>]*aria-pressed="true"/);
    expect(on).toMatch(/aria-label="Camera[^"]*"[^>]*aria-pressed="true"/);
    const locked = withMedia(
      <Dock panel={null} unread={0} onToggle={noop} hudHidden={false} onToggleHud={noop} />,
      { canPublish: false },
    );
    expect(locked).toMatch(/aria-label="Micro[^"]*"[^>]*disabled/);
    expect(locked).toMatch(/aria-label="Camera[^"]*"[^>]*disabled/);
  });

  test("marks a failed microphone with the error tone", () => {
    const html = withMedia(
      <Dock panel={null} unread={0} onToggle={noop} hudHidden={false} onToggleHud={noop} />,
      {
        errors: [{ kind: "microphone", code: "permission_denied", room: "space" }],
      },
    );
    expect(html).toContain('data-tone="error"');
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

    const count = countUnreadChatMessage(0, false, "other", "me");
    expect(countUnreadChatMessage(count, false, "me", "me")).toBe(1);
    expect(countUnreadChatMessage(count, true, "another", "me")).toBe(1);
  });
});

describe("SidePanel", () => {
  test("places the thread back button before the chat title and disables it during upload", () => {
    const html = renderToStaticMarkup(
      <SidePanel open="chat" onClose={noop} onBack={noop} backDisabled chat="c" people="p" />,
    );
    expect(html).toMatch(/aria-label="Về danh sách hội thoại"[^>]*disabled/);
    expect(html.indexOf("Về danh sách hội thoại")).toBeLessThan(html.indexOf(">Chat</h2>"));
  });

  test("is hidden while closed", () => {
    const html = renderToStaticMarkup(<SidePanel open={null} onClose={noop} chat="c" people="p" />);
    expect(html).toContain("<aside");
    expect(html).toMatch(/<aside[^>]* hidden/);
  });

  test("has a close button and shows the open panel's title", () => {
    const html = renderToStaticMarkup(<SidePanel open="people" onClose={noop} chat="c" people="p" />);
    expect(html).not.toMatch(/<aside[^>]* hidden/);
    expect(html).toContain('aria-label="Đóng"');
    expect(html).toContain(">Người</h2>");
  });
});

describe("RoomChip", () => {
  test("shows the room name with an unpressed lock button", () => {
    const html = renderToStaticMarkup(<RoomChip zone={zone} onLock={noop} onUnlock={noop} />);
    expect(html).toContain("Phòng họp A");
    expect(html).not.toContain("người");
    expect(html).toMatch(
      /aria-label="Khoá phòng"[^>]*aria-pressed="false"|aria-pressed="false"[^>]*aria-label="Khoá phòng"/,
    );
  });

  test("presses the lock button while the room is locked", () => {
    const html = renderToStaticMarkup(
      <RoomChip zone={{ ...zone, locked: true }} onLock={noop} onUnlock={noop} />,
    );
    expect(html).toMatch(
      /aria-label="Khoá phòng"[^>]*aria-pressed="true"|aria-pressed="true"[^>]*aria-label="Khoá phòng"/,
    );
  });

  test("names the event that holds the room", () => {
    const html = renderToStaticMarkup(
      <RoomChip zone={zone} eventTitle="Workshop Git" onLock={noop} onUnlock={noop} />,
    );
    expect(html).toContain("Đang có lịch: Workshop Git");
    const free = renderToStaticMarkup(<RoomChip zone={zone} onLock={noop} onUnlock={noop} />);
    expect(free).not.toContain("Đang có lịch");
  });

  test("shows a private event with its time", () => {
    const html = renderToStaticMarkup(
      <RoomChip
        zone={zone}
        eventTitle="Sự kiện riêng"
        eventTime="14:00–15:00"
        onLock={noop}
        onUnlock={noop}
      />,
    );
    expect(html).toContain("Đang có lịch: Sự kiện riêng");
    expect(html).toContain("14:00–15:00");
  });

  const zoneRhythm = {
    zoneId: "zone-1",
    rhythm: "50_10" as const,
    startedAt: 0,
    startedBy: "u1",
    phase: "work" as const,
    phaseEndsAt: 3_000_000,
    participantIds: ["u1"],
  };

  test("offers a shared rhythm to start when the room has none", () => {
    const html = renderToStaticMarkup(
      <RoomChip zone={zone} onLock={noop} onUnlock={noop} canStartRhythm onStartRhythm={noop} />,
    );
    expect(html).toContain("Nhịp chung");
    expect(html).toContain("25/5");
    expect(html).toContain("50/10");
    const guest = renderToStaticMarkup(<RoomChip zone={zone} onLock={noop} onUnlock={noop} />);
    expect(guest).not.toContain("Nhịp chung");
  });

  test("shows the running rhythm with join or leave for the person", () => {
    const outside = renderToStaticMarkup(
      <RoomChip zone={{ ...zone, zoneRhythm }} onLock={noop} onUnlock={noop} now={27 * 60_000} userId="u2" />,
    );
    expect(outside).toContain("Nhịp 50/10");
    expect(outside).toContain("Nhập nhịp");
    const inside = renderToStaticMarkup(
      <RoomChip zone={{ ...zone, zoneRhythm }} onLock={noop} onUnlock={noop} now={27 * 60_000} userId="u1" />,
    );
    expect(inside).toContain("Rời nhịp");
    expect(inside).not.toContain("Nhập nhịp");
  });

  test("shows the running rhythm without a join button when the person never joins", () => {
    const html = renderToStaticMarkup(
      <RoomChip
        zone={{ ...zone, zoneRhythm }}
        onLock={noop}
        onUnlock={noop}
        now={27 * 60_000}
        userId="u2"
        offerRhythmJoin={false}
      />,
    );
    expect(html).toContain("Nhịp 50/10");
    expect(html).not.toContain("Nhập nhịp");
  });

  test("offers to stop the rhythm only to a person who may stop it", () => {
    const chip = (canStopRhythm: boolean) =>
      renderToStaticMarkup(
        <RoomChip
          zone={{ ...zone, zoneRhythm }}
          onLock={noop}
          onUnlock={noop}
          now={27 * 60_000}
          userId="u2"
          canStopRhythm={canStopRhythm}
        />,
      );
    expect(chip(false)).not.toContain("Tắt nhịp");
    expect(chip(true)).toContain("Tắt nhịp");
  });

  test("names the lobby outside any room", () => {
    const html = renderToStaticMarkup(<RoomChip zone={undefined} onLock={noop} onUnlock={noop} />);
    expect(html).toContain("Sảnh");
    expect(html).not.toContain("nói chuyện khi lại gần");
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

describe("VideoStrip", () => {
  test("your own tile comes before screen shares", () => {
    const html = withMedia(<VideoStrip me={me} onOpenGrid={noop} />, {
      activeRoom: "zone",
      participants: [person(1, { screenShareOn: true, screenShareActive: true })],
    });
    const self = html.indexOf("data-self");
    expect(self).toBeGreaterThan(-1);
    expect(self).toBeLessThan(html.indexOf("data-screen-share"));
  });

  test("puts your own tile first, with the filled name pill and the mic-off icon", () => {
    const html = withMedia(<VideoStrip me={me} onOpenGrid={() => {}} />, { participants: [person(1)] });
    expect(html.indexOf("Bạn")).toBeGreaterThan(-1);
    expect(html.indexOf("Bạn")).toBeLessThan(html.indexOf("Người 1"));
    expect(html).toContain("Đang tắt micro");
  });

  test("marks the speaking person and shows the mic-off icon on a muted one", () => {
    const html = withMedia(<VideoStrip me={me} onOpenGrid={() => {}} />, {
      participants: [person(1), person(2)],
      localMic: true,
    });
    expect(html.match(/data-speaking/g)?.length).toBe(1);
    expect(html.match(/Đang tắt micro/g)?.length).toBe(1);
  });

  test("shows at most 6 tiles and counts the rest in +n", () => {
    const people = Array.from({ length: 8 }, (_, i) => person(i + 1));
    const html = withMedia(<VideoStrip me={me} onOpenGrid={() => {}} />, { participants: people });
    expect(html.match(/<figure/g)?.length).toBe(6);
    expect(html).toContain("+3");
    expect(html).toContain('aria-label="Thêm 3 người"');
  });

  test("screen shares count toward the 6 tiles, the cameras left out go to +n", () => {
    const people = Array.from({ length: 8 }, (_, i) =>
      person(i + 1, i < 2 ? { screenShareOn: true, screenShareActive: true } : {}),
    );
    const html = withMedia(<VideoStrip me={me} onOpenGrid={() => {}} />, {
      activeRoom: "zone",
      participants: people,
    });
    expect(html.match(/data-screen-share/g)?.length).toBe(2);
    expect(html.match(/<figure/g)?.length).toBe(6);
    expect(html).toContain('aria-label="Thêm 5 người"');
  });

  test("the grid button is enabled and opens the video grid", () => {
    const html = withMedia(<VideoStrip me={me} onOpenGrid={() => {}} />);
    expect(html).toContain('aria-label="Xem lưới"');
    expect(html).not.toMatch(/aria-label="Xem lưới"[^>]*disabled|disabled[^>]*aria-label="Xem lưới"/);
  });

  test("the HUD frame marks itself hidden when asked", () => {
    const frame = renderToStaticMarkup(
      <HudFrame
        start={null}
        strip={null}
        trailing={null}
        notices={null}
        minimap={null}
        dock={null}
        panel={null}
        overlay={null}
        panelOpen={false}
        band={false}
        hidden
      />,
    );
    expect(frame).toContain("data-hidden");
  });

  test("the HUD frame marks an open overlay so the panel lines up with it", () => {
    const frame = (overlay: ReactNode) =>
      renderToStaticMarkup(
        <HudFrame
          start={null}
          strip={null}
          trailing={null}
          notices={null}
          minimap={null}
          dock={null}
          panel={null}
          overlay={overlay}
          panelOpen
          band={false}
          hidden={false}
        />,
      );
    expect(frame(<div />)).toContain("data-overlay");
    expect(frame(null)).not.toContain("data-overlay");
  });

  test("shows an error tile with a retry button when the room fails", () => {
    const html = withMedia(<VideoStrip me={me} onOpenGrid={() => {}} />, {
      errors: [
        { kind: "room", code: "connection_failed", room: "space", detail: "signaling handshake failed" },
      ],
    });
    expect(html).toContain("Không nối được video");
    expect(html).toContain("Thử lại");
    expect(html).not.toContain("signaling handshake failed");
  });
});

describe("MediaErrorNotice", () => {
  test("says one short phrase for the first device error", () => {
    const html = withMedia(<MediaErrorNotice />, {
      errors: [{ kind: "camera", code: "device_in_use", room: null }],
    });
    expect(html).toContain("Ứng dụng khác đang dùng camera.");
    expect(html).toContain("Đóng");
  });

  test("a screen sharing error shows the screen icon, a microphone error the mic icon", () => {
    const screen = withMedia(<MediaErrorNotice />, {
      errors: [{ kind: "screen", code: "permission_denied", room: "zone" }],
    });
    expect(screen).toContain("Trình duyệt đang chặn chia sẻ màn hình.");
    expect(screen).toContain("lucide-monitor-off");
    expect(screen).not.toContain("lucide-mic-off");
    const mic = withMedia(<MediaErrorNotice />, {
      errors: [{ kind: "microphone", code: "permission_denied", room: "space" }],
    });
    expect(mic).toContain("lucide-mic-off");
  });

  test("renders nothing for a room error, which has its own tile", () => {
    const html = withMedia(<MediaErrorNotice />, {
      errors: [{ kind: "room", code: "connection_failed", room: "space" }],
    });
    expect(html).toBe("");
  });
});

describe("HUD styles", () => {
  test("HUD cards use the HUD tokens, blur 20 with saturate 1.4, and fall back to the solid colour", () => {
    expect(surfaceCss).toContain("background: var(--xom-color-hud);");
    expect(surfaceCss).toContain("border: 1px solid var(--xom-color-hud-border);");
    expect(surfaceCss).toContain("backdrop-filter: blur(var(--xom-blur-hud)) saturate(1.4);");
    expect(surfaceCss).toContain("@supports not ((backdrop-filter: blur(1px))");
    expect(surfaceCss).toContain("background: var(--xom-color-hud-solid);");
    expect(surfaceCss).toContain("border-radius: var(--xom-radius-lg);");
  });

  test("the frame lets clicks through to the map and the cards catch them", () => {
    expect(frameCss).toMatch(/\.frame \{[^}]*pointer-events: none;/);
    expect(surfaceCss).toMatch(/\.surface \{[^}]*pointer-events: auto;/);
    expect(surfaceCss).toMatch(/\.surface \{[^}]*white-space: nowrap;/);
  });

  test("cards sit 16 px from the edge with 12 px between the start cards", () => {
    expect(frameCss).toContain("--edge: var(--xom-size-hud-edge);");
    expect(frameCss).toContain("gap: var(--xom-size-hud-gap);");
  });

  test("the panel is 420 wide, 360 between 1024 and 1279, and a bottom sheet below 768", () => {
    expect(frameCss).toContain("width: var(--xom-size-side-panel-width);");
    expect(frameCss).toMatch(/@media \(min-width: 1024px\) and \(max-width: 1279px\) \{[^@]*360px/);
    expect(frameCss).toMatch(/@media \(max-width: 767px\) \{[^@]*top: auto;/);
  });

  test("with any overlay open the panel starts at the overlay's top edge, except the phone sheet", () => {
    expect(frameCss).toMatch(/\.frame\[data-overlay\] \.panel \{\s*top: var\(--top\);/);
    expect(frameCss).not.toContain(".frame[data-board] .panel");
    expect(frameCss).toMatch(
      /@media \(max-width: 767px\) \{[^@]*\.frame\[data-overlay\] \.panel \{\s*top: auto;/,
    );
  });

  test("the whiteboard and the video meeting share one overlay card", () => {
    const boardSource = readFileSync(new URL(`${hudDir}../board/board-overlay.tsx`, import.meta.url), "utf8");
    const gridSource = readFileSync(new URL(`${hudDir}video-grid-overlay.tsx`, import.meta.url), "utf8");
    expect(boardSource).toContain("<OverlayCard");
    expect(gridSource).toContain("<OverlayCard");
    expect(cardCss).toMatch(/\.top \{[^}]*height: 56px;/);
    expect(cardCss).toMatch(/\.card \{[^}]*border-radius: var\(--xom-radius-xl\);/);
  });

  test("the dock is 48 high on desktop and 56 on phones", () => {
    expect(dockCss).toMatch(/\.dock \{[^}]*height: 48px;/);
    expect(dockCss).toMatch(
      /@media \(max-width: 767px\) \{\s*\.dock \{\s*height: var\(--xom-size-dock-height\);/,
    );
  });

  test("video tiles are 160 by 100 on every screen size", () => {
    expect(tileCss).toContain("width: var(--xom-size-tile-sm-w);");
    expect(tileCss).toContain("height: var(--xom-size-tile-sm-h);");
    expect(tileCss).not.toContain("width: 96px;");
  });

  test("the HUD does not animate for people who reduce motion", () => {
    expect(frameCss).toMatch(/@media \(prefers-reduced-motion: reduce\) \{\s*\.frame \{\s*animation: none;/);
  });
});

describe("VideoGridOverlay", () => {
  const render = (count: number) =>
    withMedia(<VideoGridOverlay me={me} roomName="Phòng họp A" onClose={noop} />, {
      participants: Array.from({ length: count }, (_, i) => person(i + 1)),
    });

  test("shows the room, the count, the layout switch and every tile of one page", () => {
    const html = render(5);
    expect(html).toContain("Họp video · Phòng họp A");
    expect(html).toContain("6 người");
    expect(html).toContain('aria-label="Tâm điểm"');
    expect(html).toContain('aria-label="Đóng"');
    expect(html).not.toContain("Đóng (Esc)");
    expect(html.match(/<figure/g)?.length).toBe(6);
    expect(html).not.toContain("1/");
  });

  test("pages hold nine tiles and show the pager from ten people", () => {
    const html = render(11);
    expect(html.match(/<figure/g)?.length).toBe(9);
    expect(html).toContain("1/2");
    expect(html).toContain("Đông người, thử Tâm điểm");
  });

  test("enlarges the share that was clicked", () => {
    const sharing = {
      participants: [
        person(1, { screenShareOn: true, screenShareActive: true }),
        person(2, { screenShareOn: true, screenShareActive: true }),
      ],
    };
    const picked = withMedia(
      <VideoGridOverlay me={me} roomName={null} shareUserId="u2" onClose={noop} />,
      sharing,
    );
    const stageLabel = (html: string) => html.match(/data-screen-share="" aria-label="([^"]+)"/)?.[1];
    expect(stageLabel(picked)).toBe("Màn hình của Người 2");
    expect(picked).toContain("Chọn làm khung chính: Màn hình của Người 1");
    const first = withMedia(<VideoGridOverlay me={me} roomName={null} onClose={noop} />, sharing);
    expect(stageLabel(first)).toBe("Màn hình của Người 1");
    expect(first).toContain("Chọn làm khung chính: Màn hình của Người 2");
  });

  test("shows your own share on the stage when you are the one sharing", () => {
    const html = withMedia(<VideoGridOverlay me={me} roomName={null} onClose={noop} />, {
      localScreenShare: true,
      participants: [person(1)],
    });
    expect(html).toContain("Màn hình của Hoàng");
    expect(html).toContain("Bạn đang chia sẻ màn hình");
    expect(html).toContain("data-own");
    expect(html.match(/data-screen-share/g)?.length).toBe(1);
  });

  test("previews your own share only when you share a browser tab", () => {
    const render = (localScreenSurface: "browser" | "window" | "monitor" | null) =>
      withMedia(<VideoGridOverlay me={me} roomName={null} onClose={noop} />, {
        localScreenShare: true,
        localScreenSurface,
        participants: [person(1)],
      });
    expect(render("browser")).not.toContain("Bạn đang chia sẻ màn hình");
    expect(render("window")).toContain("Bạn đang chia sẻ màn hình");
    expect(render("monitor")).toContain("Bạn đang chia sẻ màn hình");
    expect(render(null)).toContain("Bạn đang chia sẻ màn hình");
  });

  test("labels the view switch with icons and keeps the names accessible", () => {
    const html = render(2);
    expect(html).toContain('title="Lưới"');
    expect(html).toContain('aria-label="Tâm điểm"');
  });

  test("shows only your own tile when you are alone", () => {
    expect(render(0).match(/<figure/g)?.length).toBe(1);
  });
});

test("the people panel shows the server status on the photo and beside the name (F-WLD-04)", () => {
  const model = new WorldModel();
  const user = {
    userId: "0198a000-0000-7000-8000-0000000000a1",
    displayName: "An",
    handle: "an_1",
    photoKey: null,
  };
  const member: Member = { user, role: "member", joinedAt: "2026-10-18T03:00:00.000Z", lastSeenAt: null };
  const panel = () =>
    renderToStaticMarkup(<MemberPanel model={model} members={[member]} onMessage={noop} onFindNpc={noop} />);
  expect(panel()).toContain('data-presence="offline"');
  model.apply(
    {
      type: "avatar:joined",
      t: 1,
      avatar: {
        ...user,
        shortId: 1,
        look: { body: { itemKey: "body_01" }, outfit: { itemKey: "outfit_01", variant: "01" }, hair: null },
        x: 100,
        y: 100,
        elevation: 0,
        dir: "down",
        moving: false,
        zoneId: null,
        presence: { state: "online", activity: null },
      },
    },
    0,
  );
  expect(panel()).toContain('data-presence="online"');
  model.apply(
    { type: "presence:changed", userId: user.userId, presence: { state: "busy", activity: null }, t: 2 },
    1,
  );
  const busy = panel();
  expect(busy).toContain('data-presence="busy"');
  expect(busy).toContain(">Bận<");
  model.apply(
    {
      type: "presence:changed",
      userId: user.userId,
      presence: { state: "busy", activity: "focusing" },
      t: 3,
    },
    2,
  );
  expect(panel()).toContain('data-presence="focusing"');
  expect(panel()).toContain(">Đang tập trung<");
});

test("the people panel lists an NPC with a pixel portrait and a find button outside member counts", () => {
  const model = new WorldModel();
  const userId = "0198a000-0000-7000-8000-0000000000a2";
  model.apply(
    {
      type: "avatar:joined",
      t: 1,
      avatar: {
        userId,
        displayName: "Mây",
        handle: "npc",
        shortId: 2,
        look: {
          body: { itemKey: "body_02" },
          outfit: { itemKey: "outfit_11", variant: "04" },
          hair: { itemKey: "hair_11", variant: "02" },
        },
        x: 100,
        y: 100,
        elevation: 0,
        dir: "down",
        moving: false,
        zoneId: null,
        presence: { state: "online", activity: null },
      },
    },
    0,
  );
  model.apply({ type: "npc:state", userId, status: "idle" }, 1);
  const html = renderToStaticMarkup(
    <MemberPanel model={model} members={[]} onMessage={noop} onFindNpc={noop} />,
  );
  expect(html).toContain("NPC");
  expect(html).toContain('aria-label="Tìm Mây"');
  expect(html).toContain("<canvas");
  expect(html).toContain('data-presence="online"');
  expect(html).not.toContain("Nhắn tin");
  expect(html).not.toContain("Sảnh ·");
  expect(html).not.toContain("Không có ai khớp.");
});

describe("FocusSummaryCard", () => {
  test("shows the duration and the Xu earned when known", () => {
    const html = renderToStaticMarkup(<FocusSummaryCard summary={{ minutes: 75, xu: 15 }} onClose={noop} />);
    expect(html).toContain("1 giờ 15 phút");
    expect(html).toContain("+15 Xu");
    expect(html).toContain('aria-label="Đóng"');
  });

  test("shows only the duration while the reward is unknown", () => {
    const html = renderToStaticMarkup(
      <FocusSummaryCard summary={{ minutes: 30, xu: null }} onClose={noop} />,
    );
    expect(html).toContain("30 phút");
    expect(html).not.toContain("Xu");
  });
});

test("the people panel offers thanks only to another non-guest member", () => {
  const model = new WorldModel();
  const member: Member = {
    user: {
      userId: "0198a000-0000-7000-8000-0000000000a1",
      displayName: "An",
      handle: "an_1",
      photoKey: null,
    },
    role: "member",
    joinedAt: "2026-10-18T03:00:00.000Z",
    lastSeenAt: null,
  };
  const render = (m: Member) =>
    renderToStaticMarkup(
      <MemberPanel model={model} members={[m]} onMessage={noop} onFindNpc={noop} onThanks={noop} />,
    );
  expect(render(member)).toContain('aria-label="Cảm ơn An"');
  expect(render({ ...member, role: "guest" })).not.toContain('aria-label="Cảm ơn An"');
});

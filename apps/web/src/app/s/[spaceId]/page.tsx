"use client";

import { useQueryClient } from "@tanstack/react-query";
import type { Rhythm } from "@xom/core/rules/focus";
import { can } from "@xom/core/rules/permissions";
import { createMap, type MapInteractable, templateMap } from "@xom/core/sim";
import type {
  FocusSessionBrief,
  MeetupRsvpCounts,
  Member,
  NpcKey,
  RadioControl,
  Space,
  TableTennisMatch,
  UserSummary,
} from "@xom/protocol";
import { NPC_PROFILES } from "@xom/protocol";
import type { WorldView } from "@xom/world-view";
import type { EmoteKey } from "@xom/world-view/emote";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { z } from "zod";
import { useAccountSettings } from "#src/hooks/use-account-settings.ts";
import { useCameraBackgroundNotice } from "#src/hooks/use-camera-background-stop.ts";
import { useDmUnread } from "#src/hooks/use-dm-threads.ts";
import { useStoredState } from "#src/hooks/use-stored-state.ts";
import { useBoughtVoteToast } from "#src/hooks/use-votes.ts";
import { api } from "#src/lib/api/endpoints.ts";
import {
  clearMeetupHref,
  MEETUP_LINK_PARAM,
  MEETUP_OCCURRENCE_PARAM,
} from "#src/lib/calendar/meetup-route.ts";
import { meetupStartingText } from "#src/lib/calendar/meetup-starting.ts";
import { calendarTimeZone } from "#src/lib/calendar/zoned-time.ts";
import { boardForItem } from "#src/lib/collab/boards.ts";
import { cacheWalletChanged } from "#src/lib/economy/wallet-cache.ts";
import { currentMeetupZone, goToHref, readGoToRoute } from "#src/lib/go-to-route.ts";
import { stopCameraBackground } from "#src/lib/media/camera-background.ts";
import { loadMediaClientFactory } from "#src/lib/media/client-loader.ts";
import { deviceSettingsStore } from "#src/lib/media/device-settings.ts";
import { MediaSession } from "#src/lib/media/session.ts";
import { mediaWorldSource } from "#src/lib/media/world-source.ts";
import { cacheNotificationCreated } from "#src/lib/notifications/notification-cache.ts";
import { notificationGoTo, notificationText } from "#src/lib/notifications/notification-display.ts";
import { type OpenChat, shouldShowNotificationToast } from "#src/lib/notifications/notification-toast.ts";
import { notificationViewFromCreated } from "#src/lib/notifications/notification-view.ts";
import {
  changePositionCooldownAfterRetry,
  changePositionCooldownSeconds,
  changePositionCooldownStartedAt,
} from "#src/lib/world/change-position-cooldown.ts";
import { formatChangePositionError } from "#src/lib/world/change-position-error.ts";
import {
  CHANGE_POSITION_CONNECTION_ERROR,
  changePositionStateAfterSocketClose,
} from "#src/lib/world/change-position-state.ts";
import { type ConnStatus, WorldClient } from "#src/lib/world/client.ts";
import { DmThreadStore } from "#src/lib/world/dm-thread-store.ts";
import { emoteSendAllowed } from "#src/lib/world/emote-rate.ts";
import { emoteKeyForCode } from "#src/lib/world/emote-shortcut.ts";
import { type FocusCheck, focusCheckAfterRefresh, pendingFocusCheck } from "#src/lib/world/focus-check.ts";
import {
  type FocusSummary,
  focusRewardNotice,
  isFocusCoinReward,
  joinsRhythmOnEntry,
  PendingFocusSummary,
} from "#src/lib/world/focus-session-display.ts";
import { IdlePresence } from "#src/lib/world/idle-presence.ts";
import { HeldKeys, moveKey, steer } from "#src/lib/world/input.ts";
import { INTERACTABLE_LABELS } from "#src/lib/world/interactable-labels.ts";
import { canInteract, canMove, formatKnockSummary } from "#src/lib/world/map-controls.ts";
import { MapPingSelection, type MapPoint } from "#src/lib/world/map-ping.ts";
import { WorldModel } from "#src/lib/world/model.ts";
import { NpcChannel } from "#src/lib/world/npc-channel.ts";
import { bindBfcacheLifecycle, bindIdleActivity, presenceToResend } from "#src/lib/world/page-lifecycle.ts";
import {
  formatRecorderError,
  type RecorderActionKind,
  recordingEndToast,
  runRecorderInteraction,
} from "#src/lib/world/recorder-controls.ts";
import { TableTennisMotion } from "#src/lib/world/table-tennis-track.ts";
import { TickRunner } from "#src/lib/world/tick-runner.ts";
import { useRequireMe } from "#src/providers/auth.tsx";
import { LeaveGuardProvider } from "#src/providers/leave-guard.tsx";
import { MediaProvider } from "#src/providers/media-provider.tsx";
import { useToast } from "#src/providers/toast.tsx";
import { BoardOverlay } from "./_components/board/board-overlay.tsx";
import { CabinetView } from "./_components/cabinet/cabinet-view.tsx";
import { CalendarView } from "./_components/calendar/calendar-view.tsx";
import { ChatPanel } from "./_components/chat-panel.tsx";
import { CoffeeRadio } from "./_components/coffee-radio.tsx";
import { FundPanel } from "./_components/economy/fund-panel.tsx";
import { VotePanel } from "./_components/economy/vote-panel.tsx";
import { WalletPanel } from "./_components/economy/wallet-panel.tsx";
import { AccountCluster } from "./_components/hud/account-cluster.tsx";
import { CharacterReminder } from "./_components/hud/character-reminder.tsx";
import { ConnectionNotice } from "./_components/hud/connection-notice.tsx";
import { Dock } from "./_components/hud/dock.tsx";
import { DoorNotice } from "./_components/hud/door-notice.tsx";
import { FocusCheckNotice } from "./_components/hud/focus-check-notice.tsx";
import { FocusSummaryCard } from "./_components/hud/focus-summary-card.tsx";
import { HudFrame } from "./_components/hud/hud-frame.tsx";
import { MediaErrorNotice } from "./_components/hud/media-error-notice.tsx";
import { Minimap } from "./_components/hud/minimap.tsx";
import { NetworkHint } from "./_components/hud/network-hint.tsx";
import { RadioDiscShop } from "./_components/hud/radio-disc-shop.tsx";
import { RoomChip } from "./_components/hud/room-chip.tsx";
import { SidePanel } from "./_components/hud/side-panel.tsx";
import { SpaceCard } from "./_components/hud/space-card.tsx";
import { useChatUnread } from "./_components/hud/use-chat-unread.ts";
import { useHudHidden } from "./_components/hud/use-hud-hidden.ts";
import { useSidePanel } from "./_components/hud/use-side-panel.ts";
import { VideoGridOverlay } from "./_components/hud/video-grid-overlay.tsx";
import { VideoStrip } from "./_components/hud/video-strip.tsx";
import { VoteButton } from "./_components/hud/vote-button.tsx";
import { InteractPrompt } from "./_components/interact-prompt.tsx";
import { KnockCard } from "./_components/knock-card.tsx";
import { LoadingCover } from "./_components/loading-cover.tsx";
import { LockedDoorPrompt } from "./_components/locked-door-prompt.tsx";
import { MapPingLayer } from "./_components/map-ping-layer.tsx";
import { MemberPanel } from "./_components/member-panel.tsx";
import { NoteOverlay } from "./_components/note/note-overlay.tsx";
import { NpcDialog } from "./_components/npc-dialog.tsx";
import { RecorderNotices } from "./_components/recorder-notices.tsx";
import { RecordingsPanel } from "./_components/recordings-panel.tsx";
import { PlacementBar } from "./_components/shop/placement-bar.tsx";
import { SpaceItemShop } from "./_components/shop/space-item-shop.tsx";
import { SpaceStorage } from "./_components/shop/space-storage.tsx";
import { useItemPlacement } from "./_components/shop/use-item-placement.ts";
import { SpaceError, spaceErrorKind } from "./_components/space-error.tsx";
import { TableTennisDialog } from "./_components/table-tennis-dialog.tsx";
import { TableTennisGuide } from "./_components/table-tennis-guide.tsx";
import { TableTennisSpectatorDialog } from "./_components/table-tennis-spectator-dialog.tsx";
import { TableTennisStandingsDialog } from "./_components/table-tennis-standings-dialog.tsx";
import { useCollabRoute } from "./_components/use-collab-route.ts";
import { useDirectMessageQuery } from "./_components/use-direct-message-query.ts";
import { useTableTennisCheers } from "./_components/use-table-tennis-cheers.ts";
import { useTableTennisSpectator } from "./_components/use-table-tennis-spectator.ts";
import { WorldMap } from "./_components/world-map.tsx";
import styles from "./space-screen.module.css";

const TICK_CHECK_MS = 10;
const IDLE_CHECK_MS = 15_000;
const TABLE_TENNIS_GUIDE_KEY = "xom:tableTennisGuideSeen";
const GuideSeen = z.boolean();
type PendingRecorderAction = { kind: RecorderActionKind; spaceItemId: string };

type FocusCommand = { clientMsgId: string; action: "start" | "stop" };

function rhythmCommandError(code: string): string {
  if (code === "rhythm_active") return "Phòng đã có nhịp chung rồi.";
  if (code === "rhythm_not_active") return "Phòng không có nhịp chung.";
  if (code === "not_in_zone") return "Bạn cần đứng trong phòng.";
  if (code === "forbidden") return "Bạn chưa thể làm việc này trong phòng.";
  return "Chưa thực hiện được. Hãy thử lại.";
}

const SUMMARY_WAIT_MS = 4000;

function focusCommandError(action: FocusCommand["action"], code: string): string {
  if (code === "focus_active") return "Bạn đang có phiên tập trung rồi.";
  if (code === "focus_not_active") return "Không có phiên tập trung đang chạy.";
  return action === "start"
    ? "Không thể bắt đầu phiên tập trung. Hãy thử lại."
    : "Không thể dừng phiên tập trung. Hãy thử lại.";
}

export default function SpacePage() {
  const { spaceId } = useParams<{ spaceId: string }>();
  const searchParams = useSearchParams();
  const chatMessageId = searchParams.get("chatMessageId");
  const goToParam = searchParams.get("goToMeetup") ?? searchParams.get("goTo");
  const goToStartsAt = searchParams.get("startsAt");
  const router = useRouter();
  const linkedMeetupId = searchParams.get(MEETUP_LINK_PARAM);
  const linkedOccurrence = searchParams.get(MEETUP_OCCURRENCE_PARAM);
  const me = useRequireMe();
  const model = useMemo(() => new WorldModel(), []);
  const dmStore = useMemo(() => new DmThreadStore(), []);
  const [dmUploading, setDmUploading] = useState(false);
  const [dmTarget, setDmTarget] = useState<{ user: UserSummary; nonce: number } | null>(null);
  const clientRef = useRef<WorldClient | null>(null);
  const idlePresenceRef = useRef<IdlePresence | null>(null);
  const heldKeys = useMemo(() => new HeldKeys(), []);
  const [tableTennis, setTableTennis] = useState<TableTennisMatch | null>(null);
  const [tableTennisMotion] = useState(() => new TableTennisMotion());
  const tableTennisRef = useRef<TableTennisMatch | null>(null);
  const pendingTableTennisLeave = useRef<string | null>(null);
  const tableTennisJoinKey = useRef<string | null>(null);
  const tableTennisPaused = useRef(false);
  const [tableTennisGuide, setTableTennisGuide] = useState<{ tableKey: string | null } | null>(null);
  const [tableTennisGuideSeen, setTableTennisGuideSeen] = useStoredState(
    TABLE_TENNIS_GUIDE_KEY,
    GuideSeen,
    false,
  );
  const [focusSession, setFocusSession] = useState<FocusSessionBrief | null>(null);
  const focusSessionRef = useRef<FocusSessionBrief | null>(null);
  const [focusCheck, setFocusCheck] = useState<FocusCheck | null>(null);
  const [focusWaiting, setFocusWaiting] = useState(false);
  const focusCommandRef = useRef<FocusCommand | null>(null);
  const isFocusing = useCallback(
    () => focusSessionRef.current !== null || focusCommandRef.current?.action === "start",
    [],
  );
  const rhythmCommandRef = useRef<string | null>(null);
  const [rhythmWaiting, setRhythmWaiting] = useState(false);
  const [enteredRhythmZoneId, setEnteredRhythmZoneId] = useState<string | null>(null);
  const summaryRef = useRef(new PendingFocusSummary());
  const focusSummaryRef = useRef<FocusSummary | null>(null);
  const [focusSummary, setFocusSummary] = useState<FocusSummary | null>(null);
  const showFocusSummary = useCallback((summary: FocusSummary | null) => {
    focusSummaryRef.current = summary;
    setFocusSummary(summary);
  }, []);
  const closeFocusSummary = useCallback(() => showFocusSummary(null), [showFocusSummary]);
  const { settings: accountSettings } = useAccountSettings();
  useCameraBackgroundNotice();
  const mediaSession = useMemo(
    () =>
      new MediaSession({
        world: mediaWorldSource(model),
        settings: deviceSettingsStore,
        onCameraBackgroundStopped: stopCameraBackground,
        loadFactory: loadMediaClientFactory,
        sendRenew: (mediaRoom) => clientRef.current?.send({ type: "media:renew", mediaRoom }) ?? false,
        sendPublishing: (publishing) =>
          clientRef.current?.send({ type: "media:set_publishing", publishing }) ?? false,
        now: () => Date.now(),
      }),
    [model],
  );
  const canUseMediaKeys = useCallback(() => canMove(document.activeElement, canvasRef.current), []);
  const tickRunner = useMemo(
    () =>
      new TickRunner({
        clock: model.clock,
        lead: model.lead,
        intent: () =>
          tableTennisRef.current || tableTennisPaused.current
            ? { dx: 0, dy: 0 }
            : steer(heldKeys.intent(), model.autoWalk),
        send: ({ tick, dx, dy }) => clientRef.current?.move(tick, dx, dy) ?? false,
        record: (tick, input, now) => model.predictor?.record(tick, input, now),
      }),
    [model, heldKeys],
  );
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const viewRef = useRef<WorldView | null>(null);
  const [boardSidebar, setBoardSidebar] = useState(false);
  const [cabinetRefreshKey, setCabinetRefreshKey] = useState(0);
  const [, setRev] = useState(0);
  const pingSelection = useMemo(() => new MapPingSelection(), []);
  const [pingArmed, setPingArmed] = useState(false);
  const [status, setStatus] = useState<ConnStatus>("connecting");
  const [statusDetail, setStatusDetail] = useState<string | undefined>();
  const [space, setSpace] = useState<Space | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [membersReady, setMembersReady] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [radioOpen, setRadioOpen] = useState(false);
  const [pendingRadio, setPendingRadio] = useState<string | null>(null);
  const pendingRecorderActionsRef = useRef(new Map<string, PendingRecorderAction>());
  const [pendingRecorderActions, setPendingRecorderActions] = useState(
    () => new Map<string, PendingRecorderAction>(),
  );
  const sendRadio = (radioControl?: RadioControl): boolean => {
    const radio = model.coffeeRadio;
    if (pendingRadio || !radio || radio.state?.function !== "radio" || status !== "open") return false;
    const clientMsgId = crypto.randomUUID();
    if (
      clientRef.current?.send({
        type: "item:set_state",
        spaceItemId: radio.spaceItemId,
        clientMsgId,
        state: radioControl ? radio.state : { ...radio.state, playing: !radio.state.playing },
        ...(radioControl ? { radioControl } : {}),
      })
    ) {
      setPendingRadio(clientMsgId);
      return true;
    }
    toast.error("Mất kết nối. Hãy thử lại sau khi kết nối.");
    return false;
  };
  const [gridOpen, setGridOpen] = useState(false);
  const [gridShareId, setGridShareId] = useState<string | null>(null);
  const [changePositionOpen, setChangePositionOpen] = useState(false);
  const [mapFailure, setMapFailure] = useState<"unsupported_browser" | "load_failed" | null>(null);
  const [changePositionWaiting, setChangePositionWaiting] = useState(false);
  const [changePositionError, setChangePositionError] = useState<string | null>(null);
  const [changePositionCooldownUntilMs, setChangePositionCooldownUntilMs] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const changePositionClientMsgId = useRef<string | null>(null);
  const changePositionCooldownUntilMsRef = useRef(0);
  const { boardId, noteId, openCollabItem, closeCollabItem } = useCollabRoute();
  const overlayItemId = boardId ?? noteId;
  const dmRoute = useDirectMessageQuery(spaceId);
  const queryClient = useQueryClient();

  const rerender = useCallback(() => setRev((n) => n + 1), []);
  const [hudHidden, setHudHidden] = useHudHidden();
  const hudHiddenNow = useRef(hudHidden);
  const canPingRef = useRef(false);
  hudHiddenNow.current = hudHidden;
  const focusMap = useCallback(() => canvasRef.current?.focus(), []);
  const closeRadio = useCallback(() => {
    setRadioOpen(false);
    requestAnimationFrame(() => {
      if (document.activeElement !== document.body) return;
      if (document.querySelector('[role="dialog"], [role="alertdialog"]')) return;
      focusMap();
    });
  }, [focusMap]);
  const cancelPing = useCallback(() => {
    pingSelection.cancel();
    setPingArmed(false);
  }, [pingSelection]);
  const placement = useItemPlacement({ spaceId, templateKey: space?.templateKey, model, viewRef });
  const placeItemAt = placement.place;
  const onMapTap = useCallback(
    (point: MapPoint) => {
      if (placeItemAt(point)) return;
      const target = pingSelection.select(point, model.selfZoneId);
      if (target.kind === "walk") {
        model.walkTo(target.point);
        return;
      }
      setPingArmed(false);
      if (target.kind === "ping") clientRef.current?.send({ type: "map_ping:send", ...target.point });
    },
    [model, pingSelection, placeItemAt],
  );
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || !pingSelection.armed) return;
      event.preventDefault();
      cancelPing();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [cancelPing, pingSelection]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== "KeyG" || e.repeat || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
      if (!canMove(document.activeElement, canvasRef.current)) return;
      const point = viewRef.current?.pointerWorldPoint();
      if (!point || !canPingRef.current) return;
      e.preventDefault();
      clientRef.current?.send({ type: "map_ping:send", x: Math.floor(point.x), y: Math.floor(point.y) });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const updateTableTennis = useCallback(
    (match: TableTennisMatch | null) => {
      tableTennisRef.current = match;
      setTableTennis(match);
      if (!match) tableTennisMotion.clear();
      if (match) {
        tableTennisMotion.record(match, performance.now());
        cancelPing();
        heldKeys.releaseAll();
        model.autoWalk.cancel();
      }
    },
    [cancelPing, heldKeys, model, tableTennisMotion],
  );
  const leaveTableTennis = useCallback(() => {
    const match = tableTennisRef.current;
    if (match && match.phase !== "ended") {
      const matchId = match.matchId;
      pendingTableTennisLeave.current = matchId;
      clientRef.current?.send({ type: "table_tennis:leave", matchId });
    }
    updateTableTennis(null);
    requestAnimationFrame(focusMap);
  }, [focusMap, updateTableTennis]);
  const aimTableTennis = useCallback(
    (matchId: string, x: number) =>
      clientRef.current?.send({ type: "table_tennis:aim", matchId, x }) ?? false,
    [],
  );
  const swingTableTennis = useCallback(
    (matchId: string, spin: number) =>
      clientRef.current?.send({ type: "table_tennis:swing", matchId, spin }) ?? false,
    [],
  );
  const timeZone = calendarTimeZone(space, accountSettings);
  model.timeZone = timeZone;
  const [selectedMeetupId, setSelectedMeetupId] = useState<string | null>(null);
  const [activeNpcKey, setActiveNpcKey] = useState<NpcKey | null>(null);
  const [npcMeetupRevision, setNpcMeetupRevision] = useState(0);
  const [meetupRsvpUpdates, setMeetupRsvpUpdates] = useState<
    Map<string, { counts: MeetupRsvpCounts; revision: number }>
  >(() => new Map());
  const meetupRsvpRevision = useRef(0);
  const { panel, toggle: togglePanel, open: openPanel, closeToOpener } = useSidePanel(focusMap);
  const previousMeetupLink = useRef<{ meetupId: string; occurrence: string | null } | null>(null);
  useEffect(() => {
    const previous = previousMeetupLink.current;
    previousMeetupLink.current =
      linkedMeetupId === null ? null : { meetupId: linkedMeetupId, occurrence: linkedOccurrence };
    if (linkedMeetupId === null) {
      if (previous !== null)
        setSelectedMeetupId((current) => (current === previous.meetupId ? null : current));
      return;
    }
    setSelectedMeetupId(linkedMeetupId);
    openPanel("calendar");
  }, [linkedMeetupId, linkedOccurrence, openPanel]);

  const selectMeetup = useCallback((id: string | null) => {
    if (new URL(window.location.href).searchParams.has(MEETUP_LINK_PARAM)) {
      window.history.replaceState(window.history.state, "", clearMeetupHref(window.location.href));
    }
    setSelectedMeetupId(id);
  }, []);
  const startDm = useCallback(
    (user: UserSummary) => {
      setDmTarget({ user, nonce: Date.now() });
      openPanel("chat");
    },
    [openPanel],
  );
  const startDmRef = useRef(startDm);
  startDmRef.current = startDm;
  const membersRef = useRef(members);
  membersRef.current = members;
  const handledDmRoute = useRef<typeof dmRoute>(null);
  const overlayWasOpen = useRef(false);
  useEffect(() => {
    if (overlayItemId === null && overlayWasOpen.current) focusMap();
    overlayWasOpen.current = overlayItemId !== null;
  }, [overlayItemId, focusMap]);
  const { toast } = useToast();
  const voter = space?.myRole === "owner" || space?.myRole === "admin" || space?.myRole === "member";
  useBoughtVoteToast(spaceId, voter);
  const pendingThanks = useRef(new Set<string>());
  const sendThanks = (toUserId: string, fileId?: string) => {
    const clientMsgId = crypto.randomUUID();
    const client = clientRef.current;
    if (status !== "open" || !client) {
      toast.error("Mất kết nối. Hãy thử lại sau khi kết nối.");
      return;
    }
    pendingThanks.current.add(clientMsgId);
    if (!client.send({ type: "thanks:send", clientMsgId, toUserId, ...(fileId ? { fileId } : {}) }))
      toast.info("Sẽ gửi lời cảm ơn khi kết nối lại.");
  };
  const toastRef = useRef(toast);
  toastRef.current = toast;
  const pendingRecorderRequestIds = useMemo(
    () =>
      new Set(
        [...pendingRecorderActions.values()]
          .filter((action) => action.kind === "request")
          .map((action) => action.spaceItemId),
      ),
    [pendingRecorderActions],
  );
  const pendingRecorderStopIds = useMemo(
    () =>
      new Set(
        [...pendingRecorderActions.values()]
          .filter((action) => action.kind === "stop")
          .map((action) => action.spaceItemId),
      ),
    [pendingRecorderActions],
  );
  const sendRecorderAction = useCallback((kind: RecorderActionKind, spaceItemId: string) => {
    if ([...pendingRecorderActionsRef.current.values()].some((action) => action.spaceItemId === spaceItemId))
      return;
    const client = clientRef.current;
    if (!client) {
      toastRef.current.error("Mất kết nối. Hãy thử lại sau khi kết nối.");
      return;
    }
    const clientMsgId =
      kind === "request" ? client.requestRecording(spaceItemId) : client.stopRecording(spaceItemId);
    pendingRecorderActionsRef.current.set(clientMsgId, { kind, spaceItemId });
    setPendingRecorderActions(new Map(pendingRecorderActionsRef.current));
  }, []);
  const sendWorld = useCallback(
    (message: Parameters<WorldClient["send"]>[0]) => clientRef.current?.send(message) ?? false,
    [],
  );
  const npcChannel = useMemo(() => new NpcChannel(sendWorld), [sendWorld]);
  const focusMapSoon = useCallback(() => requestAnimationFrame(focusMap), [focusMap]);
  const goToZone = useCallback(
    (zoneId: string) => {
      const found = model.walkToZone(zoneId);
      if (found) focusMapSoon();
      return found;
    },
    [model, focusMapSoon],
  );
  const goToZoneOrTell = useCallback(
    (zoneId: string) => {
      if (!goToZone(zoneId)) toastRef.current.error("Không tìm được đường tới phòng này.");
    },
    [goToZone],
  );
  const spectator = useTableTennisSpectator({ send: sendWorld, toast: toastRef, onClosed: focusMapSoon });
  const [standingsOpen, setStandingsOpen] = useState(false);
  const { cheers, handle: handleCheer } = useTableTennisCheers();
  const spectatorRef = useRef(spectator);
  spectatorRef.current = spectator;
  const tableTennisOverlay = spectator.view !== null || tableTennisGuide !== null;
  tableTennisPaused.current = tableTennisOverlay;
  useEffect(() => {
    if (!tableTennisOverlay) return;
    cancelPing();
    heldKeys.releaseAll();
    model.autoWalk.cancel();
  }, [tableTennisOverlay, cancelPing, heldKeys, model]);
  const joinTableTennis = useCallback((tableKey: string) => {
    pendingTableTennisLeave.current = null;
    tableTennisJoinKey.current = tableKey;
    clientRef.current?.send({ type: "table_tennis:join", tableKey });
  }, []);
  const closeTableTennisGuide = useCallback(
    (join: boolean) => {
      const tableKey = tableTennisGuide?.tableKey ?? null;
      setTableTennisGuideSeen(true);
      setTableTennisGuide(null);
      if (join && tableKey) joinTableTennis(tableKey);
      else if (!tableTennisRef.current) requestAnimationFrame(focusMap);
    },
    [tableTennisGuide, setTableTennisGuideSeen, joinTableTennis, focusMap],
  );
  const tableTennisLive = tableTennis?.phase === "serve" || tableTennis?.phase === "playing";
  useEffect(() => {
    if (tableTennisLive) setTableTennisGuide((guide) => (guide?.tableKey === null ? null : guide));
  }, [tableTennisLive]);
  const updateFocusSession = useCallback((session: FocusSessionBrief | null) => {
    focusSessionRef.current = session;
    setFocusSession(session);
  }, []);
  const sendRhythmCommand = useCallback((send: (client: WorldClient) => string) => {
    if (rhythmCommandRef.current) return;
    const client = clientRef.current;
    if (!client) {
      toastRef.current.error(rhythmCommandError("unavailable"));
      return;
    }
    rhythmCommandRef.current = send(client);
    setRhythmWaiting(true);
  }, []);
  const startRhythm = useCallback(
    (rhythm: "25_5" | "50_10") => sendRhythmCommand((client) => client.startRhythm(rhythm)),
    [sendRhythmCommand],
  );
  const stopRhythm = useCallback(
    () => sendRhythmCommand((client) => client.stopRhythm()),
    [sendRhythmCommand],
  );
  const joinRhythm = useCallback(
    () => sendRhythmCommand((client) => client.joinRhythm()),
    [sendRhythmCommand],
  );
  const leaveRhythm = useCallback(
    () => sendRhythmCommand((client) => client.leaveRhythm()),
    [sendRhythmCommand],
  );
  const sendFocusCommand = useCallback((action: FocusCommand["action"], rhythm: Rhythm = "free") => {
    if (focusCommandRef.current) return;
    const client = clientRef.current;
    if (!client) {
      toastRef.current.error(focusCommandError(action, "unavailable"));
      return;
    }
    const clientMsgId = crypto.randomUUID();
    focusCommandRef.current = { clientMsgId, action };
    setFocusWaiting(true);
    if (action === "start") client.send({ type: "focus:start", clientMsgId, rhythm });
    else client.send({ type: "focus:stop", clientMsgId });
  }, []);
  const startFocus = useCallback((rhythm: Rhythm) => sendFocusCommand("start", rhythm), [sendFocusCommand]);
  const stopFocus = useCallback(() => sendFocusCommand("stop"), [sendFocusCommand]);
  const confirmFocusCheck = useCallback(() => {
    if (!focusCheck) return false;
    return (
      clientRef.current?.send({
        type: "focus:confirm",
        focusSessionId: focusCheck.focusSessionId,
        checkId: focusCheck.checkId,
      }) ?? false
    );
  }, [focusCheck]);
  const openChatRef = useRef<OpenChat | null>(null);
  const reportOpenChat = useCallback(
    (chat: Pick<OpenChat, "channel" | "zoneId" | "visible">) => {
      openChatRef.current = { ...chat, spaceId };
    },
    [spaceId],
  );
  const { unread: roomUnread, observe: observeChat } = useChatUnread(panel === "chat");
  const dmUnread = useDmUnread(dmStore);
  const unread = roomUnread + [...dmUnread.values()].reduce((sum, count) => sum + count, 0);
  const handleChangePositionOpenChange = useCallback((open: boolean) => {
    setChangePositionOpen(open);
    if (open) setChangePositionError(null);
  }, []);
  const updateChangePositionCooldownUntil = useCallback((until: number) => {
    const nextUntil = Math.max(changePositionCooldownUntilMsRef.current, until);
    changePositionCooldownUntilMsRef.current = nextUntil;
    setChangePositionCooldownUntilMs(nextUntil);
    setNow(Date.now());
  }, []);
  const changePosition = useCallback(() => {
    if (changePositionClientMsgId.current) return;
    if (Date.now() < changePositionCooldownUntilMsRef.current) return;
    const clientMsgId = crypto.randomUUID();
    changePositionClientMsgId.current = clientMsgId;
    setChangePositionError(null);
    setChangePositionWaiting(true);
    const sentAt = Date.now();
    if (!clientRef.current?.unstuck(clientMsgId)) {
      changePositionClientMsgId.current = null;
      setChangePositionWaiting(false);
      setChangePositionError(formatChangePositionError({ code: "unavailable" }));
      return;
    }
    updateChangePositionCooldownUntil(
      changePositionCooldownStartedAt(sentAt, changePositionCooldownUntilMsRef.current),
    );
    model.unstuck();
  }, [model, updateChangePositionCooldownUntil]);
  useEffect(() => {
    if (!me) return;
    setMembersReady(false);
    api
      .space(spaceId)
      .then(setSpace)
      .catch(() => setLoadError(true));
    api
      .members(spaceId)
      .then((r) => {
        setMembers(r.items);
        setMembersReady(true);
      })
      .catch(() => setMembersReady(true));
  }, [me, spaceId]);
  useEffect(() => {
    if (!dmRoute || !membersReady || handledDmRoute.current === dmRoute) return;
    handledDmRoute.current = dmRoute;
    const member = dmRoute.userId ? members.find((item) => item.user.userId === dmRoute.userId) : undefined;
    if (member) startDm(member.user);
  }, [dmRoute, membersReady, members, startDm]);
  const templateKey = space?.templateKey;
  useEffect(() => {
    if (templateKey) model.setMap(createMap(templateMap(templateKey)));
  }, [model, templateKey]);
  const meId = me?.userId;
  useEffect(() => {
    if (!meId) return;
    cancelPing();
    model.clearMapPings();
    updateTableTennis(null);
    pendingTableTennisLeave.current = null;
    setFocusCheck(null);
    const client = new WorldClient(spaceId, {
      onMessage: (msg) => {
        if (msg.type === "npc:replied") return npcChannel.receive(msg);
        if (msg.type === "message:rejected" && msg.refType === "npc:request")
          return msg.clientMsgId
            ? npcChannel.fail(msg.clientMsgId, "Cậu thử lại sau một chút nhé.")
            : npcChannel.reset("Cậu thử lại sau một chút nhé.");
        if (msg.type === "space:snapshot") {
          setMeetupRsvpUpdates(new Map());
          setNpcMeetupRevision((revision) => revision + 1);
          updateFocusSession(msg.self.focusSession);
          setFocusCheck((current) =>
            current?.focusSessionId === msg.self.focusSession?.focusSessionId ? current : null,
          );
        }
        if (msg.type === "focus:check") {
          setFocusCheck((current) => pendingFocusCheck(current, msg));
        }
        if (msg.type === "focus:started") {
          const previous = focusSessionRef.current;
          updateFocusSession(msg.focusSession);
          setFocusCheck((current) => focusCheckAfterRefresh(current, previous, msg.focusSession, msg.t));
        }
        if (msg.type === "wallet:changed" && isFocusCoinReward(msg)) {
          const minutes = summaryRef.current.take();
          if (minutes !== null) {
            showFocusSummary({ minutes, xu: msg.delta });
          } else if (focusSummaryRef.current) {
            const current = focusSummaryRef.current;
            showFocusSummary({ ...current, xu: (current.xu ?? 0) + msg.delta });
          } else {
            toastRef.current.success(focusRewardNotice(msg.delta));
          }
        }
        if (
          (msg.type === "message:acked" || msg.type === "message:rejected") &&
          msg.clientMsgId === rhythmCommandRef.current
        ) {
          rhythmCommandRef.current = null;
          setRhythmWaiting(false);
          if (msg.type === "message:rejected") toastRef.current.error(rhythmCommandError(msg.code));
        }
        if (msg.type === "zone:entered" && msg.context)
          setEnteredRhythmZoneId(msg.context.zoneRhythm ? msg.zoneId : null);
        if (msg.type === "focus:ended" && focusSessionRef.current?.focusSessionId === msg.focusSessionId) {
          updateFocusSession(null);
          setFocusCheck(null);
          if (msg.reason === "check_missed")
            toastRef.current.info("Phiên đã kết thúc vì chưa xác nhận hỏi thăm.");
          summaryRef.current.start(msg.focusedMinutes, SUMMARY_WAIT_MS, showFocusSummary);
        }
        if (
          (msg.type === "message:acked" || msg.type === "message:rejected") &&
          msg.clientMsgId === focusCommandRef.current?.clientMsgId
        ) {
          const pending = focusCommandRef.current;
          focusCommandRef.current = null;
          setFocusWaiting(false);
          if (msg.type === "message:rejected" && pending)
            toastRef.current.error(focusCommandError(pending.action, msg.code));
        }
        if (msg.type === "table_tennis:state") {
          if (msg.match && pendingTableTennisLeave.current === msg.match.matchId) {
            if (msg.match.phase === "ended") pendingTableTennisLeave.current = null;
            return;
          }
          pendingTableTennisLeave.current = null;
          if (!msg.match && tableTennisRef.current) requestAnimationFrame(focusMap);
          updateTableTennis(msg.match);
          return;
        }
        if (handleCheer(msg)) return;
        if (spectatorRef.current.handle(msg)) return;
        if (msg.type === "message:rejected" && msg.refType === "table_tennis:join") {
          const tableKey = tableTennisJoinKey.current;
          if (msg.code === "conflict" && tableKey)
            toast.info("Bàn đang có trận đấu", {
              action: { label: "Xem trận", onClick: () => spectatorRef.current.watch(tableKey) },
            });
          else
            toast.info(
              msg.code === "conflict" ? "Bàn đang có trận đấu" : "Hãy đứng ở một đầu bàn bóng bàn để chơi",
            );
        }
        if (msg.type === "files:changed" && msg.zoneId === null) {
          setCabinetRefreshKey((current) => current + 1);
        }
        if (msg.type === "meetup:starting") {
          const zoneName = msg.meetup.zoneId ? model.zones.get(msg.meetup.zoneId)?.name : undefined;
          const { zoneId } = msg.meetup;
          toastRef.current.info(
            meetupStartingText(msg.meetup, zoneName ?? null, msg.t),
            zoneId
              ? {
                  action: {
                    label: "Đi tới",
                    onClick: () => router.push(goToHref(spaceId, msg.meetup.meetupId, msg.meetup.startsAt)),
                  },
                }
              : {},
          );
        }
        if (msg.type === "meetup:changed") {
          setMeetupRsvpUpdates(new Map());
          setNpcMeetupRevision((revision) => revision + 1);
        }
        if (msg.type === "meetup:rsvp_changed") {
          const revision = ++meetupRsvpRevision.current;
          setMeetupRsvpUpdates((current) =>
            new Map(current).set(msg.meetupId, { counts: msg.counts, revision }),
          );
        }
        if (
          (msg.type === "message:acked" || msg.type === "message:rejected") &&
          msg.clientMsgId &&
          pendingThanks.current.delete(msg.clientMsgId)
        ) {
          if (msg.type === "message:acked") toastRef.current.success("Đã gửi lời cảm ơn.");
          else
            toastRef.current.error(
              msg.code === "cap_reached"
                ? "Đã đạt giới hạn cảm ơn hôm nay."
                : msg.code === "forbidden"
                  ? "Chỉ có thể cảm ơn người đã ở cùng phòng trong 5 phút qua."
                  : "Không gửi được lời cảm ơn.",
            );
        }
        if (msg.type === "thanks:given" && msg.fileId) setCabinetRefreshKey((n) => n + 1);
        if (msg.type === "message:rejected" && msg.refType === "recorder:consent")
          toast.error("Không gửi được câu trả lời về việc ghi hình.");
        if (msg.type === "message:rejected" && msg.clientMsgId) {
          const action = pendingRecorderActionsRef.current.get(msg.clientMsgId);
          if (action) {
            pendingRecorderActionsRef.current.delete(msg.clientMsgId);
            setPendingRecorderActions(new Map(pendingRecorderActionsRef.current));
            toastRef.current.error(formatRecorderError(action.kind, msg.code));
          }
        }
        const firstSnapshot = msg.type === "space:snapshot" && !model.ready;
        const previousZone = model.selfZoneId;
        const recorderNotice =
          msg.type === "recorder:state"
            ? recordingEndToast(model.recorders.get(msg.spaceItemId)?.recording, msg, model.selfUserId)
            : null;
        const change = model.apply(msg, performance.now());
        if (msg.type === "recorder:state" || msg.type === "space:snapshot") {
          let settled = false;
          for (const [clientMsgId, action] of pendingRecorderActionsRef.current) {
            const live = model.recorders.has(action.spaceItemId);
            const requestEnded =
              msg.type === "recorder:state" &&
              msg.spaceItemId === action.spaceItemId &&
              action.kind === "request" &&
              msg.recording === null;
            if ((action.kind === "request" && live) || (action.kind === "stop" && !live) || requestEnded) {
              pendingRecorderActionsRef.current.delete(clientMsgId);
              settled = true;
            }
          }
          if (settled) setPendingRecorderActions(new Map(pendingRecorderActionsRef.current));
        }
        if (recorderNotice) toastRef.current.error(recorderNotice);
        if (msg.type === "space:snapshot" || previousZone !== model.selfZoneId) cancelPing();
        mediaSession.handleMessage(msg);
        if (msg.type === "chat:message" && msg.chatMessage.channel !== "dm")
          observeChat(msg.chatMessage.senderId, model.selfUserId);
        if (msg.type === "chat:message" && msg.chatMessage.channel === "dm") {
          const peerId = dmStore.receive(msg.chatMessage);
          const peer = peerId
            ? membersRef.current.find((item) => item.user.userId === peerId)?.user
            : undefined;
          if (peerId)
            toastRef.current.info(
              `${peer?.displayName ?? model.byUser(peerId)?.displayName ?? "Ai đó"} nhắn riêng cho bạn`,
              {
                ...(peer ? { action: { label: "Mở", onClick: () => startDmRef.current(peer) } } : {}),
              },
            );
        }
        if (msg.type === "message:acked" && msg.refId) dmStore.acknowledge(msg.clientMsgId, msg.refId);
        if (msg.type === "message:rejected" && msg.clientMsgId) dmStore.reject(msg.clientMsgId, msg.code);
        if (
          (msg.type === "message:acked" || msg.type === "message:rejected") &&
          msg.clientMsgId === changePositionClientMsgId.current
        ) {
          if (
            msg.type === "message:rejected" &&
            msg.code === "rate_limited" &&
            msg.retryAfterMs !== undefined
          ) {
            updateChangePositionCooldownUntil(
              changePositionCooldownAfterRetry(
                changePositionCooldownUntilMsRef.current,
                Date.now(),
                msg.retryAfterMs,
              ),
            );
          }
          changePositionClientMsgId.current = null;
          setChangePositionWaiting(false);
          if (msg.type === "message:acked") {
            setChangePositionError(null);
            setChangePositionOpen(false);
          } else {
            setChangePositionError(formatChangePositionError(msg));
          }
        }
        if (
          msg.type === "connection:closing" &&
          msg.reason === "rate_limited" &&
          msg.retryAfterMs !== undefined
        ) {
          updateChangePositionCooldownUntil(
            changePositionCooldownAfterRetry(
              changePositionCooldownUntilMsRef.current,
              Date.now(),
              msg.retryAfterMs,
            ),
          );
        }
        if (msg.type === "chat:removed" && msg.channel === "dm") dmStore.remove(msg.chatMessageId);
        if (msg.type === "wallet:changed") cacheWalletChanged(queryClient, spaceId, msg);
        if (msg.type === "notification:created") {
          cacheNotificationCreated(queryClient, msg);
          const notification = notificationViewFromCreated(msg.notification);
          if (shouldShowNotificationToast(notification, openChatRef.current, spaceId)) {
            const goTo = notificationGoTo(notification);
            toastRef.current.info(
              notificationText(notification),
              goTo ? { action: { label: "Đi tới", onClick: () => router.push(goTo) } } : {},
            );
          }
        }
        if (msg.type === "message:acked" || msg.type === "message:rejected") {
          setPendingRadio((id) => (id === msg.clientMsgId ? null : id));
        }
        if (msg.type === "message:rejected" && msg.refType === "item:set_state")
          toastRef.current.error(
            msg.code === "rate_limited"
              ? "Thao tác quá nhanh. Vui lòng thử lại."
              : "Không đổi được nhạc. Hãy kiểm tra quyền và vị trí rồi thử lại.",
          );
        if (msg.type === "space:snapshot") {
          if (tableTennisRef.current)
            requestAnimationFrame(() => {
              if (!tableTennisRef.current) focusMap();
            });
          updateTableTennis(null);
          if (pendingTableTennisLeave.current)
            client.send({ type: "table_tennis:leave", matchId: pendingTableTennisLeave.current });
          spectatorRef.current.resume();
          dmStore.setSelfUserId(model.selfUserId);
          tickRunner.resync();
          const tracker = idlePresenceRef.current;
          if (firstSnapshot && msg.self.resumed && model.self?.presence.state === "busy") {
            tracker?.setManual("busy", Date.now());
          }
          const resend = presenceToResend(tracker?.current, model.self?.presence.state);
          if (resend) clientRef.current?.setPresence(resend);
        }
        if (change === "state") {
          rerender();
          if (msg.type === "avatar:joined" || msg.type === "space:snapshot")
            api
              .members(spaceId)
              .then((r) => setMembers(r.items))
              .catch(() => {});
        }
      },
      onPong: (pong, clientRecvTime) => model.recordPong(pong, clientRecvTime),
      onStatus: (s, detail) => {
        if (s === "closed") pendingThanks.current.clear();
        if (s !== "open") {
          npcChannel.reset();
          model.npcs.clear();
          setActiveNpcKey(null);
          setPendingRadio(null);
          setRadioOpen(false);
          model.autoWalk.cancel();
          model.clearMapPings();
          cancelPing();
          setFocusCheck(null);
        }
        if (s === "closed" && rhythmCommandRef.current !== null) {
          rhythmCommandRef.current = null;
          setRhythmWaiting(false);
        }
        if (s === "closed" && focusCommandRef.current !== null) {
          focusCommandRef.current = null;
          setFocusWaiting(false);
        }
        if (s === "closed" && changePositionClientMsgId.current !== null) {
          const next = changePositionStateAfterSocketClose({
            clientMsgId: changePositionClientMsgId.current,
            waiting: true,
            error: null,
          });
          changePositionClientMsgId.current = next.clientMsgId;
          setChangePositionWaiting(next.waiting);
          setChangePositionError(next.error);
        }
        setStatus(s);
        setStatusDetail(detail);
      },
    });
    clientRef.current = client;
    client.start();
    const unbindLifecycle = bindBfcacheLifecycle(window, client, isFocusing);
    if (process.env.NODE_ENV !== "production") {
      (window as unknown as { __xom?: unknown }).__xom = { model, client };
    }
    return () => {
      unbindLifecycle();
      summaryRef.current.cancel();
      client.stop();
      pendingThanks.current.clear();
      clientRef.current = null;
    };
  }, [
    router,
    meId,
    handleCheer,
    spaceId,
    model,
    tickRunner,
    npcChannel,
    mediaSession,
    rerender,
    observeChat,
    dmStore,
    updateTableTennis,
    cancelPing,
    focusMap,
    updateFocusSession,
    isFocusing,
    showFocusSummary,
    toast,
    queryClient,
    updateChangePositionCooldownUntil,
  ]);
  useEffect(() => {
    if (!me) return;
    const tracker = new IdlePresence(Date.now());
    idlePresenceRef.current = tracker;
    const onActivity = () => {
      const next = tracker.recordActivity(Date.now());
      if (next) clientRef.current?.setPresence(next);
    };
    const timer = setInterval(() => {
      const next = tracker.check(Date.now());
      if (next) clientRef.current?.setPresence(next);
    }, IDLE_CHECK_MS);
    const unbindActivity = bindIdleActivity(window, onActivity);
    return () => {
      clearInterval(timer);
      if (idlePresenceRef.current === tracker) idlePresenceRef.current = null;
      unbindActivity();
    };
  }, [me]);
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const k = moveKey(e.code);
      if (!k || e.ctrlKey || e.metaKey || e.altKey) return;
      if (!canMove(document.activeElement, canvasRef.current)) return;
      e.preventDefault();
      model.autoWalk.cancel();
      if (!e.repeat) heldKeys.press(k);
    };
    const up = (e: KeyboardEvent) => {
      const k = moveKey(e.code);
      if (k) heldKeys.release(k);
    };
    const stop = () => heldKeys.releaseAll();
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", stop);
    document.addEventListener("visibilitychange", stop);
    const timer = setInterval(() => tickRunner.run(performance.now()), TICK_CHECK_MS);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", stop);
      document.removeEventListener("visibilitychange", stop);
      clearInterval(timer);
    };
  }, [heldKeys, tickRunner, model]);
  const emoteSentAt = useRef<number | null>(null);
  const sendEmote = useCallback((emoteKey: EmoteKey) => {
    const now = performance.now();
    if (!emoteSendAllowed(emoteSentAt.current, now)) return;
    if (clientRef.current?.emote(emoteKey)) emoteSentAt.current = now;
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const emoteKey = emoteKeyForCode(e.code);
      if (!emoteKey || e.repeat || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
      if (!canMove(document.activeElement, canvasRef.current)) return;
      sendEmote(emoteKey);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [sendEmote]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== "KeyH" || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      if (!canMove(document.activeElement, canvasRef.current)) return;
      cancelPing();
      setHudHidden(!hudHiddenNow.current);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [cancelPing, setHudHidden]);
  const openWhiteboard = useCallback(
    async (templateObjectKey: string | undefined) => {
      try {
        const found = boardForItem((await api.boards(spaceId)).items, templateObjectKey);
        if (!found) return toast.info("Không tìm thấy bảng trắng này");
        setGridOpen(false);
        openCollabItem("board", found);
      } catch {
        toast.error("Không mở được bảng trắng");
      }
    },
    [spaceId, toast, openCollabItem],
  );
  const interact = useCallback(
    (item: MapInteractable) => {
      if (
        !model
          .nearbyInteractables(Date.now())
          .some((n) => n.interactable.interactableKey === item.interactableKey)
      )
        return;
      if (item.function === "recorder") {
        const spaceItemId = item.spaceItemId;
        if (!spaceItemId) return toast.info("Camera chưa sẵn sàng");
        const status = model.recorders.get(spaceItemId)?.recording.status ?? null;
        runRecorderInteraction(status, pendingRecorderRequestIds.has(spaceItemId), {
          request: () => sendRecorderAction("request", spaceItemId),
          waiting: () => toast.info("Bản ghi đang chờ mọi người đồng ý"),
        });
        return;
      }
      if (item.function === "whiteboard") return void openWhiteboard(item.templateObjectKey);
      if (item.function === "note_board") {
        if (!item.spaceItemId) return toast.info("Không tìm thấy ghi chú này");
        setGridOpen(false);
        return openCollabItem("note", item.spaceItemId);
      }
      if (item.function === "cabinet") return void openPanel("cabinet");
      if (item.function === "table_tennis") {
        if (spectatorRef.current.watching.current) return;
        if (model.liveTables.has(item.interactableKey))
          return spectatorRef.current.watch(item.interactableKey);
        if (!tableTennisGuideSeen) setTableTennisGuide({ tableKey: item.interactableKey });
        else joinTableTennis(item.interactableKey);
        return;
      }
      if (item.function === "radio") {
        const radio = model.coffeeRadio;
        if (!radio || radio.spaceItemId !== item.spaceItemId || radio.state?.function !== "radio") return;
        setRadioOpen(true);
        return;
      }
      toast.info(`${INTERACTABLE_LABELS[item.function]}: tính năng này sẽ có sau`);
    },
    [
      model,
      toast,
      openWhiteboard,
      openCollabItem,
      openPanel,
      tableTennisGuideSeen,
      joinTableTennis,
      pendingRecorderRequestIds,
      sendRecorderAction,
    ],
  );
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== "KeyE" || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      if (!canInteract(document.activeElement, canvasRef.current)) return;
      const nearest = model.nearbyInteractables(Date.now())[0];
      if (nearest) interact(nearest.interactable);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [model, interact]);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const changePositionCooldownSecondsRemaining = changePositionCooldownSeconds(
    changePositionCooldownUntilMs,
    now,
  );
  const canGoTo = status === "open" && model.ready && space !== null;
  useEffect(() => {
    if (goToParam === null || !canGoTo) return;
    const { destination, cleanHref } = readGoToRoute(window.location.href);
    let active = true;
    const unavailable = () => {
      openPanel("calendar");
      toastRef.current.info("Sự kiện đã thay đổi hoặc không còn mở được. Hãy kiểm tra lịch.");
    };
    const walk = async () => {
      let zoneId: string | null = null;
      if (destination && destination.startsAt === Number(goToStartsAt)) {
        const from = new Date(destination.startsAt).toISOString();
        const to = new Date(destination.startsAt + 1).toISOString();
        const { items } = await api.listMeetups(spaceId, from, to).catch(() => ({ items: [] }));
        zoneId = currentMeetupZone(items, spaceId, destination, Date.now());
      }
      if (!active) return;
      window.history.replaceState(window.history.state, "", cleanHref);
      if (zoneId) goToZoneOrTell(zoneId);
      else unavailable();
    };
    void walk();
    return () => {
      active = false;
    };
  }, [goToParam, goToStartsAt, canGoTo, goToZoneOrTell, spaceId, openPanel]);
  useEffect(() => {
    if (chatMessageId) openPanel("chat");
  }, [chatMessageId, openPanel]);

  useEffect(() => {
    if (!focusCheck || focusCheck.focusSessionId !== focusSession?.focusSessionId) return;
    const onKey = (e: KeyboardEvent) => {
      if (
        e.key !== "Enter" ||
        e.defaultPrevented ||
        e.repeat ||
        e.isComposing ||
        e.altKey ||
        e.ctrlKey ||
        e.metaKey ||
        e.shiftKey ||
        document.activeElement !== canvasRef.current ||
        model.estimatedServerNow(performance.now(), Date.now()) >= focusCheck.deadline
      ) {
        return;
      }
      if (confirmFocusCheck()) e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [confirmFocusCheck, focusCheck, focusSession, model]);

  const serverNow = model.estimatedServerNow(performance.now(), now);
  const zoneId = model.selfZoneId;
  const zone = zoneId ? model.zones.get(zoneId) : undefined;
  const blocked = model.blocked && performance.now() - model.blocked.at < 4000 ? model.blocked : null;
  const blockedZone = blocked ? model.zones.get(blocked.zoneId) : undefined;
  const focusZoneRhythm =
    (focusSession?.zoneRhythmZoneId ? model.zones.get(focusSession.zoneRhythmZoneId)?.zoneRhythm : null) ??
    null;
  const rhythmStarter = zone?.zoneRhythm?.startedBy;
  const canStopRhythm =
    rhythmStarter !== undefined &&
    space?.myRole != null &&
    can(space.myRole, "zone.rhythm_stop", {
      inZone: true,
      isRhythmStarter: rhythmStarter === model.selfUserId,
      rhythmStarterInZone: model.byUser(rhythmStarter)?.zoneId === zoneId,
    });
  const autoJoinZoneRhythm = accountSettings?.focus.autoJoinZoneRhythm ?? "ask";
  const joinsOnEntry =
    enteredRhythmZoneId === zoneId &&
    space?.myRole != null &&
    joinsRhythmOnEntry(autoJoinZoneRhythm, zone?.zoneRhythm, model.selfUserId);
  const entryReady =
    enteredRhythmZoneId !== null &&
    accountSettings !== undefined &&
    space !== null &&
    status === "open" &&
    !rhythmWaiting;
  useEffect(() => {
    if (!entryReady) return;
    setEnteredRhythmZoneId(null);
    if (joinsOnEntry) joinRhythm();
  }, [entryReady, joinsOnEntry, joinRhythm]);
  const knocksForMe = model.knocks.filter((k) => k.zoneId === zoneId && k.expiresAt > serverNow - 1000);
  const myKnock = model.myKnock;
  const myKnockZone = myKnock ? model.zones.get(myKnock.zoneId) : undefined;
  const preserveChangePositionDialog =
    changePositionOpen && changePositionError === CHANGE_POSITION_CONNECTION_ERROR;

  if (!me) return <main className="center">Đang tải…</main>;
  if (loadError) return <SpaceError kind="load_failed" spaceId={spaceId} />;
  if (mapFailure) return <SpaceError kind={mapFailure} spaceId={spaceId} />;
  if (status === "closed" && statusDetail && !preserveChangePositionDialog) {
    return <SpaceError kind={spaceErrorKind(statusDetail)} spaceId={spaceId} />;
  }

  const bandText =
    status === "reconnecting" ? "Mất kết nối. Đang thử lại…" : status === "closed" ? "Đã ngắt kết nối." : "";
  const loading = !model.ready || !space;
  const canPing = status === "open" && !loading && !hudHidden && !tableTennis;
  canPingRef.current = canPing;

  return (
    <LeaveGuardProvider spaceId={spaceId} isFocusing={isFocusing}>
      <MediaProvider session={mediaSession} canUseKeys={canUseMediaKeys}>
        <div className={styles.screen}>
          <main className={styles.stage} data-hud-hidden={hudHidden || undefined}>
            <WorldMap
              model={model}
              spaceName={space?.name}
              templateKey={space?.templateKey}
              myLook={me?.look}
              canvasRef={canvasRef}
              viewRef={viewRef}
              onMapTap={onMapTap}
              onFail={setMapFailure}
              pingArmed={pingArmed}
              connectionLost={status === "reconnecting" || status === "closed"}
            />
            <MapPingLayer model={model} viewRef={viewRef} armed={pingArmed} />
            <PlacementBar
              spaceId={spaceId}
              model={model}
              placement={placement}
              onOpenStorage={(button) => togglePanel("storage", button)}
              onDone={() => {
                if (panel === "storage") closeToOpener();
              }}
            />
            {!radioOpen && (
              <InteractPrompt
                model={model}
                viewRef={viewRef}
                pendingRecorderSpaceItemIds={pendingRecorderRequestIds}
                onInteract={(item) => {
                  interact(item);
                  focusMapSoon();
                }}
              />
            )}
            {status === "open" &&
              model.role !== "guest" &&
              !loading &&
              !radioOpen &&
              !tableTennis &&
              !tableTennisOverlay &&
              !hudHidden &&
              [...model.npcs.entries()].map(([npcKey, npcState]) => {
                const profile = NPC_PROFILES.find((candidate) => candidate.key === npcKey);
                if (!profile) return null;
                return (
                  <NpcDialog
                    key={npcKey}
                    profile={profile}
                    state={npcState}
                    open={activeNpcKey === npcKey}
                    onOpenChange={(open) => {
                      if (open) {
                        if (activeNpcKey && activeNpcKey !== npcKey) npcChannel.cancel(activeNpcKey);
                        setActiveNpcKey(npcKey);
                      } else {
                        setActiveNpcKey((current) => (current === npcKey ? null : current));
                      }
                    }}
                    channel={npcChannel}
                    heldKeys={heldKeys}
                    model={model}
                    viewRef={viewRef}
                    canvasRef={canvasRef}
                    focusMap={focusMapSoon}
                    spaceId={spaceId}
                    timeZone={timeZone}
                    onMeetupApplied={() => setNpcMeetupRevision((revision) => revision + 1)}
                  />
                );
              })}
            <CoffeeRadio
              key={spaceId}
              open={radioOpen}
              onClose={closeRadio}
              sendRadio={sendRadio}
              pending={pendingRadio !== null}
              model={model}
              spaceId={spaceId}
              role={space?.myRole ?? null}
              connected={status === "open"}
            />
            <LockedDoorPrompt
              model={model}
              viewRef={viewRef}
              onUnlock={() => clientRef.current?.unlockZone()}
            />
          </main>
          <div aria-live="assertive" className="xom-visually-hidden">
            {bandText || (knocksForMe.length > 0 && zone ? formatKnockSummary(knocksForMe, zone.name) : "")}
          </div>
          {bandText ? <ConnectionNotice text={bandText} /> : null}
          {tableTennis && !tableTennisGuide ? (
            <TableTennisDialog
              key={tableTennis.matchId}
              cheers={cheers}
              match={tableTennis}
              motion={tableTennisMotion}
              userId={me.userId}
              connected={status === "open"}
              onAim={aimTableTennis}
              onSwing={swingTableTennis}
              onLeave={leaveTableTennis}
              onRematch={(matchId) => clientRef.current?.send({ type: "table_tennis:rematch", matchId })}
              onGuide={() => setTableTennisGuide({ tableKey: null })}
              onStandings={() => setStandingsOpen(true)}
            />
          ) : null}
          {spectator.view && !tableTennis ? (
            <TableTennisSpectatorDialog
              match={spectator.view}
              motion={spectator.motion}
              connected={status === "open"}
              onClose={spectator.stop}
              cheers={cheers}
              onStandings={() => setStandingsOpen(true)}
              onCheer={(text) => {
                const tableKey = spectator.view?.tableKey;
                if (tableKey) sendWorld({ type: "table_tennis:cheer", tableKey, text });
              }}
            />
          ) : null}
          <TableTennisStandingsDialog
            spaceId={spaceId}
            open={standingsOpen}
            onOpenChange={setStandingsOpen}
          />
          {tableTennisGuide ? (
            <TableTennisGuide
              onClose={() => closeTableTennisGuide(false)}
              {...(tableTennisGuide.tableKey ? { onPlay: () => closeTableTennisGuide(true) } : {})}
            />
          ) : null}
          <HudFrame
            hidden={hudHidden}
            panelOpen={panel !== null}
            band={bandText !== ""}
            start={
              <>
                <SpaceCard
                  spaceId={spaceId}
                  space={space ?? undefined}
                  fundOpen={panel === "fund"}
                  onOpenFund={(button) => togglePanel("fund", button)}
                />
                <RoomChip
                  zone={zone}
                  eventTitle={zone ? model.liveEventTitle(zone.zoneId) : null}
                  eventTime={zone ? model.liveEventTime(zone.zoneId) : null}
                  now={serverNow}
                  userId={model.selfUserId}
                  canStartRhythm={model.role !== "guest" && zone !== undefined}
                  canStopRhythm={canStopRhythm}
                  offerRhythmJoin={autoJoinZoneRhythm !== "never"}
                  rhythmWaiting={rhythmWaiting || status !== "open"}
                  onStartRhythm={startRhythm}
                  onStopRhythm={stopRhythm}
                  onJoinRhythm={joinRhythm}
                  onLeaveRhythm={leaveRhythm}
                  onLock={() => {
                    clientRef.current?.lockZone();
                    if (zone) toast.success(`Đã khoá ${zone.name}`);
                  }}
                  onUnlock={() => clientRef.current?.unlockZone()}
                />
                <RecorderNotices
                  model={model}
                  now={model.estimatedServerNow(performance.now(), Date.now())}
                  connected={status === "open"}
                  pendingStopSpaceItemIds={pendingRecorderStopIds}
                  onStop={(spaceItemId) => sendRecorderAction("stop", spaceItemId)}
                  onAnswer={(prompt, accept) => {
                    if (
                      model.recordingPrompt !== prompt ||
                      model.estimatedServerNow(performance.now(), Date.now()) >= prompt.expiresAt
                    )
                      return;
                    if (!clientRef.current?.answerRecording(prompt.recordingId, accept)) {
                      toast.error("Mất kết nối. Chưa gửi được câu trả lời.");
                      return;
                    }
                    model.recordingPrompt = null;
                    rerender();
                  }}
                />
              </>
            }
            boardOpen={boardId !== null}
            noteOpen={noteId !== null}
            boardSidebar={boardId !== null && boardSidebar}
            strip={
              overlayItemId ? (
                <VideoStrip me={me} />
              ) : gridOpen ? null : (
                <VideoStrip
                  me={me}
                  onOpenGrid={(shareUserId) => {
                    setGridShareId(shareUserId ?? null);
                    setGridOpen(true);
                  }}
                />
              )
            }
            overlay={
              boardId ? (
                <BoardOverlay
                  key={boardId}
                  me={me}
                  spaceId={spaceId}
                  boardId={boardId}
                  zoneName={(id) => model.zones.get(id)?.name}
                  onSidebarChange={setBoardSidebar}
                  onClose={closeCollabItem}
                />
              ) : noteId ? (
                <NoteOverlay
                  key={noteId}
                  me={me}
                  spaceId={spaceId}
                  spaceItemId={noteId}
                  roomName={model.zones.get(model.spaceItemOf(noteId)?.zoneId ?? "")?.name}
                  onClose={closeCollabItem}
                />
              ) : gridOpen ? (
                <VideoGridOverlay
                  me={me}
                  roomName={zone?.name ?? null}
                  shareUserId={gridShareId}
                  onClose={() => {
                    setGridOpen(false);
                    requestAnimationFrame(() =>
                      document.querySelector<HTMLElement>("[data-video-grid-trigger]")?.focus(),
                    );
                  }}
                />
              ) : null
            }
            trailing={
              <>
                <VoteButton
                  spaceId={spaceId}
                  member={voter}
                  onOpen={(button) => togglePanel("votes", button)}
                />
                <AccountCluster
                  me={me}
                  walletOpen={panel === "wallet"}
                  onOpenWallet={(button) => togglePanel("wallet", button)}
                  presence={status === "open" ? model.self?.presence : undefined}
                  onSetPresence={(state) => {
                    const tracker = idlePresenceRef.current;
                    if (!tracker || tracker.current === state) return;
                    tracker.setManual(state, Date.now());
                    clientRef.current?.setPresence(state);
                  }}
                />
              </>
            }
            alert={
              <VoteButton
                spaceId={spaceId}
                member={voter}
                onOpen={(button) => togglePanel("votes", button)}
              />
            }
            notices={
              <>
                {focusSummary ? (
                  <FocusSummaryCard
                    key={`${focusSummary.minutes}-${focusSummary.xu}`}
                    summary={focusSummary}
                    onClose={closeFocusSummary}
                  />
                ) : null}
                {me.needsOnboarding ? <CharacterReminder spaceId={spaceId} inSpace={!loading} /> : null}
                <MediaErrorNotice />
                <NetworkHint />
                {focusCheck &&
                focusCheck.focusSessionId === focusSession?.focusSessionId &&
                focusCheck.deadline > serverNow ? (
                  <FocusCheckNotice
                    disabled={status !== "open"}
                    onConfirm={() => {
                      if (confirmFocusCheck()) focusMap();
                    }}
                  />
                ) : null}
                {knocksForMe.length > 0 && zone ? (
                  <KnockCard
                    knocks={knocksForMe.map((knock) => ({
                      ...knock,
                      photoKey:
                        members.find((member) => member.user.userId === knock.userId)?.user.photoKey ?? null,
                    }))}
                    zoneName={zone.name}
                    now={serverNow}
                    shortcuts={!tableTennis && !tableTennisOverlay}
                    onAnswer={(userId, accept) => clientRef.current?.answerKnock(userId, accept)}
                  />
                ) : null}
                <DoorNotice
                  inZone={!!zone}
                  blocked={blocked}
                  blockedZoneName={blockedZone?.name}
                  myKnock={myKnock}
                  myKnockZoneName={myKnockZone?.name}
                  now={now}
                  onKnock={(blockedZoneId) => clientRef.current?.knock(blockedZoneId)}
                  onCancelKnock={(knockZoneId) => clientRef.current?.cancelKnock(knockZoneId)}
                  onOpenChat={() => openPanel("chat")}
                />
              </>
            }
            minimap={
              <Minimap
                model={model}
                templateKey={space?.templateKey}
                viewRef={viewRef}
                active={!hudHidden}
                walkEnabled={status === "open" && !loading && !tableTennis && !tableTennisOverlay}
                onDestination={onMapTap}
                pingArmed={pingArmed}
              />
            }
            dock={
              <Dock
                panel={panel}
                unread={unread}
                onToggle={togglePanel}
                hudHidden={hudHidden}
                onToggleHud={() => {
                  cancelPing();
                  setHudHidden(!hudHidden);
                }}
                pingArmed={pingArmed}
                onTogglePing={canPing ? () => setPingArmed(pingSelection.toggle(zoneId)) : undefined}
                onChangePosition={changePosition}
                changePositionOpen={changePositionOpen}
                onChangePositionOpenChange={handleChangePositionOpenChange}
                changePositionWaiting={changePositionWaiting}
                changePositionError={changePositionError}
                changePositionCooldownSeconds={changePositionCooldownSecondsRemaining}
                inZone={zoneId !== null}
                onEmote={sendEmote}
                focusSession={focusSession}
                focusNow={serverNow}
                focusWaiting={focusWaiting || status !== "open"}
                zoneRhythm={focusZoneRhythm}
                defaultRhythm={accountSettings?.focus.defaultRhythm ?? "free"}
                onStartFocus={startFocus}
                onStopFocus={stopFocus}
                onEditItems={
                  space?.myRole === "owner" || space?.myRole === "admin"
                    ? () => {
                        openPanel("storage");
                        placement.edit(true);
                      }
                    : undefined
                }
              />
            }
            panel={
              <SidePanel
                open={panel}
                onBack={
                  panel === "chat" && dmTarget
                    ? () => setDmTarget(null)
                    : panel === "calendar" && selectedMeetupId !== null
                      ? () => selectMeetup(null)
                      : undefined
                }
                backDisabled={panel === "chat" && dmUploading}
                onClose={closeToOpener}
                storage={
                  <SpaceStorage
                    spaceId={spaceId}
                    onPick={(spaceItem) => {
                      closeToOpener();
                      placement.pick({ kind: "move", spaceItem });
                    }}
                  />
                }
                shop={
                  <RadioDiscShop
                    key={spaceId}
                    spaceId={spaceId}
                    visible={panel === "shop"}
                    spaceItems={
                      <SpaceItemShop
                        onShowVotes={() => openPanel("votes")}
                        spaceId={spaceId}
                        myRole={space?.myRole ?? null}
                        onBuy={(item) => {
                          placement.start(item);
                          closeToOpener();
                        }}
                      />
                    }
                  />
                }
                chat={
                  <ChatPanel
                    spaceId={spaceId}
                    myRole={space?.myRole ?? null}
                    model={model}
                    members={members}
                    dmStore={dmStore}
                    onSendDm={(toUserId, text, clientMsgId, chatImageIds) =>
                      clientRef.current?.dm(toUserId, text, clientMsgId, chatImageIds) ?? false
                    }
                    onSend={(ch, text, mentions, mentionAll, fileIds, chatImageIds) => {
                      const clientMsgId = clientRef.current?.chat(
                        ch,
                        text,
                        mentions,
                        mentionAll,
                        fileIds,
                        chatImageIds,
                      );
                      if (!clientMsgId) return false;
                      model.addPendingChat(
                        clientMsgId,
                        ch,
                        text,
                        Date.now(),
                        mentions,
                        mentionAll,
                        fileIds,
                        chatImageIds,
                      );
                      rerender();
                      return true;
                    }}
                    onRetry={(failedClientMsgId) => {
                      const failed = model.pendingChat.find(
                        (pending) => pending.clientMsgId === failedClientMsgId,
                      );
                      if (!failed) return;
                      const clientMsgId = clientRef.current?.chat(
                        failed.channel,
                        failed.text,
                        failed.mentions,
                        failed.mentionAll,
                        failed.fileIds,
                        failed.chatImageIds,
                      );
                      if (!clientMsgId) return;
                      if (model.retryPendingChat(failedClientMsgId, clientMsgId, Date.now())) rerender();
                    }}
                    zoneName={zone?.name}
                    visible={panel === "chat"}
                    directTarget={dmTarget}
                    onOpenUser={startDm}
                    onDmUploading={setDmUploading}
                    onActiveChannelChange={reportOpenChat}
                  />
                }
                people={
                  <MemberPanel
                    model={model}
                    members={members}
                    onMessage={startDm}
                    onThanks={sendThanks}
                    onFindNpc={(npcKey) => {
                      const state = model.npcs.get(npcKey);
                      const npc = state && model.byUser(state.userId);
                      if (!npc) return;
                      cancelPing();
                      heldKeys.releaseAll();
                      model.walkTo(model.positionOf(npc, performance.now()));
                      closeToOpener();
                      focusMapSoon();
                    }}
                  />
                }
                calendar={
                  <CalendarView
                    selectedId={selectedMeetupId}
                    setSelectedId={selectMeetup}
                    linkedMeetupId={linkedMeetupId}
                    linkedOccurrence={linkedOccurrence}
                    me={me}
                    spaceId={spaceId}
                    timeZone={timeZone}
                    model={model}
                    role={space?.myRole ?? null}
                    visible={panel === "calendar"}
                    rsvpUpdates={meetupRsvpUpdates}
                    meetupRevision={npcMeetupRevision}
                    onGoTo={goToZone}
                  />
                }
                fund={
                  <FundPanel spaceId={spaceId} myRole={space?.myRole ?? null} visible={panel === "fund"} />
                }
                votes={<VotePanel spaceId={spaceId} myRole={space?.myRole ?? null} />}
                wallet={<WalletPanel visible={panel === "wallet"} />}
                recordings={
                  status === "open" && model.ready ? (
                    <RecordingsPanel spaceId={spaceId} userId={model.selfUserId} myRole={model.role} />
                  ) : (
                    <p role="status">Đang kết nối lại…</p>
                  )
                }
                cabinet={
                  <CabinetView
                    spaceId={spaceId}
                    selfUserId={model.selfUserId}
                    role={space?.myRole ?? null}
                    visible={panel === "cabinet"}
                    refreshKey={cabinetRefreshKey}
                    onThanks={sendThanks}
                  />
                }
              />
            }
          />
          {loading ? <LoadingCover name={space?.name} connecting={status === "connecting"} /> : null}
        </div>
      </MediaProvider>
    </LeaveGuardProvider>
  );
}

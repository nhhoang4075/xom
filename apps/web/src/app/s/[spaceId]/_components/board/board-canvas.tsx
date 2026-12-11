"use client";

import { CaptureUpdateAction, Excalidraw, useHandleLibrary } from "@excalidraw/excalidraw";
import "@excalidraw/excalidraw/index.css";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import { photoColor } from "@xom/ui";
import { type ComponentProps, type RefObject, useEffect, useMemo, useState } from "react";
import { api as xomApi } from "#src/lib/api/endpoints.ts";
import { withStarterItems } from "#src/lib/collab/board-library.ts";
import type { BoardSession } from "#src/lib/collab/board-session.ts";
import { isAllowedLibraryUrl, sharedLibraryStorage } from "#src/lib/collab/library-storage.ts";
import { type BoardPeer, peersOf } from "#src/lib/collab/peers.ts";
import { mergeScene } from "#src/lib/collab/scene-sync.ts";

type Props = ComponentProps<typeof Excalidraw>;
type SceneElement = Parameters<NonNullable<Props["onChange"]>>[0][number];
type SceneFile = Parameters<NonNullable<Props["onChange"]>>[2][string];
type Collaborators = NonNullable<Parameters<ExcalidrawImperativeAPI["updateScene"]>[0]["collaborators"]>;

export interface BoardCanvasHandle {
  busy: () => boolean;
}

function token(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

function collaboratorsOf(peers: readonly BoardPeer[]): Collaborators {
  return new Map(
    peers.map((peer) => {
      const colour = `--xom-color-photo-${photoColor(peer.user.userId)}`;
      return [
        String(peer.clientId),
        {
          username: peer.user.name,
          color: { background: token(colour), stroke: token(`${colour}-text`) },
          ...(peer.pointer ? { pointer: peer.pointer } : {}),
          ...(peer.button ? { button: peer.button } : {}),
          selectedElementIds: peer.selected ?? {},
        },
      ];
    }),
  ) as Collaborators;
}

export default function BoardCanvas({
  spaceId,
  session,
  user,
  viewOnly,
  onSidebarChange,
  theme,
  handle,
}: {
  spaceId: string;
  session: BoardSession;
  user: { userId: string; name: string };
  viewOnly: boolean;
  onSidebarChange: (open: boolean) => void;
  theme: "light" | "dark";
  handle: RefObject<BoardCanvasHandle | null>;
}) {
  const [api, setApi] = useState<ExcalidrawImperativeAPI | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (!api) return;
    handle.current = {
      busy: () => {
        const state = api.getAppState();
        return (
          Object.keys(state.selectedElementIds).length > 0 ||
          state.activeTool.type !== (viewOnly ? "hand" : "selection") ||
          Boolean(state.openDialog) ||
          Boolean(state.openMenu)
        );
      },
    };
    return () => {
      handle.current = null;
    };
  }, [api, handle, viewOnly]);

  const storage = useMemo(
    () =>
      sharedLibraryStorage(
        {
          get: () => xomApi.whiteboardLibrary(spaceId),
          put: (items, baseVersion) => xomApi.saveWhiteboardLibrary(spaceId, { items, baseVersion }),
        },
        viewOnly,
      ),
    [spaceId, viewOnly],
  );
  useHandleLibrary({ excalidrawAPI: api, adapter: storage, validateLibraryUrl: isAllowedLibraryUrl });

  useEffect(() => {
    if (!api) return;
    api.updateLibrary({ libraryItems: withStarterItems, defaultStatus: "unpublished" });
  }, [api]);

  useEffect(() => {
    if (!api || !loaded) return;
    const apply = () => {
      const elements = mergeScene(
        api.getSceneElementsIncludingDeleted() as readonly SceneElement[],
        session.board.elements() as unknown as SceneElement[],
      );
      api.updateScene({ elements, captureUpdate: CaptureUpdateAction.NEVER });
      api.addFiles(session.board.files() as unknown as SceneFile[]);
    };
    apply();
    return session.board.onRemoteChange(apply);
  }, [api, loaded, session]);

  useEffect(() => {
    const awareness = session.provider.awareness;
    if (!api || !awareness) return;
    awareness.setLocalStateField("user", { userId: user.userId, name: user.name });
    const show = () =>
      api.updateScene({
        collaborators: collaboratorsOf(peersOf(awareness.getStates(), awareness.clientID)),
      });
    show();
    awareness.on("change", show);
    return () => awareness.off("change", show);
  }, [api, session, user.userId, user.name]);

  return (
    <Excalidraw
      excalidrawAPI={setApi}
      langCode="vi-VN"
      theme={theme}
      viewModeEnabled={viewOnly}
      isCollaborating
      UIOptions={{ canvasActions: { loadScene: false, toggleTheme: false } }}
      onChange={(elements, appState, files) => {
        if (!appState.isLoading) setLoaded(true);
        onSidebarChange(Boolean(appState.openSidebar));
        if (viewOnly) return;
        session.board.write(elements, Object.values(files));
        const selected = appState.selectedElementIds;
        const awareness = session.provider.awareness;
        const before = awareness?.getLocalState()?.selected;
        if (JSON.stringify(before ?? {}) !== JSON.stringify(selected))
          awareness?.setLocalStateField("selected", selected);
      }}
      onPointerUpdate={({ pointer, button }) => {
        session.provider.awareness?.setLocalStateField("pointer", pointer);
        session.provider.awareness?.setLocalStateField("button", button);
      }}
    />
  );
}

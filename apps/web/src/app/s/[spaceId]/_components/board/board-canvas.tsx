"use client";

import {
  CaptureUpdateAction,
  Excalidraw,
  loadLibraryFromBlob,
  useHandleLibrary,
} from "@excalidraw/excalidraw";
import "@excalidraw/excalidraw/index.css";
import type { ExcalidrawImperativeAPI, LibraryItems } from "@excalidraw/excalidraw/types";
import { photoColor } from "@xom/ui";
import { type ComponentProps, type RefObject, useEffect, useMemo, useRef, useState } from "react";
import { api as xomApi } from "#src/lib/api/endpoints.ts";
import { BoardDocument } from "#src/lib/collab/board-document.ts";
import { withStarterItems } from "#src/lib/collab/board-library.ts";
import type { CollabSession } from "#src/lib/collab/collab-session.ts";
import { watchLibraryInstall } from "#src/lib/collab/library-install.ts";
import { isAllowedLibraryUrl, sharedLibraryStorage } from "#src/lib/collab/library-storage.ts";
import { type BoardPeer, peersOf } from "#src/lib/collab/peers.ts";
import { mergeScene, type SyncElement } from "#src/lib/collab/scene-sync.ts";
import { useToast } from "#src/providers/toast.tsx";
import { LibraryInstallDialog } from "./library-install-dialog.tsx";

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
  boardId,
  session,
  user,
  viewOnly,
  onSidebarChange,
  theme,
  handle,
}: {
  spaceId: string;
  boardId: string;
  session: CollabSession;
  user: { userId: string; name: string };
  viewOnly: boolean;
  onSidebarChange: (open: boolean) => void;
  theme: "light" | "dark";
  handle: RefObject<BoardCanvasHandle | null>;
}) {
  const [api, setApi] = useState<ExcalidrawImperativeAPI | null>(null);
  const board = useMemo(() => new BoardDocument<SyncElement, { id: string }>(session.doc), [session]);
  const [loaded, setLoaded] = useState(false);
  const { toast } = useToast();
  const toastRef = useRef(toast);
  toastRef.current = toast;
  const [install, setInstall] = useState<{ items: LibraryItems; count: number } | null>(null);
  const installOpen = useRef(false);
  installOpen.current = install !== null;

  useEffect(() => {
    if (!api) return;
    handle.current = {
      busy: () => {
        const state = api.getAppState();
        return (
          Object.keys(state.selectedElementIds).length > 0 ||
          state.activeTool.type !== (viewOnly ? "hand" : "selection") ||
          installOpen.current ||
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
  useEffect(() => {
    if (!api || !loaded) return;
    let current = true;
    const start = async (request: { libraryUrl: string }) => {
      if (viewOnly) {
        toastRef.current({ kind: "info", message: "Khách chỉ xem, không thêm được thư viện hình" });
        return;
      }
      try {
        if (!isAllowedLibraryUrl(request.libraryUrl)) throw new Error("library url not allowed");
        const blob = await (await fetch(request.libraryUrl)).blob();
        const items = await loadLibraryFromBlob(blob, "published");
        if (current) setInstall({ items, count: items.length });
      } catch {
        if (current) toastRef.current({ kind: "error", message: "Không thêm được thư viện hình" });
      }
    };
    const unwatch = watchLibraryInstall((request) => void start(request));
    return () => {
      current = false;
      unwatch();
    };
  }, [api, loaded, viewOnly]);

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
        board.elements() as unknown as SceneElement[],
      );
      api.updateScene({ elements, captureUpdate: CaptureUpdateAction.NEVER });
      api.addFiles(board.files() as unknown as SceneFile[]);
    };
    apply();
    return board.onRemoteChange(apply);
  }, [api, loaded, board]);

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
    <>
      <Excalidraw
        libraryReturnUrl={`${window.location.origin}/s/${spaceId}?board=${boardId}`}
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
          board.write(elements, Object.values(files));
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
      <LibraryInstallDialog
        count={install?.count ?? null}
        onCancel={() => setInstall(null)}
        onConfirm={() => {
          if (api && install)
            void api.updateLibrary({
              libraryItems: install.items,
              merge: true,
              openLibraryMenu: true,
              defaultStatus: "published",
            });
          setInstall(null);
        }}
      />
    </>
  );
}

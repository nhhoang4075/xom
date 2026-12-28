import type { exportToBlob as ExportToBlob } from "@excalidraw/excalidraw";
import { boardDocName } from "@xom/core/rules/collab-doc-name";
import { BoardDocument } from "./board-document.ts";
import { type CollabSession, openCollabSession } from "./collab-session.ts";
import { mergeScene, type SyncElement } from "./scene-sync.ts";

const LOAD_TIMEOUT_MS = 10_000;
const MAX_SIDE = 2048;
const PADDING = 24;

type ExportInput = Parameters<typeof ExportToBlob>[0];
type StoredElement = SyncElement & { isDeleted?: boolean };

function loaded(session: CollabSession): Promise<boolean> {
  return new Promise((resolve) => {
    const finish = (ok: boolean) => {
      clearTimeout(timer);
      unsubscribe();
      resolve(ok);
    };
    const check = () => {
      const { everSynced, refusal } = session.snapshot();
      if (everSynced || refusal) finish(everSynced);
    };
    const timer = setTimeout(() => finish(false), LOAD_TIMEOUT_MS);
    const unsubscribe = session.subscribe(check);
    check();
  });
}

export async function drawBoardPicture(spaceId: string, boardPageId: string): Promise<Blob | null> {
  const session = openCollabSession(boardDocName(spaceId, boardPageId));
  try {
    if (!(await loaded(session))) return null;
    const board = new BoardDocument<StoredElement, { id: string }>(session.doc);
    const elements = mergeScene([], board.elements()).filter((element) => !element.isDeleted);
    if (elements.length === 0) return null;
    const { exportToBlob } = await import("@excalidraw/excalidraw");
    return await exportToBlob({
      elements: elements as unknown as ExportInput["elements"],
      files: Object.fromEntries(
        board.files().map((file) => [file.id, file]),
      ) as unknown as ExportInput["files"],
      appState: { exportBackground: true, viewBackgroundColor: "#ffffff" },
      mimeType: "image/png",
      maxWidthOrHeight: MAX_SIDE,
      exportPadding: PADDING,
    });
  } finally {
    session.release();
  }
}

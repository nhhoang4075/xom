"use client";

import type { Space } from "@xom/protocol";
import { SegmentedControl } from "@xom/ui";
import { useState } from "react";
import { useFileUpload } from "#src/hooks/use-file-upload.ts";
import { canSeeFileTrash } from "#src/lib/files/can-delete-file.ts";
import { CabinetDropZone } from "./cabinet-drop-zone.tsx";
import { CabinetPanel } from "./cabinet-panel.tsx";
import { FileRowActions } from "./file-row-actions.tsx";
import { TrashList } from "./trash-list.tsx";
import { UploadButton, UploadQueue } from "./upload-button.tsx";

export function CabinetView({
  spaceId,
  selfUserId,
  role,
  visible,
  refreshKey,
  onThanks,
}: {
  spaceId: string;
  selfUserId: string;
  role: Space["myRole"];
  visible: boolean;
  refreshKey: number;
  onThanks?: (userId: string, fileId: string) => void;
}) {
  const [localKey, setLocalKey] = useState(0);
  const [tab, setTab] = useState<"files" | "trash">("files");
  const [trashOpened, setTrashOpened] = useState(false);
  const upload = useFileUpload(spaceId, () => setLocalKey((n) => n + 1));
  const canUpload = role === "owner" || role === "admin" || role === "member";
  const trashAllowed = canSeeFileTrash(role);
  const showTrash = trashAllowed && tab === "trash";

  return (
    <CabinetDropZone onFiles={upload.addFiles} disabled={!canUpload || showTrash}>
      <CabinetPanel
        spaceId={spaceId}
        canUpload={canUpload}
        visible={visible}
        refreshKey={refreshKey + localKey}
        toolbar={<UploadButton upload={upload} />}
        queue={<UploadQueue upload={upload} />}
        rowActions={(file) => (
          <FileRowActions
            file={file}
            selfUserId={selfUserId}
            role={role}
            onThanks={onThanks}
            onChanged={() => setLocalKey((n) => n + 1)}
          />
        )}
        showView={showTrash}
        view={
          trashAllowed && (trashOpened || showTrash) ? (
            <TrashList
              spaceId={spaceId}
              role={role}
              visible={visible && showTrash}
              onRestored={() => setLocalKey((n) => n + 1)}
            />
          ) : undefined
        }
        tabs={
          trashAllowed ? (
            <SegmentedControl
              label="Tủ tài liệu"
              value={tab}
              onValueChange={(next) => {
                const nextTab = next === "trash" ? "trash" : "files";
                if (nextTab === "trash") setTrashOpened(true);
                setTab(nextTab);
              }}
              options={[
                { value: "files", label: "Tài liệu" },
                { value: "trash", label: "Thùng rác" },
              ]}
            />
          ) : undefined
        }
      />
    </CabinetDropZone>
  );
}

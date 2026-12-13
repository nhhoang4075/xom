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
import { UploadButton } from "./upload-button.tsx";

export function CabinetView({
  spaceId,
  selfUserId,
  role,
  visible,
  refreshKey,
}: {
  spaceId: string;
  selfUserId: string;
  role: Space["myRole"];
  visible: boolean;
  refreshKey: number;
}) {
  const [localKey, setLocalKey] = useState(0);
  const [tab, setTab] = useState<"files" | "trash">("files");
  const upload = useFileUpload(spaceId, () => setLocalKey((n) => n + 1));
  const canUpload = role === "owner" || role === "admin" || role === "member";
  const trashAllowed = canSeeFileTrash(role);
  const showTrash = trashAllowed && tab === "trash";

  const panel = (
    <CabinetPanel
      spaceId={spaceId}
      canUpload={canUpload}
      visible={visible}
      refreshKey={refreshKey + localKey}
      toolbar={
        <UploadButton spaceId={spaceId} onUploaded={() => setLocalKey((n) => n + 1)} upload={upload} />
      }
      rowActions={(file) => (
        <FileRowActions
          file={file}
          selfUserId={selfUserId}
          role={role}
          onChanged={() => setLocalKey((n) => n + 1)}
        />
      )}
      view={showTrash ? <TrashList spaceId={spaceId} /> : undefined}
      tabs={
        trashAllowed ? (
          <SegmentedControl
            label="Tủ tài liệu"
            value={tab}
            onValueChange={(next) => setTab(next === "trash" ? "trash" : "files")}
            options={[
              { value: "files", label: "Tài liệu" },
              { value: "trash", label: "Thùng rác" },
            ]}
          />
        ) : undefined
      }
    />
  );

  return canUpload && !showTrash ? (
    <CabinetDropZone onFiles={upload.addFiles}>{panel}</CabinetDropZone>
  ) : (
    panel
  );
}

"use client";

import {
  CHAT_IMAGE_CONTENT_TYPES,
  MAX_FILE_BYTES,
  type Member,
  type Space,
  type UserSummary,
} from "@xom/protocol";
import { SegmentedControl } from "@xom/ui";
import { useEffect, useRef, useState } from "react";
import { useDmThreads } from "#src/hooks/use-dm-threads.ts";
import { api } from "#src/lib/api/endpoints.ts";
import type { MentionCandidate } from "#src/lib/chat/chat-list-types.ts";
import { uploadPrivateChatImage } from "#src/lib/chat/private-image-upload.ts";
import type { OpenChat } from "#src/lib/notifications/notification-toast.ts";
import { formatChatError } from "#src/lib/world/chat-error.ts";
import type { DmThreadStore } from "#src/lib/world/dm-thread-store.ts";
import type { WorldModel } from "#src/lib/world/model.ts";
import { ChannelMessages } from "./chat/channel-messages.tsx";
import { ChatComposer } from "./chat/chat-composer.tsx";
import styles from "./chat-panel.module.css";
import { DmHistoryView } from "./dm-history-view.tsx";

export function ChatPanel({
  spaceId,
  myRole,
  model,
  members,
  dmStore,
  onSend,
  onSendDm,
  onRetry,
  zoneName,
  visible,
  directTarget,
  onOpenUser,
  onDmUploading,
  onActiveChannelChange,
}: {
  spaceId: string;
  myRole: Space["myRole"];
  model: WorldModel;
  members: Member[];
  dmStore: DmThreadStore;
  onSend: (
    channel: "space" | "zone",
    text: string,
    mentions: readonly string[],
    mentionAll: boolean,
    fileIds: readonly string[],
    chatImageIds: readonly string[],
  ) => boolean;
  onSendDm: (toUserId: string, text: string, clientMsgId: string, chatImageIds: readonly string[]) => boolean;
  onRetry: (clientMsgId: string) => void;
  zoneName: string | undefined;
  visible: boolean;
  onOpenUser: (user: UserSummary) => void;
  onDmUploading: (busy: boolean) => void;
  directTarget: { user: UserSummary; nonce: number } | null;
  onActiveChannelChange: (chat: Pick<OpenChat, "channel" | "zoneId" | "visible">) => void;
}) {
  const lastSentAll = useRef(false);
  const [tab, setTab] = useState<"space" | "zone" | "direct">("space");
  const [text, setText] = useState("");
  const [deletedIds, setDeletedIds] = useState<Set<string>>(() => new Set());
  const [sendError, setSendError] = useState<string | null>(null);
  const [attached, setAttached] = useState<File[]>([]);
  const [previewUrls, setPreviewUrls] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const busy = useRef(false);
  const uploaded = useRef(new Map<File, { scope: string; id: string }>());
  const attachmentScope = useRef("");
  const activeScope = useRef("");
  useEffect(() => {
    if (!attached.length) {
      setPreviewUrls([]);
      return;
    }
    const urls = attached.map((file) => URL.createObjectURL(file));
    setPreviewUrls(urls);
    return () =>
      urls.forEach((url) => {
        URL.revokeObjectURL(url);
      });
  }, [attached]);
  useEffect(() => {
    if (directTarget) setTab("direct");
  }, [directTarget]);
  const zoneId = model.selfZoneId;
  const channel: "space" | "zone" | "direct" =
    directTarget || tab === "direct" ? "direct" : tab === "zone" && zoneId ? "zone" : "space";

  const threadList = useDmThreads(visible && channel === "direct" && !directTarget);

  useEffect(() => {
    onActiveChannelChange({ channel, zoneId: channel === "zone" ? zoneId : null, visible });
  }, [channel, onActiveChannelChange, visible, zoneId]);

  const mentionCandidates: MentionCandidate[] = members
    .filter((m) => m.user.userId !== model.selfUserId)
    .map((m) => ({ userId: m.user.userId, displayName: m.user.displayName, photoKey: m.user.photoKey }));

  async function removeMessage(chatMessageId: string) {
    await api.deleteChatMessage(chatMessageId);
    setDeletedIds((prev) => new Set(prev).add(chatMessageId));
  }

  function sendText(mentions: readonly string[], mentionAll: boolean) {
    if (channel === "direct") return;
    const t = text.trim();
    if (!t) return;
    lastSentAll.current = mentionAll;
    if (!onSend(channel, t, mentions, mentionAll, [], [])) {
      setSendError("Tin nhắn quá dài. Hãy rút ngắn trước khi gửi.");
      return;
    }
    setSendError(null);
    setText("");
  }

  const scope = channel === "zone" && zoneId ? `${spaceId}:zone:${zoneId}` : `${spaceId}:${channel}`;
  activeScope.current = scope;
  const attachmentsEnabled =
    channel !== "direct" && (myRole === "owner" || myRole === "admin" || myRole === "member");
  const selected = attachmentScope.current === scope ? attached : [];
  const imagePreviews = selected.flatMap((file, index) => {
    const url = previewUrls[index];
    if (!url) return [];
    return [
      {
        url,
        uploading,
        onRemove: () => {
          uploaded.current.delete(file);
          setAttached((current) => current.filter((item) => item !== file));
        },
      },
    ];
  });

  function selectImages(files: readonly File[]) {
    if (busy.current) return;
    if (
      files.some(
        (file) =>
          !(CHAT_IMAGE_CONTENT_TYPES as readonly string[]).includes(file.type) ||
          file.size <= 0 ||
          file.size > MAX_FILE_BYTES,
      )
    ) {
      setSendError("Chọn ảnh PNG, JPEG, WebP hoặc GIF không quá 25 MB.");
      return;
    }
    const next = attachmentScope.current === scope ? [...attached] : [];
    for (const file of files) {
      if (!next.includes(file)) next.push(file);
    }
    if (next.length > 5) {
      setSendError("Mỗi tin nhắn chỉ được gửi tối đa 5 ảnh.");
      return;
    }
    attachmentScope.current = scope;
    setAttached(next);
    setSendError(null);
  }

  async function send(mentions: readonly string[], mentionAll: boolean) {
    if (busy.current) return;
    if (!attachmentsEnabled || !selected.length) {
      sendText(mentions, mentionAll);
      return;
    }
    busy.current = true;
    setUploading(true);
    setSendError(null);
    try {
      const fileIds: string[] = [];
      const chatImageIds: string[] = [];
      for (const file of selected) {
        const previous = uploaded.current.get(file);
        let id = previous?.scope === scope ? previous.id : undefined;
        if (!id && channel === "zone" && zoneId) {
          id = await uploadPrivateChatImage(file, { channel: "zone", spaceId, zoneId });
        } else if (!id) {
          const extension = file.type === "image/jpeg" ? "jpg" : file.type.split("/")[1];
          const baseName =
            file.name
              .replace(/\.[^.]+$/, "")
              .trim()
              .slice(0, 195) || "image";
          const ticket = await api.createFile(spaceId, {
            source: "chat",
            name: `${baseName}.${extension}`,
            contentType: file.type,
            sizeBytes: file.size,
          });
          const response = await fetch(ticket.uploadUrl, {
            method: "PUT",
            headers: ticket.uploadHeaders,
            body: file,
          });
          if (!response.ok) throw new Error("Không tải được ảnh. Hãy thử lại.");
          id = (await api.completeFile(ticket.fileId)).fileId;
        }
        uploaded.current.set(file, { scope, id });
        if (channel === "space") fileIds.push(id);
        else chatImageIds.push(id);
      }
      lastSentAll.current = mentionAll;
      if (activeScope.current !== scope) return;
      if (!onSend(channel, text.trim(), mentions, mentionAll, fileIds, chatImageIds)) {
        setSendError("Chưa gửi được ảnh. Kiểm tra kết nối hoặc rút ngắn chú thích rồi thử lại.");
        return;
      }
      for (const file of selected) uploaded.current.delete(file);
      setAttached([]);
      setText("");
    } catch (error) {
      setSendError(error instanceof Error ? error.message : "Không tải được ảnh. Hãy thử lại.");
    } finally {
      busy.current = false;
      setUploading(false);
    }
  }

  const quietRoom = zoneId ? model.zones.get(zoneId)?.mode === "quiet" : false;
  const roomPlaceholder = quietRoom ? "Phòng yên lặng: chỉ chat" : `Nhắn tới ${zoneName ?? "phòng"}`;
  const placeholder = channel === "zone" ? roomPlaceholder : "Nhắn cả xóm";
  const rejected = model.lastRejected?.refType === "chat:send" ? model.lastRejected : null;
  const canDeleteOthers = myRole === "owner" || myRole === "admin";

  return (
    <>
      {!directTarget && (
        <div className={styles.tabs}>
          <SegmentedControl
            className={styles.segmented}
            label="Kênh chat"
            value={channel}
            onValueChange={(next) => {
              if (!busy.current) setTab(next === "direct" ? "direct" : next === "zone" ? "zone" : "space");
            }}
            options={[
              { value: "zone", label: "Phòng", disabled: !zoneId },
              { value: "space", label: "Xóm" },
              { value: "direct", label: "Trực tiếp" },
            ]}
          />
        </div>
      )}
      {channel === "direct" ? (
        <DmHistoryView
          key={directTarget?.nonce ?? "list"}
          selfUserId={model.selfUserId}
          selfDisplayName={model.self?.displayName ?? ""}
          store={dmStore}
          threadList={threadList}
          openUser={directTarget}
          onOpenUser={onOpenUser}
          onUploading={onDmUploading}
          onSend={onSendDm}
          visible={visible && channel === "direct"}
        />
      ) : (
        <>
          {visible && spaceId ? (
            <ChannelMessages
              key={scope}
              spaceId={spaceId}
              zoneId={channel === "zone" ? zoneId : null}
              model={model}
              members={members}
              canDeleteOthers={canDeleteOthers}
              onRetry={onRetry}
              deletedIds={deletedIds}
              onDelete={removeMessage}
            />
          ) : null}
          {rejected ? (
            <p className={styles.error}>
              {formatChatError(rejected, channel, { mentionAll: lastSentAll.current })}
            </p>
          ) : null}
          {sendError ? <p className={styles.error}>{sendError}</p> : null}
          <ChatComposer
            image={
              attachmentsEnabled
                ? {
                    accept: CHAT_IMAGE_CONTENT_TYPES.join(","),
                    hasImages: selected.length > 0,
                    onSelect: selectImages,
                    previews: imagePreviews,
                  }
                : undefined
            }
            disabled={uploading}
            value={text}
            onChange={setText}
            onSubmit={(mentions, mentionAll) => void send(mentions, mentionAll)}
            candidates={mentionCandidates}
            canMentionAll={canDeleteOthers}
            placeholder={placeholder}
          />
        </>
      )}
    </>
  );
}

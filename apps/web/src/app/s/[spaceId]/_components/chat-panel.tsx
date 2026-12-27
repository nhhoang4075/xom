"use client";

import type { Member, Space, UserSummary } from "@xom/protocol";
import { SegmentedControl } from "@xom/ui";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useChatDraft } from "#src/hooks/use-chat-draft.ts";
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
  const [deletedIds, setDeletedIds] = useState<Set<string>>(() => new Set());
  const [uploading, setUploading] = useState(false);
  const busy = useRef(false);
  const uploaded = useRef(new WeakMap<File, { scope: string; id: string }>());
  const activeVisit = useRef<{ scope: string } | null>(null);
  useEffect(() => {
    if (directTarget) setTab("direct");
  }, [directTarget]);
  const zoneId = model.selfZoneId;
  const channel: "space" | "zone" | "direct" =
    directTarget || tab === "direct" ? "direct" : tab === "zone" && zoneId ? "zone" : "space";

  const destination = channel === "zone" ? zoneId : directTarget?.user.userId;
  const scope = JSON.stringify([model.selfUserId, spaceId, channel, destination]);
  const draft = useChatDraft(scope);
  const { text, files: selected, error: sendError, setError: setSendError } = draft;
  useLayoutEffect(() => {
    activeVisit.current = { scope };
    return () => {
      activeVisit.current = null;
    };
  }, [scope]);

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
    draft.clear();
  }

  const attachmentsEnabled =
    channel !== "direct" && (myRole === "owner" || myRole === "admin" || myRole === "member");

  async function send(mentions: readonly string[], mentionAll: boolean) {
    if (busy.current || channel === "direct" || (channel === "zone" && model.selfZoneId !== zoneId)) return;
    if (!selected.length) {
      sendText(mentions, mentionAll);
      return;
    }
    const visit = activeVisit.current;
    if (!attachmentsEnabled || visit?.scope !== scope) return;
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
        if (activeVisit.current !== visit || (channel === "zone" && model.selfZoneId !== zoneId)) return;
        if (channel === "space") fileIds.push(id);
        else chatImageIds.push(id);
      }
      lastSentAll.current = mentionAll;
      if (!onSend(channel, text.trim(), mentions, mentionAll, fileIds, chatImageIds)) {
        setSendError("Chưa gửi được ảnh. Kiểm tra kết nối hoặc rút ngắn chú thích rồi thử lại.");
        return;
      }
      for (const file of selected) uploaded.current.delete(file);
      draft.clear();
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
          key={`${scope}:${directTarget?.nonce ?? "list"}`}
          draft={draft}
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
            key={`composer:${scope}`}
            draft={draft}
            attachmentsEnabled={attachmentsEnabled}
            disabled={uploading}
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

"use client";

import { useMutation } from "@tanstack/react-query";
import { useCallback } from "react";
import { scopeIdFor } from "#src/lib/optimistic-patch.ts";
import type { DmThreadStore } from "#src/lib/world/dm-thread-store.ts";

type DmSendVariables = {
  toUserId: string;
  text: string;
  clientMsgId: string;
  chatImageIds: readonly string[];
};

type DmSendIntent = (
  toUserId: string,
  text: string,
  clientMsgId: string,
  chatImageIds: readonly string[],
) => boolean;

export function useDmSend(
  store: DmThreadStore,
  toUserId: string | null,
  senderName: string,
  sendIntent: DmSendIntent,
) {
  const mutation = useMutation<void, unknown, DmSendVariables>({
    scope: { id: scopeIdFor(["dm-thread", toUserId]) },
    retry: false,
    onMutate: ({ toUserId: recipientId, text, clientMsgId, chatImageIds }) => {
      if (!store.retry(clientMsgId))
        store.addPending(recipientId, clientMsgId, text, senderName, Date.now(), chatImageIds);
    },
    mutationFn: async ({ toUserId: recipientId, text, clientMsgId, chatImageIds }) => {
      const acknowledgement = store.waitForAcknowledgement(clientMsgId);
      try {
        if (!sendIntent(recipientId, text, clientMsgId, chatImageIds))
          store.reject(clientMsgId, "unavailable");
      } catch {
        store.reject(clientMsgId, "unavailable");
      }
      await acknowledgement;
    },
  });
  const mutateAsync = mutation.mutateAsync;

  const send = useCallback(
    (text: string, chatImageIds: readonly string[] = []) => {
      const messageText = text.trim();
      if (!toUserId || (messageText.length === 0 && !chatImageIds.length)) return;
      void mutateAsync({
        toUserId,
        text: messageText,
        clientMsgId: crypto.randomUUID(),
        chatImageIds: [...chatImageIds],
      }).catch(() => {});
    },
    [mutateAsync, toUserId],
  );

  const retry = useCallback(
    (clientMsgId: string, text: string, chatImageIds: readonly string[] = []) => {
      if (!toUserId) return;
      void mutateAsync({ toUserId, text, clientMsgId, chatImageIds: [...chatImageIds] }).catch(() => {});
    },
    [mutateAsync, toUserId],
  );

  return { send, retry };
}

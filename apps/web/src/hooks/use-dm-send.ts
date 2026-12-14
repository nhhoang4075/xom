"use client";

import { useMutation } from "@tanstack/react-query";
import { useCallback } from "react";
import { scopeIdFor } from "#src/lib/optimistic-patch.ts";
import type { DmThreadStore } from "#src/lib/world/dm-thread-store.ts";

type DmSendVariables = {
  toUserId: string;
  text: string;
  clientMsgId: string;
  chatImageId?: string | undefined;
};

type DmSendIntent = (toUserId: string, text: string, clientMsgId: string, chatImageId?: string) => boolean;

export function useDmSend(
  store: DmThreadStore,
  toUserId: string | null,
  senderName: string,
  sendIntent: DmSendIntent,
) {
  const mutation = useMutation<void, unknown, DmSendVariables>({
    scope: { id: scopeIdFor(["dm-thread", toUserId]) },
    retry: false,
    onMutate: ({ toUserId: recipientId, text, clientMsgId, chatImageId }) => {
      if (!store.retry(clientMsgId))
        store.addPending(recipientId, clientMsgId, text, senderName, Date.now(), chatImageId);
    },
    mutationFn: async ({ toUserId: recipientId, text, clientMsgId, chatImageId }) => {
      const acknowledgement = store.waitForAcknowledgement(clientMsgId);
      try {
        if (!sendIntent(recipientId, text, clientMsgId, chatImageId))
          store.reject(clientMsgId, "unavailable");
      } catch {
        store.reject(clientMsgId, "unavailable");
      }
      await acknowledgement;
    },
  });
  const mutateAsync = mutation.mutateAsync;

  const send = useCallback(
    (text: string, chatImageId?: string) => {
      const messageText = text.trim();
      if (!toUserId || (messageText.length === 0 && !chatImageId)) return;
      void mutateAsync({ toUserId, text: messageText, clientMsgId: crypto.randomUUID(), chatImageId }).catch(
        () => {},
      );
    },
    [mutateAsync, toUserId],
  );

  const retry = useCallback(
    (clientMsgId: string, text: string, chatImageId?: string) => {
      if (!toUserId) return;
      void mutateAsync({ toUserId, text, clientMsgId, chatImageId }).catch(() => {});
    },
    [mutateAsync, toUserId],
  );

  return { send, retry };
}

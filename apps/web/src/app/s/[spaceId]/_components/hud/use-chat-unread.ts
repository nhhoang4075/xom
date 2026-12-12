import { useCallback, useEffect, useRef, useState } from "react";
import { countUnreadChatMessage } from "./side-panel-state.ts";

export function useChatUnread(chatOpen: boolean) {
  const [unread, setUnread] = useState(0);
  const chatOpenRef = useRef(chatOpen);
  chatOpenRef.current = chatOpen;

  useEffect(() => {
    if (chatOpen) setUnread(0);
  }, [chatOpen]);

  const observe = useCallback((senderId: string, selfUserId: string) => {
    setUnread((current) => countUnreadChatMessage(current, chatOpenRef.current, senderId, selfUserId));
  }, []);

  return { unread, observe };
}

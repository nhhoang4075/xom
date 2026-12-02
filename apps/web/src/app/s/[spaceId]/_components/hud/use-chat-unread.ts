import { useCallback, useEffect, useRef, useState } from "react";
import { countsAsUnread } from "./side-panel-state.ts";

export function useChatUnread(chatOpen: boolean) {
  const [unread, setUnread] = useState(0);
  const chatOpenRef = useRef(chatOpen);
  chatOpenRef.current = chatOpen;

  useEffect(() => {
    if (chatOpen) setUnread(0);
  }, [chatOpen]);

  const observe = useCallback((senderId: string, selfUserId: string) => {
    if (countsAsUnread(chatOpenRef.current, senderId, selfUserId)) setUnread((n) => n + 1);
  }, []);

  return { unread, observe };
}

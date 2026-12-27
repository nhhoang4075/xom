"use client";

import { Icon } from "@xom/ui";
import { Users } from "lucide-react";
import { useState } from "react";
import { FollowListDialog } from "#src/components/follow-list-dialog.tsx";
import list from "./space-list.module.css";

export function FriendsEntry({ userId }: { userId: string }) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button type="button" className={`${list.item} ${list.action}`} onClick={() => setOpen(true)}>
        <Icon icon={Users} size={16} />
        Bạn bè
      </button>
      {open ? <FollowListDialog type="friends" userId={userId} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

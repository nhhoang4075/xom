import { Badge } from "@xom/ui";

export function SpacePinnedBadge({ pinned }: { pinned: boolean }) {
  return pinned ? <Badge>Đã ghim</Badge> : null;
}

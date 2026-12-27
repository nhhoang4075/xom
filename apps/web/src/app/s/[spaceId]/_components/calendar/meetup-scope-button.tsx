"use client";

import { Button, Icon, Menu } from "@xom/ui";
import type { LucideIcon } from "lucide-react";
import type { MeetupEditScope } from "#src/lib/calendar/meetup-changes.ts";

export function MeetupScopeButton({
  icon,
  action,
  repeating,
  onSelect,
}: {
  icon: LucideIcon;
  action: string;
  repeating: boolean;
  onSelect: (scope: MeetupEditScope) => void;
}) {
  const label = `${action} sự kiện`;
  const button = (onClick?: () => void) => (
    <Button variant="icon" size="sm" aria-label={label} title={label} {...(onClick ? { onClick } : {})}>
      <Icon icon={icon} size={16} />
    </Button>
  );
  if (!repeating) return button(() => onSelect("series"));
  return (
    <Menu
      align="end"
      trigger={button()}
      items={[
        { key: "occurrence", label: `${action} lần này`, onSelect: () => onSelect("occurrence") },
        { key: "series", label: `${action} cả chuỗi`, onSelect: () => onSelect("series") },
      ]}
    />
  );
}

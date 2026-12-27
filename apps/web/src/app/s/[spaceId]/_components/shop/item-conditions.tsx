"use client";

import { type FurnitureItem, getFurniture } from "@xom/core/catalog/items";
import type { ZoneKind } from "@xom/core/sim";
import { Button, Icon, Popover } from "@xom/ui";
import { CircleAlert } from "lucide-react";
import { useState } from "react";
import styles from "./space-item-shop.module.css";

const ROOM_NAMES: Record<ZoneKind, string> = {
  meeting: "phòng họp",
  focus: "góc yên lặng",
  pantry: "góc cà phê",
  garden: "sân vườn",
  event: "hội trường",
};

function conditionsOf(item: FurnitureItem): string[] {
  const { rooms, zoneOnly, placement, limit, minSpaceLevel } = item;
  return [
    rooms ? `Chỉ đặt trong ${rooms.map((room) => ROOM_NAMES[room]).join(", ")}` : null,
    zoneOnly && !rooms ? "Chỉ đặt trong phòng" : null,
    placement === "wall" ? "Treo trên tường" : null,
    limit.perZone === undefined ? null : `Mỗi phòng tối đa ${limit.perZone} cái`,
    limit.perSpace === undefined ? null : `Mỗi xóm tối đa ${limit.perSpace} cái`,
    minSpaceLevel > 1 ? `Cần xóm cấp ${minSpaceLevel}` : null,
  ].filter((text) => text !== null);
}

export function ItemConditions({ itemKey }: { itemKey: string }) {
  const [open, setOpen] = useState(false);
  const item = getFurniture(itemKey);
  const conditions = item ? conditionsOf(item) : [];
  if (!item || conditions.length === 0) return null;
  return (
    <Popover
      label={`Điều kiện của ${item.name}`}
      open={open}
      onOpenChange={setOpen}
      className={styles.conditions}
      trigger={
        <Button
          variant="ghost"
          size="sm"
          shape="pill"
          className={styles.condition}
          aria-label="Điều kiện"
          onPointerEnter={(event) => {
            if (event.pointerType === "mouse") setOpen(true);
          }}
          onPointerLeave={(event) => {
            if (event.pointerType === "mouse") setOpen(false);
          }}
          onClick={(event) => {
            event.preventDefault();
            setOpen(true);
          }}
        >
          <Icon icon={CircleAlert} />
        </Button>
      }
    >
      <ul className={styles.conditionList}>
        {conditions.map((text) => (
          <li key={text}>{text}</li>
        ))}
      </ul>
    </Popover>
  );
}

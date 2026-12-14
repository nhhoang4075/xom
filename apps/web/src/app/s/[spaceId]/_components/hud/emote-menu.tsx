"use client";

import { Button, Icon, Popover } from "@xom/ui";
import type { EmoteKey } from "@xom/world-view/emote";
import { Smile } from "lucide-react";
import { EMOTE_OPTIONS, emoteImageUrl } from "#src/lib/world/emote-art.ts";
import styles from "./dock.module.css";
import menu from "./emote-menu.module.css";

export function EmoteMenu({ onSend }: { onSend?: ((emoteKey: EmoteKey) => void) | undefined }) {
  return (
    <span className={styles.item}>
      <Popover
        align="center"
        label="Biểu cảm"
        className={menu.popover}
        trigger={
          <Button
            variant="icon"
            size="md"
            shape="pill"
            className={styles.button}
            aria-label="Biểu cảm"
            tooltip="Biểu cảm"
          >
            <Icon icon={Smile} />
          </Button>
        }
      >
        <div className={menu.pill}>
          {EMOTE_OPTIONS.map((option) => (
            <button
              key={option.key}
              type="button"
              className={menu.emote}
              aria-label={option.label}
              title={option.label}
              onClick={() => onSend?.(option.key)}
            >
              <img
                src={emoteImageUrl(option.key)}
                alt=""
                width={22}
                height={22}
                draggable={false}
                className={menu.image}
              />
            </button>
          ))}
        </div>
      </Popover>
    </span>
  );
}

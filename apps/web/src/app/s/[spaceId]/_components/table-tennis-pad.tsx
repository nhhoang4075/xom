"use client";

import { Button } from "@xom/ui";
import { Zap } from "lucide-react";
import type { ComponentProps, CSSProperties, ReactNode } from "react";
import type { useTableTennisControls } from "#src/hooks/use-table-tennis-controls.ts";
import { clampVisualX, PADDLE_PERCENT, percentX, TableTennisCourt } from "./table-tennis-court.tsx";
import styles from "./table-tennis-dialog.module.css";

export function TableTennisPad({
  controls,
  active,
  thumbX,
  court,
}: {
  controls: ReturnType<typeof useTableTennisControls>;
  active: boolean;
  thumbX: number;
  court: Omit<ComponentProps<typeof TableTennisCourt>, "courtRef"> & { action?: ReactNode };
}) {
  const { action, ...courtProps } = court;
  return (
    <div
      className={styles.playArea}
      data-active={active || undefined}
      data-dragging={controls.dragging || undefined}
    >
      <div className={styles.surface}>
        <TableTennisCourt courtRef={controls.courtRef} {...courtProps} />
        <div className={styles.railRow}>
          <div ref={controls.railRef} className={styles.rail} aria-hidden="true">
            <div className={styles.railTrack} />
            <div className={styles.railPos}>
              <div
                className={styles.railThumb}
                style={
                  { "--x": percentX(clampVisualX(thumbX)), width: `${PADDLE_PERCENT}%` } as CSSProperties
                }
              />
            </div>
          </div>
          <Button
            variant="icon"
            size="lg"
            shape="pill"
            className={styles.swing}
            aria-label="Đập bóng"
            disabled={!active}
            onClick={() => controls.swing(0)}
          >
            <Zap aria-hidden="true" />
          </Button>
        </div>
        <input className={styles.control} aria-label="Vị trí vợt" {...controls.controlProps} />
        {action ? <div className={styles.courtAction}>{action}</div> : null}
      </div>
    </div>
  );
}

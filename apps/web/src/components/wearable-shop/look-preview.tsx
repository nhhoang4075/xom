"use client";

import type { Look } from "@xom/protocol";
import { Button, Icon, SegmentedControl } from "@xom/ui";
import type { Direction } from "@xom/world-view/look";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Shuffle } from "lucide-react";
import { useState } from "react";
import { LookFigure } from "#src/components/look-figure.tsx";
import page from "#src/components/page.module.css";
import styles from "./look-preview.module.css";

export function LookPreview({
  look,
  onRandom,
  compact = false,
}: {
  look: Look;
  onRandom: () => void;
  compact?: boolean;
}) {
  const [direction, setDirection] = useState<Direction>("down");

  return (
    <section className={styles.preview} data-compact={compact || undefined} aria-label="Xem trước">
      <h2 className={page.eyebrow}>Xem trước</h2>
      <div className={styles.stage}>
        <LookFigure look={look} direction={direction} animated className={styles.figure} />
      </div>
      <SegmentedControl<Direction>
        label="Hướng nhìn"
        value={direction}
        onValueChange={setDirection}
        options={[
          { value: "down", label: "Trước", icon: ArrowDown },
          { value: "right", label: "Phải", icon: ArrowRight },
          { value: "up", label: "Sau", icon: ArrowUp },
          { value: "left", label: "Trái", icon: ArrowLeft },
        ]}
      />
      {!compact ? (
        <Button variant="ghost" onClick={onRandom}>
          <Icon icon={Shuffle} size={16} />
          Ngẫu nhiên
        </Button>
      ) : null}
    </section>
  );
}

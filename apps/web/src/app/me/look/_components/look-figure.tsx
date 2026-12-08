"use client";

import type { Look } from "@xom/protocol";
import {
  ANIMATIONS,
  animationRow,
  createLookComposer,
  type Direction,
  FRAME_HEIGHT,
  FRAME_WIDTH,
  type LookComposer,
} from "@xom/world-view/look";
import { useEffect, useRef } from "react";
import { useReducedMotion } from "#src/hooks/use-reduced-motion.ts";

let composer: LookComposer | undefined;

export function LookFigure({
  look,
  direction = "down",
  animated = false,
  className,
}: {
  look: Look;
  direction?: Direction;
  animated?: boolean;
  className?: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const still = useReducedMotion() || !animated;
  const key = JSON.stringify(look);

  // biome-ignore lint/correctness/useExhaustiveDependencies: `key` stands for the look, which is a new object on every render
  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | undefined;
    let stale = false;
    composer ??= createLookComposer();
    void composer(look).then((sheet) => {
      const context = canvasRef.current?.getContext("2d");
      if (stale || !context) return;
      const row = animationRow("idle", direction);
      let column = 0;
      const draw = () => {
        context.clearRect(0, 0, FRAME_WIDTH, FRAME_HEIGHT);
        if (!sheet) return;
        context.drawImage(
          sheet,
          column * FRAME_WIDTH,
          row * FRAME_HEIGHT,
          FRAME_WIDTH,
          FRAME_HEIGHT,
          0,
          0,
          FRAME_WIDTH,
          FRAME_HEIGHT,
        );
        column = (column + 1) % ANIMATIONS.idle.frames;
      };
      draw();
      if (!still) timer = setInterval(draw, 1000 / ANIMATIONS.idle.fps);
    });
    return () => {
      stale = true;
      clearInterval(timer);
    };
  }, [key, direction, still]);

  return <canvas ref={canvasRef} width={FRAME_WIDTH} height={FRAME_HEIGHT} className={className} />;
}

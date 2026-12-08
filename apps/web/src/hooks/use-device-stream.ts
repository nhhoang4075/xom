import { useCallback, useEffect, useState } from "react";
import {
  classifyPreviewError,
  type PermissionKind,
  type PreviewProblem,
} from "#src/lib/device/preview-errors.ts";

export function useDeviceStream(
  kind: PermissionKind,
  enabled: boolean,
  deviceId: string | null,
  video?: MediaTrackConstraints,
): { stream: MediaStream | null; problem: PreviewProblem | null; retry: () => void } {
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [problem, setProblem] = useState<PreviewProblem | null>(null);
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  // biome-ignore lint/correctness/useExhaustiveDependencies: attempt re-runs the request on retry
  useEffect(() => {
    if (!enabled || !navigator.mediaDevices?.getUserMedia) {
      setStream(null);
      return;
    }
    let cancelled = false;
    let opened: MediaStream | null = null;
    const constraint = deviceId ? { deviceId: { exact: deviceId } } : true;
    const videoConstraint = video
      ? { ...video, ...(deviceId ? { deviceId: { exact: deviceId } } : {}) }
      : constraint;
    navigator.mediaDevices
      .getUserMedia(kind === "camera" ? { video: videoConstraint } : { audio: constraint })
      .then((next) => {
        if (cancelled) {
          for (const track of next.getTracks()) track.stop();
          return;
        }
        opened = next;
        setProblem(null);
        setStream(next);
      })
      .catch(async (error: unknown) => {
        const found = await classifyPreviewError(error, kind);
        if (cancelled) return;
        setStream(null);
        setProblem(found);
      });
    return () => {
      cancelled = true;
      if (opened) for (const track of opened.getTracks()) track.stop();
      setStream(null);
    };
  }, [kind, enabled, deviceId, video, attempt]);

  return { stream, problem: enabled ? problem : null, retry };
}

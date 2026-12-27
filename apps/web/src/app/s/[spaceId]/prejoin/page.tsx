"use client";

import { useQuery } from "@tanstack/react-query";
import { Button, Icon, Skeleton } from "@xom/ui";
import { ArrowLeft, Mic, MicOff, UserRound, Video, VideoOff } from "lucide-react";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { DevicePickers } from "#src/components/device-pickers.tsx";
import { useCameraBackground } from "#src/hooks/use-camera-background.ts";
import { useCameraBackgroundNotice, useCameraBackgroundStop } from "#src/hooks/use-camera-background-stop.ts";
import { useDeviceSettings } from "#src/hooks/use-device-settings.ts";
import { useDeviceStream } from "#src/hooks/use-device-stream.ts";
import { useMediaDevices } from "#src/hooks/use-media-devices.ts";
import { usePhone } from "#src/hooks/use-media-query.ts";
import { useMicLevel } from "#src/hooks/use-mic-level.ts";
import { api } from "#src/lib/api/endpoints.ts";
import { cameraBackgroundStop } from "#src/lib/media/camera-background.ts";
import { markPrejoinPassed, prejoinReturnPath } from "#src/lib/prejoin-route.ts";
import { useRequireMe } from "#src/providers/auth.tsx";
import { CameraPreview } from "./_components/camera-preview.tsx";
import { PreviewProblemCard } from "./_components/preview-problem-card.tsx";
import styles from "./prejoin.module.css";

export default function PrejoinPage() {
  const { spaceId } = useParams<{ spaceId: string }>();
  const me = useRequireMe();
  const router = useRouter();
  const [settings, patch] = useDeviceSettings();
  const [devices, refreshDevices] = useMediaDevices();
  const [micOn, setMicOn] = useState(false);
  const [cameraOn, setCameraOn] = useState(false);
  const space = useQuery({ queryKey: ["space", spaceId], queryFn: () => api.space(spaceId), enabled: !!me });
  const camera = useDeviceStream("camera", cameraOn, settings.cameraDeviceId);
  const cameraStream = useCameraBackground(camera.stream, settings);
  const backgroundStop = useCameraBackgroundStop();
  useCameraBackgroundNotice();
  const phone = usePhone();
  const mic = useDeviceStream("microphone", micOn, settings.micDeviceId);
  const level = useMicLevel(mic.stream);

  // biome-ignore lint/correctness/useExhaustiveDependencies: device names appear once a stream is allowed
  useEffect(() => {
    if (camera.stream || mic.stream) refreshDevices();
  }, [camera.stream, mic.stream]);

  if (!me) return <main className={styles.loading}>Đang tải…</main>;

  const name = space.data?.name;
  const online = space.data?.onlineCount;
  const problem = camera.problem
    ? { kind: "camera" as const, problem: camera.problem, retry: camera.retry }
    : mic.problem
      ? { kind: "microphone" as const, problem: mic.problem, retry: mic.retry }
      : null;

  return (
    <main className={styles.page}>
      <div className={styles.back}>
        <Button variant="ghost" size="sm" onClick={() => router.push("/home")}>
          <Icon icon={ArrowLeft} size={16} />
          {name ?? "Quay lại"}
        </Button>
      </div>
      <div className={styles.grid}>
        <div className={styles.left}>
          {problem ? (
            <PreviewProblemCard
              kind={problem.kind}
              problem={problem.problem}
              onRetry={() => {
                refreshDevices();
                problem.retry();
              }}
            />
          ) : (
            <CameraPreview
              stream={cameraStream}
              mirrored={settings.mirrorSelf}
              micLevel={level}
              micActive={mic.stream !== null}
              me={me}
            />
          )}
          <div className={styles.toggles}>
            <Button
              variant="icon"
              aria-label="Micro"
              tooltip={micOn ? "Tắt micro" : "Bật micro"}
              aria-pressed={micOn}
              data-tone={micOn ? undefined : "off"}
              className={styles.toggle}
              onClick={() => setMicOn((on) => !on)}
            >
              <Icon icon={micOn ? Mic : MicOff} />
            </Button>
            <Button
              variant="icon"
              aria-label="Camera"
              tooltip={cameraOn ? "Tắt camera" : "Bật camera"}
              aria-pressed={cameraOn}
              data-tone={cameraOn ? undefined : "off"}
              className={styles.toggle}
              onClick={() => setCameraOn((on) => !on)}
            >
              <Icon icon={cameraOn ? Video : VideoOff} />
            </Button>
            {phone ? null : (
              <Button
                aria-pressed={settings.backgroundBlur !== "off"}
                disabled={backgroundStop === "too_slow" || backgroundStop === "unsupported"}
                onClick={() => {
                  cameraBackgroundStop.clear();
                  patch({
                    backgroundBlur: settings.backgroundBlur === "off" ? "light" : "off",
                    backgroundImage: null,
                  });
                }}
              >
                <Icon icon={UserRound} size={16} />
                Làm mờ nền
              </Button>
            )}
          </div>
          <p className={styles.hint}>Mỗi lựa chọn ở đây chỉ áp dụng cho thiết bị này.</p>
        </div>
        <div className={styles.right}>
          <span className={styles.eyebrow}>Kiểm tra thiết bị</span>
          {name ? <h1 className={styles.title}>Sẵn sàng vào {name}?</h1> : <Skeleton />}
          {online === undefined ? null : (
            <p className={styles.online}>
              {online > 0 ? `${online} đang trong xóm` : "Chưa có ai trong xóm"}
            </p>
          )}
          <hr className={styles.rule} />
          <DevicePickers
            devices={devices}
            settings={settings}
            onChange={patch}
            blurHint="Chỉ trên thiết bị này"
          />
          <Button
            variant="primary"
            className={styles.enter}
            onClick={() => {
              const spacePath = `/s/${encodeURIComponent(spaceId)}`;
              const target = prejoinReturnPath(window.location.search, spacePath) ?? spacePath;
              markPrejoinPassed(spaceId, target);
              router.push(target);
            }}
          >
            Vào xóm
          </Button>
        </div>
      </div>
    </main>
  );
}

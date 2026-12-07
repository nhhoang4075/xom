"use client";

import { Button, Card, Icon, SegmentedControl } from "@xom/ui";
import { CameraOff, Headphones, Lock } from "lucide-react";
import { useEffect, useState } from "react";
import type { PermissionKind, PreviewProblem } from "#src/lib/device/preview-errors.ts";
import { BROWSER_HINTS, type BrowserName, detectBrowser } from "./browser-hints.ts";
import styles from "./preview-problem-card.module.css";

const NAMES: Record<PermissionKind, string> = { camera: "Camera", microphone: "Micro" };

export function PreviewProblemCard({
  kind,
  problem,
  onRetry,
}: {
  kind: PermissionKind;
  problem: PreviewProblem;
  onRetry: () => void;
}) {
  const [browser, setBrowser] = useState<BrowserName>("chrome");
  useEffect(() => setBrowser(detectBrowser(navigator.userAgent)), []);
  const device = NAMES[kind];
  const needsHelp = problem === "prompt" || problem === "blocked";

  const content = {
    prompt: {
      icon: CameraOff,
      title: "Xóm cần quyền dùng camera và micro",
      text: "Bấm Cho phép khi trình duyệt hỏi. Nếu không thấy hộp thoại, mở cài đặt trang theo trình duyệt của bạn.",
      action: "Cấp quyền",
    },
    blocked: {
      icon: Lock,
      title: "Trình duyệt đang chặn camera và micro",
      text: "Bạn cần bỏ chặn trong cài đặt trang web, sau đó tải lại trang.",
      action: "Thử lại",
    },
    missing: {
      icon: Headphones,
      title: "Không tìm thấy camera hay micro",
      text: "Bạn vẫn vào xóm được để chat và nghe mọi người.",
      action: "Dò lại thiết bị",
    },
    busy: {
      icon: CameraOff,
      title: `${device} đang được ứng dụng khác dùng`,
      text: "Đóng ứng dụng đó rồi thử lại.",
      action: "Thử lại",
    },
  }[problem];

  return (
    <Card as="section" className={styles.card} aria-label="Vấn đề thiết bị" role="alert">
      <span className={styles.icon}>
        <Icon icon={content.icon} />
      </span>
      <h2 className={styles.title}>{content.title}</h2>
      <p className={styles.text}>{content.text}</p>
      {needsHelp ? (
        <>
          <SegmentedControl
            label="Trình duyệt"
            value={browser}
            onValueChange={setBrowser}
            options={[
              { value: "chrome", label: "Chrome" },
              { value: "edge", label: "Edge" },
              { value: "firefox", label: "Firefox" },
              { value: "safari", label: "Safari" },
            ]}
          />
          <p className={styles.hint}>{BROWSER_HINTS[browser]}</p>
        </>
      ) : null}
      <div>
        <Button variant={problem === "missing" ? "secondary" : "accent"} onClick={onRetry}>
          {content.action}
        </Button>
      </div>
    </Card>
  );
}

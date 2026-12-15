"use client";

import type { RadioDiscTrack, RadioPlaylist, RadioTrack } from "@xom/protocol";
import { Button, Checkbox, Dialog, Field, Icon } from "@xom/ui";
import { Music2 } from "lucide-react";
import { type FormEvent, useCallback, useEffect, useId, useRef, useState } from "react";
import { useDelayedLoading } from "#src/hooks/use-delayed-loading.ts";
import { ApiError } from "#src/lib/api/client.ts";
import { api } from "#src/lib/api/endpoints.ts";
import { RadioDiscShop } from "./hud/radio-disc-shop.tsx";
import styles from "./radio-playlist-dialogs.module.css";

type UploadMimeType = "audio/mpeg" | "audio/mp4";

type AddTrackErrors = {
  file?: string;
  title?: string;
  rights?: string;
  form?: string;
};

type MetadataState = "empty" | "loading" | "ready" | "out-of-range" | "unreadable" | "invalid";

export function radioPlaylistError(error: unknown, fallback: string) {
  const message = error instanceof ApiError || error instanceof Error ? error.message : "";
  return /[\u00c0-\u024f\u1e00-\u1eff]/u.test(message) ? message : fallback;
}

function uploadMimeType(file: File): UploadMimeType | null {
  const extension = file.name.split(".").at(-1)?.toLowerCase();
  if (extension === "mp3" && (!file.type || file.type === "audio/mpeg")) return "audio/mpeg";
  if (extension === "m4a" && (!file.type || file.type === "audio/mp4" || file.type === "audio/x-m4a"))
    return "audio/mp4";
  return null;
}

function formatDuration(durationMs: number | null) {
  if (durationMs === null || !Number.isFinite(durationMs) || durationMs < 0) return "--:--";
  const seconds = Math.floor(durationMs / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

function formatFileSize(size: number) {
  return size < 1024 * 1024
    ? `${Math.max(1, Math.round(size / 1024))} KB`
    : `${(size / (1024 * 1024)).toFixed(1).replace(".", ",")} MB`;
}

function titleFromFilename(filename: string) {
  return Array.from(filename.replace(/\.[^.]+$/, "").trim())
    .slice(0, 80)
    .join("");
}

function AddTrackDialog({
  spaceId,
  open,
  onOpenChange,
  onComplete,
}: {
  spaceId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onComplete: () => void;
}) {
  const formId = useId();
  const fileInput = useRef<HTMLInputElement>(null);
  const titleInput = useRef<HTMLInputElement>(null);
  const previewAudio = useRef<HTMLAudioElement | null>(null);
  const previewUrl = useRef<string | null>(null);
  const generation = useRef(0);
  const working = useRef(false);
  const [title, setTitle] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [rightsConfirmed, setRightsConfirmed] = useState(false);
  const [durationMs, setDurationMs] = useState<number | null>(null);
  const [metadataState, setMetadataState] = useState<MetadataState>("empty");
  const [errors, setErrors] = useState<AddTrackErrors>({});
  const [busy, setBusy] = useState(false);
  const showLoading = useDelayedLoading(busy);
  const [draggingFile, setDraggingFile] = useState(false);

  const clearPreview = useCallback(() => {
    generation.current += 1;
    previewAudio.current?.pause();
    previewAudio.current?.removeAttribute("src");
    previewAudio.current?.load();
    previewAudio.current = null;
    if (previewUrl.current) URL.revokeObjectURL(previewUrl.current);
    previewUrl.current = null;
  }, []);

  function resetForm() {
    clearPreview();
    setTitle("");
    setFile(null);
    setRightsConfirmed(false);
    setDurationMs(null);
    setMetadataState("empty");
    setErrors({});
    setDraggingFile(false);
    if (fileInput.current) fileInput.current.value = "";
  }

  useEffect(() => clearPreview, [clearPreview]);

  function changeOpen(nextOpen: boolean) {
    if (working.current) return;
    if (!nextOpen) resetForm();
    onOpenChange(nextOpen);
  }

  function selectFile(nextFile: File | null) {
    clearPreview();
    setErrors({});
    setFile(nextFile);
    setRightsConfirmed(false);
    setDurationMs(null);
    setMetadataState(nextFile ? "loading" : "empty");
    setTitle(nextFile ? titleFromFilename(nextFile.name) : "");
    if (!nextFile) return;

    if (!uploadMimeType(nextFile)) {
      setMetadataState("invalid");
      setErrors({ file: "Chỉ nhận tệp MP3 hoặc M4A." });
      return;
    }
    if (nextFile.size < 1) {
      setMetadataState("invalid");
      setErrors({ file: "Tệp không có dữ liệu." });
      return;
    }
    if (nextFile.size > 15 * 1024 * 1024) {
      setMetadataState("invalid");
      setErrors({ file: "Tệp không được lớn hơn 15 MB." });
      return;
    }

    const requestGeneration = generation.current;
    const url = URL.createObjectURL(nextFile);
    const audio = new Audio();
    previewUrl.current = url;
    previewAudio.current = audio;
    audio.preload = "metadata";
    audio.addEventListener(
      "loadedmetadata",
      () => {
        if (requestGeneration !== generation.current) return;
        if (!Number.isFinite(audio.duration)) {
          setMetadataState("unreadable");
          return;
        }
        const measuredDurationMs = Math.round(audio.duration * 1000);
        if (measuredDurationMs < 10_000 || measuredDurationMs > 900_000) {
          setMetadataState("out-of-range");
          return;
        }
        setDurationMs(measuredDurationMs);
        setMetadataState("ready");
      },
      { once: true },
    );
    audio.addEventListener(
      "error",
      () => {
        if (requestGeneration === generation.current) setMetadataState("unreadable");
      },
      { once: true },
    );
    audio.src = url;
    audio.load();
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (working.current) return;
    const mimeType = file ? uploadMimeType(file) : null;
    const normalizedTitle = title.trim();
    const titleLength = Array.from(normalizedTitle).length;
    const nextErrors: AddTrackErrors = {};

    if (!file) nextErrors.file = "Chọn một tệp MP3 hoặc M4A.";
    else if (!mimeType) nextErrors.file = "Chỉ nhận tệp MP3 hoặc M4A.";
    else if (file.size < 1) nextErrors.file = "Tệp không có dữ liệu.";
    else if (file.size > 15 * 1024 * 1024) nextErrors.file = "Tệp không được lớn hơn 15 MB.";
    else if (metadataState === "loading")
      nextErrors.form = "Đang đọc thời lượng tệp trên thiết bị. Vui lòng đợi một chút.";
    else if (metadataState === "out-of-range") nextErrors.file = "Thời lượng cần từ 10 giây đến 15 phút.";
    else if (metadataState !== "ready" || durationMs === null)
      nextErrors.file = "Không thể đọc thời lượng của tệp này trên thiết bị.";
    if (titleLength < 1 || titleLength > 80) nextErrors.title = "Tên bài nhạc cần có từ 1 đến 80 ký tự.";
    if (!rightsConfirmed) nextErrors.rights = "Hãy xác nhận bạn có quyền sử dụng bài nhạc này.";
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      if (nextErrors.file) fileInput.current?.focus();
      else if (nextErrors.title) titleInput.current?.focus();
      return;
    }
    if (!file || !mimeType) return;

    working.current = true;
    setBusy(true);
    setErrors({});
    try {
      const upload = await api.createRadioTrack(spaceId, {
        title: normalizedTitle,
        mimeType,
        sizeBytes: file.size,
      });
      const response = await fetch(upload.uploadUrl, {
        method: "PUT",
        body: file,
        headers: upload.uploadHeaders,
      });
      if (!response.ok) throw new Error("upload_failed");
      await api.completeRadioTrack(upload.trackId);
      onComplete();
      resetForm();
      onOpenChange(false);
    } catch (error) {
      setErrors({ form: radioPlaylistError(error, "Không thêm được bài nhạc. Hãy thử lại.") });
    } finally {
      working.current = false;
      setBusy(false);
    }
  }

  const characterCount = Array.from(title).length;
  const fileDetail = errors.file
    ? errors.file
    : metadataState === "loading"
      ? "Đang đọc thời lượng trên thiết bị…"
      : metadataState === "ready"
        ? formatDuration(durationMs)
        : metadataState === "out-of-range"
          ? "Thời lượng cần từ 10 giây đến 15 phút."
          : metadataState === "unreadable"
            ? "Không thể đọc thời lượng của tệp này trên thiết bị."
            : "Đang chuẩn bị xem trước…";

  return (
    <Dialog
      open={open}
      onOpenChange={changeOpen}
      title="Thêm bài"
      closeLabel="Đóng"
      size="md"
      actions={
        <>
          <Button disabled={showLoading} aria-disabled={busy} onClick={() => changeOpen(false)}>
            Huỷ
          </Button>
          <Button
            variant="primary"
            type="submit"
            form={formId}
            aria-disabled={busy}
            loading={showLoading}
            loadingLabel="Đang tải bài nhạc…"
          >
            Thêm bài
          </Button>
        </>
      }
    >
      <form id={formId} className={styles.addForm} onSubmit={(event) => void submit(event)}>
        <label
          className={`${styles.dropZone} ${draggingFile ? styles.dropZoneActive : ""}`}
          onDragOver={(event) => {
            event.preventDefault();
            setDraggingFile(true);
          }}
          onDragLeave={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDraggingFile(false);
          }}
          onDrop={(event) => {
            event.preventDefault();
            setDraggingFile(false);
            selectFile(event.dataTransfer.files[0] ?? null);
          }}
        >
          <input
            ref={fileInput}
            className={styles.fileInput}
            type="file"
            accept="audio/mpeg,.mp3,audio/mp4,.m4a"
            aria-label="Chọn tệp MP3 hoặc M4A"
            aria-describedby="radio-file-hint radio-file-error"
            onChange={(event) => {
              selectFile(event.currentTarget.files?.[0] ?? null);
              event.currentTarget.value = "";
            }}
          />
          <span className={styles.dropIcon} aria-hidden="true">
            <Icon icon={Music2} size={20} />
          </span>
          <span className={styles.dropCopy}>
            <span id="radio-file-hint">MP3, M4A · Tối đa 15 MB</span>
            <span>10 giây – 15 phút</span>
          </span>
          <span className={styles.dropAction}>Chọn tệp</span>
        </label>
        <p className={styles.fileError} id="radio-file-error" aria-live="polite">
          {errors.file}
        </p>
        {file ? (
          <div className={styles.fileSummary}>
            <span className={styles.fileName} title={file.name}>
              {file.name}
            </span>
            <span className={styles.fileDetail}>
              {formatFileSize(file.size)} · {fileDetail}
            </span>
          </div>
        ) : null}
        <div className={styles.titleField}>
          <Field
            ref={titleInput}
            label="Tên bài nhạc"
            hideLabel
            type="text"
            value={title}
            placeholder="Tên bài nhạc"
            autoComplete="off"
            error={errors.title}
            onChange={(event) => {
              setTitle(event.currentTarget.value);
              setErrors((current) => ({ ...current, title: undefined, form: undefined }));
            }}
          />
          {characterCount >= 60 ? (
            <span className={styles.characterCount} aria-hidden="true">
              {characterCount}/80
            </span>
          ) : null}
        </div>
        <Checkbox
          label="Tôi có quyền sử dụng bài này."
          checked={rightsConfirmed}
          error={errors.rights}
          onChange={(event) => {
            setRightsConfirmed(event.currentTarget.checked);
            setErrors((current) => ({ ...current, rights: undefined, form: undefined }));
          }}
        />
        {errors.form ? (
          <p className={styles.formError} role="alert" aria-live="assertive">
            {errors.form}
          </p>
        ) : null}
      </form>
    </Dialog>
  );
}

export function RadioAddTrackDialog(props: {
  spaceId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onComplete: () => void;
}) {
  return <AddTrackDialog {...props} />;
}

export function RadioDeleteTrackDialog({
  track,
  open,
  onOpenChange,
  onDeleted,
}: {
  track: RadioTrack | RadioDiscTrack | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDeleted: () => void;
}) {
  const working = useRef(false);
  const [busy, setBusy] = useState(false);
  const showLoading = useDelayedLoading(busy);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) setError("");
  }, [open]);

  async function removeTrack() {
    if (!track || working.current) return;
    working.current = true;
    setBusy(true);
    setError("");
    try {
      await api.deleteRadioTrack(track.trackId);
      onDeleted();
      onOpenChange(false);
    } catch (cause) {
      setError(
        radioPlaylistError(
          cause,
          track.kind === "disc" ? "Không gỡ được đĩa. Hãy thử lại." : "Không xoá được bài nhạc. Hãy thử lại.",
        ),
      );
    } finally {
      working.current = false;
      setBusy(false);
    }
  }

  function changeOpen(nextOpen: boolean) {
    if (working.current) return;
    onOpenChange(nextOpen);
  }

  const isDisc = track?.kind === "disc";
  const description = isDisc
    ? `Xóm vẫn sở hữu “${track.title}”.`
    : track
      ? `${track.title} sẽ bị xoá khỏi danh sách phát.`
      : "";

  return (
    <Dialog
      open={open && track !== null}
      onOpenChange={changeOpen}
      title={isDisc ? "Gỡ đĩa khỏi Radio?" : "Xoá bài nhạc?"}
      description={description}
      closeLabel="Đóng"
      size="md"
      actions={
        <>
          <Button disabled={showLoading} aria-disabled={busy} onClick={() => changeOpen(false)}>
            Giữ lại
          </Button>
          <Button
            variant="danger"
            aria-disabled={busy}
            loading={showLoading}
            loadingLabel={isDisc ? "Đang gỡ đĩa…" : "Đang xoá bài nhạc…"}
            onClick={() => void removeTrack()}
          >
            {isDisc ? "Gỡ đĩa" : "Xoá bài"}
          </Button>
        </>
      }
    >
      {error ? (
        <p className={styles.formError} role="alert" aria-live="assertive">
          {error}
        </p>
      ) : null}
    </Dialog>
  );
}

export function RadioDiscDialog({
  onPlaylistChange,
  spaceId,
  open,
  onOpenChange,
}: {
  spaceId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onPlaylistChange: (playlist: RadioPlaylist) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="Đĩa nhạc" closeLabel="Đóng cửa hàng" size="md">
      <RadioDiscShop spaceId={spaceId} onPlaylistChange={onPlaylistChange} embedded />
    </Dialog>
  );
}

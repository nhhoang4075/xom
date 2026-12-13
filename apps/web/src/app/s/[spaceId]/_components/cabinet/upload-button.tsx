"use client";

import type { FileDto } from "@xom/protocol";
import { FILE_CONTENT_TYPES } from "@xom/protocol";
import { Button, Icon } from "@xom/ui";
import { Upload, X } from "lucide-react";
import { type ChangeEvent, useRef } from "react";
import { type FileUploadController, useFileUpload } from "#src/hooks/use-file-upload.ts";
import styles from "./upload-button.module.css";

export function UploadButton({
  spaceId,
  onUploaded,
  upload,
}: {
  spaceId: string;
  onUploaded: (file: FileDto) => void;
  upload?: FileUploadController;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const localUpload = useFileUpload(spaceId, onUploaded);
  const { uploads, isCreating, totalProgress, addFiles, cancelUpload, retryUpload } = upload ?? localUpload;

  function chooseFiles() {
    inputRef.current?.click();
  }

  function selectFiles(event: ChangeEvent<HTMLInputElement>) {
    addFiles(Array.from(event.currentTarget.files ?? []));
    event.currentTarget.value = "";
  }

  return (
    <div className={styles.container}>
      <Button variant="primary" onClick={chooseFiles} disabled={isCreating}>
        <Icon icon={Upload} size={16} />
        <span>Tải lên</span>
      </Button>
      <input
        ref={inputRef}
        className={styles.input}
        type="file"
        multiple
        accept={FILE_CONTENT_TYPES.join(",")}
        onChange={selectFiles}
        tabIndex={-1}
        aria-hidden="true"
      />
      {uploads.length > 0 ? (
        <section className={styles.queue} aria-label="Tiến độ tải lên">
          {uploads.length > 1 ? (
            <progress
              className={styles.totalProgress}
              max={100}
              value={totalProgress}
              aria-label="Tiến độ tải lên tổng thể"
            />
          ) : null}
          <ul className={styles.list}>
            {uploads.map((upload) => {
              const active =
                upload.status === "queued" || upload.status === "creating" || upload.status === "uploading";
              const status =
                upload.status === "queued"
                  ? "Đang chờ tải lên"
                  : upload.status === "creating"
                    ? "Đang tạo yêu cầu tải lên"
                    : upload.status === "uploading"
                      ? `Đang tải lên · ${upload.progressPercent}%`
                      : upload.status === "completing"
                        ? "Đang hoàn tất"
                        : upload.status === "complete"
                          ? "Đã tải lên"
                          : upload.status === "cancelled"
                            ? "Đã hủy"
                            : null;

              return (
                <li className={styles.item} key={upload.id}>
                  <div className={styles.itemHeader}>
                    <span className={styles.name} title={upload.name}>
                      {upload.name}
                    </span>
                    <span className={styles.percentage}>{upload.progressPercent}%</span>
                  </div>
                  <progress
                    className={styles.progress}
                    max={100}
                    value={upload.progressPercent}
                    aria-label={`Tiến độ tải lên ${upload.name}`}
                  />
                  <div className={styles.itemFooter}>
                    {upload.error ? (
                      <span className={styles.error} role="alert">
                        {upload.error}
                      </span>
                    ) : (
                      <span className={styles.status}>{status}</span>
                    )}
                    <span className={styles.actions}>
                      {upload.retryable ? (
                        <Button variant="ghost" size="sm" onClick={() => retryUpload(upload.id)}>
                          Thử lại
                        </Button>
                      ) : null}
                      {active || upload.status === "error" ? (
                        <Button
                          variant="icon"
                          size="sm"
                          shape="pill"
                          aria-label={`Hủy tải lên ${upload.name}`}
                          onClick={() => cancelUpload(upload.id)}
                        >
                          <Icon icon={X} size={16} />
                        </Button>
                      ) : null}
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

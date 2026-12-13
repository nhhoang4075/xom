"use client";

import type { FileDto } from "@xom/protocol";
import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError } from "#src/lib/api/client.ts";
import { api } from "#src/lib/api/endpoints.ts";
import { UploadStageError, uploadFailureMessage } from "#src/lib/files/upload-failure.ts";
import {
  aggregateUploadProgress,
  FILE_SIZE_ERROR,
  FILE_TYPE_ERROR,
  type FileContentType,
  uploadProgressPercent,
  validateUpload,
} from "#src/lib/files/validate-upload.ts";

const MAX_CONCURRENT_UPLOADS = 3;
const MAPPED_STATUSES = new Set([403, 409, 413, 415, 429]);
const UPLOAD_FAILURE = "Tải lên không thành công. Thử lại";

export type FileUploadStatus =
  | "queued"
  | "creating"
  | "uploading"
  | "completing"
  | "complete"
  | "error"
  | "cancelled";

export type FileUpload = {
  id: string;
  name: string;
  sizeBytes: number;
  progressPercent: number;
  status: FileUploadStatus;
  error: string | null;
  retryable: boolean;
};

type UploadJob = {
  file: File;
  contentType: FileContentType | null;
  cancelled: boolean;
  xhr: XMLHttpRequest | null;
};

type QueuedUpload = { id: string; job: UploadJob };
type UploadCallback = (file: FileDto) => void;

function uploadError(reason: unknown): { message: string; retryable: boolean } {
  if (reason instanceof ApiError) {
    const error = reason;
    if (error.status === 413 && error.code === "file_too_large") {
      return { message: FILE_SIZE_ERROR, retryable: false };
    }
    if (error.status === 415 && error.code === "file_type_not_allowed") {
      return { message: FILE_TYPE_ERROR, retryable: false };
    }
    if (error.status === 409 && error.code === "quota_exceeded") {
      return { message: "Tủ tài liệu đã đầy", retryable: false };
    }
    if (error.status === 429) {
      return { message: "Bạn tải lên quá nhiều tệp. Thử lại sau", retryable: false };
    }
    if (error.status === 403) {
      return { message: "Bạn không có quyền tải lên", retryable: false };
    }
    return { message: UPLOAD_FAILURE, retryable: true };
  }

  if (reason instanceof UploadStageError) {
    return { message: uploadFailureMessage(reason.stage, reason.status), retryable: true };
  }

  return { message: UPLOAD_FAILURE, retryable: true };
}

function putFile(
  job: UploadJob,
  ticket: { uploadUrl: string; uploadHeaders: Record<string, string>; expiresAt: string },
  onProgress: (loadedBytes: number, totalBytes: number) => void,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    job.xhr = xhr;
    const expiresAt = Date.parse(ticket.expiresAt);
    const remainingMs = expiresAt - Date.now();

    if (Number.isFinite(expiresAt) && remainingMs <= 0) {
      job.xhr = null;
      reject(new Error("upload_ticket_expired"));
      return;
    }

    xhr.open("PUT", ticket.uploadUrl);
    for (const [name, value] of Object.entries(ticket.uploadHeaders)) xhr.setRequestHeader(name, value);
    if (Number.isFinite(remainingMs)) xhr.timeout = Math.max(1, remainingMs);
    xhr.upload.addEventListener("progress", (event) => {
      onProgress(event.loaded, event.lengthComputable ? event.total : job.file.size);
    });
    xhr.addEventListener("load", () => {
      job.xhr = null;
      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress(job.file.size, job.file.size);
        resolve();
      } else {
        reject(new UploadStageError("put", xhr.status));
      }
    });
    xhr.addEventListener("error", () => {
      job.xhr = null;
      reject(new UploadStageError("put", 0));
    });
    xhr.addEventListener("timeout", () => {
      job.xhr = null;
      reject(new Error("upload_ticket_expired"));
    });
    xhr.addEventListener("abort", () => {
      job.xhr = null;
      reject(new Error("upload_aborted"));
    });
    xhr.send(job.file);
  });
}

export function useFileUpload(spaceId: string, onUploaded?: UploadCallback) {
  const [uploads, setUploads] = useState<FileUpload[]>([]);
  const [creatingCount, setCreatingCount] = useState(0);
  const jobsRef = useRef(new Map<string, UploadJob>());
  const queueRef = useRef<QueuedUpload[]>([]);
  const runningCountRef = useRef(0);
  const processQueueRef = useRef<() => void>(() => {});
  const uploadsRef = useRef(uploads);
  const onUploadedRef = useRef(onUploaded);
  uploadsRef.current = uploads;
  onUploadedRef.current = onUploaded;

  const updateUpload = useCallback((id: string, patch: Partial<FileUpload>) => {
    setUploads((current) => {
      const next = current.map((upload) => (upload.id === id ? { ...upload, ...patch } : upload));
      uploadsRef.current = next;
      return next;
    });
  }, []);

  const runUpload = useCallback(
    async (id: string, job: UploadJob) => {
      if (!job.contentType || job.cancelled) return;

      updateUpload(id, { status: "creating", error: null, retryable: false });
      setCreatingCount((count) => count + 1);
      let completedFile: FileDto | null = null;

      try {
        let ticket: Awaited<ReturnType<typeof api.createFile>>;
        try {
          ticket = await api.createFile(spaceId, {
            name: job.file.name,
            contentType: job.contentType,
            sizeBytes: job.file.size,
            zoneId: null,
            folder: null,
            source: "upload",
          });
        } finally {
          setCreatingCount((count) => Math.max(0, count - 1));
        }

        if (job.cancelled) return;
        updateUpload(id, { status: "uploading" });
        await putFile(job, ticket, (loadedBytes, totalBytes) => {
          if (job.cancelled) return;
          updateUpload(id, { progressPercent: uploadProgressPercent(loadedBytes, totalBytes) });
        });
        if (job.cancelled) return;
        updateUpload(id, { status: "completing", progressPercent: 100 });
        try {
          completedFile = await api.completeFile(ticket.fileId);
        } catch (reason) {
          if (reason instanceof ApiError && !MAPPED_STATUSES.has(reason.status))
            throw new UploadStageError("complete", reason.status);
          throw reason;
        }
      } catch (reason) {
        if (job.cancelled) return;
        const failure = uploadError(reason);
        updateUpload(id, {
          status: "error",
          error: failure.message,
          retryable: failure.retryable,
        });
        return;
      }

      if (job.cancelled || !completedFile) return;
      updateUpload(id, { status: "complete", progressPercent: 100, error: null, retryable: false });
      onUploadedRef.current?.(completedFile);
    },
    [spaceId, updateUpload],
  );

  const processQueue = useCallback(() => {
    while (runningCountRef.current < MAX_CONCURRENT_UPLOADS && queueRef.current.length > 0) {
      const next = queueRef.current.shift();
      if (!next || next.job.cancelled || jobsRef.current.get(next.id) !== next.job) continue;

      runningCountRef.current += 1;
      void runUpload(next.id, next.job)
        .catch(() => undefined)
        .finally(() => {
          runningCountRef.current = Math.max(0, runningCountRef.current - 1);
          processQueueRef.current();
        });
    }
  }, [runUpload]);
  processQueueRef.current = processQueue;

  const addFiles = useCallback((files: File[]) => {
    const added: FileUpload[] = [];

    for (const file of files) {
      const id = crypto.randomUUID();
      const validation = validateUpload({
        name: file.name,
        contentType: file.type,
        sizeBytes: file.size,
      });
      const job: UploadJob = {
        file,
        contentType: validation.valid ? validation.contentType : null,
        cancelled: false,
        xhr: null,
      };

      jobsRef.current.set(id, job);
      added.push({
        id,
        name: file.name,
        sizeBytes: file.size,
        progressPercent: 0,
        status: validation.valid ? "queued" : "error",
        error: validation.valid ? null : validation.error,
        retryable: false,
      });

      if (validation.valid) queueRef.current.push({ id, job });
    }

    if (added.length > 0) {
      setUploads((current) => {
        const next = [...current, ...added];
        uploadsRef.current = next;
        return next;
      });
      processQueueRef.current();
    }
  }, []);

  const cancelUpload = useCallback(
    (id: string) => {
      const upload = uploadsRef.current.find((item) => item.id === id);
      if (
        !upload ||
        upload.status === "complete" ||
        upload.status === "completing" ||
        upload.status === "cancelled"
      )
        return;

      const job = jobsRef.current.get(id);
      if (job) {
        job.cancelled = true;
        job.xhr?.abort();
      }
      updateUpload(id, { status: "cancelled", error: null, retryable: false });
    },
    [updateUpload],
  );

  const retryUpload = useCallback(
    (id: string) => {
      const upload = uploadsRef.current.find((item) => item.id === id);
      const previousJob = jobsRef.current.get(id);
      if (!upload?.retryable || !previousJob?.contentType) return;

      const job: UploadJob = {
        file: previousJob.file,
        contentType: previousJob.contentType,
        cancelled: false,
        xhr: null,
      };
      jobsRef.current.set(id, job);
      queueRef.current.push({ id, job });
      updateUpload(id, { status: "queued", progressPercent: 0, error: null, retryable: false });
      processQueueRef.current();
    },
    [updateUpload],
  );

  useEffect(
    () => () => {
      for (const job of jobsRef.current.values()) {
        job.cancelled = true;
        job.xhr?.abort();
      }
    },
    [],
  );

  const totalProgress = aggregateUploadProgress(
    uploads
      .filter((upload) => upload.status !== "cancelled")
      .map((upload) => ({ sizeBytes: upload.sizeBytes, progressPercent: upload.progressPercent })),
  );

  return {
    uploads,
    isCreating: creatingCount > 0,
    totalProgress,
    addFiles,
    cancelUpload,
    retryUpload,
  };
}

export type FileUploadController = ReturnType<typeof useFileUpload>;

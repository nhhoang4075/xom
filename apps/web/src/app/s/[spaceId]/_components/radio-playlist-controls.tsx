"use client";

import type { RadioPlaylist, RadioTrack } from "@xom/protocol";
import { type SubmitEvent, useRef, useState } from "react";
import { api } from "#src/lib/api/endpoints.ts";
import styles from "./coffee-radio.module.css";

const TYPE = { mp3: "audio/mpeg", m4a: "audio/mp4" } as const;
function uploadMime(file: File) {
  const extension = file.name.split(".").at(-1)?.toLowerCase();
  return extension === "mp3" || extension === "m4a" ? TYPE[extension] : null;
}

export function RadioPlaylistControls({
  spaceId,
  playlist,
  onChange,
  onClose,
}: {
  spaceId: string;
  playlist: RadioPlaylist | null;
  onChange: () => void;
  onClose: () => void;
}) {
  const [title, setTitle] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [rights, setRights] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [remove, setRemove] = useState<RadioTrack | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const working = useRef(false);
  const dragging = useRef<string | null>(null);
  const tracks = playlist?.items.filter((item) => item.kind === "uploaded") ?? [];

  async function run(action: () => Promise<void>) {
    if (working.current) return;
    working.current = true;
    setBusy(true);
    setNotice("");
    try {
      await action();
      onChange();
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Không lưu được thay đổi.");
      onChange();
    } finally {
      working.current = false;
      setBusy(false);
    }
  }

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const mimeType = file && uploadMime(file);
    const name = title.trim();
    if (!file || !mimeType || file.size > 15 * 1024 * 1024 || !file.size || !rights || !name) {
      setNotice("Chọn MP3 hoặc M4A không quá 15 MB, nhập tên và xác nhận quyền sử dụng.");
      return;
    }
    void run(async () => {
      const t = await api.createRadioTrack(spaceId, { title: name, mimeType, sizeBytes: file.size });
      const response = await fetch(t.uploadUrl, { method: "PUT", body: file, headers: t.uploadHeaders });
      if (!response.ok) throw new Error("Không tải được bài nhạc. Hãy thử lại.");
      await api.completeRadioTrack(t.trackId);
      setTitle("");
      setFile(null);
      setRights(false);
      if (fileInput.current) fileInput.current.value = "";
      setNotice("Đã thêm bài nhạc.");
    });
  }

  function move(trackId: string, index: number) {
    const from = tracks.findIndex((track) => track.trackId === trackId);
    if (from < 0 || from === index || index < 0 || index >= tracks.length) return;
    const order = tracks.map((track) => track.trackId);
    order.splice(from, 1);
    order.splice(index, 0, trackId);
    void run(async () => {
      await api.orderRadioTracks(spaceId, order);
    });
  }

  return (
    <section className={styles.manager} aria-label="Danh sách phát radio">
      <header>
        <strong>Danh sách phát radio</strong>
        <button type="button" onClick={onClose}>
          Đóng
        </button>
      </header>
      <ol>
        <li>
          {playlist?.items[0]?.title ?? "Chill Lofi"} <small>(mặc định)</small>
        </li>
        {tracks.map((track, index) => (
          <li
            key={track.trackId}
            draggable={!busy}
            onDragStart={(event) => {
              dragging.current = track.trackId;
              event.dataTransfer.effectAllowed = "move";
            }}
            onDragEnd={() => {
              dragging.current = null;
            }}
            onDragOver={(event) => {
              if (dragging.current) event.preventDefault();
            }}
            onDrop={(event) => {
              event.preventDefault();
              if (dragging.current) move(dragging.current, index);
              dragging.current = null;
            }}
          >
            <span>{track.title}</span>
            <button
              type="button"
              disabled={busy || index === 0}
              onClick={() => move(track.trackId, index - 1)}
              aria-label={`Đưa ${track.title} lên`}
            >
              ↑
            </button>
            <button
              type="button"
              disabled={busy || index === tracks.length - 1}
              onClick={() => move(track.trackId, index + 1)}
              aria-label={`Đưa ${track.title} xuống`}
            >
              ↓
            </button>
            <button type="button" disabled={busy} onClick={() => setRemove(track)}>
              Xoá
            </button>
          </li>
        ))}
      </ol>
      {remove ? (
        <fieldset>
          <legend>Xoá “{remove.title}”?</legend>
          <button type="button" disabled={busy} onClick={() => setRemove(null)}>
            Hủy
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              void run(async () => {
                await api.deleteRadioTrack(remove.trackId);
                setRemove(null);
              })
            }
          >
            Xác nhận xoá
          </button>
        </fieldset>
      ) : null}
      <form onSubmit={submit}>
        <label>
          Tên bài
          <input
            value={title}
            maxLength={80}
            required
            onChange={(event) => setTitle(event.currentTarget.value)}
          />
        </label>
        <label>
          File nhạc
          <input
            ref={fileInput}
            type="file"
            accept=".mp3,.m4a,audio/mpeg,audio/mp4"
            required
            onChange={(event) => {
              const next = event.currentTarget.files?.[0] ?? null;
              setFile(next);
              if (next && !title) setTitle(next.name.replace(/\.[^.]+$/, "").slice(0, 80));
            }}
          />
        </label>
        <label>
          <input
            type="checkbox"
            checked={rights}
            required
            onChange={(event) => setRights(event.currentTarget.checked)}
          />{" "}
          Tôi có quyền sử dụng bài này.
        </label>
        <button type="submit" disabled={busy || tracks.length >= 20}>
          {busy ? "Đang lưu…" : "Thêm bài"}
        </button>
      </form>
      {notice ? <p role="status">{notice}</p> : null}
    </section>
  );
}

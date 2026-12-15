"use client";

import type { CreateMeetupRequest, Meetup, Zone } from "@xom/protocol";
import { Button, Card } from "@xom/ui";
import { type FormEvent, useRef, useState } from "react";
import styles from "#src/app/s/[spaceId]/meetups/page.module.css";
import { api } from "#src/lib/api/endpoints.ts";

type MeetupKind = Meetup["kind"];

const KINDS: { value: MeetupKind; label: string }[] = [
  { value: "meeting", label: "Họp" },
  { value: "work", label: "Làm việc" },
  { value: "fun", label: "Giải trí" },
  { value: "other", label: "Khác" },
];

function toLocalInput(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function MeetupForm({
  spaceId,
  zones,
  onCreated,
  onCancel,
}: {
  spaceId: string;
  zones: Zone[];
  onCreated: (meetup: Meetup) => void;
  onCancel: () => void;
}) {
  const defaultStart = new Date(Date.now() + 30 * 60_000);
  const defaultEnd = new Date(defaultStart.getTime() + 60 * 60_000);

  const [title, setTitle] = useState("");
  const [kind, setKind] = useState<MeetupKind>("meeting");
  const [startsAt, setStartsAt] = useState(() => toLocalInput(defaultStart));
  const [endsAt, setEndsAt] = useState(() => toLocalInput(defaultEnd));
  const [zoneId, setZoneId] = useState<string>(zones[0]?.zoneId ?? "");
  const [reserveZone, setReserveZone] = useState(false);
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const createAttempt = useRef<{ body: string; idempotencyKey: string } | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const payload: CreateMeetupRequest = {
        title: title.trim(),
        description: description.trim(),
        kind,
        visibility: "members",
        zoneId: zoneId || null,
        reserveZone: Boolean(zoneId && reserveZone),
        startsAt: new Date(startsAt).toISOString(),
        endsAt: new Date(endsAt).toISOString(),
      };
      const serializedBody = JSON.stringify(payload);
      if (createAttempt.current?.body !== serializedBody) {
        createAttempt.current = { body: serializedBody, idempotencyKey: crypto.randomUUID() };
      }
      const created = await api.createMeetup(spaceId, payload, createAttempt.current.idempotencyKey);
      createAttempt.current = null;
      onCreated(created);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không tạo được sự kiện.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <form className={styles.form} onSubmit={(e) => void handleSubmit(e)}>
        <label className={styles.field}>
          <span>Tên sự kiện</span>
          <input
            className={styles.input}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={120}
            required
          />
        </label>
        <div className={styles.grid2}>
          <label className={styles.field}>
            <span>Bắt đầu</span>
            <input
              type="datetime-local"
              className={styles.input}
              value={startsAt}
              onChange={(e) => setStartsAt(e.target.value)}
              required
            />
          </label>
          <label className={styles.field}>
            <span>Kết thúc</span>
            <input
              type="datetime-local"
              className={styles.input}
              value={endsAt}
              onChange={(e) => setEndsAt(e.target.value)}
              required
            />
          </label>
        </div>
        <div className={styles.grid2}>
          <label className={styles.field}>
            <span>Loại sự kiện</span>
            <select
              className={styles.input}
              value={kind}
              onChange={(e) => setKind(e.target.value as MeetupKind)}
            >
              {KINDS.map((k) => (
                <option key={k.value} value={k.value}>
                  {k.label}
                </option>
              ))}
            </select>
          </label>
          <label className={styles.field}>
            <span>Phòng tổ chức</span>
            <select className={styles.input} value={zoneId} onChange={(e) => setZoneId(e.target.value)}>
              <option value="">Không chọn phòng</option>
              {zones.map((z) => (
                <option key={z.zoneId} value={z.zoneId}>
                  {z.name}
                </option>
              ))}
            </select>
          </label>
        </div>
        {zoneId && (
          <label className={styles.checkbox}>
            <input type="checkbox" checked={reserveZone} onChange={(e) => setReserveZone(e.target.checked)} />
            <span>Giữ chỗ phòng trong thời gian sự kiện</span>
          </label>
        )}
        <label className={styles.field}>
          <span>Mô tả</span>
          <textarea
            className={styles.input}
            rows={3}
            maxLength={5000}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </label>
        {error && <p className={styles.error}>{error}</p>}
        <div className={styles.rsvpRow}>
          <Button type="submit" disabled={busy}>
            {busy ? "Đang tạo…" : "Tạo sự kiện"}
          </Button>
          <Button type="button" variant="ghost" onClick={onCancel} disabled={busy}>
            Huỷ
          </Button>
        </div>
      </form>
    </Card>
  );
}

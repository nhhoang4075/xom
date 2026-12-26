"use client";

import type { CreateMeetupRequest, Meetup } from "@xom/protocol";
import { Button, Dialog, Field, SegmentedControl, Select, Switch, TextareaField } from "@xom/ui";
import { type FormEvent, useRef, useState } from "react";
import { useDelayedLoading } from "#src/hooks/use-delayed-loading.ts";
import { api } from "#src/lib/api/endpoints.ts";
import { localDateTime, type Repeat, rruleOf } from "#src/lib/calendar/week.ts";
import type { WorldModel } from "#src/lib/world/model.ts";
import styles from "./calendar-view.module.css";
import { MeetupTime } from "./meetup-time.tsx";

const NO_ZONE = "none";

function clockOf(date: Date): string {
  return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

function defaultSlot(): { start: Date; end: Date } {
  const now = new Date();
  const hour = Math.min(now.getHours() + 1, 22);
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hour);
  return { start, end: new Date(now.getFullYear(), now.getMonth(), now.getDate(), hour + 1) };
}

export function MeetupDialog({
  spaceId,
  initialDate,
  model,
  open,
  onOpenChange,
  onCreated,
}: {
  spaceId: string;
  initialDate: string;
  model: WorldModel;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: (meetup: Meetup) => void;
}) {
  const { start, end } = defaultSlot();
  const [title, setTitle] = useState("");
  const [kind, setKind] = useState<Meetup["kind"]>("meeting");
  const [date, setDate] = useState(initialDate);
  const [from, setFrom] = useState(clockOf(start));
  const [to, setTo] = useState(clockOf(end));
  const [repeat, setRepeat] = useState<Repeat>("none");
  const [selectedZone, setZoneId] = useState(NO_ZONE);
  const zoneId = model.isZoneAreaOpen(selectedZone) ? selectedZone : NO_ZONE;
  const [reserveZone, setReserveZone] = useState(false);
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);
  const createAttempt = useRef<{ body: string; idempotencyKey: string } | null>(null);
  const showLoading = useDelayedLoading(busy);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const startsAt = localDateTime(date, from);
    const endsAt = localDateTime(date, to);
    if (!title.trim()) return setError("Nhập tên sự kiện.");
    if (endsAt <= startsAt) return setError("Giờ kết thúc phải sau giờ bắt đầu.");
    setBusy(true);
    setError(null);
    const body: CreateMeetupRequest = {
      title: title.trim(),
      description: description.trim(),
      kind,
      visibility: "members",
      zoneId: zoneId === NO_ZONE ? null : zoneId,
      reserveZone: zoneId !== NO_ZONE && reserveZone,
      startsAt: startsAt.toISOString(),
      endsAt: endsAt.toISOString(),
      rrule: rruleOf(repeat),
    };
    try {
      const serializedBody = JSON.stringify(body);
      if (createAttempt.current?.body !== serializedBody) {
        createAttempt.current = { body: serializedBody, idempotencyKey: crypto.randomUUID() };
      }
      const created = await api.createMeetup(spaceId, body, createAttempt.current.idempotencyKey);
      createAttempt.current = null;
      onCreated(created);
      onOpenChange(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không tạo được sự kiện.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      title="Tạo sự kiện"
      size="wide"
      open={open}
      onOpenChange={onOpenChange}
      actions={
        <>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            Huỷ
          </Button>
          <Button
            type="submit"
            form="meetup-form"
            variant="primary"
            loading={showLoading}
            aria-disabled={busy}
          >
            Tạo
          </Button>
        </>
      }
    >
      <form id="meetup-form" className={styles.form} onSubmit={(event) => void submit(event)}>
        <Field label="Tên sự kiện" value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} />
        <SegmentedControl
          label="Loại"
          value={kind}
          onValueChange={setKind}
          options={[
            { value: "meeting", label: "Họp" },
            { value: "work", label: "Làm việc" },
            { value: "fun", label: "Giải trí" },
            { value: "other", label: "Khác" },
          ]}
        />
        <Field label="Ngày" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        <div className={styles.pair}>
          <MeetupTime label="Từ" value={from} onChange={setFrom} />
          <MeetupTime label="Đến" value={to} onChange={setTo} />
        </div>
        <Select
          label="Lặp lại"
          value={repeat}
          onValueChange={setRepeat}
          options={[
            { value: "none", label: "Không lặp" },
            { value: "daily", label: "Hằng ngày" },
            { value: "weekly", label: "Hằng tuần" },
          ]}
        />
        <Select
          label="Phòng"
          value={zoneId}
          onValueChange={setZoneId}
          options={[
            { value: NO_ZONE, label: "Không chọn phòng" },
            ...Array.from(model.zones.values(), (zone) => {
              const disabled = !model.isZoneAreaOpen(zone.zoneId);
              return { value: zone.zoneId, label: disabled ? `${zone.name} · Chưa mở` : zone.name, disabled };
            }),
          ]}
        />
        <Switch
          label="Giữ phòng cho sự kiện"
          checked={zoneId !== NO_ZONE && reserveZone}
          disabled={zoneId === NO_ZONE}
          onCheckedChange={setReserveZone}
        />
        <TextareaField
          label="Mô tả"
          maxLength={5000}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
        />
        {error ? (
          <p role="alert" className={styles.error}>
            {error}
          </p>
        ) : null}
      </form>
    </Dialog>
  );
}

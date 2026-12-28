"use client";

import { validDuration } from "@xom/core/rules";
import type { CreateMeetupRequest, Meetup } from "@xom/protocol";
import { Button, Dialog, Field, SegmentedControl, Select, Switch, TextareaField } from "@xom/ui";
import { type FormEvent, useRef, useState } from "react";
import { useDelayedLoading } from "#src/hooks/use-delayed-loading.ts";
import { api } from "#src/lib/api/endpoints.ts";
import { type MeetupEditScope, meetupChanges } from "#src/lib/calendar/meetup-changes.ts";
import { shiftedEnd, spanSummary } from "#src/lib/calendar/time-span.ts";
import { type Repeat, repeatOf, rruleOf } from "#src/lib/calendar/week.ts";
import { meetupEnd, zonedInstant, zonedParts } from "#src/lib/calendar/zoned-time.ts";
import type { WorldModel } from "#src/lib/world/model.ts";
import styles from "./calendar-view.module.css";
import { MeetupTime } from "./meetup-time.tsx";

const NO_ZONE = "none";

export type MeetupEdit = { meetup: Meetup; scope: MeetupEditScope };

function defaultSlot(timeZone: string): { from: string; to: string } {
  const hour = Math.min(Number(zonedParts(Date.now(), timeZone).time.slice(0, 2)) + 1, 22);
  const clock = (value: number) => `${String(value).padStart(2, "0")}:00`;
  return { from: clock(hour), to: clock(hour + 1) };
}

function initialForm(edit: MeetupEdit | undefined, initialDate: string, timeZone: string) {
  if (!edit) return { date: initialDate, ...defaultSlot(timeZone) };
  const start = zonedParts(Date.parse(edit.meetup.startsAt), timeZone);
  const end = zonedParts(Date.parse(edit.meetup.endsAt), timeZone);
  return { date: start.date, from: start.time, to: end.time };
}

export function MeetupDialog({
  spaceId,
  initialDate,
  timeZone,
  edit,
  model,
  open,
  onOpenChange,
  onSaved,
}: {
  spaceId: string;
  initialDate: string;
  timeZone: string;
  edit?: MeetupEdit;
  model: WorldModel;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved: (meetup: Meetup) => void;
}) {
  const meetup = edit?.meetup;
  const [initial] = useState(() => initialForm(edit, initialDate, timeZone));
  const [title, setTitle] = useState(meetup?.title ?? "");
  const [kind, setKind] = useState<Meetup["kind"]>(meetup?.kind ?? "meeting");
  const [date, setDate] = useState(initial.date);
  const [from, setFrom] = useState(initial.from);
  const [to, setTo] = useState(initial.to);
  const [repeat, setRepeat] = useState<Repeat>(repeatOf(meetup?.rrule ?? null));
  const [selectedZone, setZoneId] = useState(meetup?.zoneId ?? NO_ZONE);
  const zoneId =
    selectedZone === meetup?.zoneId || model.isZoneAreaOpen(selectedZone) ? selectedZone : NO_ZONE;
  const [reserveZone, setReserveZone] = useState(meetup?.reserveZone ?? false);
  const [createNotes, setCreateNotes] = useState(meetup?.createNotes ?? false);
  const [description, setDescription] = useState(meetup?.description ?? "");
  const [busy, setBusy] = useState(false);
  const createAttempt = useRef<{ body: string; idempotencyKey: string } | null>(null);
  const showLoading = useDelayedLoading(busy);
  const [error, setError] = useState<string | null>(null);
  const span = spanSummary(from, to);

  function changeFrom(next: string) {
    setTo(shiftedEnd(from, to, next));
    setFrom(next);
  }

  const heading = !edit
    ? "Tạo sự kiện"
    : edit.scope === "occurrence"
      ? "Sửa lần này"
      : edit.meetup.rrule === null
        ? "Sửa sự kiện"
        : "Sửa cả chuỗi";

  async function save(body: CreateMeetupRequest): Promise<Meetup | null> {
    if (edit) {
      const changes = meetupChanges(edit.meetup, body, edit.scope);
      if (!changes) return null;
      const occurrence = edit.scope === "occurrence" ? edit.meetup.occurrence : undefined;
      return api.updateMeetup(edit.meetup.meetupId, changes, occurrence);
    }
    const serializedBody = JSON.stringify(body);
    if (createAttempt.current?.body !== serializedBody) {
      createAttempt.current = { body: serializedBody, idempotencyKey: crypto.randomUUID() };
    }
    const created = await api.createMeetup(spaceId, body, createAttempt.current.idempotencyKey);
    createAttempt.current = null;
    return created;
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (!title.trim()) return setError("Nhập tên sự kiện.");
    const startsAt = zonedInstant(date, from, timeZone);
    if (!startsAt) return setError("Chọn ngày của sự kiện.");
    const endsAt = meetupEnd(date, from, to, timeZone);
    if (!endsAt) return setError("Chọn ngày của sự kiện.");
    if (!validDuration(startsAt.getTime(), endsAt.getTime())) {
      return setError("Thời lượng sự kiện phải từ 5 phút đến 12 giờ.");
    }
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
      createNotes,
    };
    try {
      const saved = await save(body);
      if (saved) onSaved(saved);
      onOpenChange(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : edit ? "Không sửa được sự kiện." : "Không tạo được sự kiện.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      title={heading}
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
            {edit ? "Lưu" : "Tạo"}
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
        <Field
          label={edit?.scope === "series" && meetup?.rrule ? "Ngày bắt đầu chuỗi" : "Ngày"}
          type="date"
          value={date}
          onChange={(e) => setDate(e.target.value)}
        />
        <div className={styles.pair}>
          <MeetupTime label="Từ" value={from} onChange={changeFrom} />
          <MeetupTime label="Đến" value={to} onChange={setTo} />
        </div>
        <span className={styles.meta} data-invalid={!span.allowed || undefined}>
          {span.text}
        </span>
        <span className={styles.meta}>Giờ theo múi giờ của xóm: {timeZone}</span>
        {edit?.scope === "occurrence" ? null : (
          <Select
            label="Lặp lại"
            value={repeat}
            onValueChange={setRepeat}
            options={[
              { value: "none", label: "Không lặp" },
              { value: "daily", label: "Hằng ngày" },
              { value: "weekly", label: "Hằng tuần" },
              { value: "monthly", label: "Hằng tháng" },
            ]}
          />
        )}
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
        {edit?.scope === "occurrence" ? null : (
          <Switch label="Tự mở ghi chú làm biên bản" checked={createNotes} onCheckedChange={setCreateNotes} />
        )}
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

"use client";

import type { CreateMeetupRequest, NpcReply, RsvpRequest, UpdateMeetupRequest } from "@xom/protocol";
import { Button, Field, Select, Switch, TextareaField } from "@xom/ui";
import { useRef, useState } from "react";
import { api } from "#src/lib/api/endpoints.ts";
import { localDateTime } from "#src/lib/calendar/week.ts";
import type { WorldModel } from "#src/lib/world/model.ts";
import { MeetupTime } from "./calendar/meetup-time.tsx";
import styles from "./npc-proposal-card.module.css";

type Proposal = NonNullable<NpcReply["proposal"]>;
const NO_ZONE = "none";

function localDate(value: string): string {
  const date = new Date(value);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function localClock(value: string): string {
  const date = new Date(value);
  return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

export function NpcProposalCard({
  proposal,
  spaceId,
  model,
  onApplied,
}: {
  proposal: Proposal;
  spaceId: string;
  model: WorldModel;
  onApplied: () => void;
}) {
  const [title, setTitle] = useState(proposal.event.title);
  const [description, setDescription] = useState(proposal.event.description);
  const [kind, setKind] = useState(proposal.event.kind);
  const [visibility, setVisibility] = useState(proposal.event.visibility);
  const [zoneValue, setZoneValue] = useState(proposal.event.zoneId ?? NO_ZONE);
  const [reserveZone, setReserveZone] = useState(proposal.event.reserveZone);
  const [startDate, setStartDate] = useState(localDate(proposal.event.startsAt));
  const [endDate, setEndDate] = useState(localDate(proposal.event.endsAt));
  const [startTime, setStartTime] = useState(localClock(proposal.event.startsAt));
  const [endTime, setEndTime] = useState(localClock(proposal.event.endsAt));
  const [answer, setAnswer] = useState<RsvpRequest["answer"]>(proposal.answer ?? "yes");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const createAttempt = useRef<{ body: string; idempotencyKey: string } | null>(null);

  const titleText =
    proposal.action === "create"
      ? "Tạo sự kiện"
      : proposal.action === "update"
        ? "Sửa sự kiện"
        : proposal.action === "cancel"
          ? "Huỷ sự kiện"
          : "Trả lời sự kiện";

  async function apply() {
    if (busy || done) return;
    setBusy(true);
    setError(null);
    try {
      if (proposal.action === "rsvp") {
        if (!proposal.meetupId) throw new Error("Không tìm thấy sự kiện.");
        await api.setRsvp(proposal.meetupId, answer);
      } else if (proposal.action === "cancel") {
        if (!proposal.meetupId) throw new Error("Không tìm thấy sự kiện.");
        await api.cancelMeetup(proposal.meetupId);
      } else {
        const starts = localDateTime(startDate, startTime).toISOString();
        const ends = localDateTime(endDate, endTime).toISOString();
        if (!title.trim()) throw new Error("Nhập tên sự kiện.");
        if (!starts || !ends || Date.parse(ends) <= Date.parse(starts))
          throw new Error("Giờ kết thúc phải sau giờ bắt đầu.");
        const zoneId = zoneValue === NO_ZONE ? null : zoneValue;
        const event = {
          title: title.trim(),
          description: description.trim(),
          kind,
          visibility,
          zoneId,
          reserveZone: zoneId !== null && reserveZone,
          startsAt: starts,
          endsAt: ends,
        };
        if (proposal.action === "create") {
          const body: CreateMeetupRequest = {
            ...event,
            rrule: null,
            autoRhythm: null,
            createNotes: false,
            inviteeIds: [],
          };
          const serializedBody = JSON.stringify(body);
          if (createAttempt.current?.body !== serializedBody) {
            createAttempt.current = { body: serializedBody, idempotencyKey: crypto.randomUUID() };
          }
          await api.createMeetup(spaceId, body, createAttempt.current.idempotencyKey);
          createAttempt.current = null;
        } else {
          if (!proposal.meetupId) throw new Error("Không tìm thấy sự kiện.");
          const body: UpdateMeetupRequest = event;
          await api.updateMeetup(proposal.meetupId, body);
        }
      }
      setDone(true);
      onApplied();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không lưu được sự kiện.");
    } finally {
      setBusy(false);
    }
  }

  const zoneId = zoneValue === NO_ZONE ? null : zoneValue;
  const zoneOptions = [
    { value: NO_ZONE, label: "Không chọn phòng" },
    ...Array.from(model.zones.values(), (zone) => {
      const disabled = !model.isZoneAreaOpen(zone.zoneId);
      return {
        value: zone.zoneId,
        label: disabled ? `${zone.name} · Chưa mở` : zone.name,
        disabled,
      };
    }),
  ];

  return (
    <section className={styles.card} aria-label={titleText}>
      <div className={styles.heading}>
        <strong>{titleText}</strong>
        {proposal.action === "create" || proposal.action === "update" ? (
          <span>Kiểm tra và sửa thông tin trước khi xác nhận</span>
        ) : (
          <span>{proposal.event.title}</span>
        )}
      </div>
      {(proposal.action === "create" || proposal.action === "update") && (
        <div className={styles.fields}>
          <Field
            label="Tên sự kiện"
            value={title}
            maxLength={120}
            onChange={(event) => setTitle(event.target.value)}
          />
          <TextareaField
            label="Mô tả"
            maxLength={5000}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
          />
          <div className={styles.pair}>
            <Field
              label="Ngày bắt đầu"
              type="date"
              value={startDate}
              onChange={(event) => setStartDate(event.target.value)}
            />
            <MeetupTime label="Giờ bắt đầu" value={startTime} onChange={setStartTime} />
          </div>
          <div className={styles.pair}>
            <Field
              label="Ngày kết thúc"
              type="date"
              value={endDate}
              onChange={(event) => setEndDate(event.target.value)}
            />
            <MeetupTime label="Giờ kết thúc" value={endTime} onChange={setEndTime} />
          </div>
          <div className={styles.pair}>
            <Select
              label="Loại"
              value={kind}
              onValueChange={setKind}
              options={[
                { value: "meeting", label: "Cuộc họp" },
                { value: "work", label: "Làm việc" },
                { value: "fun", label: "Giải trí" },
                { value: "other", label: "Khác" },
              ]}
            />
            <Select
              label="Ai có thể xem"
              value={visibility}
              onValueChange={setVisibility}
              options={[
                { value: "members", label: "Thành viên" },
                { value: "invited", label: "Người được mời" },
              ]}
            />
          </div>
          <Select label="Phòng" value={zoneValue} onValueChange={setZoneValue} options={zoneOptions} />
          <Switch
            label="Giữ phòng cho sự kiện"
            checked={zoneId !== null && reserveZone}
            disabled={zoneId === null}
            onCheckedChange={setReserveZone}
          />
        </div>
      )}
      {proposal.action === "cancel" && (
        <p className={styles.detail}>Sự kiện này sẽ bị huỷ sau khi bạn xác nhận.</p>
      )}
      {proposal.action === "rsvp" && (
        <fieldset className={styles.answers}>
          <legend>Trả lời sự kiện</legend>
          <Button
            size="sm"
            variant={answer === "yes" ? "primary" : "secondary"}
            aria-pressed={answer === "yes"}
            onClick={() => setAnswer("yes")}
          >
            Tham gia
          </Button>
          <Button
            size="sm"
            variant={answer === "maybe" ? "primary" : "secondary"}
            aria-pressed={answer === "maybe"}
            onClick={() => setAnswer("maybe")}
          >
            Có thể
          </Button>
          <Button
            size="sm"
            variant={answer === "no" ? "primary" : "secondary"}
            aria-pressed={answer === "no"}
            onClick={() => setAnswer("no")}
          >
            Không
          </Button>
        </fieldset>
      )}
      {error ? (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      ) : null}
      {done ? (
        <p role="status" className={styles.success}>
          {proposal.action === "rsvp"
            ? "Đã gửi trả lời."
            : proposal.action === "cancel"
              ? "Đã huỷ sự kiện."
              : proposal.action === "create"
                ? "Đã tạo sự kiện."
                : "Đã cập nhật sự kiện."}
        </p>
      ) : (
        <Button size="sm" loading={busy} disabled={busy} onClick={() => void apply()}>
          {proposal.action === "rsvp"
            ? "Gửi trả lời"
            : proposal.action === "cancel"
              ? "Xác nhận huỷ"
              : proposal.action === "create"
                ? "Tạo sự kiện"
                : "Lưu thay đổi"}
        </Button>
      )}
    </section>
  );
}

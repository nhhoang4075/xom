import type { Meetup, MeetupRsvp } from "@xom/protocol";

export const KIND_LABELS: Record<Meetup["kind"], string> = {
  meeting: "Cuộc họp",
  work: "Làm việc",
  fun: "Giải trí",
  other: "Khác",
};

export const ANSWER_LABELS: Record<MeetupRsvp["answer"], string> = {
  yes: "Tham gia",
  maybe: "Có thể",
  no: "Không",
};

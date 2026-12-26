"use client";

import type { Meetup } from "@xom/protocol";
import { Button, Icon } from "@xom/ui";
import { Check, Link } from "lucide-react";
import { useState } from "react";
import { linkedOccurrenceOf, meetupHref } from "#src/lib/calendar/meetup-route.ts";

export function CopyMeetupLinkButton({
  meetup,
  onError,
}: {
  meetup: Meetup;
  onError: (message: string) => void;
}) {
  const [copied, setCopied] = useState(false);
  const label = copied ? "Đã sao chép" : "Sao chép liên kết sự kiện";

  function copy() {
    const failed = () => onError("Không sao chép được liên kết.");
    if (!navigator.clipboard) return failed();
    void navigator.clipboard
      .writeText(
        new URL(
          meetupHref(meetup.spaceId, meetup.meetupId, linkedOccurrenceOf(meetup)),
          window.location.origin,
        ).href,
      )
      .then(() => setCopied(true))
      .catch(failed);
  }

  return (
    <Button variant="icon" size="sm" aria-label={label} title={label} onClick={copy}>
      <Icon icon={copied ? Check : Link} size={16} />
    </Button>
  );
}

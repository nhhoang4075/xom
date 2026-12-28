import type { Meetup } from "@xom/protocol";
import { Button, Icon } from "@xom/ui";
import { Clock, Footprints, MapPin, Repeat, UserRound } from "lucide-react";
import { dateLabel, repeatLabel, timeRange } from "#src/lib/calendar/week.ts";
import styles from "./calendar-view.module.css";

export function MeetupFacts({
  meetup,
  timeZone,
  zoneName,
  onGoTo,
}: {
  meetup: Meetup;
  timeZone: string;
  zoneName: string | undefined;
  onGoTo?: (() => void) | undefined;
}) {
  const repeat = repeatLabel(meetup.rrule);
  return (
    <ul className={styles.facts}>
      <li className={styles.fact}>
        <Icon icon={Clock} size={16} />
        {dateLabel(meetup.startsAt, timeZone)} · {timeRange(meetup, timeZone)}
      </li>
      {repeat ? (
        <li className={styles.fact}>
          <Icon icon={Repeat} size={16} />
          {repeat}
        </li>
      ) : null}
      {zoneName ? (
        <li className={styles.fact}>
          <Icon icon={MapPin} size={16} />
          <span className={styles.zoneName}>{zoneName}</span>
          {onGoTo ? (
            <Button
              variant="icon"
              size="sm"
              shape="pill"
              className={styles.goTo}
              aria-label="Đi tới"
              title="Đi tới"
              onClick={onGoTo}
            >
              <Icon icon={Footprints} size={16} />
            </Button>
          ) : null}
        </li>
      ) : null}
      <li className={styles.fact}>
        <Icon icon={UserRound} size={16} />
        Chủ trì: {meetup.host.displayName}
      </li>
    </ul>
  );
}

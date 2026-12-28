"use client";

import type { UserSummary } from "@xom/protocol";
import Link from "next/link";
import { Fragment, useState } from "react";
import styles from "./post-card.module.css";

const MAX_NAMES = 3;

export function PostCompanions({ people }: { people: readonly UserSummary[] }) {
  const [expanded, setExpanded] = useState(false);
  if (people.length === 0) return null;
  const shown = expanded || people.length <= MAX_NAMES + 1 ? people : people.slice(0, MAX_NAMES);
  const hidden = people.length - shown.length;
  const separator = (index: number) => {
    if (index === 0) return " ";
    return index === shown.length - 1 && hidden === 0 ? " và " : ", ";
  };

  return (
    <span className={styles.companions}>
      {" cùng với"}
      {shown.map((person, index) => (
        <Fragment key={person.userId}>
          {separator(index)}
          <Link href={`/u/${person.handle}`} className={styles.name}>
            {person.displayName}
          </Link>
        </Fragment>
      ))}
      {hidden > 0 ? (
        <>
          {" và "}
          <button type="button" className={styles.others} onClick={() => setExpanded(true)}>
            {hidden} người khác
          </button>
        </>
      ) : null}
    </span>
  );
}

"use client";

import { useQuery } from "@tanstack/react-query";
import { Button, Card, CardTray, SegmentedControl, Skeleton } from "@xom/ui";
import { useState } from "react";
import { FormError } from "#src/components/form-message.tsx";
import page from "#src/components/page.module.css";
import { api } from "#src/lib/api/endpoints.ts";
import { FOCUS_BOARD_DAYS, focusDayRows, focusTotalText, focusWeekRows } from "#src/lib/focus-board.ts";
import styles from "./focus-board.module.css";

type FocusBoardView = "day" | "week";

export function FocusBoard() {
  const [view, setView] = useState<FocusBoardView>("day");
  const { data, isError, isFetching, refetch } = useQuery({
    queryKey: ["me", "focus-stats", FOCUS_BOARD_DAYS],
    queryFn: () => api.focusStats(FOCUS_BOARD_DAYS),
  });
  const rows = data ? (view === "day" ? focusDayRows(data.daily) : focusWeekRows(data.daily)) : [];
  const longest = Math.max(1, ...rows.map((row) => row.minutes));

  return (
    <CardTray>
      <Card as="section" padding="none" aria-labelledby="focus-board-title">
        <div className={styles.body}>
          <div className={styles.header}>
            <h2 id="focus-board-title" className={page.title2xl}>
              Thời gian tập trung
            </h2>
            <SegmentedControl<FocusBoardView>
              label="Xem thời gian tập trung"
              value={view}
              onValueChange={setView}
              options={[
                { value: "day", label: "Theo ngày" },
                { value: "week", label: "Theo tuần" },
              ]}
            />
          </div>
          {data ? (
            <>
              <dl className={styles.totals}>
                <div>
                  <dt>Hôm nay</dt>
                  <dd>{focusTotalText(data.todayMinutes)}</dd>
                </div>
                <div>
                  <dt>Tuần này</dt>
                  <dd>{focusTotalText(data.weekMinutes)}</dd>
                </div>
              </dl>
              <ol className={styles.rows}>
                {rows.map((row) => (
                  <li key={row.key} className={styles.row} data-current={row.current || undefined}>
                    <span className={styles.label}>{row.label}</span>
                    <span className={styles.track} aria-hidden="true">
                      <span className={styles.bar} style={{ width: `${(row.minutes / longest) * 100}%` }} />
                    </span>
                    <span className={styles.value}>{focusTotalText(row.minutes)}</span>
                  </li>
                ))}
              </ol>
            </>
          ) : isError ? (
            <>
              <FormError>Không tải được thời gian tập trung.</FormError>
              <Button className={styles.retry} loading={isFetching} onClick={() => void refetch()}>
                Thử lại
              </Button>
            </>
          ) : (
            <>
              <Skeleton />
              <Skeleton />
              <Skeleton />
            </>
          )}
        </div>
      </Card>
    </CardTray>
  );
}

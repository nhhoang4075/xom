"use client";

import { useQuery } from "@tanstack/react-query";
import { Button, Card, CardTray, Icon, SegmentedControl, Skeleton } from "@xom/ui";
import { CalendarDays, Clock3, Timer } from "lucide-react";
import { useState } from "react";
import { FormError } from "#src/components/form-message.tsx";
import page from "#src/components/page.module.css";
import { api } from "#src/lib/api/endpoints.ts";
import {
  FOCUS_BOARD_DAYS,
  focusDayRows,
  focusTotalText,
  focusWeekRows,
  shortDate,
} from "#src/lib/focus-board.ts";
import styles from "./focus-board.module.css";

type FocusBoardView = "day" | "week";

export function FocusBoard() {
  const [view, setView] = useState<FocusBoardView>("day");
  const { data, isError, isFetching, refetch } = useQuery({
    queryKey: ["me", "focus-stats", FOCUS_BOARD_DAYS],
    queryFn: () => api.focusStats(FOCUS_BOARD_DAYS),
  });
  const rows = data ? (view === "day" ? focusDayRows(data.daily) : focusWeekRows(data.daily)) : [];
  const [selected, setSelected] = useState<string>();
  const longest = Math.max(0, ...rows.map((row) => row.minutes));
  const active = rows.find((row) => row.key === selected) ?? rows[0];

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
              onValueChange={(next) => {
                setSelected(undefined);
                setView(next);
              }}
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
                  <dt>
                    <Icon icon={Clock3} size={16} />
                    Hôm nay
                  </dt>
                  <dd>{focusTotalText(data.todayMinutes)}</dd>
                </div>
                <div>
                  <dt>
                    <Icon icon={CalendarDays} size={16} />
                    Tuần này
                  </dt>
                  <dd>{focusTotalText(data.weekMinutes)}</dd>
                </div>
              </dl>
              <div className={styles.chart}>
                {longest && active ? (
                  <div className={styles.detail} aria-live="polite">
                    {active.label} <strong>{focusTotalText(active.minutes)}</strong>
                  </div>
                ) : (
                  <div className={styles.empty}>
                    <Icon icon={Timer} size={24} />
                    {view === "day"
                      ? "Chưa có phiên tập trung trong 7 ngày qua"
                      : "Chưa có phiên tập trung trong 8 tuần qua"}
                  </div>
                )}
                <ol className={styles.rows}>
                  {rows.toReversed().map((row) => (
                    <li key={row.key}>
                      <button
                        className={styles.column}
                        type="button"
                        disabled={!longest}
                        aria-label={`${row.label}, ${focusTotalText(row.minutes)}`}
                        aria-pressed={row === active}
                        onClick={() => setSelected(row.key)}
                      >
                        <span className={styles.track}>
                          <span
                            className={styles.bar}
                            data-zero={!row.minutes || undefined}
                            style={{ height: `${longest ? (row.minutes / longest) * 100 : 0}%` }}
                          />
                        </span>
                        <span className={styles.label}>{row.current ? row.label : shortDate(row.key)}</span>
                      </button>
                    </li>
                  ))}
                </ol>
              </div>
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

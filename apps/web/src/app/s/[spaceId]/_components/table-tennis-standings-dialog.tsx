"use client";

import { useQuery } from "@tanstack/react-query";
import type { TableTennisStanding } from "@xom/protocol";
import { Dialog, Skeleton } from "@xom/ui";
import { LookFigure } from "#src/components/look-figure.tsx";
import { PixelSprite } from "#src/components/pixel-sprite.tsx";
import { RetryNotice } from "#src/components/retry-notice.tsx";
import { api } from "#src/lib/api/endpoints.ts";
import { PORTRAIT_CROP } from "#src/lib/look/portrait.ts";
import styles from "./table-tennis-standings-dialog.module.css";

const PODIUM_ORDER = [2, 1, 3] as const;
const VACANT_ROWS = [4, 5, 6] as const;
const WHOLE_FIGURE = { top: 8, height: 56 };
const CROWN = [
  "............",
  ".o...oo...o.",
  "oho.ohho.oho",
  "ogo.oggo.ogo",
  "oggooggooggo",
  "ogggggggggso",
  "ogmggmmggmso",
  "ogggggggggso",
  "oggggggggsso",
  "osssssssssso",
  "oooooooooooo",
  "............",
] as const;
const CROWN_COLORS: Record<string, string> = {
  o: "#6b4210",
  h: "#ffe58a",
  g: "#f5b82e",
  s: "#c98a14",
  m: "#d9443f",
};

const SILHOUETTE = [
  "....oooo....",
  "...oooooo...",
  "...oooooo...",
  "...oooooo...",
  "....oooo....",
  "..oooooooo..",
  ".oooooooooo.",
  ".o.oooooo.o.",
  ".o.oooooo.o.",
  "...oooooo...",
  "...oo..oo...",
  "...oo..oo...",
] as const;
const SILHOUETTE_COLORS: Record<string, string> = { o: "var(--xom-color-border-strong)" };

function Podium({ items }: { items: readonly TableTennisStanding[] }) {
  return (
    <ol className={styles.podium}>
      {PODIUM_ORDER.map((place) => {
        const standing = items[place - 1];
        return (
          <li key={place} className={styles.spot} data-place={place}>
            {standing ? (
              <>
                {place === 1 ? <PixelSprite rows={CROWN} colors={CROWN_COLORS} size={24} /> : null}
                <LookFigure look={standing.look} crop={WHOLE_FIGURE} animated className={styles.figure} />
                <span className={styles.name} title={standing.user.displayName}>
                  {standing.user.displayName}
                </span>
                <span className={styles.record}>
                  {standing.wins} thắng · {standing.losses} thua
                </span>
              </>
            ) : (
              <PixelSprite rows={SILHOUETTE} colors={SILHOUETTE_COLORS} size={72} className={styles.vacant} />
            )}
            <span className={styles.block}>{place}</span>
          </li>
        );
      })}
    </ol>
  );
}

function Others({ items }: { items: readonly TableTennisStanding[] }) {
  return (
    <ol className={styles.list} start={PODIUM_ORDER.length + 1}>
      {items.slice(PODIUM_ORDER.length).map(({ user, look, wins, losses }, index) => (
        <li key={user.userId} className={styles.row}>
          <span className={styles.place}>{index + PODIUM_ORDER.length + 1}</span>
          <LookFigure look={look} crop={PORTRAIT_CROP} className={styles.portrait} />
          <span className={styles.name}>{user.displayName}</span>
          <span className={styles.record}>
            {wins} thắng · {losses} thua
          </span>
        </li>
      ))}
      {VACANT_ROWS.filter((place) => place > items.length).map((place) => (
        <li key={place} className={styles.row} data-vacant="">
          <span className={styles.place}>{place}</span>
          <span className={styles.name}>—</span>
        </li>
      ))}
    </ol>
  );
}

export function TableTennisStandingsDialog({
  spaceId,
  open,
  onOpenChange,
}: {
  spaceId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const standings = useQuery({
    queryKey: ["table-tennis-standings", spaceId],
    queryFn: () => api.tableTennisStandings(spaceId),
    enabled: open,
    staleTime: 0,
  });
  const items = standings.data?.items;
  return (
    <Dialog title="Bảng xếp hạng bóng bàn" open={open} onOpenChange={onOpenChange}>
      <div className={styles.board}>
        {standings.isPending ? <Skeleton className={styles.loading} /> : null}
        {standings.isError ? (
          <RetryNotice
            message="Không tải được bảng xếp hạng"
            loading={standings.isFetching}
            onRetry={() => void standings.refetch()}
          />
        ) : null}
        {items ? (
          <>
            <Podium items={items} />
            {items.length ? <Others items={items} /> : <p className={styles.note}>Chưa có trận đấu nào</p>}
          </>
        ) : null}
      </div>
    </Dialog>
  );
}

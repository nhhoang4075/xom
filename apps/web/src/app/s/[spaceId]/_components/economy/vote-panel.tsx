"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { getFurniture } from "@xom/core/catalog/items";
import type { Space, Vote } from "@xom/protocol";
import { Button, ConfirmDialog, EmptyState, Icon, Skeleton } from "@xom/ui";
import { Vote as VoteIcon } from "lucide-react";
import { useState } from "react";
import { PanelContent } from "#src/app/s/[spaceId]/_components/hud/panel-content.tsx";
import { XuCoin } from "#src/components/xu-coin.tsx";
import { useVotes } from "#src/hooks/use-votes.ts";
import { api } from "#src/lib/api/endpoints.ts";
import { failureText, visibleVotes, voteStanding } from "#src/lib/economy/vote-display.ts";
import { walletQueryKeys } from "#src/lib/economy/wallet-cache.ts";
import { formatCoins } from "#src/lib/look/coins.ts";
import { useAuth } from "#src/providers/auth.tsx";
import { useToast } from "#src/providers/toast.tsx";
import { ItemPicture } from "../shop/item-picture.tsx";
import { VoteCountdown } from "./vote-countdown.tsx";
import styles from "./vote-panel.module.css";

export function VotePanel({ spaceId, myRole }: { spaceId: string; myRole: Space["myRole"] }) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { me } = useAuth();
  const [cancelling, setCancelling] = useState<Vote | null>(null);
  const member = myRole === "owner" || myRole === "admin" || myRole === "member";
  const staff = myRole === "owner" || myRole === "admin";
  const votes = useVotes(spaceId, member);
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: walletQueryKeys.votes(spaceId) });
    void queryClient.invalidateQueries({ queryKey: walletQueryKeys.fund(spaceId) });
  };

  const ballot = useMutation({
    mutationFn: ({ voteId, choice }: { voteId: string; choice: "yes" | "no" }) =>
      api.castBallot(voteId, choice),
    onError: (error) => toast.error(failureText(error, "Không bỏ phiếu được")),
    onSettled: refresh,
  });
  const cancel = useMutation({
    mutationFn: (voteId: string) => api.cancelVote(voteId),
    onSuccess: () => toast.success("Đã huỷ bình chọn"),
    onError: (error) => toast.error(failureText(error, "Không huỷ được")),
    onSettled: refresh,
  });
  const buy = useMutation({
    mutationFn: (vote: Vote) =>
      api.buyForSpace(spaceId, { itemKey: vote.itemKey }, `vote-buy:${vote.voteId}:${Date.now()}`),
    onError: (error) => toast.error(failureText(error, "Mua thất bại")),
    onSettled: refresh,
  });

  const shown = visibleVotes(votes.data?.items ?? [], Date.now());
  return (
    <PanelContent>
      {member && votes.isError ? (
        <p className={styles.error} role="alert">
          Không tải được bình chọn
        </p>
      ) : member && votes.isPending ? (
        <Skeleton variant="card" />
      ) : shown.length === 0 ? (
        <EmptyState illustration={<Icon icon={VoteIcon} />} message="Chưa có bình chọn nào" />
      ) : null}
      <ul className={styles.list}>
        {shown.map((vote) => {
          const name = getFurniture(vote.itemKey)?.name ?? vote.itemKey;
          const standing = voteStanding(vote);
          return (
            <li key={vote.voteId} className={styles.card}>
              <div className={styles.head}>
                <span className={styles.thumb}>
                  <ItemPicture itemKey={vote.itemKey} />
                </span>
                <span className={styles.title}>
                  <span className={styles.name}>{name}</span>
                  <span className={styles.price}>
                    <XuCoin size={14} />
                    {formatCoins(vote.price)} Xu
                  </span>
                </span>
                {vote.state === "open" ? <VoteCountdown closesAt={vote.closesAt} /> : null}
              </div>
              <p className={styles.reason}>{vote.reason}</p>
              <p className={styles.note}>
                {vote.createdBy.displayName}
                {vote.state === "open" ? "" : " · đã đóng"}
              </p>
              <p className={styles.tally}>
                {vote.yes}/{vote.needed} đồng ý{vote.no > 0 ? ` · ${vote.no} không đồng ý` : ""}
              </p>
              {standing ? <p className={styles.note}>{standing}</p> : null}
              <div className={styles.actions}>
                {vote.canVote ? (
                  <>
                    <Button
                      size="sm"
                      variant="secondary"
                      className={styles.choice}
                      aria-pressed={vote.myBallot === "yes"}
                      disabled={ballot.isPending}
                      onClick={() => ballot.mutate({ voteId: vote.voteId, choice: "yes" })}
                    >
                      Đồng ý
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      className={styles.choice}
                      aria-pressed={vote.myBallot === "no"}
                      disabled={ballot.isPending}
                      onClick={() => ballot.mutate({ voteId: vote.voteId, choice: "no" })}
                    >
                      Không đồng ý
                    </Button>
                  </>
                ) : null}
                {vote.state === "passed" && staff ? (
                  <Button size="sm" variant="accent" loading={buy.isPending} onClick={() => buy.mutate(vote)}>
                    Mua bằng quỹ
                  </Button>
                ) : null}
                {vote.state === "open" && (staff || vote.createdBy.userId === me?.userId) ? (
                  <Button
                    size="sm"
                    variant="ghost"
                    className={styles.cancel}
                    onClick={() => setCancelling(vote)}
                  >
                    Huỷ
                  </Button>
                ) : null}
              </div>
            </li>
          );
        })}
      </ul>
      <ConfirmDialog
        open={cancelling !== null}
        onOpenChange={(open) => {
          if (!open) setCancelling(null);
        }}
        title="Huỷ bình chọn này?"
        description="Các phiếu đã bỏ sẽ không còn tính."
        confirmLabel="Huỷ bình chọn"
        cancelLabel="Giữ lại"
        onConfirm={() => {
          if (cancelling) cancel.mutate(cancelling.voteId);
          setCancelling(null);
        }}
      />
    </PanelContent>
  );
}

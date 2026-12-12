import { schema } from "@xom/db";
import type { BusEvent } from "@xom/protocol/bus";
import { and, eq } from "drizzle-orm";
import type { Deps } from "#src/shared/deps.ts";

const { ledgerEntries, wallets } = schema;
type WalletChanged = Extract<BusEvent, { type: "wallet.changed" }>["data"];

export async function readWalletBalance(
  deps: Pick<Deps, "db">,
  {
    ledgerEntryId,
    owner,
    ownerId,
    currency,
  }: Pick<WalletChanged, "ledgerEntryId" | "owner" | "ownerId" | "currency">,
): Promise<number | undefined> {
  const [wallet] = await deps.db
    .select({ balance: wallets.balance })
    .from(ledgerEntries)
    .innerJoin(wallets, eq(wallets.id, ledgerEntries.walletId))
    .where(
      and(
        eq(ledgerEntries.id, ledgerEntryId),
        eq(wallets.ownerKind, owner),
        eq(owner === "user" ? wallets.userId : wallets.spaceId, ownerId),
        eq(wallets.currency, currency),
      ),
    );
  return wallet?.balance;
}

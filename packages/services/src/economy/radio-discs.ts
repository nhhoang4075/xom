import { type DbOrTx, schema } from "@xom/db";
import type { PurchaseRadioDiscRequest } from "@xom/protocol";
import { and, asc, eq, isNotNull, isNull, or } from "drizzle-orm";
import { lockWallets, post, walletIdOf } from "#src/economy/ledger.ts";
import { ensureWallet } from "#src/economy/wallets.ts";
import type { Deps } from "#src/shared/deps.ts";
import { AppError, conflict, forbidden, notFound } from "#src/shared/errors.ts";

const { ledgerEntries, radioDiscs, radioDiscUnlocks, radioTracks, spaceMembers, spaces } = schema;
const canPurchase = (role: string) => role === "owner" || role === "admin";

async function memberRole(db: DbOrTx, spaceId: string, actorId: string, lock = false) {
  const query = db
    .select({ role: spaceMembers.role })
    .from(spaceMembers)
    .innerJoin(spaces, eq(spaces.id, spaceMembers.spaceId))
    .where(
      and(eq(spaceMembers.spaceId, spaceId), eq(spaceMembers.userId, actorId), isNull(spaces.deletedAt)),
    );
  const [member] = await (lock ? query.for("share") : query);
  if (!member) throw forbidden();
  return member.role;
}

export async function listRadioDiscs(deps: Pick<Deps, "db">, spaceId: string, actorId: string) {
  const role = await memberRole(deps.db, spaceId, actorId);
  const rows = await deps.db
    .select({
      discId: radioDiscs.id,
      title: radioDiscs.title,
      artist: radioDiscs.artist,
      price: radioDiscs.price,
      previewDurationMs: radioDiscs.previewDurationMs,
      unlockId: radioDiscUnlocks.id,
      trackId: radioTracks.id,
    })
    .from(radioDiscs)
    .leftJoin(
      radioDiscUnlocks,
      and(eq(radioDiscUnlocks.discId, radioDiscs.id), eq(radioDiscUnlocks.spaceId, spaceId)),
    )
    .leftJoin(
      radioTracks,
      and(
        eq(radioTracks.spaceId, spaceId),
        eq(radioTracks.discId, radioDiscs.id),
        isNull(radioTracks.deletedAt),
        isNotNull(radioTracks.position),
      ),
    )
    .where(or(eq(radioDiscs.onSale, true), isNotNull(radioDiscUnlocks.id)))
    .orderBy(asc(radioDiscs.title), asc(radioDiscs.id));
  return {
    canPurchase: canPurchase(role),
    discs: rows.map(({ unlockId, trackId, ...disc }) => ({
      ...disc,
      owned: unlockId !== null,
      inPlaylist: trackId !== null,
    })),
  };
}

export async function purchaseRadioDisc(
  deps: Pick<Deps, "db" | "ids">,
  actorId: string,
  key: string,
  input: PurchaseRadioDiscRequest,
) {
  const { spaceId, discId, confirmedPrice } = input;
  return deps.db.transaction(async (tx) => {
    if (!canPurchase(await memberRole(tx, spaceId, actorId, true))) throw forbidden();
    await ensureWallet({ db: tx }, { spaceId }, "coin");
    const walletId = await walletIdOf(tx, { spaceId }, "coin");
    const wallet = (await lockWallets(tx, [walletId])).get(walletId);
    if (!wallet) throw new Error("space fund missing");

    const idempotencyKey = `purchaseRadioDisc:${actorId}:${key}`;
    const [prior] = await tx
      .select({
        walletId: ledgerEntries.walletId,
        delta: ledgerEntries.delta,
        discId: radioDiscUnlocks.discId,
        spaceId: radioDiscUnlocks.spaceId,
      })
      .from(ledgerEntries)
      .leftJoin(radioDiscUnlocks, eq(radioDiscUnlocks.ledgerEntryId, ledgerEntries.id))
      .where(eq(ledgerEntries.idempotencyKey, idempotencyKey));
    if (prior) {
      if (
        prior.walletId !== walletId ||
        prior.spaceId !== spaceId ||
        prior.discId !== discId ||
        prior.delta !== -confirmedPrice
      ) {
        throw new AppError("idempotency_conflict", "Khoá này đã được dùng cho một giao dịch khác.");
      }
      return { discId, alreadyOwned: true };
    }

    const [owned] = await tx
      .select({ id: radioDiscUnlocks.id })
      .from(radioDiscUnlocks)
      .where(and(eq(radioDiscUnlocks.spaceId, spaceId), eq(radioDiscUnlocks.discId, discId)));
    if (owned) return { discId, alreadyOwned: true };

    const [disc] = await tx
      .select({ price: radioDiscs.price })
      .from(radioDiscs)
      .where(and(eq(radioDiscs.id, discId), eq(radioDiscs.onSale, true)))
      .for("share");
    if (!disc) throw notFound("Đĩa nhạc không còn được bán.");
    if (disc.price !== confirmedPrice) throw conflict("Giá đã đổi. Hãy xác nhận lại.", { price: disc.price });
    if (wallet.balance < disc.price) {
      throw new AppError("insufficient_funds", "Quỹ xóm không đủ Xu.", {
        balance: wallet.balance,
        price: disc.price,
      });
    }

    const unlockId = deps.ids.uuid();
    const entry = await post(tx, wallet, {
      delta: -disc.price,
      reason: "purchase",
      idempotencyKey,
      refKind: "radio_disc_unlock",
      refId: unlockId,
      actorId,
    });
    await tx.insert(radioDiscUnlocks).values({ id: unlockId, spaceId, discId, ledgerEntryId: entry.id });
    return { discId, alreadyOwned: false };
  });
}

export async function getRadioDiscAudio(
  deps: Pick<Deps, "db" | "objectStore">,
  actorId: string,
  spaceId: string,
  discId: string,
  variant: "preview" | "full",
) {
  await memberRole(deps.db, spaceId, actorId);
  if (variant === "preview") {
    const [disc] = await deps.db
      .select({ id: radioDiscs.id })
      .from(radioDiscs)
      .where(and(eq(radioDiscs.id, discId), eq(radioDiscs.onSale, true)));
    if (!disc) throw notFound("Không tìm thấy đoạn nghe thử.");
  } else {
    const [unlock] = await deps.db
      .select({ id: radioDiscUnlocks.id })
      .from(radioDiscUnlocks)
      .where(and(eq(radioDiscUnlocks.spaceId, spaceId), eq(radioDiscUnlocks.discId, discId)));
    if (!unlock) throw forbidden("Xóm chưa sở hữu đĩa nhạc này.");
  }

  const base = `radio-discs/${discId}/${variant}`;
  const ttlSeconds = variant === "preview" ? 120 : 900;
  async function sign(extension: string, contentType: string) {
    const key = `${base}.${extension}`;
    const meta = await deps.objectStore.head(key);
    if (!meta || meta.sizeBytes <= 0 || meta.contentType !== contentType) return null;
    return deps.objectStore.presignGet(key, { contentType, contentDisposition: "inline", ttlSeconds });
  }
  const [mp3, aac] = await Promise.all([
    sign("mp3", "audio/mpeg"),
    sign("m4a", "audio/mp4").catch(() => null),
  ]);
  if (!mp3) throw notFound("Âm thanh chưa có sẵn.");
  return { url: mp3.url, expiresAt: mp3.expiresAt.toISOString(), ...(aac && { aacUrl: aac.url }) };
}

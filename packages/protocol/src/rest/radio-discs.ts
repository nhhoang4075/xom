import { z } from "zod";
import { Id, IsoDateTime } from "#src/primitives.ts";
import { named } from "#src/registry.ts";
import { defineEndpoint } from "./define.ts";

export const RADIO_DISC_MAX_PRICE = 500;
export const RADIO_DISC_MAX_PREVIEW_MS = 20_000;
const Price = z.int().min(1).max(RADIO_DISC_MAX_PRICE);
const SpaceParams = z.object({ spaceId: Id });
const DiscParams = SpaceParams.extend({ discId: Id });

export const RadioDisc = named(
  "RadioDisc",
  z.object({
    discId: Id,
    title: z.string(),
    artist: z.string(),
    price: Price,
    previewDurationMs: z.int().positive().max(RADIO_DISC_MAX_PREVIEW_MS),
    owned: z.boolean(),
    inPlaylist: z.boolean().optional(),
  }),
);
export const RadioDiscCatalog = named(
  "RadioDiscCatalog",
  z.object({
    canPurchase: z.boolean(),
    discs: z.array(RadioDisc),
  }),
);
export const PurchaseRadioDiscRequest = named(
  "PurchaseRadioDiscRequest",
  z.strictObject({
    spaceId: Id,
    discId: Id,
    confirmedPrice: Price,
  }),
);
export const PurchaseRadioDiscResponse = named(
  "PurchaseRadioDiscResponse",
  z.object({
    discId: Id,
    alreadyOwned: z.boolean(),
  }),
);
export const RadioDiscAudio = named(
  "RadioDiscAudio",
  z.object({ url: z.url(), aacUrl: z.url().optional(), expiresAt: IsoDateTime }),
);
export type PurchaseRadioDiscRequest = z.infer<typeof PurchaseRadioDiscRequest>;

export const radioDiscEndpoints = [
  defineEndpoint({
    operationId: "listRadioDiscs",
    method: "GET",
    path: "/spaces/:spaceId/radio-discs",
    tag: "radio",
    summary: "Browse the premium radio disc catalog",
    auth: "user",
    permission: "current space member",
    params: SpaceParams,
    response: RadioDiscCatalog,
  }),
  defineEndpoint({
    operationId: "previewRadioDisc",
    method: "GET",
    path: "/spaces/:spaceId/radio-discs/:discId/preview",
    tag: "radio",
    summary: "Request a separate audio excerpt",
    auth: "user",
    permission: "current space member",
    params: DiscParams,
    response: RadioDiscAudio,
  }),
  defineEndpoint({
    operationId: "purchaseRadioDisc",
    method: "POST",
    path: "/radio-disc-purchases",
    tag: "radio",
    summary: "Unlock a premium disc with the space fund",
    auth: "user",
    permission: "current space owner or admin",
    idempotent: true,
    body: PurchaseRadioDiscRequest,
    response: PurchaseRadioDiscResponse,
    status: 200,
  }),
  defineEndpoint({
    operationId: "streamRadioDisc",
    method: "GET",
    path: "/spaces/:spaceId/radio-discs/:discId/stream",
    tag: "radio",
    summary: "Request full radio audio for an owned disc",
    auth: "user",
    permission: "current member of the space that owns the disc",
    params: DiscParams,
    response: RadioDiscAudio,
  }),
] as const;

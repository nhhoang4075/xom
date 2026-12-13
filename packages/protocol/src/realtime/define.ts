import { z } from "zod";
import { named } from "#src/registry.ts";

export type Direction = "c2s" | "s2c";

export type RateLimit = { max: number; perMs: number };

export type MessageMeta = {
  direction: Direction;
  summary: string;
  rate?: RateLimit;
  ack?: boolean;
  audience?: string;
};

export type MessageDef = MessageMeta & { type: string; id: string; schema: z.ZodObject };

export const messageDefs: MessageDef[] = [];

export function messageSchemaId(type: string): string {
  return `${type
    .split(/[:_]/)
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
    .join("")}Message`;
}

export const ClientMsgId = z.string().min(8).max(64);

export function defineMessage<const T extends string, S extends z.ZodRawShape>(
  type: T,
  shape: S,
  meta: MessageMeta,
  validate?: (value: z.output<z.ZodObject<S>>) => boolean,
) {
  const base = z.object({ type: z.literal(type), ...shape });
  const schema = validate ? base.refine((value) => validate(value as z.output<z.ZodObject<S>>)) : base;
  const id = messageSchemaId(type);
  named(id, schema, meta.summary);
  messageDefs.push({ ...meta, type, id, schema: schema as unknown as z.ZodObject });
  return schema;
}

export const perSecond = (max: number): RateLimit => ({ max, perMs: 1000 });

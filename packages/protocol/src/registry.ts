import { z } from "zod";

export type ContractMeta = { id: string; description?: string };
export const contractRegistry = z.registry<ContractMeta>();

export function named<T extends z.ZodType>(id: string, schema: T, description?: string): T {
  contractRegistry.add(schema, description ? { id, description } : { id });
  return schema;
}

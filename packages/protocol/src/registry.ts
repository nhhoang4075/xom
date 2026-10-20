/**
 * Sổ đăng ký contract: mọi schema có tên công khai đăng ký vào `contractRegistry` qua `named`
 * để generator (scripts/gen-contracts.ts) xuất ra contracts/.
 */
import { z } from "zod";

/** Metadata của một schema trong `contractRegistry`: `id` là tên công khai (component OpenAPI/AsyncAPI, tên file JSON Schema), `description` là mô tả tuỳ chọn. */
export type ContractMeta = { id: string; description?: string };
/**
 * Registry zod chứa các schema có tên công khai của Xóm (đăng ký qua {@link named}).
 * Dùng riêng, không dùng `z.globalRegistry`, để `contracts/` chỉ chứa schema của Xóm. Generator `scripts/gen-contracts.ts` đọc nó.
 */
export const contractRegistry = z.registry<ContractMeta>();

/**
 * Đăng ký một schema với tên công khai vào {@link contractRegistry} và trả lại chính schema đó.
 * `id` là tên component trong OpenAPI/AsyncAPI và tên file JSON Schema; `description` hiện trong tài liệu sinh ra.
 */
export function named<T extends z.ZodType>(id: string, schema: T, description?: string): T {
  contractRegistry.add(schema, description ? { id, description } : { id });
  return schema;
}

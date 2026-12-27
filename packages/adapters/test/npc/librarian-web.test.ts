import { expect, test } from "bun:test";
import { createVercelLibrarianWebProvider } from "#src/npc/librarian-web.ts";

test("the librarian web search leaves room for a long reply", async () => {
  let body: { max_tokens?: number } = {};
  const fetcher = (async (_url: unknown, init?: RequestInit) => {
    body = JSON.parse(String(init?.body));
    return Response.json({ choices: [{ message: { content: '{"summary":"Xong","sources":[]}' } }] });
  }) as unknown as typeof fetch;

  await createVercelLibrarianWebProvider({ apiKey: "key", fetcher }).search("xóm");

  expect(body.max_tokens).toBe(8192);
});

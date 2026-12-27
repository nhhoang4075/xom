import { schema } from "@xom/db";
import type { SEARCH_KINDS, SearchResult } from "@xom/protocol";
import { and, desc, eq, ilike, isNull, lt, or } from "drizzle-orm";
import { decodeCursor, encodeCursor } from "#src/shared/cursor.ts";
import type { Deps } from "#src/shared/deps.ts";
import { memberCounts } from "#src/spaces/spaces.ts";
import { toUserSummary } from "#src/users/profile.ts";

const { users, spaces } = schema;

export interface SearchQuery {
  q: string;
  kind?: (typeof SEARCH_KINDS)[number] | undefined;
  cursor?: string | undefined;
  limit: number;
}

const contains = (text: string) => `%${text.replace(/[\\%_]/g, "\\$&")}%`;

export async function search(
  deps: Pick<Deps, "db" | "config">,
  query: SearchQuery,
): Promise<{ items: SearchResult[]; nextCursor: string | null }> {
  const term = query.q.trim();
  const handleTerm = term.replace(/^@+/, "");
  if (!handleTerm) return { items: [], nextCursor: null };
  const after = query.cursor
    ? await decodeCursor(deps.config.cursorSecret, "search", query.cursor)
    : undefined;
  // TODO(spec/05 search): posts are not searched yet
  const wanted = (kind: "user" | "space") => query.kind === undefined || query.kind === kind;
  const take = query.limit + 1;

  const [people, places] = await Promise.all([
    wanted("user")
      ? deps.db
          .select()
          .from(users)
          .where(
            and(
              isNull(users.deletionRequestedAt),
              isNull(users.deletedAt),
              or(ilike(users.displayName, contains(term)), ilike(users.handle, contains(handleTerm))),
              after ? lt(users.id, after.id) : undefined,
            ),
          )
          .orderBy(desc(users.id))
          .limit(take)
      : [],
    wanted("space")
      ? deps.db
          .select({ id: spaces.id, name: spaces.name, slug: spaces.slug })
          .from(spaces)
          .where(
            and(
              isNull(spaces.deletedAt),
              eq(spaces.visibility, "public"),
              ilike(spaces.name, contains(term)),
              after ? lt(spaces.id, after.id) : undefined,
            ),
          )
          .orderBy(desc(spaces.id))
          .limit(take)
      : [],
  ]);

  const found = [
    ...people.map((user) => ({ id: user.id, user })),
    ...places.map((space) => ({ id: space.id, space })),
  ].sort((a, b) => (a.id < b.id ? 1 : -1));
  const page = found.slice(0, query.limit);
  const counts = await memberCounts(
    deps,
    page.flatMap((row) => ("space" in row ? [row.id] : [])),
  );
  const last = page.at(-1);
  return {
    items: page.map((row) =>
      "space" in row
        ? {
            kind: "space",
            spaceId: row.id,
            name: row.space.name,
            slug: row.space.slug,
            memberCount: counts.get(row.id) ?? 0,
          }
        : { kind: "user", user: toUserSummary(row.user) },
    ),
    nextCursor:
      found.length > query.limit && last
        ? await encodeCursor(deps.config.cursorSecret, "search", { sortKey: last.id, id: last.id })
        : null,
  };
}

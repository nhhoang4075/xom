import type { Configuration } from "@hocuspocus/server";
import type { authenticateCollabConnection } from "@xom/services";
import { awarenessIdentity } from "./awareness-identity.ts";

type Authenticate = (input: {
  token: string;
  documentName: string;
}) => ReturnType<typeof authenticateCollabConnection>;

const REFUSAL_REASONS: Record<string, string> = {
  token_expired: "token_expired",
  unauthenticated: "unauthenticated",
  forbidden: "forbidden",
  not_found: "doc_not_found",
};

export function collabAuthentication(authenticate: Authenticate): Partial<Configuration> {
  return {
    beforeHandleAwareness: awarenessIdentity(),
    async onAuthenticate({ documentName, token, connectionConfig }) {
      try {
        const { userId, name, spaceId, access } = await authenticate({ token, documentName });
        connectionConfig.readOnly = access === "view";
        return { userId, name, spaceId };
      } catch (error) {
        const reason = REFUSAL_REASONS[(error as { code?: string }).code ?? ""];
        if (!reason) throw error;
        throw { reason };
      }
    },
  };
}

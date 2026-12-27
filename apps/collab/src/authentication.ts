import type { Configuration } from "@hocuspocus/server";
import type { authenticateBoardConnection } from "@xom/services";
import { awarenessIdentity } from "./awareness-identity.ts";

type Authenticate = (input: {
  token: string;
  documentName: string;
}) => ReturnType<typeof authenticateBoardConnection>;

const REFUSAL_REASONS: Record<string, string> = {
  token_expired: "token_expired",
  unauthenticated: "unauthenticated",
  forbidden: "forbidden",
  not_found: "doc_not_found",
};

export function boardAuthentication(authenticate: Authenticate): Partial<Configuration> {
  return {
    beforeHandleAwareness: awarenessIdentity(),
    async onAuthenticate({ documentName, token, connectionConfig }) {
      try {
        const { userId, name, spaceId, access, guestExpiresAt } = await authenticate({ token, documentName });
        connectionConfig.readOnly = access === "view";
        return { userId, name, spaceId, guestExpiresAt };
      } catch (error) {
        const reason = REFUSAL_REASONS[(error as { code?: string }).code ?? ""];
        if (!reason) throw error;
        throw { reason };
      }
    },
  };
}

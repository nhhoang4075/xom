/** Types of the protocol DTOs (the protocol package exports the zod schemas; types are inferred here). */
import type * as P from "@xom/protocol";
import type { z } from "zod";

export type Me = z.infer<typeof P.Me>;
export type AuthResult = z.infer<typeof P.AuthResult>;
export type UpdateMeRequest = z.infer<typeof P.UpdateMeRequest>;
export type Space = z.infer<typeof P.Space>;
export type CreateSpaceRequest = z.infer<typeof P.CreateSpaceRequest>;
export type Member = z.infer<typeof P.Member>;
export type Invite = z.infer<typeof P.Invite>;
export type InvitePreview = z.infer<typeof P.InvitePreview>;
export type CreateInviteRequest = z.infer<typeof P.CreateInviteRequest>;
export type ConnectionTokenResponse = z.infer<typeof P.ConnectionTokenResponse>;

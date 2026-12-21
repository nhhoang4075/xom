# Spaces feature

Purpose: create and read spaces, manage members and their settings, and invites. Spec: `spec/05-api.md` §8 (spaces and members groups).

## Files

| File | Responsibility |
| --- | --- |
| `spaces.controller.ts` | All space, member and invite routes. |
| `bans.controller.ts` | `POST /spaces/:spaceId/bans` and `DELETE /spaces/:spaceId/bans/:userId`. |
| `reports.controller.ts` | `GET /spaces/:spaceId/reports`. |
| `spaces.module.ts` | Lists the three controllers. |

## Endpoints (all under `/v1`)

| Route | Auth | Behaviour |
| --- | --- | --- |
| `GET /templates` | public | The four templates (`listTemplates`). |
| `GET /spaces` | optional | Discovers public spaces, or finds one by exact `slug` (also unlisted). Signed cursor. |
| `POST /spaces/:spaceId/members` | user | Joins a public or unlisted space without an invite; answers `Member`/201. Full space: 409 `quota_exceeded`. |
| `GET /spaces/:spaceId/zones` | user | Zones of the space, for members. |
| `POST /spaces` | user | Creates a space; the creator becomes `owner`. Needs an `Idempotency-Key` (handled by `IdempotencyInterceptor`). |
| `GET /spaces/:spaceId` | optional | Space info. Who may see it depends on `visibility` and the viewer. |
| `PATCH /spaces/:spaceId` | user | Edits name, description, visibility, slug (403 `level_required` until space level 3), `joinPolicy` (`open` only for now), `timezone` (owner only, once a day, 409 `quota_exceeded`) and the photo. Answers the `Space`. |
| `POST /spaces/:spaceId/photo-uploads` | user | Owner/Admin upload ticket for a WebP or JPEG space photo, with a 2 MB limit and a five-minute expiry. The extension matches the content type. 201. |
| `PATCH /spaces/:spaceId/zones/:zoneId` | user | Renames a zone; owner or admin. 409 if the name is taken. |
| `GET /spaces/:spaceId/members` | user | Members, filtered by `role`, paged with a cursor. |
| `GET /spaces/:spaceId/members/me/settings` | user | The caller's member settings. |
| `PATCH /spaces/:spaceId/members/me/settings` | user | Partial edit (mute notifications, pin). |
| `PATCH /spaces/:spaceId/members/:userId` | user | Changes a member's role (`admin`, `member`, `guest`). `userId = me` means the caller. |
| `DELETE /spaces/:spaceId/members/:userId` | user | Removes a member, or leaves when `userId = me`. Answers 204. Publishes `member.left` (`removed` or `left`). |
| `POST /spaces/:spaceId/bans` | user | Bans a member with a lower role and removes them in one transaction; answers 204. Publishes `member.left` (`banned`) after the commit; a bus failure is logged and the answer is still 204. |
| `DELETE /spaces/:spaceId/bans/:userId` | user | Lifts a ban; idempotent, does not add the member back. Answers 204. |
| `GET /spaces/:spaceId/reports` | user | The space's reports for `owner` and `admin`, filtered by `state`, paged with a cursor. |
| `GET /spaces/:spaceId/invites` | user | Invites of the space; needs management rights. |
| `POST /spaces/:spaceId/invites` | user | Creates an invite link or code. |
| `DELETE /spaces/:spaceId/invites/:inviteId` | user | Revokes an invite. Answers 204. |
| `GET /invites/:code` | public | Previews an invite (space name and so on) before accepting. |
| `POST /invites/:code/accept` | user | The signed-in person joins the space. |

## Notes

- Permissions and role rules are in `packages/services` and `packages/core`. The controller only passes the caller's id (`AuthUserId`) and the validated input to the use case.
- `POST /spaces` has its own rate limit in the contract (5 per day per user, as the API test checks).
- A private space that the caller cannot see answers 404, not 403 (checked by the REST conventions test).

## Testing

`test/api.test.ts` covers discovery and join, that the deferred zone access routes are not installed (404, also for the owner), space creation, the invite flow, member lists, idempotent replay and conflict, the endpoint rate limit, and rollback on a failed idempotency completion.

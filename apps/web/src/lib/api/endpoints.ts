import type {
  ConnectionTokenResponse,
  CreateMeetupRequest,
  CreateSpaceRequest,
  EmailLoginResult,
  Invite,
  InvitePreview,
  Me,
  Meetup,
  MeetupRsvp,
  Member,
  MemberSettings,
  PhotoUploadRequest,
  PhotoUploadResponse,
  Profile,
  Space,
  UpdateLookRequest,
  UpdateMeetupRequest,
  UpdateMemberSettingsRequest,
  UpdateMeRequest,
  UpdateUserSettingsRequest,
  UpdateZoneRequest,
  UserSettings,
  UserSummary,
  Zone,
} from "@xom/protocol";
import { apiPath } from "@xom/protocol";
import { API_URL, accessTokens, request, seg } from "#src/lib/api/client.ts";

export const api = {
  startEmail: (email: string, redirectPath?: string) =>
    request<void>("POST", "/auth/email/start", {
      email,
      humanCheckToken: "dev",
      ...(redirectPath ? { redirectPath } : {}),
    }),
  verifyEmail: async (token: string) => {
    const out = await request<EmailLoginResult>("POST", "/auth/email/verify", { token });
    accessTokens.set(out);
    return out;
  },
  refresh: () => accessTokens.refresh(),
  logout: async () => {
    try {
      await request<void>("POST", "/auth/logout");
    } finally {
      accessTokens.clear();
    }
  },
  googleStartUrl: (redirectPath = "/") =>
    `${API_URL}${apiPath("/auth/google/start")}?redirectPath=${encodeURIComponent(redirectPath)}`,
  me: () => request<Me>("GET", "/me"),
  updateMe: (patch: UpdateMeRequest) => request<Me>("PATCH", "/me", patch),
  updateLook: (body: UpdateLookRequest) => request<Me>("PUT", "/me/look", body),
  createPhotoUpload: (req: PhotoUploadRequest) =>
    request<PhotoUploadResponse>("POST", "/me/photo-uploads", req),
  mySpaces: () => request<{ items: { space: Space; memberSettings: MemberSettings }[] }>("GET", "/me/spaces"),
  memberSettings: (spaceId: string) =>
    request<MemberSettings>("GET", `/spaces/${seg(spaceId)}/members/me/settings`),
  updateMemberSettings: (spaceId: string, patch: UpdateMemberSettingsRequest) =>
    request<MemberSettings>("PATCH", `/spaces/${seg(spaceId)}/members/me/settings`, patch),
  createSpace: (body: CreateSpaceRequest) =>
    request<Space>("POST", "/spaces", body, { headers: { "Idempotency-Key": crypto.randomUUID() } }),
  discoverSpaces: (cursor?: string) =>
    request<{ items: Space[]; nextCursor: string | null }>(
      "GET",
      `/spaces?limit=12${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`,
    ),
  joinSpace: (spaceId: string) => request<Member>("POST", `/spaces/${seg(spaceId)}/members`),
  space: (spaceId: string) => request<Space>("GET", `/spaces/${seg(spaceId)}`),
  updateZone: (spaceId: string, zoneId: string, patch: UpdateZoneRequest) =>
    request<Zone>("PATCH", `/spaces/${seg(spaceId)}/zones/${seg(zoneId)}`, patch),
  members: (spaceId: string) =>
    request<{ items: Member[] }>("GET", `/spaces/${seg(spaceId)}/members?limit=100`),
  createInvite: (spaceId: string) => request<Invite>("POST", `/spaces/${seg(spaceId)}/invites`, {}),
  invitePreview: (code: string) => request<InvitePreview>("GET", `/invites/${encodeURIComponent(code)}`),
  acceptInvite: (code: string) => request<Member>("POST", `/invites/${encodeURIComponent(code)}/accept`),
  connectionToken: (spaceId: string) =>
    request<ConnectionTokenResponse>("POST", "/connection-tokens", { spaceId }),
  profile: (handle: string) => request<Profile>("GET", `/users/${seg(handle)}`),
  settings: () => request<UserSettings>("GET", "/me/settings"),
  updateSettings: (patch: UpdateUserSettingsRequest) => request<UserSettings>("PATCH", "/me/settings", patch),
  follow: (targetKind: "user" | "space", targetId: string) =>
    request<void>("POST", "/follows", { targetKind, targetId }),
  unfollow: (targetKind: "user" | "space", targetId: string) =>
    request<void>(
      "DELETE",
      `/follows?targetKind=${encodeURIComponent(targetKind)}&targetId=${encodeURIComponent(targetId)}`,
    ),
  followers: (userId: string, cursor?: string) =>
    request<{ items: UserSummary[]; nextCursor: string | null }>(
      "GET",
      `/users/${seg(userId)}/followers${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ""}`,
    ),
  following: (userId: string, cursor?: string) =>
    request<{
      items: {
        targetKind: "user" | "space";
        targetId: string;
        name: string;
        handle: string | null;
        photoKey: string | null;
      }[];
      nextCursor: string | null;
    }>("GET", `/users/${seg(userId)}/following${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ""}`),
  zones: (spaceId: string) => request<{ items: Zone[] }>("GET", `/spaces/${seg(spaceId)}/zones`),
  listMeetups: (spaceId: string, from: string, to: string) =>
    request<{ items: Meetup[] }>(
      "GET",
      `/spaces/${seg(spaceId)}/meetups?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`,
    ),
  createMeetup: (spaceId: string, body: CreateMeetupRequest) =>
    request<Meetup>("POST", `/spaces/${seg(spaceId)}/meetups`, body, {
      headers: { "Idempotency-Key": crypto.randomUUID() },
    }),
  getMeetup: (meetupId: string) => request<Meetup>("GET", `/meetups/${seg(meetupId)}`),
  updateMeetup: (meetupId: string, body: UpdateMeetupRequest) =>
    request<Meetup>("PATCH", `/meetups/${seg(meetupId)}`, body),
  cancelMeetup: (meetupId: string) => request<void>("DELETE", `/meetups/${seg(meetupId)}`),
  setRsvp: (meetupId: string, answer: MeetupRsvp["answer"]) =>
    request<Meetup>("PUT", `/meetups/${seg(meetupId)}/rsvp`, { answer }),
  listRsvps: (meetupId: string) =>
    request<{ items: MeetupRsvp[] }>("GET", `/meetups/${seg(meetupId)}/rsvps`),
};

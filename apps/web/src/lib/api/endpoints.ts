import type {
  BanRequest,
  BoardPage,
  CalendarFeed,
  ChatMessageV2Dto,
  CollabDoc,
  Comment,
  ConnectionTokenResponse,
  CreateBoardPageRequest,
  CreateChatImageRequest,
  CreateCommentRequest,
  CreateFileRequest,
  CreateFileResponse,
  CreateInviteRequest,
  CreateMeetupRequest,
  CreatePostRequest,
  CreateRadioTrackRequest,
  CreateReportRequest,
  CreateSpaceRequest,
  DmThreadV2,
  DownloadUrl,
  EmailLoginResult,
  FileDto,
  FilePreview,
  FileQuota,
  FocusStats,
  Fund,
  FundContributionRequest,
  Invite,
  InvitePreview,
  Item,
  JoinRequest,
  LedgerEntry,
  ListOnlineFriendsResponse,
  ListUserItemsResponse,
  ListUserSpacesResponse,
  MarkNotificationsReadRequest,
  Me,
  Meetup,
  MeetupAttendance,
  MeetupRsvp,
  Member,
  MemberSettings,
  MoveSpaceItemRequest,
  MyWallets,
  Notification,
  OpenBoardResponse,
  PhotoUploadRequest,
  PhotoUploadResponse,
  Post,
  Profile,
  Purchase,
  PurchaseResult,
  PushSubscriptionRequest,
  RadioPlaylist,
  RadioTrack,
  RadioTrackStream,
  ReactionRequest,
  RecordingDto,
  RenameBoardPageRequest,
  Report,
  ResolveJoinRequestRequest,
  ResolveReportRequest,
  SearchResult,
  ShowBoardPageRequest,
  Space,
  SpaceBan,
  SpaceItem,
  SpacePurchaseRequest,
  UpdateLookRequest,
  UpdateMeetupRequest,
  UpdateMemberRequest,
  UpdateMemberSettingsRequest,
  UpdateMeRequest,
  UpdatePostRequest,
  UpdateSpaceRequest,
  UpdateUserSettingsRequest,
  UpdateWhiteboardLibraryRequest,
  UpdateZoneRequest,
  UserItem,
  UserPurchaseRequest,
  UserSettings,
  UserSummary,
  Vote,
  WhiteboardLibrary,
  Zone,
} from "@xom/protocol";
import { apiPath } from "@xom/protocol";
import { API_URL, accessTokens, request, seg } from "#src/lib/api/client.ts";

const occurrenceQuery = (occurrence?: string) =>
  occurrence === undefined ? "" : `?occurrence=${encodeURIComponent(occurrence)}`;

export const api = {
  search: (q: string, kind?: "user" | "space") =>
    request<{ items: SearchResult[] }>(
      "GET",
      `/search?q=${encodeURIComponent(q)}${kind ? `&kind=${kind}` : ""}`,
    ),
  createChatImage: (body: CreateChatImageRequest) =>
    request<{ chatImageId: string; uploadUrl: string; uploadHeaders: Record<string, string> }>(
      "POST",
      "/chat-images",
      body,
    ),
  completeChatImage: (chatImageId: string) =>
    request<{ chatImageId: string }>("POST", `/chat-images/${seg(chatImageId)}/complete`),
  privateChatImageUrl: (chatMessageId: string, chatImageId: string) =>
    request<DownloadUrl>(
      "GET",
      `/chat-messages/${seg(chatMessageId)}/image?chatImageId=${encodeURIComponent(chatImageId)}`,
    ),
  radioPlaylist: (spaceId: string) => request<RadioPlaylist>("GET", `/spaces/${seg(spaceId)}/radio-tracks`),
  createRadioTrack: (spaceId: string, body: CreateRadioTrackRequest) =>
    request<{ trackId: string; uploadUrl: string; uploadHeaders: Record<string, string> }>(
      "POST",
      `/spaces/${seg(spaceId)}/radio-tracks`,
      body,
    ),
  completeRadioTrack: (trackId: string) =>
    request<RadioTrack>("POST", `/radio-tracks/${seg(trackId)}/complete`, { rightsConfirmed: true }),
  addRadioDiscTrack: (spaceId: string, discId: string) =>
    request<RadioPlaylist>("PUT", `/spaces/${seg(spaceId)}/radio-tracks/discs/${seg(discId)}`),
  radioTrackStream: (trackId: string) =>
    request<RadioTrackStream>("GET", `/radio-tracks/${seg(trackId)}/stream`),
  orderRadioTracks: (spaceId: string, trackIds: string[]) =>
    request<RadioPlaylist>("PUT", `/spaces/${seg(spaceId)}/radio-tracks/order`, { trackIds }),
  deleteRadioTrack: (trackId: string) => request<void>("DELETE", `/radio-tracks/${seg(trackId)}`),
  startEmail: (email: string, humanCheckToken: string, redirectPath?: string) =>
    request<void>("POST", "/auth/email/start", {
      email,
      humanCheckToken,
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
  myWallets: () => request<MyWallets>("GET", "/me/wallets"),
  focusStats: (days: number) => request<FocusStats>("GET", `/me/focus-stats?days=${days}`),
  myItems: () => request<{ items: UserItem[] }>("GET", "/me/items"),
  onlineFriends: () => request<ListOnlineFriendsResponse>("GET", "/me/friends/online"),
  buyWearable: (body: UserPurchaseRequest, idempotencyKey: string) =>
    request<Purchase>("POST", "/me/purchases", body, { headers: { "Idempotency-Key": idempotencyKey } }),
  postPhotoUrl: (photoKey: string) => request<{ url: string }>("GET", `/post-photo-urls/${photoKey}`),
  createPostPhotoUpload: (req: PhotoUploadRequest) =>
    request<PhotoUploadResponse>("POST", "/me/post-photo-uploads", req),
  createPhotoUpload: (req: PhotoUploadRequest) =>
    request<PhotoUploadResponse>("POST", "/me/photo-uploads", req),
  createSpacePhotoUpload: (spaceId: string, req: PhotoUploadRequest) =>
    request<PhotoUploadResponse>("POST", `/spaces/${seg(spaceId)}/photo-uploads`, req),
  mySpaces: () => request<{ items: { space: Space; memberSettings: MemberSettings }[] }>("GET", "/me/spaces"),
  memberSettings: (spaceId: string) =>
    request<MemberSettings>("GET", `/spaces/${seg(spaceId)}/members/me/settings`),
  updateMemberSettings: (spaceId: string, patch: UpdateMemberSettingsRequest) =>
    request<MemberSettings>("PATCH", `/spaces/${seg(spaceId)}/members/me/settings`, patch),
  createSpace: (body: CreateSpaceRequest) =>
    request<Space>("POST", "/spaces", body, { headers: { "Idempotency-Key": crypto.randomUUID() } }),
  discoverSpaces: (cursor?: string, q?: string) =>
    request<{ items: Space[]; nextCursor: string | null }>(
      "GET",
      `/spaces?limit=12${q ? `&q=${encodeURIComponent(q)}` : ""}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`,
    ),
  joinSpace: (spaceId: string) => request<Member>("POST", `/spaces/${seg(spaceId)}/members`),
  createJoinRequest: (spaceId: string) =>
    request<JoinRequest>("POST", `/spaces/${seg(spaceId)}/join-requests`),
  myJoinRequest: (spaceId: string) => request<JoinRequest>("GET", `/spaces/${seg(spaceId)}/join-requests/me`),
  joinRequests: (spaceId: string, cursor?: string) =>
    request<{ items: JoinRequest[]; nextCursor: string | null }>(
      "GET",
      `/spaces/${seg(spaceId)}/join-requests?limit=20${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`,
    ),
  resolveJoinRequest: (joinRequestId: string, body: ResolveJoinRequestRequest) =>
    request<JoinRequest>("PATCH", `/join-requests/${seg(joinRequestId)}`, body),
  cancelJoinRequest: (joinRequestId: string) =>
    request<void>("DELETE", `/join-requests/${seg(joinRequestId)}`),
  space: (spaceId: string) => request<Space>("GET", `/spaces/${seg(spaceId)}`),
  furniture: () => request<{ items: Item[] }>("GET", "/items?kind=furniture"),
  storedSpaceItems: (spaceId: string) =>
    request<{ items: SpaceItem[] }>("GET", `/spaces/${seg(spaceId)}/items?stored=true`),
  moveSpaceItem: (spaceItemId: string, body: MoveSpaceItemRequest) =>
    request<SpaceItem>("PATCH", `/space-items/${seg(spaceItemId)}`, body),
  storeSpaceItem: (spaceItemId: string) => request<void>("DELETE", `/space-items/${seg(spaceItemId)}`),
  buyForSpace: (spaceId: string, body: SpacePurchaseRequest, idempotencyKey: string) =>
    request<PurchaseResult>("POST", `/spaces/${seg(spaceId)}/purchases`, body, {
      headers: { "Idempotency-Key": idempotencyKey },
    }),
  votes: (spaceId: string) =>
    request<{ items: Vote[]; nextCursor: string | null }>("GET", `/spaces/${seg(spaceId)}/votes`),
  castBallot: (voteId: string, ballot: "yes" | "no") =>
    request<Vote>("PUT", `/votes/${seg(voteId)}/ballot`, { ballot }),
  cancelVote: (voteId: string) => request<void>("DELETE", `/votes/${seg(voteId)}`),
  fund: (spaceId: string) => request<Fund>("GET", `/spaces/${seg(spaceId)}/fund`),
  fundLedger: (spaceId: string, cursor?: string) =>
    request<{ items: LedgerEntry[]; nextCursor: string | null }>(
      "GET",
      `/spaces/${seg(spaceId)}/ledger?limit=20${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`,
    ),
  myLedger: (limit: number, currency: LedgerEntry["currency"] = "coin") =>
    request<{ items: LedgerEntry[]; nextCursor: string | null }>(
      "GET",
      `/me/ledger?currency=${currency}&limit=${limit}`,
    ),
  contributeToFund: (spaceId: string, body: FundContributionRequest, idempotencyKey: string) =>
    request<Fund>("POST", `/spaces/${seg(spaceId)}/fund/contributions`, body, {
      headers: { "Idempotency-Key": idempotencyKey },
    }),
  updateSpace: (spaceId: string, patch: UpdateSpaceRequest) =>
    request<Space>("PATCH", `/spaces/${seg(spaceId)}`, patch),
  zones: (spaceId: string) => request<{ items: Zone[] }>("GET", `/spaces/${seg(spaceId)}/zones`),
  updateZone: (spaceId: string, zoneId: string, patch: UpdateZoneRequest) =>
    request<Zone>("PATCH", `/spaces/${seg(spaceId)}/zones/${seg(zoneId)}`, patch),
  listSpaceFiles: (spaceId: string, opts: { q?: string; deleted?: boolean; cursor?: string } = {}) => {
    const params = new URLSearchParams();
    const query = opts.q?.trim();
    if (query) params.set("q", query);
    if (opts.deleted !== undefined) params.set("deleted", String(opts.deleted));
    if (opts.cursor) params.set("cursor", opts.cursor);
    const search = params.toString();
    return request<{ items: FileDto[]; nextCursor: string | null }>(
      "GET",
      `/spaces/${seg(spaceId)}/files${search ? `?${search}` : ""}`,
    );
  },
  listSpaceRecordings: (spaceId: string, cursor?: string) =>
    request<{ items: RecordingDto[]; nextCursor: string | null }>(
      "GET",
      `/spaces/${seg(spaceId)}/recordings${cursor ? `?cursor=${seg(cursor)}` : ""}`,
    ),
  recordingDownloadUrl: (recordingId: string) =>
    request<DownloadUrl>("GET", `/recordings/${seg(recordingId)}/download`),
  getRecordingPlayback: (recordingId: string) =>
    request<DownloadUrl>("GET", `/recordings/${seg(recordingId)}/playback`),
  deleteRecording: (recordingId: string) => request<void>("DELETE", `/recordings/${seg(recordingId)}`),
  fileQuota: (spaceId: string) => request<FileQuota>("GET", `/spaces/${seg(spaceId)}/file-quota`),
  createFile: (spaceId: string, body: CreateFileRequest) =>
    request<CreateFileResponse>("POST", `/spaces/${seg(spaceId)}/files`, body),
  completeFile: (fileId: string) => request<FileDto>("POST", `/files/${seg(fileId)}/complete`),
  chatImageUrl: (fileId: string) => request<DownloadUrl>("GET", `/files/${seg(fileId)}/chat-image`),
  fileDownloadUrl: (fileId: string) => request<DownloadUrl>("GET", `/files/${seg(fileId)}/download`),
  filePreview: (fileId: string) => request<FilePreview>("GET", `/files/${seg(fileId)}/preview`),
  deleteFile: (fileId: string) => request<void>("DELETE", `/files/${seg(fileId)}`),
  purgeFile: (fileId: string) => request<void>("DELETE", `/files/${seg(fileId)}/permanent`),
  restoreFile: (fileId: string) => request<FileDto>("POST", `/files/${seg(fileId)}/restore`),
  whiteboardLibrary: (spaceId: string) =>
    request<WhiteboardLibrary>("GET", `/spaces/${seg(spaceId)}/whiteboard-library`),
  saveWhiteboardLibrary: (spaceId: string, body: UpdateWhiteboardLibraryRequest) =>
    request<WhiteboardLibrary>("PUT", `/spaces/${seg(spaceId)}/whiteboard-library`, body),
  boardPages: (spaceId: string) =>
    request<{ items: BoardPage[] }>("GET", `/spaces/${seg(spaceId)}/board-pages`),
  createBoardPage: (spaceId: string, body: CreateBoardPageRequest) =>
    request<BoardPage>("POST", `/spaces/${seg(spaceId)}/board-pages`, body),
  renameBoardPage: (pageId: string, body: RenameBoardPageRequest) =>
    request<BoardPage>("PATCH", `/board-pages/${seg(pageId)}`, body),
  deleteBoardPage: (pageId: string) => request<void>("DELETE", `/board-pages/${seg(pageId)}`),
  duplicateBoardPage: (pageId: string) => request<BoardPage>("POST", `/board-pages/${seg(pageId)}/duplicate`),
  showBoardPage: (itemId: string, body: ShowBoardPageRequest) =>
    request<unknown>("PUT", `/space-items/${seg(itemId)}/board-page`, body),
  openBoardPage: (itemId: string) =>
    request<OpenBoardResponse>("POST", `/space-items/${seg(itemId)}/board-page/open`),
  boards: (spaceId: string) =>
    request<{ items: CollabDoc[] }>("GET", `/spaces/${seg(spaceId)}/collab-docs?kind=board&limit=100`),
  members: (spaceId: string, cursor?: string) =>
    request<{ items: Member[]; nextCursor: string | null }>(
      "GET",
      `/spaces/${seg(spaceId)}/members?limit=100${cursor ? `&cursor=${seg(cursor)}` : ""}`,
    ),
  updateMember: (spaceId: string, userId: string, body: UpdateMemberRequest) =>
    request<Member>("PATCH", `/spaces/${seg(spaceId)}/members/${seg(userId)}`, body),
  removeMember: (spaceId: string, userId: string) =>
    request<void>("DELETE", `/spaces/${seg(spaceId)}/members/${seg(userId)}`),
  spaceBans: (spaceId: string, cursor?: string) =>
    request<{ items: SpaceBan[]; nextCursor: string | null }>(
      "GET",
      `/spaces/${seg(spaceId)}/bans?limit=20${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`,
    ),
  banMember: (spaceId: string, body: BanRequest) =>
    request<void>("POST", `/spaces/${seg(spaceId)}/bans`, body),
  unbanMember: (spaceId: string, userId: string) =>
    request<void>("DELETE", `/spaces/${seg(spaceId)}/bans/${seg(userId)}`),
  createReport: (body: CreateReportRequest) => request<Report>("POST", "/reports", body),
  openReports: (spaceId: string, cursor?: string) =>
    request<{ items: Report[]; nextCursor: string | null }>(
      "GET",
      `/spaces/${seg(spaceId)}/reports?state=open&limit=20${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`,
    ),
  resolveReport: (reportId: string, body: ResolveReportRequest) =>
    request<Report>("PATCH", `/reports/${seg(reportId)}`, body),
  invites: (spaceId: string) => request<{ items: Invite[] }>("GET", `/spaces/${seg(spaceId)}/invites`),
  createInvite: (spaceId: string, body: CreateInviteRequest = {}) =>
    request<Invite>("POST", `/spaces/${seg(spaceId)}/invites`, body),
  revokeInvite: (spaceId: string, inviteId: string) =>
    request<void>("DELETE", `/spaces/${seg(spaceId)}/invites/${seg(inviteId)}`),
  invitePreview: (code: string) => request<InvitePreview>("GET", `/invites/${encodeURIComponent(code)}`),
  acceptInvite: (code: string) => request<Member>("POST", `/invites/${encodeURIComponent(code)}/accept`),
  connectionToken: (spaceId: string) =>
    request<ConnectionTokenResponse>("POST", "/connection-tokens", { spaceId }),
  profile: (handle: string) => request<Profile>("GET", `/users/${seg(handle)}`),
  userPosts: (userId: string, cursor?: string) =>
    request<{ items: Post[]; nextCursor: string | null }>(
      "GET",
      `/users/${seg(userId)}/posts${cursor ? `?cursor=${seg(cursor)}` : ""}`,
    ),
  userSpaces: (userId: string, cursor?: string) =>
    request<ListUserSpacesResponse>(
      "GET",
      `/users/${seg(userId)}/spaces${cursor ? `?cursor=${seg(cursor)}` : ""}`,
    ),
  userItems: (userId: string) => request<ListUserItemsResponse>("GET", `/users/${seg(userId)}/items`),

  settings: () => request<UserSettings>("GET", "/me/settings"),
  updateSettings: (patch: UpdateUserSettingsRequest) => request<UserSettings>("PATCH", "/me/settings", patch),
  listNotifications: (opts?: { unreadOnly?: boolean; cursor?: string; limit?: number }) => {
    const params = new URLSearchParams();
    if (opts?.unreadOnly !== undefined) params.set("unreadOnly", String(opts.unreadOnly));
    if (opts?.cursor) params.set("cursor", opts.cursor);
    if (opts?.limit !== undefined) params.set("limit", String(opts.limit));
    const query = params.toString();
    return request<{ items: Notification[]; nextCursor: string | null }>(
      "GET",
      `/notifications${query ? `?${query}` : ""}`,
    );
  },
  unreadNotificationCount: () => request<{ unreadCount: number }>("GET", "/notifications/unread-count"),
  markNotificationsRead: (body: MarkNotificationsReadRequest) =>
    request<void>("POST", "/notifications/read", body),
  registerPushSubscription: (body: PushSubscriptionRequest) =>
    request<void>("POST", "/push-subscriptions", body),
  deletePushSubscription: (endpoint: string) =>
    request<void>("DELETE", `/push-subscriptions?endpoint=${encodeURIComponent(endpoint)}`),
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
  listSpaceChat: (
    spaceId: string,
    opts: { channel: "space" | "zone"; zoneId?: string; cursor?: string; limit?: number },
  ) => {
    const params = new URLSearchParams({ channel: opts.channel });
    if (opts.zoneId) params.set("zoneId", opts.zoneId);
    if (opts.cursor) params.set("cursor", opts.cursor);
    if (opts.limit !== undefined) params.set("limit", String(opts.limit));
    return request<{ items: ChatMessageV2Dto[]; nextCursor: string | null }>(
      "GET",
      `/spaces/${seg(spaceId)}/chat-messages?${params.toString()}`,
      undefined,
      { version: 2 },
    );
  },
  listDmThreads: (opts?: { cursor?: string; limit?: number }) => {
    const params = new URLSearchParams();
    if (opts?.cursor) params.set("cursor", opts.cursor);
    if (opts?.limit !== undefined) params.set("limit", String(opts.limit));
    const qs = params.toString();
    return request<{ items: DmThreadV2[]; nextCursor: string | null }>(
      "GET",
      `/me/dm-threads${qs ? `?${qs}` : ""}`,
      undefined,
      { version: 2 },
    );
  },
  listDmMessages: (userId: string, opts?: { cursor?: string; limit?: number }) => {
    const params = new URLSearchParams();
    if (opts?.cursor) params.set("cursor", opts.cursor);
    if (opts?.limit !== undefined) params.set("limit", String(opts.limit));
    const qs = params.toString();
    return request<{ items: ChatMessageV2Dto[]; nextCursor: string | null }>(
      "GET",
      `/me/dm-threads/${seg(userId)}${qs ? `?${qs}` : ""}`,
      undefined,
      { version: 2 },
    );
  },
  deleteChatMessage: (chatMessageId: string) =>
    request<void>("DELETE", `/chat-messages/${seg(chatMessageId)}`),
  listMeetups: (spaceId: string, from: string, to: string) =>
    request<{ items: Meetup[] }>(
      "GET",
      `/spaces/${seg(spaceId)}/meetups?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`,
    ),
  createMeetup: (spaceId: string, body: CreateMeetupRequest, idempotencyKey: string) =>
    request<Meetup>("POST", `/spaces/${seg(spaceId)}/meetups`, body, {
      headers: { "Idempotency-Key": idempotencyKey },
    }),
  getMeetup: (meetupId: string, occurrence?: string) =>
    request<Meetup>("GET", `/meetups/${seg(meetupId)}${occurrenceQuery(occurrence)}`),
  updateMeetup: (meetupId: string, body: UpdateMeetupRequest, occurrence?: string) =>
    request<Meetup>("PATCH", `/meetups/${seg(meetupId)}${occurrenceQuery(occurrence)}`, body),
  cancelMeetup: (meetupId: string, occurrence?: string) =>
    request<void>("DELETE", `/meetups/${seg(meetupId)}${occurrenceQuery(occurrence)}`),
  setRsvp: (meetupId: string, answer: MeetupRsvp["answer"]) =>
    request<Meetup>("PUT", `/meetups/${seg(meetupId)}/rsvp`, { answer }),
  listRsvps: (meetupId: string) => request<{ items: MeetupRsvp[] }>("GET", `/meetups/${seg(meetupId)}/rsvps`),
  listAttendance: (meetupId: string, occurrence?: string) =>
    request<{ items: MeetupAttendance[] }>(
      "GET",
      `/meetups/${seg(meetupId)}/attendance${occurrenceQuery(occurrence)}`,
    ),
  getCalendarFeed: () => request<CalendarFeed>("GET", "/me/calendar-feed"),
  rotateCalendarFeed: () => request<CalendarFeed>("POST", "/me/calendar-feed/rotate"),
  listComments: (targetKind: "post" | "meetup" | "file", targetId: string, cursor?: string) => {
    const params = new URLSearchParams({ targetKind, targetId });
    if (cursor) params.set("cursor", cursor);
    return request<{ items: Comment[]; nextCursor: string | null }>("GET", `/comments?${params.toString()}`);
  },
  createComment: (body: CreateCommentRequest) => request<Comment>("POST", "/comments", body),
  deleteComment: (commentId: string) => request<void>("DELETE", `/comments/${seg(commentId)}`),
  feed: (cursor?: string) =>
    request<{ items: Post[]; nextCursor: string | null }>(
      "GET",
      `/feed${cursor ? `?cursor=${seg(cursor)}` : ""}`,
    ),
  getPost: (postId: string) => request<Post>("GET", `/posts/${seg(postId)}`),
  createPost: (body: CreatePostRequest) => request<Post>("POST", "/posts", body),
  updatePost: (postId: string, body: UpdatePostRequest) =>
    request<Post>("PATCH", `/posts/${seg(postId)}`, body),
  deletePost: (postId: string) => request<void>("DELETE", `/posts/${seg(postId)}`),
  addReaction: (body: ReactionRequest) => request<void>("PUT", "/reactions", body),
  removeReaction: ({ targetKind, targetId, emoji }: ReactionRequest) =>
    request<void>("DELETE", `/reactions?${new URLSearchParams({ targetKind, targetId, emoji })}`),
};

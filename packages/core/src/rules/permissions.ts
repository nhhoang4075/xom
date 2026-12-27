import { NEW_ACCOUNT_DAYS } from "./economy.ts";
import { requiresVote } from "./purchase.ts";
import type { Role } from "./zone.ts";

export type { Role };

export const PERMISSION_ACTIONS = [
  "space.update",
  "space.delete",
  "space.transfer",
  "space.change_template",
  "space.view_stats",
  "space.view_ledger",
  "member.invite",
  "member.set_role",
  "member.kick",
  "member.ban",
  "member.mute",
  "member.report",
  "zone.rename",
  "zone.configure",
  "zone.manage_access",
  "zone.edit_map",
  "zone.lock",
  "zone.unlock",
  "zone.knock",
  "zone.answer_knock",
  "zone.bypass_lock",
  "zone.stage_speak",
  "zone.stage_manage",
  "zone.rhythm_start",
  "zone.rhythm_stop",
  "fund.contribute",
  "fund.purchase",
  "vote.create",
  "vote.cast",
  "item.place",
  "item.move",
  "item.store",
  "item.upgrade",
  "recorder.start",
  "file.view",
  "file.upload",
  "file.delete",
  "file.pin",
  "file.report",
  "file.hide",
  "file.restore",
  "file.purge",
  "meetup.view",
  "meetup.create",
  "meetup.update",
  "meetup.reserve_zone",
  "meetup.rsvp",
  "chat.send_space",
  "chat.send_zone",
  "chat.delete_others",
  "guestbook.write",
  "guestbook.delete",
] as const;

export type PermissionAction = (typeof PERMISSION_ACTIONS)[number];

export interface PermissionCtx {
  isAuthor?: boolean;
  inZone?: boolean;
  zonePrivacy?: "open" | "private";
  zoneLockable?: boolean;
  hasZoneAccess?: boolean;
  targetRole?: Role;
  newRole?: Role;
  accountAgeDays?: number;
  price?: number;
  isLiveMeetupInvitee?: boolean;
  isLiveMeetupHost?: boolean;
  isRhythmStarter?: boolean;
  rhythmStarterInZone?: boolean;
  membersCanInvite?: boolean;
  invitedToStage?: boolean;
  allConsented?: boolean;
  isVisitor?: boolean;
}

const RANK: Record<Role, number> = { owner: 3, admin: 2, member: 1, guest: 0 };

export function outranks(a: Role, b: Role): boolean {
  return RANK[a] > RANK[b];
}

const isStaff = (r: Role) => r === "owner" || r === "admin";

export function canRequestRecording(role: Role, isLiveMeetupHost = false): boolean {
  return isStaff(role) || (role === "member" && isLiveMeetupHost);
}

export function canStopRecording(role: Role, userId: string, byUserId: string): boolean {
  return isStaff(role) || userId === byUserId;
}

const isMember = (r: Role) => r !== "guest";
export const canReadRecording = isMember;
export const canDeleteRecording = isStaff;
const zoneOk = (c: PermissionCtx) => c.zonePrivacy !== "private" || c.hasZoneAccess === true;
const matureAccount = (c: PermissionCtx) => (c.accountAgeDays ?? 0) >= NEW_ACCOUNT_DAYS;

type Rule = (role: Role, ctx: PermissionCtx) => boolean;

const RULES: Record<PermissionAction, Rule> = {
  "space.update": (r) => isStaff(r),
  "space.delete": (r) => r === "owner",
  "space.transfer": (r) => r === "owner",
  "space.change_template": (r) => r === "owner",
  "space.view_stats": (r) => isStaff(r),
  "space.view_ledger": (r) => isMember(r),

  "member.invite": (r, c) => isStaff(r) || (r === "member" && c.membersCanInvite !== false),
  "member.set_role": (r, c) => {
    if (!c.targetRole || !c.newRole || c.newRole === "owner" || c.targetRole === "owner") return false;
    if (r === "owner") return true;
    if (r === "admin") return outranks(r, c.targetRole) && outranks(r, c.newRole);
    return false;
  },
  "member.kick": (r, c) => isStaff(r) && c.targetRole !== undefined && outranks(r, c.targetRole),
  "member.ban": (r, c) => isStaff(r) && c.targetRole !== undefined && outranks(r, c.targetRole),
  "member.mute": (r, c) =>
    (isStaff(r) && c.targetRole !== undefined && outranks(r, c.targetRole)) ||
    (c.isLiveMeetupHost === true && c.targetRole !== undefined && !isStaff(c.targetRole)),
  "member.report": () => true,

  "zone.rename": (r) => isStaff(r),
  "zone.configure": (r) => isStaff(r),
  "zone.manage_access": (r) => isStaff(r),
  "zone.edit_map": (r) => isStaff(r),
  "zone.lock": (r, c) =>
    isMember(r) && c.inZone === true && c.zonePrivacy !== "private" && c.zoneLockable !== false,
  "zone.unlock": (r, c) => isStaff(r) || (isMember(r) && c.inZone === true),
  "zone.knock": (_r, c) => c.inZone !== true,
  "zone.answer_knock": (_r, c) => c.inZone === true,
  "zone.bypass_lock": (_r, c) => c.isLiveMeetupInvitee === true && zoneOk(c),
  "zone.stage_speak": (r, c) => isStaff(r) || c.isLiveMeetupHost === true || c.invitedToStage === true,
  "zone.stage_manage": (r, c) => isStaff(r) || c.isLiveMeetupHost === true,
  "zone.rhythm_start": (r, c) => isMember(r) && c.inZone === true,
  "zone.rhythm_stop": (r, c) =>
    isStaff(r) || c.isRhythmStarter === true || (c.inZone === true && c.rhythmStarterInZone === false),

  "fund.contribute": (r) => isMember(r),
  "fund.purchase": (r, c) => isStaff(r) && c.price !== undefined && !requiresVote(c.price),
  "vote.create": (r, c) => isMember(r) && matureAccount(c),
  "vote.cast": (r, c) => isMember(r) && matureAccount(c),
  "item.place": (r) => isStaff(r),
  "item.move": (r) => isStaff(r),
  "item.store": (r) => isStaff(r),
  "item.upgrade": (r) => isStaff(r),
  "recorder.start": (r, c) => canRequestRecording(r, c.isLiveMeetupHost) && c.allConsented === true,

  "file.view": (r, c) => zoneOk(c) && (isMember(r) || r === "guest"),
  "file.upload": (r, c) => isMember(r) && zoneOk(c),
  "file.delete": (r, c) => isStaff(r) || (c.isAuthor === true && isMember(r)),
  "file.pin": (r) => isStaff(r),
  "file.report": () => true,
  "file.hide": (r) => isStaff(r),
  "file.restore": (r) => isStaff(r),
  "file.purge": (r) => isStaff(r),

  "meetup.view": (r, c) =>
    isStaff(r) || c.isLiveMeetupInvitee === true || c.isAuthor === true || c.zonePrivacy !== "private",
  "meetup.create": (r) => isMember(r),
  "meetup.update": (r, c) => isStaff(r) || (c.isAuthor === true && isMember(r)),
  "meetup.reserve_zone": (r, c) => isMember(r) && zoneOk(c),
  "meetup.rsvp": () => true,

  "chat.send_space": () => true,
  "chat.send_zone": (_r, c) => c.inZone === true,
  "chat.delete_others": (r) => isStaff(r),
  "guestbook.write": (_r, c) => c.isVisitor === true,
  "guestbook.delete": (r) => isStaff(r),
};

export function can(role: Role, action: PermissionAction, ctx: PermissionCtx = {}): boolean {
  if (ctx.isVisitor && action !== "guestbook.write" && action !== "member.report" && action !== "file.report")
    return false;
  return RULES[action](role, ctx);
}

export interface LiveMeetupMuteContext {
  hostUserId: string;
  zoneId: string;
  startsAt: number;
  endsAt: number;
}

export function canMuteMember(input: {
  byUserId: string;
  byRole: Role;
  targetUserId: string;
  targetRole: Role;
  targetZoneId: string | null;
  liveMeetups: readonly LiveMeetupMuteContext[];
  now: number;
}): boolean {
  const isLiveMeetupHost =
    input.targetZoneId !== null &&
    input.liveMeetups.some(
      (meetup) =>
        meetup.hostUserId === input.byUserId &&
        meetup.zoneId === input.targetZoneId &&
        meetup.startsAt <= input.now &&
        input.now < meetup.endsAt,
    );
  return (
    input.byUserId !== input.targetUserId &&
    can(input.byRole, "member.mute", { targetRole: input.targetRole, isLiveMeetupHost })
  );
}

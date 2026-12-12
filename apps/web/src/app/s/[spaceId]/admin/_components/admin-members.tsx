"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { can, type Role } from "@xom/core/rules";
import type { Member } from "@xom/protocol";
import { Button, Dialog, EmptyState, Field, Icon, Menu, type MenuItem, Select, Skeleton } from "@xom/ui";
import { Ellipsis, UserCog, UserMinus, Users } from "lucide-react";
import { useState } from "react";
import { Avatar } from "#src/components/avatar.tsx";
import { api } from "#src/lib/api/endpoints.ts";
import { useToast } from "#src/providers/toast.tsx";
import { AdminDate, AdminLoadError, AdminSaveError, RoleBadge, roleLabels } from "./admin-view.tsx";
import styles from "./space-admin.module.css";

const assignableRoles = ["admin", "member", "guest"] as const;

function MemberAction({
  action,
  member,
  role,
  onClose,
  onSave,
}: {
  action: "role" | "remove";
  member: Member;
  role: Role;
  onClose: () => void;
  onSave: (role?: Exclude<Role, "owner">) => Promise<void>;
}) {
  const [nextRole, setNextRole] = useState<Exclude<Role, "owner"> | "">("");
  const save = useMutation({ mutationFn: onSave, onSuccess: onClose });
  const options = assignableRoles
    .filter(
      (newRole) =>
        newRole !== member.role && can(role, "member.set_role", { targetRole: member.role, newRole }),
    )
    .map((value) => ({ value, label: roleLabels[value] }));
  const removing = action === "remove";

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !save.isPending) onClose();
      }}
      title={removing ? "Mời ra khỏi xóm" : "Đổi vai trò"}
      description={
        removing
          ? `${member.user.displayName} sẽ rời xóm và mất quyền truy cập của thành viên.`
          : `Đổi vai trò của ${member.user.displayName} trong xóm.`
      }
      actions={
        <>
          <Button disabled={save.isPending} onClick={onClose}>
            Hủy
          </Button>
          <Button
            variant={removing ? "danger" : "primary"}
            disabled={!removing && !nextRole}
            loading={save.isPending}
            onClick={() => {
              if (action === "remove") save.mutate(undefined);
              else if (nextRole) save.mutate(nextRole);
            }}
          >
            {save.isPending ? "Đang lưu…" : removing ? "Mời ra khỏi xóm" : "Lưu vai trò"}
          </Button>
        </>
      }
    >
      {removing ? null : (
        <Select
          label="Vai trò mới"
          placeholder="Chọn vai trò"
          options={options}
          value={nextRole}
          onValueChange={setNextRole}
          disabled={save.isPending}
        />
      )}
      <AdminSaveError error={save.error} />
    </Dialog>
  );
}

export function AdminMembers({
  spaceId,
  actorRole,
  actorId,
  queryKey,
}: {
  spaceId: string;
  actorRole: Role;
  actorId: string;
  queryKey: readonly string[];
}) {
  const [search, setSearch] = useState("");
  const [selection, setSelection] = useState<{ action: "role" | "remove"; member: Member }>();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const members = useQuery({
    queryKey,
    queryFn: async () => {
      const items: Member[] = [];
      let cursor: string | null = null;
      do {
        const result = await api.members(spaceId, cursor ?? undefined);
        items.push(...result.items);
        cursor = result.nextCursor;
      } while (cursor);
      return items;
    },
  });

  if (members.isPending) return <Skeleton variant="card" />;
  if (!members.data) {
    return <AdminLoadError message="Không tải được thành viên." retry={() => void members.refetch()} />;
  }

  const term = search.trim().toLocaleLowerCase("vi-VN").replace(/^@/, "");
  const filtered = members.data.filter(({ user }) =>
    [user.displayName, user.handle].some((value) => value.toLocaleLowerCase("vi-VN").includes(term)),
  );

  async function saveMember(
    { member, action }: NonNullable<typeof selection>,
    nextRole?: Exclude<Role, "owner">,
  ) {
    const userId = member.user.userId;
    if (action === "role") {
      if (!nextRole) return;
      const updated = await api.updateMember(spaceId, userId, { role: nextRole });
      queryClient.setQueryData<Member[]>(queryKey, (list) =>
        list?.map((item) => (item.user.userId === userId ? updated : item)),
      );
      toast.success("Đã đổi vai trò");
    } else {
      await api.removeMember(spaceId, userId);
      queryClient.setQueryData<Member[]>(queryKey, (list) =>
        list?.filter((item) => item.user.userId !== userId),
      );
      void queryClient.invalidateQueries({ queryKey: ["spaceAdmin", actorId, spaceId, "space"] });
      toast.success("Đã mời thành viên ra khỏi xóm");
    }
  }

  return (
    <>
      <div className={styles.toolbar}>
        <p className={styles.meta}>{members.data.length.toLocaleString("vi-VN")} người trong xóm</p>
        <Field
          label="Tìm thành viên"
          hideLabel
          type="search"
          placeholder="Tìm theo tên hoặc @tên"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
      </div>
      {filtered.length === 0 ? (
        <div className={styles.surface}>
          <EmptyState illustration={<Icon icon={Users} size={24} />} message="Không tìm thấy thành viên." />
        </div>
      ) : (
        <div className={styles.tableTray}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th scope="col">Tên</th>
                <th scope="col">Vai trò</th>
                <th scope="col">Ngày vào</th>
                <th scope="col">Hoạt động gần nhất</th>
                <th scope="col">
                  <span className="xom-visually-hidden">Thao tác</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((member) => {
                const { user, role } = member;
                const target = { targetRole: role };
                const actions: MenuItem[] = [];
                if (
                  user.userId !== actorId &&
                  assignableRoles.some(
                    (newRole) =>
                      newRole !== role && can(actorRole, "member.set_role", { ...target, newRole }),
                  )
                ) {
                  actions.push({
                    key: "role",
                    label: "Đổi vai trò",
                    icon: UserCog,
                    onSelect: () => setSelection({ action: "role", member }),
                  });
                }
                if (user.userId !== actorId && can(actorRole, "member.kick", target)) {
                  actions.push({
                    key: "remove",
                    label: "Mời ra khỏi xóm",
                    icon: UserMinus,
                    danger: true,
                    onSelect: () => setSelection({ action: "remove", member }),
                  });
                }
                return (
                  <tr key={user.userId}>
                    <th scope="row" className={styles.person}>
                      <div className={styles.rowIdentity}>
                        <Avatar
                          userId={user.userId}
                          photoKey={user.photoKey}
                          displayName={user.displayName}
                          size={32}
                        />
                        <div>
                          <strong>{user.displayName}</strong>
                          <span className={styles.meta}>@{user.handle}</span>
                        </div>
                      </div>
                    </th>
                    <td className={styles.role}>
                      <RoleBadge role={role} />
                    </td>
                    <td className={styles.detail} data-label="Ngày vào">
                      <AdminDate value={member.joinedAt} />
                    </td>
                    <td className={styles.detail} data-label="Hoạt động gần nhất">
                      <AdminDate value={member.lastSeenAt} withTime />
                    </td>
                    <td className={styles.rowActions}>
                      {actions.length > 0 && (
                        <Menu
                          align="end"
                          items={actions}
                          trigger={
                            <Button variant="icon" aria-label={`Thao tác với ${user.displayName}`}>
                              <Icon icon={Ellipsis} size={16} />
                            </Button>
                          }
                        />
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {selection && (
        <MemberAction
          {...selection}
          role={actorRole}
          onClose={() => setSelection(undefined)}
          onSave={(role) => saveMember(selection, role)}
        />
      )}
    </>
  );
}

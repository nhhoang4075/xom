"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { can, type Role } from "@xom/core/rules";
import { CreateInviteRequest, type Invite } from "@xom/protocol";
import { Button, Dialog, EmptyState, Field, Icon, Select, Skeleton } from "@xom/ui";
import { Copy, Link2, Plus, X } from "lucide-react";
import { useState } from "react";
import { api } from "#src/lib/api/endpoints.ts";
import { useToast } from "#src/providers/toast.tsx";
import { AdminDate, AdminLoadError, AdminSaveError, RoleBadge, roleLabels } from "./admin-view.tsx";
import styles from "./space-admin.module.css";

function CreateInvite({
  spaceId,
  actorRole,
  onCreated,
  onClose,
}: {
  spaceId: string;
  actorRole: Role;
  onCreated: (invite: Invite) => void;
  onClose: () => void;
}) {
  const defaults = CreateInviteRequest.parse({});
  const [role, setRole] = useState(defaults.role);
  const [hours, setHours] = useState(String(defaults.expiresInHours));
  const [uses, setUses] = useState(String(defaults.maxUses));
  const input = CreateInviteRequest.safeParse({
    role,
    expiresInHours: hours === "" ? null : Number(hours),
    maxUses: uses === "" ? null : Number(uses),
  });
  const create = useMutation({
    mutationFn: (body: CreateInviteRequest) => api.createInvite(spaceId, body),
    onSuccess: onCreated,
  });
  const roles = (["member", "guest", "admin"] as const)
    .filter(
      (newRole) => newRole !== "admin" || can(actorRole, "member.set_role", { targetRole: "guest", newRole }),
    )
    .map((value) => ({ value, label: roleLabels[value] }));

  return (
    <Dialog
      title="Tạo lời mời"
      open
      onOpenChange={(open) => {
        if (!open && !create.isPending) onClose();
      }}
    >
      <form
        className={styles.form}
        onSubmit={(event) => {
          event.preventDefault();
          if (input.success && !create.isPending) create.mutate(input.data);
        }}
      >
        <Select
          label="Vai trò"
          options={roles}
          value={role}
          onValueChange={setRole}
          disabled={create.isPending}
        />
        <Field
          label="Thời hạn (giờ)"
          type="number"
          min={1}
          max={720}
          hint="Để trống nếu không hết hạn."
          value={hours}
          onChange={(event) => setHours(event.target.value)}
          disabled={create.isPending}
        />
        <Field
          label="Số lượt dùng tối đa"
          type="number"
          min={1}
          max={1000}
          hint="Để trống nếu không giới hạn lượt dùng."
          value={uses}
          onChange={(event) => setUses(event.target.value)}
          disabled={create.isPending}
        />
        <AdminSaveError error={create.error} />
        <div className={styles.actions}>
          <Button disabled={create.isPending} onClick={onClose}>
            Hủy
          </Button>
          <Button type="submit" variant="primary" loading={create.isPending}>
            {create.isPending ? "Đang lưu…" : "Tạo lời mời"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

export function AdminInvites({
  spaceId,
  actorRole,
  queryKey,
}: {
  spaceId: string;
  actorRole: Role;
  queryKey: readonly string[];
}) {
  const [creating, setCreating] = useState(false);
  const [selected, setSelected] = useState<Invite>();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const invites = useQuery({ queryKey, queryFn: () => api.invites(spaceId) });
  const revoke = useMutation({
    mutationFn: (inviteId: string) => api.revokeInvite(spaceId, inviteId),
    onSuccess: (_, inviteId) => {
      queryClient.setQueryData<{ items: Invite[] }>(queryKey, (result) => ({
        items: result?.items.filter((invite) => invite.inviteId !== inviteId) ?? [],
      }));
      setSelected(undefined);
      toast.success("Đã thu hồi lời mời");
    },
  });

  if (invites.isPending) return <Skeleton variant="card" />;
  if (!invites.data)
    return <AdminLoadError message="Không tải được lời mời." retry={() => void invites.refetch()} />;

  async function copy(invite: Invite) {
    try {
      await navigator.clipboard.writeText(invite.url);
      toast.success("Đã sao chép link mời");
    } catch {
      toast.error("Không sao chép được. Hãy sao chép link trực tiếp từ danh sách.");
    }
  }

  return (
    <>
      <div className={styles.toolbar}>
        <p className={styles.meta}>
          {invites.data.items.length.toLocaleString("vi-VN")} lời mời còn hiệu lực
        </p>
        <Button variant="primary" onClick={() => setCreating(true)}>
          <Icon icon={Plus} size={16} /> Tạo lời mời
        </Button>
      </div>
      {invites.data.items.length === 0 ? (
        <div className={styles.surface}>
          <EmptyState
            illustration={<Icon icon={Link2} size={24} />}
            message="Chưa có lời mời còn hiệu lực."
          />
        </div>
      ) : (
        <ul className={styles.rows}>
          {invites.data.items.map((invite) => (
            <li key={invite.inviteId} className={styles.listRow}>
              <span className={styles.chip}>
                <Icon icon={Link2} size={16} />
              </span>
              <div className={styles.rowMain}>
                <a className={styles.inviteLink} href={invite.url} target="_blank" rel="noreferrer">
                  {invite.url}
                </a>
                <div className={styles.inviteDetails}>
                  <RoleBadge role={invite.role} />
                  <span className={styles.meta}>
                    {invite.useCount}
                    {invite.maxUses === null ? "" : `/${invite.maxUses}`} lượt dùng
                  </span>
                  <span className={styles.meta}>
                    {invite.expiresAt ? (
                      <>
                        Hết hạn <AdminDate value={invite.expiresAt} withTime />
                      </>
                    ) : (
                      "Không hết hạn"
                    )}
                  </span>
                </div>
              </div>
              <div className={styles.rowButtons}>
                <Button
                  variant="icon"
                  aria-label={`Sao chép lời mời ${invite.code}`}
                  onClick={() => void copy(invite)}
                >
                  <Icon icon={Copy} size={16} />
                </Button>
                <Button
                  variant="icon"
                  aria-label={`Thu hồi lời mời ${invite.code}`}
                  onClick={() => {
                    revoke.reset();
                    setSelected(invite);
                  }}
                >
                  <Icon icon={X} size={16} />
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {creating && (
        <CreateInvite
          spaceId={spaceId}
          actorRole={actorRole}
          onClose={() => setCreating(false)}
          onCreated={(invite) => {
            queryClient.setQueryData<{ items: Invite[] }>(queryKey, (result) => ({
              items: [invite, ...(result?.items ?? [])],
            }));
            setCreating(false);
            toast.success("Đã tạo lời mời");
          }}
        />
      )}
      {selected && (
        <Dialog
          title="Thu hồi lời mời"
          description="Link mời này sẽ hết hiệu lực ngay."
          open
          onOpenChange={(open) => {
            if (!open && !revoke.isPending) setSelected(undefined);
          }}
          actions={
            <>
              <Button disabled={revoke.isPending} onClick={() => setSelected(undefined)}>
                Hủy
              </Button>
              <Button
                variant="danger"
                loading={revoke.isPending}
                onClick={() => revoke.mutate(selected.inviteId)}
              >
                {revoke.isPending ? "Đang lưu…" : "Thu hồi lời mời"}
              </Button>
            </>
          }
        >
          <AdminSaveError error={revoke.error} />
        </Dialog>
      )}
    </>
  );
}

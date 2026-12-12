"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { UpdateZoneRequest, type Zone } from "@xom/protocol";
import { Badge, Button, Dialog, EmptyState, Field, Icon, Skeleton } from "@xom/ui";
import { DoorOpen, Pencil } from "lucide-react";
import { useState } from "react";
import { api } from "#src/lib/api/endpoints.ts";
import { useToast } from "#src/providers/toast.tsx";
import { AdminLoadError, AdminSaveError } from "./admin-view.tsx";
import styles from "./space-admin.module.css";

const zoneModeLabels: Record<Zone["mode"], string> = {
  talk: "Trò chuyện",
  quiet: "Yên lặng",
  stage: "Sân khấu",
};

function RenameRoom({
  zone,
  onClose,
  onSave,
}: {
  zone: Zone;
  onClose: () => void;
  onSave: (name: string) => Promise<void>;
}) {
  const [name, setName] = useState(zone.name);
  const save = useMutation({ mutationFn: () => onSave(name.trim()), onSuccess: onClose });
  const valid = UpdateZoneRequest.safeParse({ name }).success;

  return (
    <Dialog
      title="Đổi tên phòng"
      open
      onOpenChange={(open) => {
        if (!open && !save.isPending) onClose();
      }}
    >
      <form
        className={styles.form}
        onSubmit={(event) => {
          event.preventDefault();
          if (valid && name.trim() !== zone.name && !save.isPending) save.mutate();
        }}
      >
        <Field
          label="Tên phòng"
          value={name}
          onChange={(event) => setName(event.target.value)}
          required
          maxLength={40}
          disabled={save.isPending}
        />
        <AdminSaveError error={save.error} />
        <div className={styles.actions}>
          <Button disabled={save.isPending} onClick={onClose}>
            Hủy
          </Button>
          <Button
            type="submit"
            variant="primary"
            disabled={!valid || name.trim() === zone.name}
            loading={save.isPending}
          >
            {save.isPending ? "Đang lưu…" : "Lưu tên phòng"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

export function AdminRooms({ spaceId, queryKey }: { spaceId: string; queryKey: readonly string[] }) {
  const [selected, setSelected] = useState<Zone>();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const zones = useQuery({ queryKey, queryFn: () => api.zones(spaceId) });

  if (zones.isPending) return <Skeleton variant="card" />;
  if (!zones.data)
    return <AdminLoadError message="Không tải được danh sách phòng." retry={() => void zones.refetch()} />;

  return (
    <>
      {zones.data.items.length === 0 ? (
        <div className={styles.surface}>
          <EmptyState illustration={<Icon icon={DoorOpen} size={24} />} message="Xóm chưa có phòng." />
        </div>
      ) : (
        <ul className={styles.rows}>
          {zones.data.items.map((zone) => (
            <li key={zone.zoneId} className={styles.listRow}>
              <span className={styles.chip}>
                <Icon icon={DoorOpen} size={20} />
              </span>
              <div className={styles.rowMain}>
                <strong>{zone.name}</strong>
                <span className={styles.meta}>{zoneModeLabels[zone.mode]}</span>
              </div>
              <Badge>{zone.privacy === "open" ? "Công khai" : "Riêng tư"}</Badge>
              <Button variant="icon" aria-label={`Đổi tên ${zone.name}`} onClick={() => setSelected(zone)}>
                <Icon icon={Pencil} size={16} />
              </Button>
            </li>
          ))}
        </ul>
      )}
      {selected && (
        <RenameRoom
          zone={selected}
          onClose={() => setSelected(undefined)}
          onSave={async (name) => {
            const updated = await api.updateZone(spaceId, selected.zoneId, { name });
            queryClient.setQueryData<{ items: Zone[] }>(queryKey, (result) =>
              result
                ? { items: result.items.map((zone) => (zone.zoneId === updated.zoneId ? updated : zone)) }
                : undefined,
            );
            toast.success("Đã lưu tên phòng");
          }}
        />
      )}
    </>
  );
}

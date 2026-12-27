"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { templateMap } from "@xom/core/sim";
import type { Space } from "@xom/protocol";
import { Button, Card, CardTray, Dialog, Icon } from "@xom/ui";
import { Hammer, Pencil, Users } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { MapPreview } from "#src/components/map-preview.tsx";
import page from "#src/components/page.module.css";
import { ApiError } from "#src/lib/api/client.ts";
import { api } from "#src/lib/api/endpoints.ts";
import { useAuth } from "#src/providers/auth.tsx";
import { useToast } from "#src/providers/toast.tsx";
import styles from "./landing.module.css";

const FEATURES = [
  {
    icon: Users,
    tone: "",
    title: "Đi lại gần để nói chuyện",
    text: "Bước đến gần ai đó là nghe và thấy nhau, như ngoài đời.",
  },
  {
    icon: Pencil,
    tone: page.work,
    title: "Cùng làm trên bảng trắng",
    text: "Vẽ, ghi chú và chia sẻ tài liệu ngay trong phòng.",
  },
  {
    icon: Hammer,
    tone: page.fun,
    title: "Cùng xây xóm bằng Xu",
    text: "Góp vào quỹ xóm, cùng chọn đồ mới cho không gian của nhóm.",
  },
];

async function discoverAllPublicSpaces() {
  const spaces: Space[] = [];
  let cursor: string | undefined;
  do {
    const pageResult = await api.discoverSpaces(cursor, 100);
    spaces.push(...pageResult.items);
    cursor = pageResult.nextCursor ?? undefined;
  } while (cursor);
  return spaces;
}

export function Landing() {
  const router = useRouter();
  const { setMe } = useAuth();
  const { toast } = useToast();
  const [chooserOpen, setChooserOpen] = useState(false);
  const spaces = useQuery({
    queryKey: ["landing", "publicSpaces"],
    queryFn: discoverAllPublicSpaces,
    retry: 1,
    staleTime: 30_000,
  });
  const enter = useMutation({
    mutationFn: (spaceId: string) => api.enterAsGuest(spaceId),
    onSuccess: (result, spaceId) => {
      setMe(result.user);
      setChooserOpen(false);
      router.push(`/s/${spaceId}`);
    },
    onError: (error) => {
      toast.error(error instanceof ApiError ? error.message : "Không vào được xóm. Hãy thử lại.");
    },
  });
  const busySpaces = spaces.data?.filter((space) => space.onlineCount > 0) ?? [];

  return (
    <main className={page.page}>
      <div className={styles.hero}>
        <div className={styles.intro}>
          <p className={`${page.eyebrow} ${page.dot}`}>Không gian chung</p>
          <h1 className={styles.title}>Một góc chung cho cả nhóm</h1>
          <p className={styles.lead}>
            Đi bộ lại gần để trò chuyện, cùng vẽ trên bảng trắng, cùng xây xóm bằng Xu. Lớp, câu lạc bộ hay
            nhóm bạn đều có một nơi để ở bên nhau.
          </p>
          <div className={page.row}>
            <Button variant="accent" onClick={() => setChooserOpen(true)}>
              Thử ngay với tư cách khách
            </Button>
            <Button onClick={() => router.push("/spaces/new")}>Tạo xóm</Button>
          </div>
        </div>
        <MapPreview map={templateMap("team_office")} size="hero" height={400} />
      </div>
      {busySpaces.length > 0 ? (
        <section className={styles.busySection} aria-labelledby="busy-spaces-title">
          <h2 id="busy-spaces-title" className={styles.busyTitle}>
            Xóm đang có người
          </h2>
          <div className={styles.busySpaces}>
            {busySpaces.map((space) => (
              <Card as="article" key={space.spaceId} padding="none" className={styles.busyCard}>
                <button
                  type="button"
                  className={styles.spaceChoice}
                  disabled={enter.isPending}
                  onClick={() => enter.mutate(space.spaceId)}
                >
                  <MapPreview map={templateMap(space.templateKey)} height={112} />
                  <span className={styles.spaceCopy}>
                    <span className={styles.spaceName}>{space.name}</span>
                    <span className={styles.spaceOnline}>{space.onlineCount} đang online</span>
                  </span>
                </button>
              </Card>
            ))}
          </div>
        </section>
      ) : null}
      <CardTray className={styles.features}>
        {FEATURES.map((feature) => (
          <Card key={feature.title}>
            <span className={`${page.chipIcon} ${feature.tone}`}>
              <Icon icon={feature.icon} size={16} />
            </span>
            <h2 className={styles.featureTitle}>{feature.title}</h2>
            <p className={`${page.small} ${page.muted}`}>{feature.text}</p>
          </Card>
        ))}
      </CardTray>
      <Dialog
        title="Chọn một xóm công khai"
        description="Bạn sẽ vào xóm với tư cách khách."
        open={chooserOpen}
        onOpenChange={setChooserOpen}
      >
        {spaces.isPending ? <p role="status">Đang tải danh sách xóm…</p> : null}
        {spaces.isError ? (
          <div className={styles.chooserMessage}>
            <p>Không tải được danh sách xóm.</p>
            <Button loading={spaces.isFetching} onClick={() => void spaces.refetch()}>
              Thử lại
            </Button>
          </div>
        ) : null}
        {spaces.isSuccess && spaces.data.length === 0 ? (
          <p className={styles.chooserMessage}>Chưa có xóm công khai nào để ghé thăm.</p>
        ) : null}
        {spaces.data && spaces.data.length > 0 ? (
          <div className={styles.choices}>
            {spaces.data.map((space) => (
              <button
                type="button"
                key={space.spaceId}
                className={styles.choice}
                disabled={enter.isPending}
                onClick={() => enter.mutate(space.spaceId)}
              >
                <MapPreview map={templateMap(space.templateKey)} height={84} />
                <span className={styles.choiceText}>
                  <span className={styles.spaceName}>{space.name}</span>
                  <span className={styles.spaceOnline}>{space.onlineCount} đang online</span>
                </span>
                {enter.isPending && enter.variables === space.spaceId ? (
                  <span role="status">Đang vào…</span>
                ) : null}
              </button>
            ))}
          </div>
        ) : null}
      </Dialog>
    </main>
  );
}

"use client";

import { templateMap } from "@xom/core/sim";
import { Button, Card, CardTray, Icon } from "@xom/ui";
import { Hammer, Pencil, Users } from "lucide-react";
import { useRouter } from "next/navigation";
import { MapPreview } from "#src/components/map-preview.tsx";
import page from "#src/components/page.module.css";
import { Soon } from "#src/components/soon.tsx";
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

export function Landing() {
  const router = useRouter();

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
            <Soon>
              <Button variant="accent" disabled>
                Thử ngay với tư cách khách
              </Button>
            </Soon>
            <Button onClick={() => router.push("/spaces/new")}>Tạo xóm</Button>
          </div>
          <p className={page.subtle}>Chế độ khách sắp có</p>
        </div>
        <MapPreview map={templateMap("team_office")} size="hero" height={400} />
      </div>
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
    </main>
  );
}

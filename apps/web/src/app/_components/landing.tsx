"use client";

import { Card, CardTray, Dialog, Icon, Logo } from "@xom/ui";
import { ArrowRight, ChevronDown, Coins, Maximize2, MessagesSquare, PenLine } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { OfficeTour, type TourStop } from "#src/components/office-tour.tsx";
import styles from "./landing.module.css";

const FEATURES = [
  {
    icon: MessagesSquare,
    title: "Trò chuyện tự nhiên",
    text: "Chỉ cần đến gần nhau trong xóm để bắt đầu trò chuyện bằng giọng nói hoặc video.",
  },
  {
    icon: PenLine,
    title: "Cộng tác trên bảng trắng",
    text: "Cả nhóm có thể cùng vẽ sơ đồ, ghi chú và góp ý trực tiếp trên một bảng trắng.",
  },
  {
    icon: Coins,
    title: "Cùng nhau xây dựng xóm",
    text: "Cả nhóm góp Xu vào quỹ chung để sắm nội thất, trang trí từng phòng và chọn nhạc cho Radio.",
  },
];

const QUESTIONS = [
  [
    "Mình có cần cài ứng dụng không?",
    "Xóm chạy ngay trên trình duyệt. Bạn có thể xem thử bản đồ mà chưa cần tài khoản. Để tạo xóm riêng, hãy đăng nhập rồi chọn mẫu không gian cho nhóm.",
  ],
  [
    "Làm sao để rủ bạn bè vào xóm?",
    "Khi tạo xóm, bạn có thể sao chép liên kết mời và gửi cho bạn bè. Mọi người mở liên kết để tham gia cùng bạn.",
  ],
  [
    "Mình có phải bật mic và camera không?",
    "Không bắt buộc. Bạn có thể tắt mic và camera trước khi vào xóm, rồi trò chuyện bằng tin nhắn.",
  ],
];

export function Landing() {
  const [place, setPlace] = useState<TourStop>("may");
  const [expanded, setExpanded] = useState(false);
  return (
    <main className={styles.landing}>
      <div id="top">
        <header className={styles.bar}>
          <Link href="/" aria-label="Xóm">
            <Logo size="lg" />
          </Link>
          <Link className={styles.login} href="/login">
            Đăng nhập <Icon icon={ArrowRight} size={16} />
          </Link>
        </header>
        <div className={styles.hero}>
          <div className={styles.intro}>
            <h1>
              Một góc chung
              <br />
              cho cả nhóm
            </h1>
            <p>Xóm là không gian làm việc trực tuyến để cả nhóm gặp gỡ và trao đổi ý tưởng.</p>
            <div className={styles.actions}>
              <Link className={styles.primary} href="/spaces/new">
                Tạo xóm <Icon icon={ArrowRight} />
              </Link>
              <Dialog
                title="Dạo một vòng quanh Xóm"
                size="wide"
                open={expanded}
                onOpenChange={setExpanded}
                trigger={
                  <button type="button" className={styles.preview}>
                    <Icon icon={Maximize2} size={16} /> Xem bản đồ
                  </button>
                }
              >
                <OfficeTour place={place} setPlace={setPlace} />
              </Dialog>
            </div>
          </div>
          <div className={styles.studio}>
            {!expanded && <OfficeTour place={place} setPlace={setPlace} compact />}
          </div>
        </div>
      </div>
      <section className={styles.section} id="tinh-nang">
        <h2 className={styles.hidden}>Tính năng</h2>
        <CardTray className={styles.features}>
          {FEATURES.map(({ title, text, icon }) => (
            <Card as="article" key={title}>
              <span className={styles.symbol}>
                <Icon icon={icon} size={24} />
              </span>
              <h3>{title}</h3>
              <p>{text}</p>
            </Card>
          ))}
        </CardTray>
      </section>
      <section className={styles.section} id="hoi-dap">
        <h2>Câu hỏi thường gặp</h2>
        {QUESTIONS.map(([question, answer]) => (
          <details key={question}>
            <summary>
              {question}
              <Icon icon={ChevronDown} />
            </summary>
            <p>{answer}</p>
          </details>
        ))}
      </section>
      <footer className={styles.footer}>
        <a href="#top" aria-label="Về đầu trang">
          <Logo />
        </a>
        <Link href="/spaces">Khám phá</Link>
      </footer>
    </main>
  );
}

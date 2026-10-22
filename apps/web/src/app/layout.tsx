import { THEMES } from "@xom/protocol";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import type { ReactNode } from "react";
import { AuthProvider } from "#src/providers/auth.tsx";
import { DisplaySettingsSync } from "#src/providers/display-settings-sync.tsx";
import { QueryProvider } from "#src/providers/query.tsx";
import { ToastProvider } from "#src/providers/toast.tsx";
import "./globals.css";

/** Tiêu đề và mô tả trang (SEO) của Xóm. */
export const metadata: Metadata = {
  title: "Xóm",
  description: "Một góc chung cho cả nhóm",
};

/** Bố cục gốc của mọi trang: áp chủ đề từ cookie lên `<html>` trước khi vẽ, rồi bọc các provider dùng chung. */
export default async function RootLayout({ children }: { children: ReactNode }) {
  const themeCookie = (await cookies()).get("xom_theme")?.value;
  const theme = THEMES.find((candidate) => candidate === themeCookie);

  return (
    <html lang="vi" data-theme={theme === "light" || theme === "dark" ? theme : undefined}>
      <body>
        <QueryProvider>
          <AuthProvider>
            <DisplaySettingsSync />
            <ToastProvider>{children}</ToastProvider>
          </AuthProvider>
        </QueryProvider>
      </body>
    </html>
  );
}

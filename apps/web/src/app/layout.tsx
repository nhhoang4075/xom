import type { Metadata } from "next";
import type { ReactNode } from "react";
import { AuthProvider } from "#src/providers/auth.tsx";
import { DisplaySettingsProvider } from "#src/providers/display-settings.tsx";
import { QueryProvider } from "#src/providers/query.tsx";
import { ToastProvider } from "#src/providers/toast.tsx";
import "./globals.css";

/** Tiêu đề và mô tả trang (SEO) của Xóm. */
export const metadata: Metadata = {
  title: "Xóm",
  description: "Một góc chung cho cả nhóm",
};

/** Bố cục gốc của mọi trang: `<html lang="vi">` và các provider chia sẻ trạng thái cho cả ứng dụng. */
export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="vi" suppressHydrationWarning>
      <body>
        <QueryProvider>
          <AuthProvider>
            <DisplaySettingsProvider>
              <ToastProvider>{children}</ToastProvider>
            </DisplaySettingsProvider>
          </AuthProvider>
        </QueryProvider>
      </body>
    </html>
  );
}

import type { Metadata } from "next";
import type { ReactNode } from "react";
import { AuthProvider } from "#src/providers/auth.tsx";
import { QueryProvider } from "#src/providers/query.tsx";
import { ToastProvider } from "#src/providers/toast.tsx";
import "./globals.css";

/** Tiêu đề và mô tả trang (SEO) của Xóm. */
export const metadata: Metadata = {
  title: "Xóm",
  description: "Một góc chung cho cả nhóm",
};

/** Bố cục gốc của mọi trang: `<html lang="vi">` và {@link AuthProvider} bao quanh nội dung. */
export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="vi">
      <body>
        <QueryProvider>
          <AuthProvider>
            <ToastProvider>{children}</ToastProvider>
          </AuthProvider>
        </QueryProvider>
      </body>
    </html>
  );
}

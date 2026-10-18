import type { Metadata } from "next";
import type { ReactNode } from "react";
import { AuthProvider } from "#src/components/auth.tsx";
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
        <AuthProvider>{children}</AuthProvider>
      </body>
    </html>
  );
}

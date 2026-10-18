import type { Metadata } from "next";
import type { ReactNode } from "react";
import { AuthProvider } from "#src/components/auth.tsx";
import "./globals.css";

export const metadata: Metadata = {
  title: "Xóm",
  description: "Một góc chung cho cả nhóm",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="vi">
      <body>
        <AuthProvider>{children}</AuthProvider>
      </body>
    </html>
  );
}

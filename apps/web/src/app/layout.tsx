import { THEMES } from "@xom/protocol";
import tokens from "@xom/ui/tokens.json";
import type { Metadata } from "next";
import { Geist, Geist_Mono, Source_Serif_4 } from "next/font/google";
import { cookies } from "next/headers";
import type { CSSProperties, ReactNode } from "react";
import { AuthProvider } from "#src/providers/auth.tsx";
import { DisplaySettingsSync } from "#src/providers/display-settings-sync.tsx";
import { InputModality } from "#src/providers/input-modality.tsx";
import { QueryProvider } from "#src/providers/query.tsx";
import { ToastProvider } from "#src/providers/toast.tsx";
import "./globals.css";

const sans = Geist({ subsets: ["latin", "vietnamese"] });
const mono = Geist_Mono({ subsets: ["latin", "vietnamese"] });
const serif = Source_Serif_4({ subsets: ["latin", "vietnamese"] });

const fontTokens = {
  "--xom-font-sans": `${sans.style.fontFamily}, ${tokens.font.sans}`,
  "--xom-font-mono": `${mono.style.fontFamily}, ${tokens.font.mono}`,
  "--xom-font-serif": `${serif.style.fontFamily}, ${tokens.font.serif}`,
} as CSSProperties;

export const metadata: Metadata = {
  title: "Xóm",
  description: "Một góc chung cho cả nhóm",
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const themeCookie = (await cookies()).get("xom_theme")?.value;
  const theme = THEMES.find((candidate) => candidate === themeCookie);

  return (
    <html
      lang="vi"
      suppressHydrationWarning
      data-theme={theme === "light" || theme === "dark" ? theme : undefined}
      style={fontTokens}
    >
      <body>
        <QueryProvider>
          <AuthProvider>
            <DisplaySettingsSync />
            <InputModality />
            <ToastProvider>{children}</ToastProvider>
          </AuthProvider>
        </QueryProvider>
      </body>
    </html>
  );
}

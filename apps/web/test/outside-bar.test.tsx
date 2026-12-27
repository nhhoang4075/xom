import { expect, test } from "bun:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { renderToStaticMarkup } from "react-dom/server";
import { OutsideBar } from "#src/components/outside-bar.tsx";
import { AuthProvider } from "#src/providers/auth.tsx";

test("keeps the feed link visible while restoring the session on reload", () => {
  const router = { push() {}, prefetch() {} } as never;
  const html = renderToStaticMarkup(
    <AppRouterContext value={router}>
      <QueryClientProvider client={new QueryClient()}>
        <AuthProvider>
          <OutsideBar />
        </AuthProvider>
      </QueryClientProvider>
    </AppRouterContext>,
  );
  expect(html).toMatch(/href="\/home"[^>]*>Bảng tin<\/a>/);
  expect(html).toContain("Khám phá");
  expect(html).not.toContain("Đăng nhập");
});

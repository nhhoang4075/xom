import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { QuotaBar } from "#src/app/s/[spaceId]/_components/cabinet/quota-bar.tsx";
import { quotaFill } from "#src/lib/files/quota-fill.ts";

const GB = 1024 * 1024 * 1024;
const MB = 1024 * 1024;

test("fills the bar by the share of the quota in use", () => {
  expect(quotaFill(0, GB)).toBe(0);
  expect(quotaFill(GB / 4, GB)).toBe(0.25);
  expect(quotaFill(GB, GB)).toBe(1);
});

test("never fills past the end when usage is over the limit", () => {
  expect(quotaFill(2 * GB, GB)).toBe(1);
});

test("keeps a small visible fill when a little is stored", () => {
  expect(quotaFill(2 * MB, GB)).toBe(0.01);
});

test("shows used and limit as text and as a meter", () => {
  const html = renderToStaticMarkup(
    <QuotaBar quota={{ usedBytes: 2 * MB, maxBytes: GB, shelfFileCount: null, shelfCapacity: null }} />,
  );
  expect(html).toContain("2 MB / 1 GB");
  expect(html).toContain('role="meter"');
  expect(html).toContain('aria-valuetext="2 MB / 1 GB"');
});

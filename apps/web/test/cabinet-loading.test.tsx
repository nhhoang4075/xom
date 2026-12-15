import { expect, test } from "bun:test";
import type { Space } from "@xom/protocol";
import { renderToStaticMarkup } from "react-dom/server";
import { CabinetPanel } from "#src/app/s/[spaceId]/_components/cabinet/cabinet-panel.tsx";
import { TrashList } from "#src/app/s/[spaceId]/_components/cabinet/trash-list.tsx";
import { ToastProvider } from "#src/providers/toast.tsx";

const SPACE_ID = "01a250b9-29a1-7614-b563-86c6d84afca2";
const OWNER: Space["myRole"] = "owner";

test("the cabinet shows skeletons, not the empty state or a quota error, before the first load", () => {
  const html = renderToStaticMarkup(<CabinetPanel spaceId={SPACE_ID} canUpload visible refreshKey={0} />);
  expect(html).toContain("xom-skeleton");
  expect(html).not.toContain("Tủ tài liệu còn trống");
  expect(html).not.toContain("Không tải được dung lượng");
});

test("the trash shows skeletons, not the empty state, before the first load", () => {
  const html = renderToStaticMarkup(
    <ToastProvider>
      <TrashList spaceId={SPACE_ID} role={OWNER} visible onRestored={() => {}} />
    </ToastProvider>,
  );
  expect(html).toContain("xom-skeleton");
  expect(html).not.toContain("Thùng rác trống");
  expect(html).toContain("vẫn tính vào dung lượng");
});

test("the files stay mounted but hidden while the trash is shown", () => {
  const html = renderToStaticMarkup(
    <CabinetPanel spaceId={SPACE_ID} canUpload visible refreshKey={0} showView view={<p>trash</p>} />,
  );
  expect(html).toContain("<p>trash</p>");
  expect(html.indexOf("<p>trash</p>")).toBeLessThan(html.indexOf('hidden=""'));
  expect(html.slice(html.indexOf('hidden=""'))).toContain('role="status"');
});

import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { EmptyState, List, ListRow } from "#src/index.ts";

describe("List", () => {
  test("a secondary line makes the tall row, and only selectable rows are buttons", () => {
    const html = renderToStaticMarkup(
      <List>
        <ListRow title="Hà" />
        <ListRow title="Minh" description="Đang tập trung" onSelect={() => {}} />
      </List>,
    );
    expect(html).toContain('data-lines="1"');
    expect(html).toContain('data-lines="2"');
    expect(html.match(/<button/g)).toHaveLength(1);
  });
});

describe("EmptyState", () => {
  test("shows one sentence and one button", () => {
    const html = renderToStaticMarkup(
      <EmptyState
        illustration={<svg />}
        message="Kệ còn trống. Tải tài liệu đầu tiên lên."
        action={{ label: "Tải lên", onClick: () => {} }}
      />,
    );
    expect(html).toContain("Kệ còn trống.");
    expect(html.match(/<button/g)).toHaveLength(1);
  });
});

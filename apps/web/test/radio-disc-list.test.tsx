import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { RadioDiscList } from "#src/app/s/[spaceId]/_components/hud/radio-disc-list.tsx";

type RenderOptions = {
  canPurchase?: boolean;
  inPlaylist?: boolean;
  owned?: boolean;
  preview?: string | null;
};

function renderList({
  canPurchase = true,
  owned = false,
  inPlaylist = false,
  preview = null,
}: RenderOptions = {}) {
  return renderToStaticMarkup(
    <RadioDiscList
      catalog={{
        canPurchase,
        discs: [
          {
            discId: "disc-1",
            title: "Bên hiên",
            artist: "An Nhiên",
            price: 120,
            previewDurationMs: 15_000,
            owned,
            inPlaylist,
          },
        ],
      }}
      preview={preview}
      buying={false}
      adding={null}
      onAdd={() => {}}
      onListen={() => {}}
      onBuy={() => {}}
    />,
  );
}

describe("RadioDiscList", () => {
  test("shows the disc title, artist, price, and preview action", () => {
    const html = renderList();

    expect(html).toContain("Bên hiên");
    expect(html).toContain("An Nhiên");
    expect(html).toContain("120 Xu");
    expect(html).toContain('aria-label="Nghe thử Bên hiên"');
  });

  test("labels the active preview as a stop action", () => {
    expect(renderList({ preview: "disc-1" })).toContain('aria-label="Dừng nghe thử Bên hiên"');
  });

  test("shows ownership without a price", () => {
    const html = renderList({ owned: true });

    expect(html).toContain("Đã sở hữu");
    expect(html).toContain('aria-label="Phát Bên hiên"');
    expect(renderList({ owned: true, preview: "disc-1" })).toContain('aria-label="Dừng phát Bên hiên"');
    expect(html).not.toContain("120 Xu");
  });

  test("only managers can add owned discs once", () => {
    expect(renderList({ owned: true })).toContain("Thêm Bên hiên vào Radio");
    expect(renderList({ owned: true, canPurchase: false })).not.toContain("Thêm vào Radio");
    expect(renderList()).not.toContain("Thêm vào Radio");
    const added = renderList({ owned: true, inPlaylist: true });
    expect(added).toContain("Đã có trong Radio");
    expect(added).not.toContain("Thêm vào Radio");
  });

  test("offers purchase only when allowed and unowned", () => {
    expect(renderList()).toContain('aria-label="Mua Bên hiên"');
    expect(renderList({ canPurchase: false })).not.toContain('aria-label="Mua Bên hiên"');
    expect(renderList({ owned: true })).not.toContain('aria-label="Mua Bên hiên"');
  });
});

import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import {
  PHOTO_COLOR_COUNT,
  ProfilePhoto,
  ProfilePhotoStack,
  photoColor,
  photoInitial,
  stackPhotos,
} from "#src/profile-photo/index.ts";

describe("photo fallback", () => {
  test("takes the first letter, upper cased, keeping Vietnamese marks", () => {
    expect(photoInitial("  ánh")).toBe("Á");
    expect(photoInitial("ấn")).toBe("Ấ");
    expect(photoInitial("   ")).toBe("?");
  });

  test("derives one of 8 colours from the user id, always the same one", () => {
    const seen = new Set(Array.from({ length: 200 }, (_, index) => photoColor(`user-${index}`)));
    expect(PHOTO_COLOR_COUNT).toBe(8);
    expect([...seen].sort()).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(photoColor("user-7")).toBe(photoColor("user-7"));
  });

  test("stacks at most 3 photos and counts the rest", () => {
    expect(stackPhotos([1, 2, 3])).toEqual({ shown: [1, 2, 3], hidden: 0 });
    expect(stackPhotos([1, 2, 3, 4, 5])).toEqual({ shown: [1, 2, 3], hidden: 2 });
  });
});

describe("ProfilePhoto", () => {
  test("shows the initial when there is no photo, named after the person", () => {
    const html = renderToStaticMarkup(<ProfilePhoto userId="u1" name="Hà" />);
    expect(html).toContain('aria-label="Hà"');
    expect(html).toContain(">H</span>");
    expect(html).toContain('data-size="40"');
    expect(html).not.toContain("<img");
  });

  test("shows the image when there is one", () => {
    const html = renderToStaticMarkup(<ProfilePhoto userId="u1" name="Hà" src="/a.webp" size={96} />);
    expect(html).toContain('src="/a.webp"');
    expect(html).toContain('alt="Hà"');
  });

  test("names the presence mark, and focusing replaces the dot", () => {
    expect(renderToStaticMarkup(<ProfilePhoto userId="u1" name="Hà" presence="away" />)).toContain(
      'aria-label="Vắng mặt"',
    );
    const focusing = renderToStaticMarkup(
      <ProfilePhoto userId="u1" name="Hà" presence="online" activity="focusing" />,
    );
    expect(focusing).toContain('data-presence="focusing"');
    expect(focusing).toContain('aria-label="Đang tập trung"');
  });

  test("the stack ends with +n", () => {
    const people = ["a", "b", "c", "d", "e"].map((userId) => ({ userId, name: userId }));
    expect(renderToStaticMarkup(<ProfilePhotoStack people={people} />)).toContain(">+2</span>");
  });
});

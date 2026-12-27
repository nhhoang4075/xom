import { expect, test } from "bun:test";
import { imageFilesFrom } from "#src/lib/clipboard-images.ts";

test("keeps only image files from pasted clipboard files", () => {
  const png = new File(["a"], "a.png", { type: "image/png" });
  const text = new File(["b"], "b.txt", { type: "text/plain" });
  const jpeg = new File(["c"], "c.jpg", { type: "image/jpeg" });
  expect(imageFilesFrom([png, text, jpeg])).toEqual([png, jpeg]);
  expect(imageFilesFrom([text])).toEqual([]);
});

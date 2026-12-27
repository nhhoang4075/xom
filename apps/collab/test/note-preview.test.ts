import { describe, expect, test } from "bun:test";
import { boardDocName, NOTE_FIELD, noteDocName } from "@xom/core/rules/collab-doc-name";
import * as Y from "yjs";
import { notePreviewOf } from "#src/note-preview.ts";

const SPACE = Bun.randomUUIDv7();
const NOTE = noteDocName(SPACE, Bun.randomUUIDv7());

function note(...paragraphs: Y.XmlText[][]) {
  const doc = new Y.Doc();
  const blocks = paragraphs.map((texts) => {
    const block = new Y.XmlElement("paragraph");
    block.insert(0, texts);
    return block;
  });
  doc.getXmlFragment(NOTE_FIELD).insert(0, blocks);
  return doc;
}

describe("note text preview", () => {
  test("joins the blocks with a space and leaves formatting marks out", () => {
    const bold = new Y.XmlText();
    bold.insert(0, "Họp nhóm", { bold: {} });
    expect(notePreviewOf(NOTE, note([bold], [new Y.XmlText("Việc cần\n làm")]))).toBe(
      "Họp nhóm Việc cần làm",
    );
  });

  test("is at most 500 characters and never ends inside an emoji", () => {
    expect(notePreviewOf(NOTE, note([new Y.XmlText("a".repeat(600))]))).toBe("a".repeat(500));
    expect(notePreviewOf(NOTE, note([new Y.XmlText(`${"a".repeat(499)}😀`)]))).toBe("a".repeat(499));
  });

  test("an empty note has an empty preview and a board has none", () => {
    expect(notePreviewOf(NOTE, new Y.Doc())).toBe("");
    expect(notePreviewOf(boardDocName(SPACE, Bun.randomUUIDv7()), new Y.Doc())).toBeNull();
  });
});

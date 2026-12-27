import { NOTE_FIELD, parseCollabDocName } from "@xom/core/rules/collab-doc-name";
import { COLLAB_TEXT_PREVIEW_MAX_LENGTH } from "@xom/protocol";
import * as Y from "yjs";

function appendText(node: Y.XmlFragment | Y.XmlElement, parts: string[]): void {
  for (const child of node.toArray()) {
    if (child instanceof Y.XmlText) {
      for (const { insert } of child.toDelta() as { insert?: unknown }[])
        if (typeof insert === "string") parts.push(insert);
    } else if (child instanceof Y.XmlElement) {
      appendText(child, parts);
      parts.push(" ");
    }
  }
}

export function notePreviewOf(documentName: string, document: Y.Doc): string | null {
  if (parseCollabDocName(documentName)?.kind !== "note") return null;
  const parts: string[] = [];
  appendText(document.getXmlFragment(NOTE_FIELD), parts);
  return parts
    .join("")
    .replace(/[\p{Cc}\s]+/gu, " ")
    .trim()
    .slice(0, COLLAB_TEXT_PREVIEW_MAX_LENGTH)
    .replace(/[\uD800-\uDBFF]$/, "");
}

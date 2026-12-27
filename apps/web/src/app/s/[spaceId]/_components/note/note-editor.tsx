"use client";

import { Collaboration } from "@tiptap/extension-collaboration";
import { CollaborationCaret } from "@tiptap/extension-collaboration-caret";
import { Placeholder } from "@tiptap/extensions";
import { EditorContent, useEditor } from "@tiptap/react";
import { StarterKit } from "@tiptap/starter-kit";
import { NOTE_FIELD } from "@xom/core/rules/collab-doc-name";
import { useEffect } from "react";
import type { CollabSession } from "#src/lib/collab/collab-session.ts";
import { renderCaret, selectionAttributes } from "./note-caret.ts";
import styles from "./note-editor.module.css";
import { NoteToolbar } from "./note-toolbar.tsx";

export default function NoteEditor({
  session,
  user,
  viewOnly,
}: {
  session: CollabSession;
  user: { userId: string; name: string };
  viewOnly: boolean;
}) {
  const editor = useEditor({
    immediatelyRender: false,
    editable: !viewOnly,
    autofocus: viewOnly ? false : "end",
    extensions: [
      StarterKit.configure({ undoRedo: false, heading: { levels: [1, 2, 3] }, link: { openOnClick: false } }),
      Placeholder.configure({ placeholder: "Viết ghi chú…", showOnlyWhenEditable: false }),
      Collaboration.configure({ document: session.doc, field: NOTE_FIELD }),
      CollaborationCaret.configure({
        provider: session.provider,
        user,
        render: renderCaret,
        selectionRender: selectionAttributes,
      }),
    ],
    editorProps: {
      attributes: { "aria-label": "Nội dung ghi chú", "aria-multiline": "true", role: "textbox" },
    },
  });

  useEffect(() => {
    editor?.setEditable(!viewOnly, false);
  }, [editor, viewOnly]);

  return (
    <>
      {editor && !viewOnly ? <NoteToolbar editor={editor} /> : null}
      <div className={styles.scroll}>
        <EditorContent editor={editor} className={styles.page} />
      </div>
    </>
  );
}

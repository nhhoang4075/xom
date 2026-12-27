import { type Editor, useEditorState } from "@tiptap/react";
import { Button, Icon } from "@xom/ui";
import {
  Bold,
  Heading1,
  Heading2,
  Italic,
  List,
  ListOrdered,
  type LucideIcon,
  Quote,
  Redo2,
  Strikethrough,
  Underline,
  Undo2,
} from "lucide-react";
import styles from "./note-editor.module.css";

interface Tool {
  key: string;
  label: string;
  icon: LucideIcon;
  run: (editor: Editor) => void;
  active: (editor: Editor) => boolean;
}

const FORMATS: readonly Tool[] = [
  {
    key: "heading1",
    label: "Tiêu đề lớn",
    icon: Heading1,
    run: (editor) => editor.chain().focus().toggleHeading({ level: 1 }).run(),
    active: (editor) => editor.isActive("heading", { level: 1 }),
  },
  {
    key: "heading2",
    label: "Tiêu đề nhỏ",
    icon: Heading2,
    run: (editor) => editor.chain().focus().toggleHeading({ level: 2 }).run(),
    active: (editor) => editor.isActive("heading", { level: 2 }),
  },
  {
    key: "bold",
    label: "Đậm",
    icon: Bold,
    run: (editor) => editor.chain().focus().toggleBold().run(),
    active: (editor) => editor.isActive("bold"),
  },
  {
    key: "italic",
    label: "Nghiêng",
    icon: Italic,
    run: (editor) => editor.chain().focus().toggleItalic().run(),
    active: (editor) => editor.isActive("italic"),
  },
  {
    key: "underline",
    label: "Gạch chân",
    icon: Underline,
    run: (editor) => editor.chain().focus().toggleUnderline().run(),
    active: (editor) => editor.isActive("underline"),
  },
  {
    key: "strike",
    label: "Gạch ngang",
    icon: Strikethrough,
    run: (editor) => editor.chain().focus().toggleStrike().run(),
    active: (editor) => editor.isActive("strike"),
  },
  {
    key: "bulletList",
    label: "Danh sách",
    icon: List,
    run: (editor) => editor.chain().focus().toggleBulletList().run(),
    active: (editor) => editor.isActive("bulletList"),
  },
  {
    key: "orderedList",
    label: "Danh sách đánh số",
    icon: ListOrdered,
    run: (editor) => editor.chain().focus().toggleOrderedList().run(),
    active: (editor) => editor.isActive("orderedList"),
  },
  {
    key: "blockquote",
    label: "Trích dẫn",
    icon: Quote,
    run: (editor) => editor.chain().focus().toggleBlockquote().run(),
    active: (editor) => editor.isActive("blockquote"),
  },
];

export function NoteToolbar({ editor }: { editor: Editor }) {
  const state = useEditorState({
    editor,
    selector: ({ editor: current }) => ({
      active: FORMATS.filter((tool) => tool.active(current)).map((tool) => tool.key),
      canUndo: current.can().undo(),
      canRedo: current.can().redo(),
    }),
  });

  return (
    <div className={styles.toolbar} role="toolbar" aria-label="Định dạng ghi chú">
      {FORMATS.map((tool) => (
        <Button
          key={tool.key}
          variant="icon"
          size="sm"
          aria-label={tool.label}
          aria-pressed={state.active.includes(tool.key)}
          onClick={() => tool.run(editor)}
        >
          <Icon icon={tool.icon} size={16} />
        </Button>
      ))}
      <span className={styles.divider} aria-hidden="true" />
      <Button
        variant="icon"
        size="sm"
        aria-label="Hoàn tác"
        disabled={!state.canUndo}
        onClick={() => editor.chain().focus().undo().run()}
      >
        <Icon icon={Undo2} size={16} />
      </Button>
      <Button
        variant="icon"
        size="sm"
        aria-label="Làm lại"
        disabled={!state.canRedo}
        onClick={() => editor.chain().focus().redo().run()}
      >
        <Icon icon={Redo2} size={16} />
      </Button>
    </div>
  );
}

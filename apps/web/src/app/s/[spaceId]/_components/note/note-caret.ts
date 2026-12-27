import { photoColor } from "@xom/ui";
import styles from "./note-editor.module.css";

const colorOf = (user: Record<string, unknown>) =>
  `--xom-color-photo-${photoColor(typeof user.userId === "string" ? user.userId : "")}`;

export function renderCaret(user: Record<string, unknown>): HTMLElement {
  const color = colorOf(user);
  const caret = document.createElement("span");
  caret.className = styles.caret ?? "";
  caret.style.setProperty("--caret", `var(${color}-text)`);
  const label = document.createElement("span");
  label.className = styles.caretName ?? "";
  label.style.setProperty("--caret-fill", `var(${color})`);
  label.textContent = typeof user.name === "string" ? user.name : "";
  caret.append(label);
  return caret;
}

export function selectionAttributes(user: Record<string, unknown>) {
  return { class: styles.peerSelection ?? "", style: `--caret-fill: var(${colorOf(user)})` };
}

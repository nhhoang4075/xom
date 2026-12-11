import * as Y from "yjs";
import { newerElements, type SyncElement } from "./scene-sync.ts";

const LOCAL_ORIGIN = Symbol("board-local");

export class BoardDocument<E extends SyncElement, F extends { id: string }> {
  readonly doc: Y.Doc;
  private elementMap: Y.Map<E>;
  private fileMap: Y.Map<F>;

  constructor(doc: Y.Doc = new Y.Doc()) {
    this.doc = doc;
    this.elementMap = doc.getMap<E>("elements");
    this.fileMap = doc.getMap<F>("files");
  }

  write(elements: readonly E[], files: readonly F[] = []): number {
    const changed = newerElements(elements, (id) => this.elementMap.get(id));
    const added = files.filter((file) => !this.fileMap.has(file.id));
    if (changed.length === 0 && added.length === 0) return 0;
    this.doc.transact(() => {
      for (const element of changed) this.elementMap.set(element.id, structuredClone(element));
      for (const file of added) this.fileMap.set(file.id, structuredClone(file));
    }, LOCAL_ORIGIN);
    return changed.length + added.length;
  }

  elements(): E[] {
    return [...this.elementMap.values()].map((element) => structuredClone(element));
  }

  files(): F[] {
    return [...this.fileMap.values()];
  }

  onRemoteChange(listener: () => void): () => void {
    const handle = (_update: Uint8Array, origin: unknown) => {
      if (origin !== LOCAL_ORIGIN) listener();
    };
    this.doc.on("update", handle);
    return () => this.doc.off("update", handle);
  }
}

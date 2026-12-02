import type { SheetImage } from "#src/look/bake.ts";

export type SheetState = "unknown" | "loading" | "ready" | "missing";

interface Entry {
  state: Exclude<SheetState, "unknown">;
  image?: SheetImage;
}

export class SheetLibrary {
  private readonly entries = new Map<string, Entry>();

  constructor(private readonly load: (file: string) => Promise<SheetImage | null>) {}

  request(file: string): void {
    if (this.entries.has(file)) return;
    this.entries.set(file, { state: "loading" });
    this.load(file).then(
      (image) => this.entries.set(file, image ? { state: "ready", image } : { state: "missing" }),
      () => this.entries.set(file, { state: "missing" }),
    );
  }

  state(file: string): SheetState {
    return this.entries.get(file)?.state ?? "unknown";
  }

  image(file: string): SheetImage | undefined {
    return this.entries.get(file)?.image;
  }
}

import Phaser from "phaser";

const FONT_SIZE_PX = 13;

export class NameTag {
  private worldX = 0;
  private worldY = 0;
  private shown = false;

  constructor(
    private readonly element: HTMLDivElement,
    private readonly onRemove: (tag: NameTag) => void,
  ) {}

  set(text: string, color: string, worldX: number, worldY: number): void {
    if (this.element.textContent !== text) this.element.textContent = text;
    if (this.element.style.color !== color) this.element.style.color = color;
    this.worldX = worldX;
    this.worldY = worldY;
    this.shown = true;
  }

  hide(): void {
    this.shown = false;
    this.element.style.display = "none";
  }

  place(camera: Phaser.Cameras.Scene2D.Camera): void {
    if (!this.shown) return;
    const view = camera.worldView;
    const x = Math.round((this.worldX - view.x) * camera.zoom);
    const y = Math.round((this.worldY - view.y) * camera.zoom);
    this.element.style.display = "block";
    this.element.style.transform = `translate(${x}px, ${y}px) translate(-50%, -100%)`;
  }

  remove(): void {
    this.element.remove();
    this.onRemove(this);
  }
}

export class NameTags {
  private readonly layer: HTMLDivElement | undefined;
  private readonly tags = new Set<NameTag>();

  constructor(private readonly scene: Phaser.Scene) {
    const host = scene.game.canvas.parentElement;
    if (host) {
      this.layer = document.createElement("div");
      this.layer.setAttribute("aria-hidden", "true");
      Object.assign(this.layer.style, {
        position: "absolute",
        inset: "0",
        overflow: "hidden",
        pointerEvents: "none",
      });
      host.appendChild(this.layer);
    }
    scene.game.events.on(Phaser.Core.Events.POST_RENDER, this.flush);
    scene.events.once(Phaser.Scenes.Events.DESTROY, () => {
      scene.game.events.off(Phaser.Core.Events.POST_RENDER, this.flush);
      this.layer?.remove();
    });
  }

  create(): NameTag {
    const element = document.createElement("div");
    Object.assign(element.style, {
      position: "absolute",
      left: "0",
      top: "0",
      display: "none",
      whiteSpace: "nowrap",
      font: `500 ${FONT_SIZE_PX}px/1.2 var(--xom-font-sans, system-ui, sans-serif)`,
      willChange: "transform",
    });
    this.layer?.appendChild(element);
    const tag = new NameTag(element, (done) => this.tags.delete(done));
    this.tags.add(tag);
    return tag;
  }

  private readonly flush = (): void => {
    const camera = this.scene.cameras.main;
    for (const tag of this.tags) tag.place(camera);
  };
}

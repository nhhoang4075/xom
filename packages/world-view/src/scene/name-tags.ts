import Phaser from "phaser";

const FONT_SIZE_PX = 13;
const FONT_FAMILY = "var(--xom-font-sans, system-ui, sans-serif)";
const BUBBLE_FILL = "#ffffff";
const NAME_MAX_WIDTH_PX = 180;
const BUBBLE_MAX_WIDTH_PX = 200;
const BUBBLE_TAIL_PX = 6;
const NAME_LIFT_PX = 4;
const NAME_ICON_PX = 13;
const SVG_NS = "http://www.w3.org/2000/svg";
const HEADPHONES_PATH =
  "M3 14h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a9 9 0 0 1 18 0v7a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3";
const SIGN_HEIGHT_PX = 24;
const SIGN_ICON_PX = 16;
const SIGN_LIFT_PX = 4;
const REC_LIFT_PX = 28;
const REC_FILL = "#d92d3f";
const BUBBLE_LIFT_PX = 24;
const BUBBLE_SHADOW =
  "drop-shadow(0 0 1px rgba(20, 20, 23, 0.35)) drop-shadow(0 1px 2px rgba(20, 20, 23, 0.18))";

export class NameTag {
  private worldX = 0;
  private worldY = 0;
  private shown = false;

  constructor(
    private readonly element: HTMLDivElement,
    private readonly onRemove: (tag: NameTag) => void,
    private readonly label: HTMLDivElement = element,
    private readonly liftPx = 0,
    private readonly shownDisplay = "block",
    private readonly icon?: SVGSVGElement,
  ) {}

  setIcon(shown: boolean): void {
    const display = shown ? "block" : "none";
    if (this.icon && this.icon.style.display !== display) this.icon.style.display = display;
  }

  set(text: string, color: string, worldX: number, worldY: number): void {
    if (this.label.textContent !== text) this.label.textContent = text;
    if (this.element.style.color !== color) this.element.style.color = color;
    this.worldX = worldX;
    this.worldY = worldY;
    this.shown = true;
  }

  setPadded(padded: boolean): void {
    const padding = padded ? "0 6px" : "0";
    if (this.label.style.padding !== padding) this.label.style.padding = padding;
  }

  setSelf(isSelf: boolean, fill: string): void {
    const background = isSelf ? fill : "transparent";
    if (this.element.style.background !== background) this.element.style.background = background;
    const weight = isSelf ? "700" : "500";
    if (this.element.style.fontWeight !== weight) this.element.style.fontWeight = weight;
  }

  setLines(lines: number): void {
    const clamp = String(lines);
    if (this.label.style.webkitLineClamp !== clamp) this.label.style.webkitLineClamp = clamp;
  }

  setStack(order: number): void {
    this.element.style.zIndex = String(order);
  }

  hide(): void {
    this.shown = false;
    this.element.style.display = "none";
  }

  place(camera: Phaser.Cameras.Scene2D.Camera): void {
    if (!this.shown) return;
    const view = camera.worldView;
    const x = Math.round((this.worldX - view.x) * camera.zoom);
    const y = Math.round((this.worldY - view.y) * camera.zoom) - this.liftPx;
    this.element.style.display = this.shownDisplay;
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

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly focusingColor: string,
  ) {
    const host = scene.game.canvas.parentElement;
    if (host) {
      this.layer = document.createElement("div");
      this.layer.setAttribute("aria-hidden", "true");
      this.layer.setAttribute("data-name-layer", "");
      Object.assign(this.layer.style, {
        position: "absolute",
        inset: "0",
        zIndex: "0",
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
    const element = this.anchored({
      alignItems: "center",
      gap: "4px",
      whiteSpace: "nowrap",
      boxSizing: "border-box",
      maxWidth: `${NAME_MAX_WIDTH_PX}px`,
      padding: "1px 6px",
      borderRadius: "6px",
      font: `500 ${FONT_SIZE_PX}px/1.2 ${FONT_FAMILY}`,
    });
    const icon = this.headphones();
    const label = document.createElement("div");
    Object.assign(label.style, { minWidth: "0", overflow: "hidden", textOverflow: "ellipsis" });
    element.append(icon, label);
    return this.track(new NameTag(element, this.forget, label, NAME_LIFT_PX, "flex", icon));
  }

  private headphones(): SVGSVGElement {
    const icon = document.createElementNS(SVG_NS, "svg");
    const attributes = {
      viewBox: "0 0 24 24",
      width: String(NAME_ICON_PX),
      height: String(NAME_ICON_PX),
      fill: "none",
      stroke: this.focusingColor,
      "stroke-width": "2.5",
      "stroke-linecap": "round",
      "stroke-linejoin": "round",
    };
    for (const [name, value] of Object.entries(attributes)) icon.setAttribute(name, value);
    Object.assign(icon.style, { display: "none", flex: "none" });
    const path = document.createElementNS(SVG_NS, "path");
    path.setAttribute("d", HEADPHONES_PATH);
    icon.appendChild(path);
    return icon;
  }

  createSign(background: string, color: string, icon: string): NameTag {
    const element = this.anchored({
      alignItems: "center",
      boxSizing: "border-box",
      height: `${SIGN_HEIGHT_PX}px`,
      padding: "0 4px",
      borderRadius: `${SIGN_HEIGHT_PX / 2}px`,
      background,
      color,
      whiteSpace: "nowrap",
      font: `600 ${FONT_SIZE_PX}px/${SIGN_HEIGHT_PX}px ${FONT_FAMILY}`,
    });
    const glyph = document.createElementNS(SVG_NS, "svg");
    const attributes = {
      viewBox: "0 0 24 24",
      width: String(SIGN_ICON_PX),
      height: String(SIGN_ICON_PX),
      fill: "none",
      stroke: color,
      "stroke-width": "2",
      "stroke-linecap": "round",
      "stroke-linejoin": "round",
    };
    for (const [name, value] of Object.entries(attributes)) glyph.setAttribute(name, value);
    Object.assign(glyph.style, { display: "none", flex: "none" });
    const path = document.createElementNS(SVG_NS, "path");
    path.setAttribute("d", icon);
    glyph.appendChild(path);
    const label = document.createElement("div");
    element.append(glyph, label);
    return this.track(new NameTag(element, this.forget, label, SIGN_LIFT_PX, "flex", glyph));
  }

  createRec(): NameTag {
    const element = this.anchored({
      display: "none",
      alignItems: "center",
      gap: "4px",
      padding: "1px 7px 1px 5px",
      borderRadius: "999px",
      background: REC_FILL,
      color: "#ffffff",
      font: `700 11px/1.3 ${FONT_FAMILY}`,
      letterSpacing: "0.04em",
    });
    const light = document.createElement("span");
    Object.assign(light.style, {
      width: "6px",
      height: "6px",
      borderRadius: "50%",
      background: "#ffffff",
    });
    const label = document.createElement("div");
    label.textContent = "REC";
    element.append(light, label);
    return this.track(new NameTag(element, this.forget, label, REC_LIFT_PX, "flex"));
  }

  createBubble(): NameTag {
    const element = this.anchored({
      paddingBottom: `${BUBBLE_TAIL_PX - 1}px`,
      filter: BUBBLE_SHADOW,
    });
    const box = document.createElement("div");
    Object.assign(box.style, {
      width: "max-content",
      maxWidth: `${BUBBLE_MAX_WIDTH_PX}px`,
      padding: "5px 9px",
      background: BUBBLE_FILL,
      borderRadius: "10px",
      textAlign: "center",
    });
    const label = document.createElement("div");
    Object.assign(label.style, {
      display: "-webkit-box",
      webkitBoxOrient: "vertical",
      overflow: "hidden",
      overflowWrap: "anywhere",
      font: `400 ${FONT_SIZE_PX}px/18px ${FONT_FAMILY}`,
    });
    const tail = document.createElement("div");
    Object.assign(tail.style, {
      position: "absolute",
      left: "50%",
      bottom: "0",
      transform: "translateX(-50%)",
      borderLeft: `${BUBBLE_TAIL_PX}px solid transparent`,
      borderRight: `${BUBBLE_TAIL_PX}px solid transparent`,
      borderTop: `${BUBBLE_TAIL_PX}px solid ${BUBBLE_FILL}`,
    });
    box.appendChild(label);
    element.append(box, tail);
    return this.track(new NameTag(element, this.forget, label, BUBBLE_LIFT_PX));
  }

  private anchored(style: Partial<CSSStyleDeclaration>): HTMLDivElement {
    const element = document.createElement("div");
    Object.assign(element.style, {
      position: "absolute",
      left: "0",
      top: "0",
      display: "none",
      willChange: "transform",
      ...style,
    });
    this.layer?.appendChild(element);
    return element;
  }

  private track(tag: NameTag): NameTag {
    this.tags.add(tag);
    return tag;
  }

  private readonly forget = (tag: NameTag): void => {
    this.tags.delete(tag);
  };

  private readonly flush = (): void => {
    const camera = this.scene.cameras.main;
    for (const tag of this.tags) tag.place(camera);
  };
}

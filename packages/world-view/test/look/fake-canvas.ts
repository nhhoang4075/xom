import type { BakeSurface, SheetImage } from "#src/look/bake.ts";
import { SHEET_HEIGHT, SHEET_WIDTH } from "#src/look/sheet-layout.ts";

interface Pixels {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

export class FakeCanvas {
  readonly data: Uint8ClampedArray;
  readonly drawnMarkers: number[] = [];

  constructor(
    readonly width: number,
    readonly height: number,
  ) {
    this.data = new Uint8ClampedArray(width * height * 4);
  }

  getContext(): FakeContext {
    return new FakeContext(this);
  }

  setPixel(x: number, y: number, rgba: readonly [number, number, number, number]): void {
    this.data.set(rgba, (y * this.width + x) * 4);
  }

  pixel(x: number, y: number): number[] {
    const at = (y * this.width + x) * 4;
    return [...this.data.subarray(at, at + 4)];
  }
}

class FakeContext {
  constructor(private readonly canvas: FakeCanvas) {}

  drawImage(image: FakeCanvas, dx: number, dy: number): void {
    this.canvas.drawnMarkers.push(image.data[0] as number);
    for (let y = 0; y < image.height; y++)
      for (let x = 0; x < image.width; x++) {
        const from = (y * image.width + x) * 4;
        if (image.data[from + 3] === 0) continue;
        this.canvas.data.set(
          image.data.subarray(from, from + 4),
          ((y + dy) * this.canvas.width + x + dx) * 4,
        );
      }
  }

  getImageData(sx: number, sy: number, width: number, height: number): Pixels {
    const data = new Uint8ClampedArray(width * height * 4);
    for (let y = 0; y < height; y++) {
      const from = ((y + sy) * this.canvas.width + sx) * 4;
      data.set(this.canvas.data.subarray(from, from + width * 4), y * width * 4);
    }
    return { data, width, height };
  }

  createImageData(width: number, height: number): Pixels {
    return { data: new Uint8ClampedArray(width * height * 4), width, height };
  }

  putImageData(pixels: Pixels, dx: number, dy: number): void {
    for (let y = 0; y < pixels.height; y++)
      this.canvas.data.set(
        pixels.data.subarray(y * pixels.width * 4, (y + 1) * pixels.width * 4),
        ((y + dy) * this.canvas.width + dx) * 4,
      );
  }
}

export interface SurfaceLog {
  created: FakeCanvas[];
}

export function surfaceFactory(log: SurfaceLog = { created: [] }) {
  return (width: number, height: number): BakeSurface => {
    const canvas = new FakeCanvas(width, height);
    log.created.push(canvas);
    return canvas as unknown as BakeSurface;
  };
}

export function asFake(surface: BakeSurface | SheetImage): FakeCanvas {
  return surface as unknown as FakeCanvas;
}

export function markedSheet(marker: number): FakeCanvas {
  const sheet = new FakeCanvas(SHEET_WIDTH, SHEET_HEIGHT);
  sheet.setPixel(0, 0, [marker, 0, 0, 255]);
  return sheet;
}

export function sheetImage(sheet: FakeCanvas): SheetImage {
  return sheet as unknown as SheetImage;
}

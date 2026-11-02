/** Ảnh RGBA 8 bit mỗi kênh, không alpha nhân trước. Cùng hình dạng với `ImageData` nên đưa qua lại canvas không phải chép. */
export interface Rgba {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8ClampedArray;
}

/** Ảnh trong suốt toàn bộ. */
export function blankRgba(width: number, height: number): Rgba {
  return { width, height, data: new Uint8ClampedArray(width * height * 4) };
}

import { PNG } from "pngjs";

export function scalePng(art: PNG, factor: number): PNG {
  const out = new PNG({ width: art.width * factor, height: art.height * factor });
  for (let y = 0; y < out.height; y++)
    for (let x = 0; x < out.width; x++) {
      const from = (Math.floor(y / factor) * art.width + Math.floor(x / factor)) * 4;
      art.data.copy(out.data, (y * out.width + x) * 4, from, from + 4);
    }
  return out;
}

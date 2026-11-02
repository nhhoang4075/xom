/**
 * Ghép các lớp diện mạo thành một sheet (spec/13 mục 8). Hàm thuần trên mảng pixel, không dùng canvas,
 * nên chạy được ở bản xem trước, màn hình Diện mạo, thẻ chia sẻ và test.
 */

import { MIRROR_ROW_PAIRS, type SheetSpec, sheetHeight, sheetWidth } from "#src/look/layout.ts";
import { blankRgba, type Rgba } from "#src/look/rgba.ts";

/** Một lớp đã tải: ảnh sheet và có lật hàng trái sang hàng phải hay không (`mirrorRight` của món). */
export interface LayerSheet {
  readonly rgba: Rgba;
  readonly mirrorRight: boolean;
}

function assertSheetSize(rgba: Rgba, spec: SheetSpec): void {
  if (rgba.width !== sheetWidth(spec) || rgba.height !== sheetHeight(spec)) {
    throw new Error(
      `sheet ${rgba.width}x${rgba.height} không khớp bố cục ${sheetWidth(spec)}x${sheetHeight(spec)} (spec/13 mục 3)`,
    );
  }
}

/**
 * Bản sao của `src` có hàng phải được lật ngang từ hàng trái, từng khung một (thứ tự khung trong hàng giữ nguyên).
 * Ghi đè hàng phải, kể cả khi nó đang có hình.
 */
export function mirrorRightRows(src: Rgba, spec: SheetSpec): Rgba {
  assertSheetSize(src, spec);
  const out = { ...src, data: new Uint8ClampedArray(src.data) };
  const { frameW, frameH, cols } = spec;
  for (const [leftRow, rightRow] of MIRROR_ROW_PAIRS) {
    for (let col = 0; col < cols; col++) {
      for (let y = 0; y < frameH; y++) {
        const from = ((leftRow * frameH + y) * src.width + col * frameW) * 4;
        const to = ((rightRow * frameH + y) * src.width + col * frameW) * 4;
        for (let x = 0; x < frameW; x++) {
          const s = from + x * 4;
          const d = to + (frameW - 1 - x) * 4;
          out.data.set(src.data.subarray(s, s + 4), d);
        }
      }
    }
  }
  return out;
}

/** Vẽ `top` đè lên `base` (source-over, alpha thẳng), ghi vào `base`. */
function drawOver(base: Uint8ClampedArray, top: Uint8ClampedArray): void {
  for (let i = 0; i < top.length; i += 4) {
    const sa = top[i + 3] ?? 0;
    if (sa === 0) continue;
    const da = base[i + 3] ?? 0;
    if (sa === 255 || da === 0) {
      base.set(top.subarray(i, i + 4), i);
      continue;
    }
    const a = sa / 255;
    const b = (da / 255) * (1 - a);
    const outA = a + b;
    for (let k = 0; k < 3; k++) base[i + k] = ((top[i + k] ?? 0) * a + (base[i + k] ?? 0) * b) / outA;
    base[i + 3] = outA * 255;
  }
}

/**
 * Ghép các lớp theo thứ tự đã cho (dưới → trên). Lớp `mirrorRight` được lật hàng trái sang hàng phải trước khi ghép;
 * lật trước hay sau khi ghép cho cùng kết quả, nhưng lật theo từng lớp giữ đúng cho món vẽ đủ hàng phải (`mirrorRight: false`).
 */
export function composeLayers(layers: readonly LayerSheet[], spec: SheetSpec): Rgba {
  const out = blankRgba(sheetWidth(spec), sheetHeight(spec));
  for (const layer of layers) {
    assertSheetSize(layer.rgba, spec);
    const rgba = layer.mirrorRight ? mirrorRightRows(layer.rgba, spec) : layer.rgba;
    drawOver(out.data, rgba.data);
  }
  return out;
}

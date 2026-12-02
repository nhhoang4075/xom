export function compositeOver(dst: Buffer, d: number, r: number, g: number, b: number, a: number): void {
  if (a === 0) return;
  const da = (dst[d + 3] as number) / 255;
  const sa = a / 255;
  const oa = sa + da * (1 - sa);
  for (const [i, v] of [r, g, b].entries())
    dst[d + i] = Math.round((v * sa + (dst[d + i] as number) * da * (1 - sa)) / oa);
  dst[d + 3] = Math.round(oa * 255);
}

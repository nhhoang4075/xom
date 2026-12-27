export function supportsWebGl(doc: Document = document): boolean {
  const canvas = doc.createElement("canvas");
  return Boolean(canvas.getContext("webgl2") ?? canvas.getContext("webgl"));
}

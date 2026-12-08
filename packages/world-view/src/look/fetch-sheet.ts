export async function fetchSheetImage(url: string): Promise<ImageBitmap | null> {
  const response = await fetch(url);
  if (!response.ok) return null;
  return createImageBitmap(await response.blob());
}

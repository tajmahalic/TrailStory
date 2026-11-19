/** Browser-side image helpers: decode a blob and produce resized JPEG data URLs. */

export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = "async";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Image failed to decode"));
    img.src = src;
  });
}

/** Decode a blob in the browser. Resolves undefined if the format isn't supported. */
export async function decodeBlob(blob: Blob): Promise<HTMLImageElement | undefined> {
  const url = URL.createObjectURL(blob);
  try {
    return await loadImage(url);
  } catch {
    return undefined;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function resizeToDataUrl(img: HTMLImageElement, maxSide: number, quality = 0.82): string {
  const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.max(1, Math.round(img.naturalWidth * scale));
  const h = Math.max(1, Math.round(img.naturalHeight * scale));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, 0, 0, w, h);
  return canvas.toDataURL("image/jpeg", quality);
}

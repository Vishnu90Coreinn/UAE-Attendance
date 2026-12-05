const TOLERANCE = 12;

/** The part of the picture that is not blank border: pixels that differ from the top-left corner and are not see-through. */
export function contentBox(pixels: Uint8ClampedArray, width: number, height: number): { x: number; y: number; width: number; height: number } | null {
  let left = width, top = height, right = -1, bottom = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      if (pixels[i + 3] <= TOLERANCE) continue;
      if (pixels[3] > TOLERANCE && [0, 1, 2].every((c) => Math.abs(pixels[i + c] - pixels[c]) <= TOLERANCE)) continue;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = y;
    }
  }
  return right < 0 ? null : { x: left, y: top, width: right - left + 1, height: bottom - top + 1 };
}

/**
 * Cuts the blank border off a logo, so it fills the space it is shown in. The original file is returned when there is
 * nothing to cut, the browser cannot redraw pictures, or the result would be over the size limit.
 */
export async function trimLogo(file: File, maxBytes: number): Promise<File> {
  if (typeof createImageBitmap !== "function") return file;
  try {
    const picture = await createImageBitmap(file);
    const canvas = document.createElement("canvas");
    canvas.width = picture.width;
    canvas.height = picture.height;
    const context = canvas.getContext("2d");
    if (!context) return file;
    context.drawImage(picture, 0, 0);
    const box = contentBox(context.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height);
    if (!box || (box.width === picture.width && box.height === picture.height)) return file;
    canvas.width = box.width;
    canvas.height = box.height;
    context.drawImage(picture, box.x, box.y, box.width, box.height, 0, 0, box.width, box.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, file.type, 0.95));
    return blob && blob.size <= maxBytes ? new File([blob], file.name, { type: file.type }) : file;
  } catch {
    return file;
  }
}

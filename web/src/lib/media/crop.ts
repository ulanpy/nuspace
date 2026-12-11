export interface CenterCropRect {
  sx: number
  sy: number
  sw: number
  sh: number
}

/**
 * Compute a centered crop rectangle inside `(srcWidth, srcHeight)` matching
 * `targetAspect = targetWidth / targetHeight`.
 */
export function computeCenterCropRect(
  srcWidth: number,
  srcHeight: number,
  targetAspect: number
): CenterCropRect {
  if (srcWidth <= 0 || srcHeight <= 0 || targetAspect <= 0) {
    return { sx: 0, sy: 0, sw: Math.max(1, srcWidth), sh: Math.max(1, srcHeight) }
  }
  const srcAspect = srcWidth / srcHeight
  if (srcAspect > targetAspect) {
    const sw = Math.round(srcHeight * targetAspect)
    return {
      sx: Math.floor((srcWidth - sw) / 2),
      sy: 0,
      sw,
      sh: srcHeight,
    }
  }
  const sh = Math.round(srcWidth / targetAspect)
  return {
    sx: 0,
    sy: Math.floor((srcHeight - sh) / 2),
    sw: srcWidth,
    sh,
  }
}

/**
 * Center-crop and resize an uploaded image File to exact target dimensions
 * (e.g. `400×400` for avatars or `1200×400` for 3:1 banners).
 */
export async function cropImageFile(
  file: File,
  { targetWidth, targetHeight }: { targetWidth: number; targetHeight: number }
): Promise<File> {
  if (typeof document === "undefined" || typeof createImageBitmap === "undefined") {
    return file
  }
  const bitmap = await createImageBitmap(file)
  try {
    const rect = computeCenterCropRect(
      bitmap.width,
      bitmap.height,
      targetWidth / targetHeight
    )
    const canvas = document.createElement("canvas")
    canvas.width = targetWidth
    canvas.height = targetHeight
    const ctx = canvas.getContext("2d")
    if (!ctx) return file
    ctx.drawImage(
      bitmap,
      rect.sx,
      rect.sy,
      rect.sw,
      rect.sh,
      0,
      0,
      targetWidth,
      targetHeight
    )
    const outputType =
      file.type === "image/png" || file.type === "image/webp"
        ? file.type
        : "image/jpeg"
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, outputType, 0.92)
    )
    if (!blob) return file
    return new File([blob], file.name, { type: outputType })
  } finally {
    bitmap.close()
  }
}

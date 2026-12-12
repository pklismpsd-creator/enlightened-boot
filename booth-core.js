// Pure helpers shared by the page and the tests.

/** Fill n slots from 1..n images, repeating in order; extra images are dropped. */
export function fillSlots(images, n = 3) {
  if (!images || images.length === 0) throw new Error('fillSlots: need at least one image');
  return Array.from({ length: n }, (_, i) => images[i % images.length]);
}

/** Source rectangle that covers a dstW×dstH box without stretching (centred crop). */
export function coverRect(srcW, srcH, dstW, dstH) {
  const dstRatio = dstW / dstH;
  if (srcW / srcH > dstRatio) {
    const sw = srcH * dstRatio;
    return { sx: (srcW - sw) / 2, sy: 0, sw, sh: srcH };
  }
  const sh = srcW / dstRatio;
  return { sx: 0, sy: (srcH - sh) / 2, sw: srcW, sh };
}

const LONGEST_SIDE = 1920;

/**
 * Makes a JPEG of any picture that the browser can show, not larger than needed. Drawing it again also
 * leaves out what cameras add to pictures, such as the place.
 */
export async function toJpeg(file: Blob): Promise<Blob> {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const scale = Math.min(1, LONGEST_SIDE / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(image.naturalWidth * scale);
    canvas.height = Math.round(image.naturalHeight * scale);
    canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
    const jpeg = await new Promise<Blob | null>(done => canvas.toBlob(done, 'image/jpeg', 0.86));
    if (!jpeg) throw new Error('No picture');
    return jpeg;
  } finally {
    URL.revokeObjectURL(url);
  }
}

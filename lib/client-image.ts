export async function jpegImageBlob(file: File) {
  if (!file.type.startsWith("image/")) throw new Error("Choose an image file.");
  let picture: ImageBitmap | HTMLImageElement;
  try {
    picture = await createImageBitmap(file);
  } catch {
    const url = URL.createObjectURL(file);
    try {
      const image = new window.Image();
      image.src = url;
      await image.decode();
      picture = image;
    } catch {
      throw new Error("This image could not be opened. Try a JPEG or PNG image.");
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  const bitmap = typeof ImageBitmap !== "undefined" && picture instanceof ImageBitmap;
  const width = bitmap ? picture.width : (picture as HTMLImageElement).naturalWidth;
  const height = bitmap ? picture.height : (picture as HTMLImageElement).naturalHeight;
  if (!width || !height) throw new Error("This image is empty.");
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Image processing is unavailable on this device.");
  try {
    for (const size of [720, 560, 440, 360]) {
      const scale = Math.min(1, size / Math.max(width, height));
      canvas.width = Math.max(1, Math.round(width * scale));
      canvas.height = Math.max(1, Math.round(height * scale));
      context.drawImage(picture, 0, 0, canvas.width, canvas.height);
      for (const quality of [0.82, 0.7, 0.58, 0.46]) {
        const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
        if (blob && blob.size >= 100 && blob.size <= 48000) return blob;
      }
    }
    throw new Error("The image is too detailed to save. Try a simpler or closer photo.");
  } finally {
    if (bitmap) (picture as ImageBitmap).close();
  }
}

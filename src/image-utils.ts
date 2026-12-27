import type { InlineImage } from './gemini';

const MAX_DIMENSION = 1600;
const JPEG_QUALITY = 0.88;

export async function compressToInlineImage(source: Blob): Promise<InlineImage> {
  const bitmap = await createImageBitmap(source);
  try {
    const scale = Math.min(1, MAX_DIMENSION / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) throw new Error('This browser cannot prepare image references.');

    context.fillStyle = '#f5f3ee';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const optimized = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('Could not optimize an image reference.')), 'image/jpeg', JPEG_QUALITY);
    });
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result ?? ''));
      reader.onerror = () => reject(new Error('Could not encode an image reference.'));
      reader.readAsDataURL(optimized);
    });
    const comma = dataUrl.indexOf(',');
    if (comma < 0) throw new Error('Could not encode an image reference.');
    return { data: dataUrl.slice(comma + 1), mimeType: 'image/jpeg' };
  } finally {
    bitmap.close();
  }
}

// HP Photo — helper dùng chung cho trình chỉnh sửa ảnh. Tách khỏi
// PhotoStudioApp.tsx để giữ file chính gọn; mọi hàm thuần túy, chạy trên máy.

import { RETOUCH_RADIUS_MAX, RETOUCH_RADIUS_MIN, type CropRect } from './pipeline';

export type PhotoBitmap = ImageBitmap | HTMLImageElement;

export function decodeImage(blob: Blob): Promise<{ bitmap: PhotoBitmap; width: number; height: number }> {
  if (typeof createImageBitmap === 'function') {
    return createImageBitmap(blob, { imageOrientation: 'from-image' })
      .then((bitmap) => ({ bitmap, width: bitmap.width, height: bitmap.height }))
      .catch(() => createImageBitmap(blob).then((bitmap) => ({ bitmap, width: bitmap.width, height: bitmap.height })));
  }
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve({ bitmap: image, width: image.naturalWidth, height: image.naturalHeight });
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('decode-failed'));
    };
    image.src = url;
  });
}

export function releaseBitmap(bitmap: PhotoBitmap): void {
  if (typeof ImageBitmap !== 'undefined' && bitmap instanceof ImageBitmap) bitmap.close();
}

export function sanitizeStem(name: string): string {
  const stem = name.replace(/\.[^.]+$/, '').replace(/[^\w-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
  return stem || 'anh';
}

export function formatSigned(value: number): string {
  return value > 0 ? `+${value}` : String(value);
}

export function centeredAspectRect(ratio: number, viewW: number, viewH: number): CropRect {
  let w = 1;
  let h = (w * viewW) / (viewH * ratio);
  if (h > 1) {
    h = 1;
    w = (h * viewH * ratio) / viewW;
  }
  return { x: (1 - w) / 2, y: (1 - h) / 2, w, h };
}

// Thanh "kích cỡ cọ" 6..100 → bán kính chuẩn hoá theo cạnh ngắn khung ảnh.
export function brushFraction(size: number): number {
  return RETOUCH_RADIUS_MIN + (size / 100) * (RETOUCH_RADIUS_MAX - RETOUCH_RADIUS_MIN) * 0.62;
}

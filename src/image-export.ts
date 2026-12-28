// Canvas và tải xuống theo công thức độ phân giải.
// resizeCanvasTo: co giãn từng bước (×2 khi phóng, ÷2 khi thu) rồi bước cuối
// chốt đúng kích thước đích — chất lượng cao hơn hẳn một lần vẽ trực tiếp.
// downloadImageAtTier: giải mã ảnh → tính kích thước đích theo công thức →
// vẽ lại → nén JPEG 95 → tải về. Lỗi (thiếu RAM ở 8K, không decode được) thì
// tự rơi về tải bản gốc, không bao giờ làm mất nút tải.
import { targetExportSize, type ExportTier } from './resolution-presets';

function scaleCanvas(source: HTMLCanvasElement, width: number, height: number): HTMLCanvasElement {
  const out = document.createElement('canvas');
  out.width = width;
  out.height = height;
  const ctx = out.getContext('2d');
  if (!ctx) throw new Error('Canvas không khả dụng trên thiết bị này.');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, width, height);
  return out;
}

function freeCanvas(canvas: HTMLCanvasElement) {
  try {
    canvas.width = 0;
    canvas.height = 0;
  } catch {
    // Bỏ qua — chỉ là giải phóng bộ nhớ sớm.
  }
}

export function resizeCanvasTo(source: HTMLCanvasElement, targetWidth: number, targetHeight: number): HTMLCanvasElement {
  if (source.width === targetWidth && source.height === targetHeight) return source;
  const factor = (targetWidth * targetHeight) / (source.width * source.height);
  let current = source;
  if (factor >= 4) {
    // Phóng mạnh (≥2 lần cạnh): nhân đôi từng bước cho tới khi cách đích dưới 2 lần.
    while (current.width * 2 <= targetWidth && current.height * 2 <= targetHeight) {
      const previous = current;
      current = scaleCanvas(current, current.width * 2, current.height * 2);
      if (previous !== source) freeCanvas(previous);
    }
  } else if (factor <= 1 / 16) {
    // Thu mạnh (<1/4 cạnh): chia đôi từng bước để tránh răng cưa.
    while (Math.floor(current.width / 2) >= targetWidth && Math.floor(current.height / 2) >= targetHeight) {
      const previous = current;
      current = scaleCanvas(current, Math.floor(current.width / 2), Math.floor(current.height / 2));
      if (previous !== source) freeCanvas(previous);
    }
  }
  const out = scaleCanvas(current, targetWidth, targetHeight);
  if (current !== source) freeCanvas(current);
  return out;
}

function triggerAnchor(href: string, filename: string) {
  const anchor = document.createElement('a');
  anchor.href = href;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  triggerAnchor(url, filename);
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export type TierDownloadOutcome = 'raw' | 'resized' | 'fallback';

// Tải ảnh ở mức 2K/4K/8K theo công thức. Ảnh đã đúng kích thước đích thì tải
// nguyên bản (không nén lại). Mọi lỗi đều fallback sang tải bản gốc.
export async function downloadImageAtTier(url: string, filename: string, tier: ExportTier): Promise<TierDownloadOutcome> {
  try {
    const response = await fetch(url);
    const blob = await response.blob();
    const bitmap = await createImageBitmap(blob);
    const target = targetExportSize(bitmap.width, bitmap.height, tier);
    if (target.width === bitmap.width && target.height === bitmap.height) {
      bitmap.close();
      triggerDownload(blob, filename);
      return 'raw';
    }
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas không khả dụng.');
    ctx.drawImage(bitmap, 0, 0);
    bitmap.close();
    let out: HTMLCanvasElement;
    try {
      out = resizeCanvasTo(canvas, target.width, target.height);
    } catch {
      freeCanvas(canvas);
      triggerDownload(blob, filename);
      return 'fallback';
    }
    const outBlob = await new Promise<Blob | null>((resolve) => out.toBlob(resolve, 'image/jpeg', 0.95));
    freeCanvas(canvas);
    if (out !== canvas) freeCanvas(out);
    if (!outBlob) {
      triggerDownload(blob, filename);
      return 'fallback';
    }
    triggerDownload(outBlob, filename);
    return 'resized';
  } catch {
    triggerAnchor(url, filename);
    return 'fallback';
  }
}
